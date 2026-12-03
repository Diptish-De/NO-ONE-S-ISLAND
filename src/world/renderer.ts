import { hash2, mulberry32, valueNoise } from "./noise";
import { ART_H, ART_W, PX, toArtX, toArtY, toWorldX, toWorldY } from "./space";
import {
  Painter,
  getAvatarSprite,
  getBoatSprite,
  getCloud,
  getSprite,
  variantFor,
  type RGB,
  type Sprite,
} from "./sprites";
import { OCEAN_DEEP, PATHS, POND, T, forestAmount, getTerrain, renderTerrain } from "./terrain";

export interface RenderableObject {
  uid: string;
  type: string;
  x: number;
  y: number;
  variant?: number;
  terrain?: boolean;
}

export interface PlayerAvatar {
  variant: number;
  color: string;
  x: number;
  y: number;
}

export interface Npc {
  id: string;
  x: number;
  y: number;
  variant: number;
  color: string;
}

export interface Shell {
  id: string;
  x: number;
  y: number;
}

export interface WorldCanvases {
  terrain: HTMLCanvasElement;
  water: HTMLCanvasElement;
  objects: HTMLCanvasElement;
  occluder: HTMLCanvasElement;
  fx: HTMLCanvasElement;
}

export type BurstKind = "wood" | "leaf" | "stone" | "sparkle" | "splash";

interface Placed {
  uid: string;
  sprite: Sprite;
  ax: number; // anchor, art pixels
  ay: number;
  flat: boolean;
}

interface Light {
  x: number;
  y: number;
  r: number;
  color: RGB;
  flicker: boolean;
  seed: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  gravity: number;
}

const NIGHT_RGB: RGB = [14, 22, 66];
const NIGHT_ALPHA = 0.6;
const FPS = 12;

const BURST_COLORS: Record<BurstKind, string[]> = {
  wood: ["#8f6140", "#c48d5c", "#6e4730"],
  leaf: ["#3c8a45", "#56a84e", "#7cc45e"],
  stone: ["#9d9584", "#bcb4a2", "#7c7466"],
  sparkle: ["#fff6c4", "#ffe08a", "#ffffff"],
  splash: ["#ffffff", "#cdeaf8", "#8fd0ef"],
};

export function oceanBackground(night: number): string {
  const n = parseInt(OCEAN_DEEP.slice(1), 16);
  const base = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const a = NIGHT_ALPHA * night;
  const mix = base.map((c, i) => Math.round(c * (1 - a) + NIGHT_RGB[i] * a));
  return `rgb(${mix[0]},${mix[1]},${mix[2]})`;
}

const CLOUD_SPOTS = [
  { x: 228, y: 238, shape: 0, drift: 14 },
  { x: 702, y: 222, shape: 1, drift: 12 },
  { x: 236, y: 478, shape: 2, drift: 10 },
  { x: 692, y: 498, shape: 0, drift: 16 },
  { x: 452, y: 548, shape: 1, drift: 12 },
  { x: 378, y: 196, shape: 2, drift: 9 },
  { x: 770, y: 360, shape: 2, drift: 8 },
];

const BOAT = { x: 684, y: 776 };

export class WorldRenderer {
  private terrainCtx: CanvasRenderingContext2D;
  private waterCtx: CanvasRenderingContext2D;
  private objCtx: CanvasRenderingContext2D;
  private occCtx: CanvasRenderingContext2D;
  private fxCtx: CanvasRenderingContext2D;
  private light = document.createElement("canvas");
  private lightCtx: CanvasRenderingContext2D;
  private shadow = document.createElement("canvas");
  private shadowCtx: CanvasRenderingContext2D;

  private objects: RenderableObject[] = [];
  private byUid = new Map<string, RenderableObject>();
  private placed: Placed[] = [];
  private lights: Light[] = [];
  private flames: { x: number; y: number; size: number }[] = [];
  private smokes: { x: number; y: number; seed: number }[] = [];
  private lamp: { x: number; y: number } | null = null;

  private night = 0;
  private nightTarget = 0;
  private objectsNight = false;
  private hoverUid: string | null = null;
  private player: PlayerAvatar | null = null;
  private occl: { x: number; y: number; w: number; h: number } | null = null;
  private occlKey = "";
  private npcs: Npc[] = [];
  private shells: Shell[] = [];
  private particles: Particle[] = [];
  private shakes = new Map<string, number>();

  private raf = 0;
  private last = 0;
  private t = 0;
  private dirty = true;
  private readonly still: boolean;

  private foamIdx = new Int32Array(0);
  private foamDist = new Uint8Array(0);
  private foamPh = new Float32Array(0);
  private fallIdx: number[] = [];
  private splash: number[] = [];
  private glints: { x: number; y: number; len: number; ph: number; sp: number }[] = [];
  private fireflies: { x: number; y: number; ph: number }[] = [];

  onBackground?: (color: string) => void;

  constructor(c: WorldCanvases, animate = true) {
    for (const canvas of [c.terrain, c.water, c.objects, c.occluder, c.fx, this.light, this.shadow]) {
      canvas.width = ART_W;
      canvas.height = ART_H;
    }
    this.terrainCtx = c.terrain.getContext("2d")!;
    this.waterCtx = c.water.getContext("2d")!;
    this.objCtx = c.objects.getContext("2d")!;
    this.occCtx = c.occluder.getContext("2d")!;
    this.fxCtx = c.fx.getContext("2d")!;
    this.lightCtx = this.light.getContext("2d")!;
    this.shadowCtx = this.shadow.getContext("2d")!;
    this.still = !animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.refreshTerrain();
  }

  /* ---------------- public API ---------------- */

  /** Repaint the ground and re-scan it for waves, glints and fireflies. */
  refreshTerrain() {
    this.terrainCtx.clearRect(0, 0, ART_W, ART_H);
    this.terrainCtx.drawImage(renderTerrain(), 0, 0);

    const g = getTerrain();
    const foam: number[] = [];
    this.fallIdx = [];
    this.splash = [];
    for (let i = 0; i < g.type.length; i++) {
      const t = g.type[i];
      if (t === T.WATER) {
        const d = g.waterDist[i];
        if (d >= 2 && d <= 5) foam.push(i);
      } else if (t === T.FALL) {
        this.fallIdx.push(i);
        if (g.type[i + ART_W] !== T.FALL) this.splash.push(i + ART_W);
      }
    }
    this.foamIdx = Int32Array.from(foam);
    this.foamDist = new Uint8Array(foam.length);
    this.foamPh = new Float32Array(foam.length);
    foam.forEach((i, k) => {
      const x = i % ART_W;
      const y = (i / ART_W) | 0;
      this.foamDist[k] = g.waterDist[i];
      this.foamPh[k] = valueNoise(x / 9, y / 9, 3) * Math.PI * 4;
    });

    const rnd = mulberry32(99);
    this.glints = [];
    this.fireflies = [];
    while (this.glints.length < 380) {
      const x = Math.floor(rnd() * ART_W);
      const y = Math.floor(rnd() * ART_H);
      const i = y * ART_W + x;
      if (g.type[i] !== T.WATER || g.waterDist[i] < 7) continue;
      this.glints.push({ x, y, len: 2 + Math.floor(rnd() * 3), ph: rnd() * 6.28, sp: 0.6 + rnd() * 1.2 });
    }
    for (let tries = 0; this.fireflies.length < 34 && tries < 200000; tries++) {
      const x = Math.floor(rnd() * ART_W);
      const y = Math.floor(rnd() * ART_H);
      const t = g.type[y * ART_W + x];
      if (t !== T.GRASS && t !== T.POND) continue;
      const wx = toWorldX(x);
      const wy = toWorldY(y);
      const nearPond = Math.hypot((wx - POND.x) / 1.6, wy - POND.y) < 110;
      if (forestAmount(wx, wy) < 0.4 && !nearPond) continue;
      this.fireflies.push({ x, y, ph: rnd() * 6.28 });
    }
    this.dirty = true;
  }

  setObjects(objects: RenderableObject[]) {
    this.objects = objects;
    this.byUid = new Map(objects.map((o) => [o.uid, o]));
    this.rebuild();
  }

  setNight(isNight: boolean, immediate = false) {
    this.nightTarget = isNight ? 1 : 0;
    if (immediate) {
      this.night = this.nightTarget;
      this.onBackground?.(oceanBackground(this.night));
    }
    this.dirty = true;
  }

  setHover(uid: string | null) {
    if (uid === this.hoverUid) return;
    this.hoverUid = uid;
    this.dirty = true;
  }

  /** The avatar itself is a DOM sprite; the renderer lights it and draws what stands in front. */
  setPlayer(player: PlayerAvatar | null) {
    this.player = player;
    this.updateOcclusion();
  }

  setNpcs(npcs: Npc[]) {
    this.npcs = npcs;
    this.dirty = true;
  }

  setShells(shells: Shell[]) {
    this.shells = shells;
    this.dirty = true;
  }

  /** Wobble an object for a moment (a tree being chopped). */
  shake(uid: string) {
    if (this.still) return;
    this.shakes.set(uid, this.t + 0.28);
  }

  /** A little burst of pixels at a world point. */
  burst(wx: number, wy: number, kind: BurstKind, count = 10) {
    if (this.still) return;
    const x = toArtX(wx);
    const y = toArtY(wy);
    const colors = BURST_COLORS[kind];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 14 + Math.random() * 22;
      const life = 0.45 + Math.random() * 0.4;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 3,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp * 0.6 - (kind === "sparkle" ? 10 : 22),
        life,
        max: life,
        color: colors[i % colors.length],
        gravity: kind === "sparkle" ? 6 : 70,
      });
    }
    this.dirty = true;
  }

  start() {
    if (this.raf) return;
    this.onBackground?.(oceanBackground(this.night));
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const transitioning = this.night !== this.nightTarget;
      const elapsed = now - this.last;
      if (!transitioning && elapsed < 1000 / FPS) return;
      const dt = Math.min(0.25, elapsed / 1000);
      this.last = now;
      if (transitioning) {
        const step = dt / 1.2;
        this.night =
          this.nightTarget > this.night
            ? Math.min(this.nightTarget, this.night + step)
            : Math.max(this.nightTarget, this.night - step);
        this.onBackground?.(oceanBackground(this.night));
        this.dirty = true;
      }
      if (this.night > 0.5 !== this.objectsNight) this.drawObjects();
      if (this.shakes.size) {
        for (const [uid, until] of this.shakes) if (until <= this.t) this.shakes.delete(uid);
        this.drawObjects();
      }
      if (this.still && !this.dirty) return;
      if (!this.still) this.t += dt;
      this.drawFx(dt);
      this.dirty = false;
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Returns the uid, "player" or "npc:<id>" of whatever is drawn at a world point. */
  hitTest(wx: number, wy: number): string | null {
    const px = toArtX(wx);
    const py = toArtY(wy);
    const test = (p: Placed) => {
      const sx = px - (p.ax - p.sprite.ax);
      const sy = py - (p.ay - p.sprite.ay);
      return (
        sx >= 0 && sy >= 0 && sx < p.sprite.w && sy < p.sprite.h &&
        p.sprite.mask[sy * p.sprite.w + sx] === 1
      );
    };
    if (this.player) {
      const s = getAvatarSprite(this.player.variant, this.player.color);
      if (test({ uid: "player", sprite: s, ax: toArtX(this.player.x), ay: toArtY(this.player.y), flat: false })) {
        return "player";
      }
    }
    for (const n of this.npcs) {
      const s = getAvatarSprite(n.variant, n.color);
      if (test({ uid: n.id, sprite: s, ax: toArtX(n.x), ay: toArtY(n.y), flat: false })) return `npc:${n.id}`;
    }
    for (let i = this.placed.length - 1; i >= 0; i--) {
      if (!this.placed[i].flat && test(this.placed[i])) return this.placed[i].uid;
    }
    for (let i = this.placed.length - 1; i >= 0; i--) {
      if (this.placed[i].flat && test(this.placed[i])) return this.placed[i].uid;
    }
    const g = getTerrain();
    const idx = py * ART_W + px;
    if (idx >= 0 && idx < g.type.length && g.type[idx] === T.POND) {
      const pond = this.objects.find((o) => o.terrain);
      if (pond && Math.hypot(wx - pond.x, wy - pond.y) < 130) return pond.uid;
    }
    return null;
  }

  /* ---------------- objects layer ---------------- */

  private rebuild() {
    const placed: Placed[] = [];
    this.lights = [];
    this.flames = [];
    this.smokes = [];
    this.lamp = null;
    const nightArt = this.night > 0.5;
    for (const o of this.objects) {
      if (o.terrain) continue;
      const v = variantFor(o.uid, o.type, o.variant);
      const sprite = getSprite(o.type, v, nightArt);
      const ax = toArtX(o.x);
      const ay = toArtY(o.y);
      placed.push({ uid: o.uid, sprite, ax, ay, flat: !!sprite.def.flat });
      const def = sprite.def;
      const ox = ax - def.ax;
      const oy = ay - def.ay;
      def.lights?.forEach((l, k) =>
        this.lights.push({
          x: ox + l.x, y: oy + l.y, r: l.r, color: l.color,
          flicker: !!l.flicker, seed: hash2(ax, ay, k) * 100,
        })
      );
      if (def.flame) this.flames.push({ x: ox + def.flame[0], y: oy + def.flame[1], size: def.flame[2] });
      if (def.smoke) this.smokes.push({ x: ox + def.smoke[0], y: oy + def.smoke[1], seed: hash2(ax, ay, 9) });
      if (o.type === "lighthouse") this.lamp = { x: ox + 10, y: oy + 10 };
    }
    placed.sort((a, b) => a.ay - b.ay || a.ax - b.ax);
    this.placed = placed;
    this.drawObjects();
  }

  private drawObjects() {
    const nightArt = this.night > 0.5;
    if (nightArt !== this.objectsNight) {
      this.objectsNight = nightArt;
      for (const p of this.placed) {
        const o = this.byUid.get(p.uid);
        if (o) p.sprite = getSprite(o.type, variantFor(o.uid, o.type, o.variant), nightArt);
      }
    }
    const wobble = Math.floor(this.t * 24) % 2 ? 1 : -1;
    const offset = (p: Placed) => (this.shakes.has(p.uid) ? wobble : 0);
    const ctx = this.objCtx;
    ctx.clearRect(0, 0, ART_W, ART_H);
    for (const p of this.placed) {
      if (p.flat) ctx.drawImage(p.sprite.canvas, p.ax - p.sprite.ax, p.ay - p.sprite.ay);
    }
    const sh = this.shadowCtx;
    sh.clearRect(0, 0, ART_W, ART_H);
    const painter = new Painter(sh);
    for (const p of this.placed) {
      if (p.flat) continue;
      const def = p.sprite.def;
      const rx = def.shadow ?? Math.round(def.w * 0.35);
      if (rx <= 0) continue;
      painter.ellipse(p.ax + 1, p.ay, rx, Math.max(1, Math.round(rx * 0.36)), "#0b1f14");
    }
    ctx.globalAlpha = 0.26;
    ctx.drawImage(this.shadow, 0, 0);
    ctx.globalAlpha = 1;
    for (const p of this.placed) {
      if (!p.flat) ctx.drawImage(p.sprite.canvas, p.ax - p.sprite.ax + offset(p), p.ay - p.sprite.ay);
    }
    this.occlKey = "";
    this.updateOcclusion();
    this.dirty = true;
  }

  /**
   * Things standing in front of the avatar (base lower on screen) are redrawn
   * on a layer above it, clipped to the avatar's box: walk behind a house and
   * the house hides you.
   */
  private updateOcclusion() {
    const p = this.player;
    const px = p ? toArtX(p.x) : 0;
    const py = p ? toArtY(p.y) : 0;
    const key = p ? `${px},${py}` : "";
    if (key === this.occlKey) return;
    this.occlKey = key;
    const ctx = this.occCtx;
    if (this.occl) ctx.clearRect(this.occl.x, this.occl.y, this.occl.w, this.occl.h);
    this.occl = null;
    if (!p) return;
    const box = { x: px - 7, y: py - 18, w: 14, h: 20 };
    const hits = this.placed.filter((o) => {
      if (o.flat || o.ay <= py) return false;
      const x0 = o.ax - o.sprite.ax;
      const y0 = o.ay - o.sprite.ay;
      return x0 < box.x + box.w && x0 + o.sprite.w > box.x && y0 < box.y + box.h && y0 + o.sprite.h > box.y;
    });
    if (!hits.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    for (const o of hits) ctx.drawImage(o.sprite.canvas, o.ax - o.sprite.ax, o.ay - o.sprite.ay);
    ctx.restore();
    this.occl = box;
  }

  /* ---------------- animated layer ---------------- */

  private drawFx(dt: number) {
    const t = this.t;
    const n = this.night;
    this.drawWater(t, n);

    const ctx = this.fxCtx;
    ctx.clearRect(0, 0, ART_W, ART_H);

    // Moored sailboat.
    const boat = getBoatSprite();
    const bob = Math.round(Math.sin(t * 1.6));
    const bx = toArtX(BOAT.x);
    const by = toArtY(BOAT.y);
    ctx.fillStyle = "#cdeaf8";
    for (let k = -12; k <= 12; k += 3) {
      if (Math.sin(t * 2 + k) > 0) ctx.fillRect(bx + k, by + 1, 2, 1);
    }
    ctx.drawImage(boat.canvas, bx - boat.ax, by - boat.ay + bob);

    this.drawShells(ctx, t);

    // Wanderers walking the paths.
    this.drawWalker(ctx, PATHS[4].pts, 7, 0, 1, "#F5CF72");
    this.drawWalker(ctx, PATHS[3].pts.slice(0, -1), 6, 40, 2, "#79C9D1");
    this.drawWalker(ctx, PATHS[0].pts, 5, 15, 3, "#A88BC2");

    this.drawNpcs(ctx, t);
    this.drawFlames(ctx, t);
    this.drawSmoke(ctx, t);
    this.drawParticles(ctx, dt);
    if (n < 0.95) this.drawBirds(ctx, t, 1 - n);
    this.drawClouds(ctx, t);

    if (n > 0) this.drawNight(ctx, t, n);

    if (this.hoverUid) {
      const p = this.placed.find((x) => x.uid === this.hoverUid);
      if (p) ctx.drawImage(p.sprite.glow, p.ax - p.sprite.ax, p.ay - p.sprite.ay);
      else if (this.hoverUid.startsWith("npc:")) {
        const npc = this.npcs.find((x) => `npc:${x.id}` === this.hoverUid);
        if (npc) {
          const s = getAvatarSprite(npc.variant, npc.color, 0, this.npcDir(npc, t));
          ctx.drawImage(s.glow, toArtX(npc.x) - s.ax, toArtY(npc.y) - s.ay);
        }
      }
    }
  }

  /** Glints, lapping waves and the waterfall: drawn beneath the objects. */
  private drawWater(t: number, n: number) {
    const ctx = this.waterCtx;
    ctx.clearRect(0, 0, ART_W, ART_H);

    ctx.fillStyle = n > 0.5 ? "#c9dcff" : "#8ec2ec";
    for (const gl of this.glints) {
      const s = Math.sin(t * gl.sp + gl.ph);
      if (s > 0.72) ctx.fillRect(gl.x, gl.y, s > 0.9 ? gl.len + 1 : gl.len, 1);
    }

    // Waves lapping at the shore.
    ctx.fillStyle = "#cdeaf8";
    for (let k = 0; k < this.foamIdx.length; k++) {
      const wave = 2.3 + 2.2 * (0.5 + 0.5 * Math.sin(t * 1.4 + this.foamPh[k]));
      if (Math.abs(this.foamDist[k] - wave) < 0.5) {
        const i = this.foamIdx[k];
        ctx.fillRect(i % ART_W, (i / ART_W) | 0, 1, 1);
      }
    }

    // Waterfall.
    const fallColors = ["#ffffff", "#cfeefa", "#8fd0ef", "#5fb3e3"];
    const shift = Math.floor(t * 14);
    for (const i of this.fallIdx) {
      const x = i % ART_W;
      const y = (i / ART_W) | 0;
      ctx.fillStyle = fallColors[(((y - shift + (x % 2) * 2) % 4) + 4) % 4];
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.fillStyle = "#ffffff";
    const frame = Math.floor(t * 8);
    for (const i of this.splash) {
      const x = i % ART_W;
      const y = (i / ART_W) | 0;
      for (let k = 0; k < 3; k++) {
        const h = hash2(x * 7 + k, y, frame);
        ctx.fillRect(x + Math.round((h - 0.5) * 5), y + Math.floor(h * 2), 1, 1);
      }
    }
  }

  private drawShells(ctx: CanvasRenderingContext2D, t: number) {
    const s = getSprite("shell");
    for (const sh of this.shells) {
      const x = toArtX(sh.x);
      const y = toArtY(sh.y);
      ctx.drawImage(s.canvas, x - s.ax, y - s.ay);
      const ph = (t * 0.8 + hash2(x, y, 4) * 6) % 3;
      if (ph < 0.35) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x + 1, y - 4, 1, 1);
        if (ph > 0.12 && ph < 0.24) {
          ctx.fillRect(x, y - 4, 3, 1);
          ctx.fillRect(x + 1, y - 5, 1, 3);
        }
      }
    }
  }

  private npcDir(npc: Npc, t: number): number {
    const phase = Math.floor(t / 2.6 + hash2(npc.x, npc.y, 5) * 10) % 6;
    return phase === 2 ? 2 : phase === 4 ? 3 : 0;
  }

  private drawNpcs(ctx: CanvasRenderingContext2D, t: number) {
    for (const npc of this.npcs) {
      const s = getAvatarSprite(npc.variant, npc.color, 0, this.npcDir(npc, t));
      const x = toArtX(npc.x);
      const y = toArtY(npc.y);
      ctx.globalAlpha = 0.26;
      ctx.fillStyle = "#0b1f14";
      ctx.fillRect(x - 3, y, 7, 1);
      ctx.globalAlpha = 1;
      const lift = Math.sin(t * 1.8 + x) > 0.85 ? 1 : 0;
      ctx.drawImage(s.canvas, x - s.ax, y - s.ay - lift);
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, dt: number) {
    if (!this.particles.length) return;
    const alive: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
      alive.push(p);
    }
    ctx.globalAlpha = 1;
    this.particles = alive;
    if (alive.length) this.dirty = true;
  }

  private drawWalker(
    ctx: CanvasRenderingContext2D,
    pts: [number, number][],
    speed: number,
    offset: number,
    variant: number,
    color: string
  ) {
    const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) / PX);
    const total = seg.reduce((a, b) => a + b, 0);
    let s = (this.t * speed + offset) % (total * 2);
    const back = s > total;
    if (back) s = total * 2 - s;
    let i = 0;
    while (i < seg.length - 1 && s > seg[i]) s -= seg[i++];
    const f = Math.min(1, s / seg[i]);
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const wx = pts[i][0] + dx * f;
    const wy = pts[i][1] + dy * f;
    const mx = back ? -dx : dx;
    const my = back ? -dy : dy;
    const dir = Math.abs(mx) > Math.abs(my) ? (mx < 0 ? 2 : 3) : my < 0 ? 1 : 0;
    const step = this.still ? 0 : (Math.floor((this.t * speed) / 2.5) % 2) + 1;
    const sprite = getAvatarSprite(variant, color, step, dir);
    ctx.drawImage(sprite.canvas, toArtX(wx) - sprite.ax, toArtY(wy) - sprite.ay);
  }

  private drawFlames(ctx: CanvasRenderingContext2D, t: number) {
    const frame = Math.floor(t * 9);
    for (const fl of this.flames) {
      const H = fl.size ? 8 : 4;
      const W = fl.size ? 3 : 1.6;
      for (let j = 0; j < H; j++) {
        const f = j / H;
        const jitter = (hash2(fl.x + j, fl.y, frame) - 0.5) * 1.4;
        const half = Math.max(0, (1 - f) * W + jitter * f);
        const sway = Math.round(Math.sin(t * 6 + j) * f * 0.8);
        for (let dx = -Math.round(half); dx <= Math.round(half); dx++) {
          const edge = Math.abs(dx) >= Math.round(half) - 0.5 && half > 0.6;
          ctx.fillStyle = edge ? "#e8553a" : f < 0.45 && Math.abs(dx) <= 1 ? "#ffe27a" : "#ff9a3c";
          ctx.fillRect(fl.x + dx + sway, fl.y - j, 1, 1);
        }
      }
      if (hash2(fl.x, fl.y, frame) > 0.6) {
        ctx.fillStyle = "#ffd36b";
        ctx.fillRect(fl.x + Math.round((hash2(fl.y, fl.x, frame) - 0.5) * 4), fl.y - H - 1 - (frame % 3), 1, 1);
      }
    }
  }

  private drawSmoke(ctx: CanvasRenderingContext2D, t: number) {
    for (const sm of this.smokes) {
      for (let k = 0; k < 4; k++) {
        const ph = (t * 0.3 + k / 4 + sm.seed) % 1;
        const x = Math.round(sm.x + Math.sin(ph * 6 + k) * 1.4 + ph * 4);
        const y = Math.round(sm.y - ph * 18);
        const size = 1 + Math.floor(ph * 2.6);
        ctx.globalAlpha = (1 - ph) * 0.75;
        ctx.fillStyle = "#eef0ee";
        ctx.fillRect(x, y, size, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawBirds(ctx: CanvasRenderingContext2D, t: number, alpha: number) {
    ctx.globalAlpha = alpha;
    for (let k = 0; k < 3; k++) {
      const span = ART_W + 120;
      const x = Math.round(((t * (9 + k * 2) + k * 260) % span) - 60);
      const y = Math.round(250 + k * 22 + Math.sin(t * 0.8 + k) * 6);
      const up = Math.floor(t * 4 + k) % 2 === 0;
      ctx.fillStyle = "#1e3a5c";
      ctx.fillRect(x + 1, y + 2, 1, 1);
      ctx.fillStyle = "#ffffff";
      if (up) {
        ctx.fillRect(x - 2, y - 1, 1, 1);
        ctx.fillRect(x - 1, y, 1, 1);
        ctx.fillRect(x, y + 1, 1, 1);
        ctx.fillRect(x + 1, y, 1, 1);
        ctx.fillRect(x + 2, y - 1, 1, 1);
      } else {
        ctx.fillRect(x - 2, y + 1, 2, 1);
        ctx.fillRect(x, y + 1, 1, 1);
        ctx.fillRect(x + 1, y + 1, 2, 1);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawClouds(ctx: CanvasRenderingContext2D, t: number) {
    for (const [k, c] of CLOUD_SPOTS.entries()) {
      const cloud = getCloud(c.shape);
      const x = Math.round(c.x + Math.sin(t * 0.05 + k * 1.7) * c.drift);
      const y = Math.round(c.y + Math.sin(t * 0.07 + k) * 2);
      ctx.globalAlpha = 0.14;
      ctx.drawImage(cloud.shadow, x + 10, y + 16);
      ctx.globalAlpha = 0.96;
      ctx.drawImage(cloud.canvas, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawNight(ctx: CanvasRenderingContext2D, t: number, n: number) {
    const lc = this.lightCtx;
    lc.globalCompositeOperation = "source-over";
    lc.clearRect(0, 0, ART_W, ART_H);
    lc.fillStyle = `rgba(${NIGHT_RGB[0]},${NIGHT_RGB[1]},${NIGHT_RGB[2]},${NIGHT_ALPHA * n})`;
    lc.fillRect(0, 0, ART_W, ART_H);
    lc.globalCompositeOperation = "destination-out";

    const radius = (l: Light) =>
      l.flicker ? l.r * (1 + 0.07 * Math.sin(t * 11 + l.seed) + 0.04 * Math.sin(t * 23 + l.seed)) : l.r;

    const hole = (x: number, y: number, r: number, strength = 1) => {
      const g = lc.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.34, `rgba(0,0,0,${strength})`);
      g.addColorStop(0.35, `rgba(0,0,0,${strength * 0.72})`);
      g.addColorStop(0.62, `rgba(0,0,0,${strength * 0.72})`);
      g.addColorStop(0.63, `rgba(0,0,0,${strength * 0.4})`);
      g.addColorStop(0.85, `rgba(0,0,0,${strength * 0.4})`);
      g.addColorStop(0.86, `rgba(0,0,0,${strength * 0.15})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lc.fillStyle = g;
      lc.fillRect(x - r, y - r, r * 2, r * 2);
    };

    // Your lantern.
    const lantern = this.player
      ? { x: toArtX(this.player.x), y: toArtY(this.player.y) - 6, r: 30 * (1 + 0.03 * Math.sin(t * 9)) }
      : null;

    for (const l of this.lights) hole(l.x, l.y, radius(l));
    if (lantern) hole(lantern.x, lantern.y, lantern.r, 0.95);
    const flies = this.fireflies.map((f) => ({
      x: Math.round(f.x + Math.sin(t * 0.7 + f.ph) * 6),
      y: Math.round(f.y + Math.cos(t * 0.9 + f.ph * 1.3) * 4),
      on: Math.sin(t * 2 + f.ph * 3) > -0.1,
    }));
    for (const f of flies) if (f.on) hole(f.x, f.y, 5, 0.8);
    if (this.lamp) this.beam(lc, t, "rgba(0,0,0,0.55)");
    lc.globalCompositeOperation = "source-over";

    ctx.drawImage(this.light, 0, 0);

    ctx.globalCompositeOperation = "lighter";
    const glow = (x: number, y: number, r: number, color: RGB, k = 1) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const [cr, cg, cb] = color;
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${0.32 * n * k})`);
      g.addColorStop(0.45, `rgba(${cr},${cg},${cb},${0.14 * n * k})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const l of this.lights) glow(l.x, l.y, radius(l) * 0.75, l.color);
    if (lantern) glow(lantern.x, lantern.y, lantern.r * 0.7, [255, 206, 130], 0.8);
    if (this.lamp) this.beam(ctx, t, `rgba(255,240,180,${0.2 * n})`);
    ctx.globalCompositeOperation = "source-over";

    ctx.globalAlpha = n;
    for (const f of flies) {
      if (!f.on) continue;
      ctx.fillStyle = "#efff9a";
      ctx.fillRect(f.x, f.y, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  private beam(ctx: CanvasRenderingContext2D, t: number, color: string) {
    if (!this.lamp) return;
    const { x, y } = this.lamp;
    const len = 190;
    for (const base of [0, Math.PI]) {
      const a = t * 0.7 + base;
      const spread = 0.13;
      const g = ctx.createRadialGradient(x, y, 2, x, y, len);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - spread) * len, y + Math.sin(a - spread) * len * 0.6);
      ctx.lineTo(x + Math.cos(a + spread) * len, y + Math.sin(a + spread) * len * 0.6);
      ctx.closePath();
      ctx.fill();
    }
  }
}

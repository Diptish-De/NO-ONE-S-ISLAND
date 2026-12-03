// Your avatar: keyboard walking (WASD / arrows, Shift to run), click-to-walk
// along A* paths, collision against the walk grid, a little walk cycle, and a
// camera that follows with a dead zone so the island doesn't swim around.

import { PX, WORLD_H, WORLD_W } from "../world/space";
import { camera, clampPan, panToward } from "./camera";
import { createStore } from "./store";
import type { Point, WalkGrid } from "./walk";

export type Dir = 0 | 1 | 2 | 3; // down, up, left, right

export interface PlayerState {
  x: number;
  y: number;
  dir: Dir;
  frame: number;
  moving: boolean;
}

export const playerState = createStore<PlayerState>({ x: 0, y: 0, dir: 0, frame: 0, moving: false });

let current: PlayerController | null = null;

/** The live avatar controller (null until the island view mounts). */
export const getController = () => current;
export const setController = (c: PlayerController | null) => {
  current = c;
};

const WALK_SPEED = 66;
const RUN_SPEED = 116;

const KEYMAP: Record<string, [number, number]> = {
  w: [0, -1],
  arrowup: [0, -1],
  s: [0, 1],
  arrowdown: [0, 1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

function isTyping(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

export class PlayerController {
  x: number;
  y: number;
  dir: Dir = 0;
  frame = 0;
  moving = false;
  /** Keep the camera on the avatar. Turned off when you drag the map. */
  follow = true;
  /** Ignore input (a dialog is open). */
  enabled = true;
  onMoveEnd?: (x: number, y: number) => void;
  onWalk?: (distance: number) => void;

  private keys = new Set<string>();
  private running = false;
  private path: Point[] | null = null;
  private arrive: (() => void) | null = null;
  private autoRun = false;
  private animT = 0;
  private raf = 0;
  private last = 0;

  constructor(
    start: Point,
    private grid: () => WalkGrid | null,
    private viewSize: () => { w: number; h: number }
  ) {
    this.x = start.x;
    this.y = start.y;
    this.publish();
  }

  attach() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.raf = requestAnimationFrame(this.tick);
  }

  detach() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    cancelAnimationFrame(this.raf);
  }

  get walkingPath(): boolean {
    return !!this.path;
  }

  /** Walk to a point along a path. Returns false if there's no way there. */
  walkTo(target: Point, onArrive?: () => void): boolean {
    const g = this.grid();
    if (!g) return false;
    const path = g.findPath({ x: this.x, y: this.y }, target);
    if (!path) return false;
    let len = 0;
    let prev: Point = { x: this.x, y: this.y };
    for (const p of path) {
      len += Math.hypot(p.x - prev.x, p.y - prev.y);
      prev = p;
    }
    this.path = path;
    this.arrive = onArrive ?? null;
    this.autoRun = len > 240;
    this.follow = true;
    return true;
  }

  stop() {
    this.path = null;
    this.arrive = null;
  }

  /** Turn toward a point (e.g. the tree you're chopping). */
  face(x: number, y: number) {
    const dx = x - this.x;
    const dy = y - this.y;
    this.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0;
    this.publish();
  }

  teleport(p: Point) {
    this.x = p.x;
    this.y = p.y;
    this.stop();
    this.publish();
  }

  /** Put the camera right on the avatar and start following again. */
  recenter(smooth = true) {
    this.follow = true;
    const cam = camera.get();
    camera.set({ zoom: cam.zoom, pan: panToward(this.x, this.y, cam.zoom), smooth });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "shift") this.running = true;
    if (KEYMAP[k]) {
      this.keys.add(k);
      e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === "shift") this.running = false;
    this.keys.delete(k);
  };

  private onBlur = () => {
    this.keys.clear();
    this.running = false;
  };

  private publish() {
    playerState.set({ x: this.x, y: this.y, dir: this.dir, frame: this.frame, moving: this.moving });
  }

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    const g = this.grid();
    if (!g) return;

    let vx = 0;
    let vy = 0;
    if (this.enabled) {
      for (const k of this.keys) {
        vx += KEYMAP[k][0];
        vy += KEYMAP[k][1];
      }
    }
    let speed = this.running ? RUN_SPEED : WALK_SPEED;
    let moved = false;
    const startX = this.x;
    const startY = this.y;

    if (vx || vy) {
      this.stop();
      const len = Math.hypot(vx, vy);
      vx /= len;
      vy /= len;
      this.follow = true;
      const step = speed * dt;
      // Standing somewhere odd (a new object dropped on you)? Let yourself out.
      const free = !g.canStand(this.x, this.y);
      const nx = this.x + vx * step;
      const ny = this.y + vy * step;
      if (free || g.canStand(nx, this.y)) this.x = nx;
      if (free || g.canStand(this.x, ny)) this.y = ny;
    } else if (this.path && this.enabled) {
      if (this.autoRun) speed = RUN_SPEED;
      let budget = speed * dt;
      while (this.path && budget > 0) {
        const wp = this.path[0];
        const dx = wp.x - this.x;
        const dy = wp.y - this.y;
        const d = Math.hypot(dx, dy);
        vx = dx;
        vy = dy;
        if (d <= budget) {
          this.x = wp.x;
          this.y = wp.y;
          budget -= d;
          this.path.shift();
          if (!this.path.length) {
            const cb = this.arrive;
            this.path = null;
            this.arrive = null;
            cb?.();
          }
        } else {
          this.x += (dx / d) * budget;
          this.y += (dy / d) * budget;
          budget = 0;
        }
      }
    }

    const dist = Math.hypot(this.x - startX, this.y - startY);
    if (dist > 0.01) {
      moved = true;
      if (Math.abs(vx) > Math.abs(vy)) this.dir = vx < 0 ? 2 : 3;
      else if (vy) this.dir = vy < 0 ? 1 : 0;
      this.animT += dt;
      this.frame = 1 + (Math.floor(this.animT / 0.13) % 2);
      this.onWalk?.(dist);
    }

    if (moved) {
      this.moving = true;
      this.publish();
      if (this.follow) this.followCamera();
    } else if (this.moving) {
      this.moving = false;
      this.frame = 0;
      this.animT = 0;
      this.publish();
      this.onMoveEnd?.(this.x, this.y);
    }
  };

  /** Dead-zone follow, computed from the pixel-snapped position so nothing jitters. */
  private followCamera() {
    const cam = camera.get();
    const { w, h } = this.viewSize();
    const z = cam.zoom;
    const ax = Math.floor(this.x / PX) * PX + PX / 2;
    const ay = Math.floor(this.y / PX) * PX + PX / 2;
    const sx = w / 2 + cam.pan.x + (ax - WORLD_W / 2) * z;
    const sy = h / 2 + cam.pan.y + (ay - WORLD_H / 2) * z;
    const cx = w / 2;
    const cy = h / 2 - 12;
    const dzx = Math.max(36, w * 0.16);
    const dzy = Math.max(28, h * 0.13);
    let px = cam.pan.x;
    let py = cam.pan.y;
    if (sx < cx - dzx) px += cx - dzx - sx;
    else if (sx > cx + dzx) px -= sx - (cx + dzx);
    if (sy < cy - dzy) py += cy - dzy - sy;
    else if (sy > cy + dzy) py -= sy - (cy + dzy);
    const next = clampPan({ x: px, y: py }, z);
    if (next.x !== cam.pan.x || next.y !== cam.pan.y) camera.set({ zoom: z, pan: next, smooth: false });
  }
}

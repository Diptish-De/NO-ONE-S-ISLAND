import { hash2, hashString } from "./noise";

/* ------------------------------------------------------------------ */
/* Painter: crisp, integer-only drawing helpers                        */
/* ------------------------------------------------------------------ */

export class Painter {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly ox = 0,
    readonly oy = 0
  ) {}

  rect(x: number, y: number, w: number, h: number, c: string) {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = c;
    this.ctx.fillRect(Math.round(x) + this.ox, Math.round(y) + this.oy, w, h);
  }

  dot(x: number, y: number, c: string) {
    this.rect(x, y, 1, 1, c);
  }

  clear(x: number, y: number, w = 1, h = 1) {
    this.ctx.clearRect(x + this.ox, y + this.oy, w, h);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: string) {
    const r = Math.ceil(ry);
    for (let dy = -r; dy <= r; dy++) {
      const t = dy / (ry + 0.35);
      if (Math.abs(t) > 1) continue;
      const hw = Math.round(rx * Math.sqrt(1 - t * t) - 0.1);
      this.rect(Math.round(cx) - hw, Math.round(cy) + dy, hw * 2 + 1, 1, c);
    }
  }

  /** Paint each pixel of a region via a shader returning a colour or null. */
  shade(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (x: number, y: number) => string | null
  ) {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = fn(x, y);
        if (c) this.dot(x, y, c);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, c: string) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.dot(Math.round(x0 + (x1 - x0) * t), Math.round(y0 + (y1 - y0) * t), c);
    }
  }

  grid(x: number, y: number, rows: string[], pal: Record<string, string>) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = pal[row[i]];
        if (c) this.dot(x + i, y + j, c);
      }
    });
  }
}

/* ------------------------------------------------------------------ */
/* Palette                                                             */
/* ------------------------------------------------------------------ */

const BARK = { d: "#4a301e", m: "#6e4730", l: "#8f6140" };
const WOOD = { d: "#5a3a24", m: "#7a5034", l: "#9a6a42" };
const PLANK = { d: "#7a5034", m: "#a8754d", l: "#c48d5c", h: "#dcaa74" };
const STONE = { d: "#6d665a", m: "#8e8575", l: "#aaa18f", h: "#c8c0ae" };
const IRON = { d: "#262a33", m: "#3a404c", l: "#566070" };
const WALL = { m: "#efe0bd", d: "#dbc79e", s: "#c4ad84" };
const RED = { d: "#9c3426", m: "#cf4b36", l: "#ea7458", h: "#f7a184" };
const GOLD = { d: "#b8862c", m: "#f2c14e", l: "#ffe08a" };
const BAMBOO = { d: "#a8853f", m: "#c9a45c", l: "#e0c07a" };
const STRAW = ["#8a6526", "#b8913f", "#d9b45f", "#ecd38a", "#f7e6b0"];
const CORAL = ["#8f3424", "#b8503a", "#e8735a", "#ff9a80", "#ffc2ae"];
const GLASS_DAY = { m: "#7cc3e6", h: "#d6f2ff" };
const GLASS_NIGHT = { m: "#ffcf5c", h: "#fff4c4" };

type RoofPal = { dd: string; d: string; m: string; l: string; h: string };
const ROOFS: RoofPal[] = [
  { dd: "#1f3a63", d: "#2f5689", m: "#3e6fa8", l: "#5486c2", h: "#6f9fd8" },
  { dd: "#5e2419", d: "#8a3f2b", m: "#b5583b", l: "#cd6e4c", h: "#e08a62" },
  { dd: "#1f4a33", d: "#2e6a45", m: "#3f8a57", l: "#55a36b", h: "#73bf85" },
];

const OAK_PALS = [
  ["#1d4f33", "#2a6a3c", "#3c8a45", "#56a84e", "#7cc45e"],
  ["#294f24", "#3b7232", "#55933d", "#75b44a", "#a0d063"],
  ["#173f37", "#215a49", "#2f7856", "#469868", "#6cba7e"],
];
const PINE_PAL = ["#14392f", "#1d5240", "#2a6b4f", "#3c875e", "#58a572"];
const PALM_PAL = ["#1f5a2e", "#2f7a3a", "#46a046", "#6cc457", "#9be07a"];
const BUSH_PAL = ["#22552f", "#30743a", "#44934a", "#60b057", "#88cf6e"];
const ROCK_PAL = ["#5d574c", "#7c7466", "#9d9584", "#bcb4a2", "#d6cfbe"];

/** Territory colours. Index 0 is always you. */
export const FLAG_COLORS = [
  "#ffd23f", "#ff7b6b", "#5cc8ff", "#b48cff", "#3fd6b4", "#ff8fd0",
  "#ff9f3f", "#b6e85a", "#e85a7a", "#9fe8ff", "#ffffff",
];

export const LIGHT_COLORS = {
  window: [255, 196, 110] as RGB,
  lamp: [255, 222, 150] as RGB,
  fire: [255, 150, 70] as RGB,
  beacon: [255, 240, 180] as RGB,
  sea: [130, 255, 220] as RGB,
  gold: [255, 220, 120] as RGB,
};

export type RGB = [number, number, number];

/* ------------------------------------------------------------------ */
/* Shared shapes                                                       */
/* ------------------------------------------------------------------ */

type Blob = [number, number, number];

function pickTone(v: number, max: number) {
  return Math.max(0, Math.min(max, Math.floor(v)));
}

/** Clumpy, top-left lit foliage made from overlapping discs (back → front). */
function canopy(p: Painter, blobs: Blob[], pal: string[], seed: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let gx = 0, gy = 0, gw = 0;
  for (const [x, y, r] of blobs) {
    minX = Math.min(minX, Math.floor(x - r));
    minY = Math.min(minY, Math.floor(y - r));
    maxX = Math.max(maxX, Math.ceil(x + r));
    maxY = Math.max(maxY, Math.ceil(y + r));
    gx += x * r;
    gy += y * r;
    gw += r;
  }
  gx /= gw;
  gy /= gw;
  const gr = Math.max(maxX - minX, maxY - minY) / 2;
  const owner = (x: number, y: number) => {
    let o = -1;
    blobs.forEach(([bx, by, r], i) => {
      const dx = x + 0.5 - bx;
      const dy = y + 0.5 - by;
      if (dx * dx + dy * dy < r * r) o = i;
    });
    return o;
  };
  p.shade(minX, minY, maxX, maxY, (x, y) => {
    const o = owner(x, y);
    if (o < 0) return null;
    const [bx, by, r] = blobs[o];
    const local = -(((x + 0.5 - bx) / r) * 0.55 + ((y + 0.5 - by) / r) * 0.85);
    const glob = -(((x + 0.5 - gx) / gr) * 0.45 + ((y + 0.5 - gy) / gr) * 0.95);
    let v = 2.1 + local * 1.15 + glob * 1.05 + (hash2(x, y, seed) - 0.5) * 0.55;
    if (owner(x, y + 1) < 0) v -= 0.9;
    if (owner(x, y - 1) < 0) v += 0.35;
    const front = owner(x - 1, y - 1);
    if (front > o) v -= 0.9;
    return pal[pickTone(v, 4)];
  });
}

function roofRows(
  p: Painter,
  y0: number,
  y1: number,
  width: number,
  maxInset: number,
  roof: RoofPal
) {
  for (let y = y0; y <= y1; y++) {
    const inset = Math.round(maxInset - ((y - y0) * maxInset) / (y1 - y0));
    const x0 = inset;
    const x1 = width - 1 - inset;
    const row = y - y0;
    for (let x = x0; x <= x1; x++) {
      let c = roof.m;
      const line = row > 1 && (row - 1) % 3 === 0;
      if (row === 0) c = roof.d;
      else if (row === 1) c = roof.h;
      else if (y === y1) c = roof.dd;
      else if (line) c = roof.d;
      else if ((x + Math.floor(row / 3) * 2) % 5 === 0) c = roof.l;
      if (row > 0 && y < y1) {
        if (x <= x0 + 1) c = line ? roof.m : roof.h;
        else if (x >= x1 - 1) c = line ? roof.dd : roof.d;
      }
      p.dot(x, y, c);
    }
  }
}

function windowPane(p: Painter, x: number, y: number, night: boolean) {
  const g = night ? GLASS_NIGHT : GLASS_DAY;
  p.rect(x, y, 5, 5, WOOD.d);
  p.rect(x + 1, y + 1, 3, 3, g.m);
  p.dot(x + 1, y + 1, g.h);
  p.rect(x + 2, y + 1, 1, 3, WOOD.l);
  p.rect(x + 1, y + 2, 3, 1, WOOD.l);
}

function flowerBox(p: Painter, x: number, y: number) {
  p.rect(x, y, 5, 1, PLANK.d);
  ["#ff8fab", "#56a84e", "#ffe27a", "#56a84e", "#ff8fab"].forEach((c, i) =>
    p.dot(x + i, y - 1, c)
  );
}

function foundation(p: Painter, x: number, y: number, w: number, h = 3) {
  p.rect(x, y, w, h, STONE.m);
  p.rect(x, y, w, 1, STONE.l);
  p.rect(x, y + h - 1, w, 1, STONE.d);
  for (let i = x + 2; i < x + w - 1; i += 4) p.dot(i, y + 1, STONE.d);
}

/* ------------------------------------------------------------------ */
/* Sprite definitions                                                  */
/* ------------------------------------------------------------------ */

export interface SpriteLight {
  x: number;
  y: number;
  r: number;
  color: RGB;
  flicker?: boolean;
}

export interface SpriteDef {
  w: number;
  h: number;
  ax: number;
  ay: number;
  flat?: boolean;
  outline?: boolean;
  nightArt?: boolean;
  variants?: number;
  shadow?: number;
  lights?: SpriteLight[];
  smoke?: [number, number];
  flame?: [number, number, number];
  draw(p: Painter, v: number, night: boolean): void;
}

const OAK_SHAPES: Blob[][] = [
  [[8, 8, 5.5], [17.5, 7, 6], [13, 5, 5.5], [5.5, 14, 5.5], [20.5, 13.5, 5.5], [13, 11, 8], [9, 17, 6], [17, 17, 6]],
  [[13, 5, 6], [7, 10, 5.5], [19, 10, 5.5], [13, 12, 8.5], [7, 17, 5.5], [19, 17, 5.5], [13, 18, 6]],
  [[6, 9, 5], [12, 6, 6], [19, 8, 5.5], [21.5, 14, 4.2], [4.5, 15, 4.2], [11, 13, 7], [17, 14, 6.5], [13, 18, 5.5]],
];

export const SPRITES: Record<string, SpriteDef> = {
  oak: {
    w: 26, h: 31, ax: 13, ay: 30, variants: 3, shadow: 9,
    draw(p, v) {
      p.rect(11, 18, 4, 12, BARK.m);
      p.rect(11, 18, 1, 12, BARK.l);
      p.rect(14, 18, 1, 12, BARK.d);
      p.rect(10, 29, 6, 2, BARK.m);
      p.rect(14, 29, 2, 2, BARK.d);
      p.dot(12, 26, BARK.d);
      canopy(p, OAK_SHAPES[v % 3], OAK_PALS[v % 3], 5 + v);
      if (v % 3 === 1) {
        for (const [x, y] of [[8, 9], [16, 7], [19, 14], [11, 15], [6, 15]]) {
          p.dot(x, y, "#e2475f");
          p.dot(x, y - 1, "#ff9cae");
        }
      }
    },
  },

  pine: {
    w: 18, h: 34, ax: 9, ay: 33, variants: 2, shadow: 7,
    draw(p, v) {
      p.rect(8, 27, 3, 6, BARK.m);
      p.rect(8, 27, 1, 6, BARK.l);
      p.rect(10, 27, 1, 6, BARK.d);
      p.rect(7, 33, 5, 1, BARK.d);
      const tiers = [
        { top: 17, bot: 29, hw: 8.6 },
        { top: 11, bot: 23, hw: 7.6 },
        { top: 5, bot: 17, hw: 6.2 },
        { top: 0, bot: 10, hw: 4.4 },
      ];
      for (const t of tiers) {
        for (let y = t.top; y <= t.bot; y++) {
          const f = (y - t.top + 1) / (t.bot - t.top + 1);
          const half = 0.7 + t.hw * f;
          for (let x = 0; x < 18; x++) {
            const rel = (x + 0.5 - 9) / half;
            if (Math.abs(rel) > 1) continue;
            if (y === t.bot && (x + v) % 2 === 1) continue;
            let tv = 2.3 - rel * 1.4 - f * 0.5 + (hash2(x, y, 41 + v) - 0.5) * 0.6;
            if (y >= t.bot - 1) tv -= 0.9;
            p.dot(x, y, PINE_PAL[pickTone(tv, 4)]);
          }
        }
      }
    },
  },

  palm: {
    w: 30, h: 36, ax: 13, ay: 35, variants: 2, shadow: 7,
    draw(p, v) {
      const bend = v % 2 === 0 ? 3.5 : -2.5;
      for (let y = 35; y >= 12; y--) {
        const t = (35 - y) / 23;
        const xc = 13 + Math.round(bend * t * t);
        const ring = y % 3 === 0;
        p.dot(xc - 1, y, ring ? "#7a5530" : "#c99a5e");
        p.dot(xc, y, ring ? "#6a4628" : "#a8784a");
        p.dot(xc + 1, y, "#7d5430");
      }
      const cx = 13 + bend + 0.5;
      const cy = 11;
      const fronds: [number, number, number][] = [
        [200, 13, 6], [235, 10, 2], [292, 10, 2], [330, 13, 6], [18, 12, 8], [162, 12, 8], [95, 7, 5],
      ];
      for (const [deg, len, droop] of fronds) {
        const a = (deg * Math.PI) / 180;
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        for (let s = 0; s <= len; s += 0.5) {
          const t = s / len;
          const x = cx + Math.cos(a) * s;
          const y = cy + Math.sin(a) * s + droop * t * t;
          const width = (1 - t) * 2.3 + 0.6;
          for (let w = -width; w <= width; w += 0.5) {
            if (Math.abs(w) > width * 0.55 && Math.round(s * 2) % 3 === 0) continue;
            const tone = 2.4 - t * 1.1 + (w < 0 ? 0.9 : -0.4) + (ny < 0 ? 0.3 : 0);
            p.dot(Math.round(x + nx * w), Math.round(y + ny * w), PALM_PAL[pickTone(tone, 4)]);
          }
        }
      }
      p.rect(cx - 2, 11, 2, 2, "#6a3e20");
      p.rect(cx + 1, 12, 2, 2, "#7a4a28");
      p.dot(cx - 2, 11, "#a0683a");
    },
  },

  bush: {
    w: 15, h: 11, ax: 7, ay: 10, shadow: 6,
    draw(p) {
      canopy(
        p,
        [[5, 5, 3.6], [10, 4.6, 3.6], [7.5, 3.8, 3.4], [3.5, 7.5, 3.3], [11.5, 7.5, 3.3], [7.5, 7, 4.3]],
        BUSH_PAL,
        11
      );
      for (const [x, y] of [[4, 5], [9, 3], [11, 7], [6, 8], [8, 6]]) {
        p.dot(x, y, "#e2475f");
        if ((x + y) % 2) p.dot(x, y - 1, "#ff9cae");
      }
    },
  },

  flowers: {
    w: 13, h: 8, ax: 6, ay: 7, shadow: 0,
    draw(p) {
      const list: [number, number, string][] = [
        [2, 3, "#ff8fab"], [6, 1, "#ffe27a"], [10, 3, "#ffffff"], [4, 5, "#9ec5ff"], [8, 5, "#ff8fab"],
      ];
      for (const [x, y] of list) {
        p.rect(x, y + 1, 1, 7 - y, "#3d8a45");
        p.dot(x + 1, Math.min(7, y + 3), "#62b456");
      }
      for (const [x, y, c] of list) {
        p.dot(x, y - 1, c);
        p.dot(x - 1, y, c);
        p.dot(x + 1, y, c);
        p.dot(x, y + 1, c);
        p.dot(x, y, c === "#ffe27a" ? "#ffffff" : "#f2c14e");
      }
    },
  },

  mushroom: {
    w: 11, h: 9, ax: 5, ay: 8, shadow: 4,
    draw(p) {
      p.rect(2, 4, 3, 5, "#f3e6c8");
      p.rect(4, 4, 1, 5, "#d6c39e");
      p.rect(2, 0, 3, 1, RED.l);
      p.rect(1, 1, 5, 1, RED.m);
      p.rect(0, 2, 7, 1, RED.m);
      p.rect(0, 3, 7, 1, RED.d);
      p.dot(2, 1, RED.h);
      p.dot(1, 2, "#ffffff");
      p.dot(4, 1, "#ffffff");
      p.dot(5, 2, "#ffffff");
      p.rect(8, 6, 2, 3, "#f3e6c8");
      p.rect(8, 4, 2, 1, RED.l);
      p.rect(7, 5, 4, 1, RED.d);
      p.dot(8, 4, "#ffffff");
    },
  },

  rock: {
    w: 12, h: 9, ax: 6, ay: 8, shadow: 5,
    draw(p) {
      const rows = [[3, 7], [2, 9], [1, 10], [0, 11], [0, 11], [0, 11], [0, 11], [1, 10]];
      rows.forEach(([x0, x1], j) => {
        const y = j + 1;
        for (let x = x0; x <= x1; x++) {
          const v = 2.2 - ((x - 6) / 6) * 0.9 - ((y - 4) / 4) * 1 + (hash2(x, y, 3) - 0.5) * 0.5;
          p.dot(x, y, ROCK_PAL[pickTone(v, 4)]);
        }
      });
      p.dot(4, 1, "#6fae4f");
      p.dot(5, 1, "#88c460");
      p.dot(3, 2, "#6fae4f");
    },
  },

  pond: {
    w: 30, h: 15, ax: 15, ay: 7, flat: true,
    draw(p) {
      p.ellipse(15, 7, 14.5, 7, "#3d7a40");
      p.ellipse(15, 7, 13.5, 6.2, "#b8a477");
      p.ellipse(15, 7.5, 12.5, 5.4, "#3a7cc0");
      p.ellipse(15, 6.6, 12.5, 4.6, "#28598b");
      p.ellipse(15, 7.6, 12, 4.4, "#3a7cc0");
      p.ellipse(16, 8.6, 8, 2.4, "#4790cf");
      p.rect(7, 6, 2, 2, "#4fa344");
      p.dot(8, 6, "#ff9fb7");
      p.rect(20, 8, 2, 1, "#4fa344");
      p.rect(11, 9, 4, 1, "#d8f1fb");
    },
  },

  house: {
    w: 32, h: 36, ax: 16, ay: 35, variants: 3, nightArt: true, shadow: 15,
    lights: [
      { x: 8, y: 26, r: 18, color: LIGHT_COLORS.window },
      { x: 23, y: 26, r: 18, color: LIGHT_COLORS.window },
    ],
    smoke: [24, -1],
    draw(p, v, night) {
      p.rect(22, 1, 4, 8, STONE.m);
      p.rect(22, 1, 1, 8, STONE.h);
      p.rect(25, 1, 1, 8, STONE.d);
      p.rect(21, 0, 6, 1, STONE.d);
      roofRows(p, 7, 21, 32, 6, ROOFS[v % 3]);
      p.rect(3, 22, 26, 11, WALL.m);
      p.rect(24, 22, 5, 11, WALL.d);
      p.rect(3, 22, 26, 1, WALL.s);
      p.rect(3, 22, 1, 11, WOOD.d);
      p.rect(28, 22, 1, 11, WOOD.d);
      foundation(p, 2, 33, 28);
      p.rect(13, 25, 6, 8, WOOD.d);
      p.rect(14, 26, 4, 7, PLANK.m);
      p.rect(14, 26, 1, 7, PLANK.l);
      p.rect(16, 26, 1, 7, PLANK.d);
      p.dot(17, 29, GOLD.m);
      p.dot(13, 25, WALL.m);
      p.dot(18, 25, WALL.m);
      p.rect(12, 33, 8, 1, STONE.h);
      windowPane(p, 6, 24, night);
      windowPane(p, 21, 24, night);
      flowerBox(p, 6, 30);
      flowerBox(p, 21, 30);
    },
  },

  cabin: {
    w: 30, h: 32, ax: 15, ay: 31, nightArt: true, shadow: 14,
    lights: [
      { x: 6, y: 23, r: 17, color: LIGHT_COLORS.window },
      { x: 23, y: 23, r: 17, color: LIGHT_COLORS.window },
      { x: 20, y: 22, r: 12, color: LIGHT_COLORS.lamp, flicker: true },
    ],
    smoke: [6, -1],
    draw(p, _v, night) {
      p.rect(5, 1, 3, 8, STONE.m);
      p.rect(5, 1, 1, 8, STONE.h);
      p.rect(4, 0, 5, 1, STONE.d);
      roofRows(p, 5, 18, 30, 6, ROOFS[1]);
      for (let y = 19; y <= 28; y++) {
        const top = (y - 19) % 2 === 0;
        p.rect(2, y, 26, 1, top ? "#a8754d" : "#7a5034");
        p.dot(1, y, top ? "#d6a06a" : "#a8754d");
        p.dot(28, y, top ? "#d6a06a" : "#a8754d");
      }
      p.rect(23, 19, 5, 10, "#00000018");
      p.rect(12, 21, 6, 8, WOOD.d);
      p.rect(13, 22, 4, 7, PLANK.m);
      p.rect(13, 22, 1, 7, PLANK.l);
      p.dot(16, 25, GOLD.m);
      windowPane(p, 4, 21, night);
      windowPane(p, 21, 21, night);
      p.dot(20, 20, IRON.m);
      p.rect(19, 21, 2, 2, night ? "#ffe27a" : "#e9d9a0");
      foundation(p, 1, 29, 28);
    },
  },

  hut: {
    w: 30, h: 32, ax: 15, ay: 31, nightArt: true, shadow: 12,
    lights: [
      { x: 9, y: 18, r: 15, color: LIGHT_COLORS.window },
      { x: 15, y: 20, r: 16, color: LIGHT_COLORS.window },
    ],
    draw(p, _v, night) {
      p.rect(6, 25, 2, 7, WOOD.m);
      p.rect(7, 25, 1, 7, WOOD.d);
      p.rect(22, 25, 2, 7, WOOD.m);
      p.rect(23, 25, 1, 7, WOOD.d);
      p.rect(12, 26, 1, 6, WOOD.d);
      p.rect(18, 26, 1, 6, WOOD.d);
      for (const y of [27, 29, 31]) p.rect(13, y, 5, 1, PLANK.l);
      p.rect(3, 24, 24, 2, PLANK.m);
      p.rect(3, 24, 24, 1, PLANK.h);
      p.rect(3, 25, 24, 1, PLANK.d);
      for (let x = 6; x <= 23; x++) {
        const c = x % 3 === 0 ? BAMBOO.d : x % 3 === 1 ? BAMBOO.l : BAMBOO.m;
        p.rect(x, 14, 1, 10, x > 20 ? BAMBOO.d : c);
      }
      p.rect(13, 16, 5, 8, night ? "#6b4a2a" : "#3a2a1e");
      for (let x = 13; x <= 17; x++) p.rect(x, 16, 1, 3, x % 2 ? CORAL[2] : "#f6efdc");
      p.rect(8, 17, 3, 3, WOOD.d);
      p.dot(9, 18, night ? GLASS_NIGHT.m : "#2f2a26");
      for (let y = 1; y <= 15; y++) {
        const half = 2 + ((y - 1) * 13) / 14;
        for (let x = 0; x < 30; x++) {
          const rel = (x + 0.5 - 15) / half;
          if (Math.abs(rel) > 1) continue;
          let v = 2.3 - rel * 0.9 + (hash2(x >> 1, y >> 2, 21) - 0.5) * 1.1;
          if (y >= 14) v -= 0.8;
          p.dot(x, y, STRAW[pickTone(v, 4)]);
        }
      }
      for (let x = 0; x < 30; x += 2) p.dot(x, 16, STRAW[1]);
      p.rect(13, 0, 4, 2, STRAW[1]);
    },
  },

  treehouse: {
    w: 34, h: 44, ax: 17, ay: 43, nightArt: true, shadow: 13,
    lights: [{ x: 13, y: 18, r: 17, color: LIGHT_COLORS.window }],
    draw(p, _v, night) {
      canopy(p, [[17, 10, 10], [8, 15, 7], [26, 15, 7], [11, 6, 6], [23, 6, 6], [17, 20, 7]], OAK_PALS[0], 9);
      p.rect(14, 22, 6, 20, BARK.m);
      p.rect(14, 22, 2, 20, BARK.l);
      p.rect(19, 22, 1, 20, BARK.d);
      p.rect(12, 40, 10, 2, BARK.m);
      p.rect(11, 42, 12, 2, BARK.d);
      p.line(9, 25, 14, 30, WOOD.d);
      p.line(25, 25, 20, 30, WOOD.d);
      p.rect(7, 23, 20, 2, PLANK.m);
      p.rect(7, 23, 20, 1, PLANK.h);
      p.rect(7, 24, 20, 1, PLANK.d);
      for (let x = 9; x <= 24; x++) p.rect(x, 14, 1, 9, x === 9 ? PLANK.l : x % 3 === 0 ? PLANK.d : PLANK.m);
      roofRows(p, 7, 13, 34, 6, ROOFS[1]);
      windowPane(p, 11, 16, night);
      p.rect(19, 16, 4, 7, WOOD.d);
      p.rect(20, 17, 2, 6, WOOD.m);
      p.rect(22, 25, 1, 17, WOOD.d);
      p.rect(25, 25, 1, 17, WOOD.d);
      for (let y = 27; y < 42; y += 3) p.rect(22, y, 4, 1, WOOD.l);
    },
  },

  lighthouse: {
    w: 20, h: 56, ax: 10, ay: 55, nightArt: true, shadow: 9,
    lights: [
      { x: 10, y: 10, r: 46, color: LIGHT_COLORS.beacon },
      { x: 9, y: 31, r: 9, color: LIGHT_COLORS.window },
    ],
    draw(p, _v, night) {
      p.rect(1, 50, 18, 6, STONE.m);
      p.rect(1, 50, 18, 1, STONE.h);
      p.rect(1, 55, 18, 1, STONE.d);
      p.rect(17, 51, 2, 4, STONE.d);
      for (let x = 3; x < 17; x += 4) p.dot(x, 52, STONE.d);
      for (let y = 18; y <= 49; y++) {
        const f = (y - 18) / 31;
        const hw = 4 + f * 2.2;
        const x0 = Math.round(10 - hw);
        const x1 = Math.round(10 + hw) - 1;
        const red = Math.floor((y - 18) / 6) % 2 === 0;
        for (let x = x0; x <= x1; x++) {
          let c = red ? RED.m : "#efe9de";
          if (x <= x0 + 1) c = red ? RED.l : "#ffffff";
          else if (x >= x1 - 1) c = red ? RED.d : "#cfc6b6";
          p.dot(x, y, c);
        }
      }
      p.rect(9, 43, 2, 1, WOOD.d);
      p.rect(8, 44, 4, 6, WOOD.d);
      p.rect(9, 45, 2, 5, WOOD.m);
      p.rect(9, 30, 2, 3, night ? GLASS_NIGHT.m : "#3d4a5c");
      p.rect(3, 14, 14, 1, IRON.m);
      for (let x = 3; x <= 16; x += 2) p.rect(x, 15, 1, 2, IRON.m);
      p.rect(3, 17, 14, 1, IRON.d);
      p.rect(6, 8, 8, 6, IRON.d);
      p.rect(7, 9, 6, 4, night ? "#fff2a8" : "#f6e7a8");
      p.rect(8, 10, 3, 2, night ? "#ffffff" : "#fff8d6");
      p.rect(10, 9, 1, 4, IRON.d);
      const dome = [[8, 11], [7, 12], [6, 13], [5, 14], [5, 14]];
      dome.forEach(([x0, x1], j) => {
        for (let x = x0; x <= x1; x++) {
          let c = RED.m;
          if (x <= x0 + 1) c = RED.h;
          else if (x >= x1 - 1) c = RED.d;
          if (j === 4) c = RED.d;
          p.dot(x, 3 + j, c);
        }
      });
      p.rect(9, 1, 2, 2, IRON.m);
      p.dot(9, 0, IRON.l);
    },
  },

  bench: {
    w: 15, h: 10, ax: 7, ay: 9, shadow: 6,
    draw(p) {
      p.rect(1, 1, 13, 2, PLANK.m);
      p.rect(1, 1, 13, 1, PLANK.h);
      p.rect(2, 3, 1, 2, WOOD.d);
      p.rect(12, 3, 1, 2, WOOD.d);
      p.rect(0, 5, 15, 2, PLANK.m);
      p.rect(0, 5, 15, 1, PLANK.h);
      p.rect(0, 6, 15, 1, PLANK.d);
      p.rect(1, 7, 1, 3, WOOD.d);
      p.rect(13, 7, 1, 3, WOOD.d);
      p.rect(3, 7, 1, 2, WOOD.m);
      p.rect(11, 7, 1, 2, WOOD.m);
    },
  },

  campfire: {
    w: 13, h: 8, ax: 6, ay: 6, shadow: 0,
    lights: [{ x: 6, y: 1, r: 34, color: LIGHT_COLORS.fire, flicker: true }],
    flame: [6, 4, 1],
    draw(p) {
      p.rect(5, 4, 3, 2, "#4a4038");
      p.rect(3, 4, 7, 1, BARK.m);
      p.rect(3, 4, 7, 1, BARK.l);
      p.line(3, 6, 9, 3, BARK.m);
      p.line(3, 3, 9, 6, BARK.d);
      for (const [x, y, w] of [[2, 3, 2], [5, 2, 3], [9, 3, 2], [0, 4, 2], [11, 4, 2]]) {
        p.rect(x, y, w, 1, STONE.l);
      }
      for (const [x, w] of [[1, 2], [4, 2], [7, 2], [10, 2]]) {
        p.rect(x, 6, w, 1, STONE.m);
        p.rect(x, 7, w, 1, STONE.d);
      }
    },
  },

  lamp: {
    w: 7, h: 22, ax: 3, ay: 21, nightArt: true, shadow: 3,
    lights: [{ x: 3, y: 4, r: 34, color: LIGHT_COLORS.lamp }],
    draw(p, _v, night) {
      p.rect(1, 20, 5, 2, IRON.m);
      p.rect(1, 20, 5, 1, IRON.l);
      p.rect(2, 19, 3, 1, IRON.m);
      p.rect(3, 7, 1, 12, IRON.m);
      p.rect(1, 0, 5, 1, IRON.d);
      p.rect(0, 1, 7, 1, IRON.m);
      p.rect(1, 2, 5, 4, night ? "#ffe27a" : "#f2e6b4");
      p.rect(1, 2, 1, 4, IRON.d);
      p.rect(5, 2, 1, 4, IRON.d);
      p.rect(3, 2, 1, 4, IRON.m);
      p.dot(2, 2, night ? "#fffbe0" : "#ffffff");
      p.rect(1, 6, 5, 1, IRON.d);
    },
  },

  torch: {
    w: 5, h: 17, ax: 2, ay: 16, shadow: 2,
    lights: [{ x: 2, y: 0, r: 26, color: LIGHT_COLORS.fire, flicker: true }],
    flame: [2, 2, 0],
    draw(p) {
      p.rect(2, 5, 1, 12, BAMBOO.m);
      p.rect(1, 5, 1, 12, BAMBOO.l);
      p.dot(2, 8, BAMBOO.d);
      p.dot(2, 12, BAMBOO.d);
      p.rect(1, 3, 3, 2, WOOD.d);
      p.dot(1, 3, WOOD.l);
    },
  },

  mailbox: {
    w: 9, h: 13, ax: 4, ay: 12, shadow: 3,
    draw(p) {
      p.rect(4, 6, 1, 7, WOOD.m);
      p.rect(1, 2, 7, 4, RED.m);
      p.rect(2, 1, 5, 1, RED.l);
      p.rect(1, 2, 1, 4, RED.l);
      p.rect(7, 2, 1, 4, RED.d);
      p.rect(1, 5, 7, 1, RED.d);
      p.rect(2, 3, 3, 1, RED.d);
      p.rect(8, 0, 1, 4, IRON.m);
      p.dot(8, 0, GOLD.m);
    },
  },

  birdhouse: {
    w: 10, h: 17, ax: 5, ay: 16, shadow: 3,
    draw(p) {
      p.rect(4, 9, 2, 8, WOOD.m);
      p.rect(5, 9, 1, 8, WOOD.d);
      p.rect(2, 5, 7, 5, GOLD.m);
      p.rect(2, 5, 1, 5, GOLD.l);
      p.rect(8, 5, 1, 5, GOLD.d);
      [[4, 6], [3, 7], [2, 8], [1, 9]].forEach(([x0, x1], j) => {
        for (let x = x0; x <= x1; x++) {
          p.dot(x, 1 + j, j === 3 ? RED.d : x <= x0 ? RED.l : x >= x1 ? RED.d : RED.m);
        }
      });
      p.rect(5, 6, 1, 2, "#3a2a1e");
      p.dot(4, 8, WOOD.d);
    },
  },

  sign: {
    w: 15, h: 14, ax: 7, ay: 13, shadow: 5,
    draw(p) {
      p.rect(3, 7, 1, 7, WOOD.m);
      p.rect(11, 7, 1, 7, WOOD.m);
      p.rect(0, 1, 15, 7, PLANK.m);
      p.rect(0, 1, 15, 1, PLANK.h);
      p.rect(0, 7, 15, 1, PLANK.d);
      p.rect(0, 1, 1, 7, PLANK.l);
      p.rect(2, 3, 5, 1, WOOD.d);
      p.rect(8, 3, 4, 1, WOOD.d);
      p.rect(2, 5, 3, 1, WOOD.d);
      p.rect(6, 5, 6, 1, WOOD.d);
      p.clear(14, 1);
      p.clear(14, 7);
    },
  },

  fountain: {
    w: 24, h: 18, ax: 12, ay: 15, shadow: 0,
    draw(p) {
      p.ellipse(12, 13, 11, 4, STONE.d);
      p.ellipse(12, 12, 11, 4, STONE.m);
      p.ellipse(12, 11, 11, 4, STONE.l);
      p.ellipse(12, 11, 9, 2.8, "#3f86c8");
      p.ellipse(12, 11.5, 7, 1.6, "#4f9ad4");
      p.rect(7, 10, 3, 1, "#a8dcf2");
      p.rect(11, 4, 3, 8, STONE.m);
      p.rect(11, 4, 1, 8, STONE.h);
      p.rect(13, 4, 1, 8, STONE.d);
      p.ellipse(12, 4, 4, 1.2, STONE.l);
      p.rect(10, 3, 5, 1, "#6fbde4");
      p.rect(12, 0, 1, 3, "#bfe6f7");
      p.dot(11, 1, "#d8f1fb");
      p.dot(13, 1, "#d8f1fb");
    },
  },

  sandpath: {
    w: 13, h: 9, ax: 6, ay: 4, flat: true, outline: false,
    draw(p) {
      p.ellipse(6, 4, 6, 3.6, "#c9a066");
      p.ellipse(6, 4, 5, 2.8, "#e2bf82");
      p.dot(4, 3, "#c9a066");
      p.dot(8, 5, "#f0d9a8");
      p.dot(7, 2, "#f0d9a8");
    },
  },

  woodpath: {
    w: 13, h: 9, ax: 6, ay: 4, flat: true,
    draw(p) {
      p.rect(0, 1, 13, 7, PLANK.m);
      for (const x of [3, 6, 9]) p.rect(x, 1, 1, 7, PLANK.d);
      p.rect(0, 1, 13, 1, PLANK.h);
      p.rect(0, 7, 13, 1, PLANK.d);
      for (const x of [1, 4, 7, 10]) p.dot(x, 2, "#5a3a24");
    },
  },

  stonepath: {
    w: 13, h: 9, ax: 6, ay: 4, flat: true,
    draw(p) {
      for (const [x, y, rx, ry] of [[3, 3, 2.6, 1.8], [9, 2.5, 2.6, 1.6], [6, 6.2, 2.6, 1.6]]) {
        p.ellipse(x, y + 0.6, rx, ry, STONE.d);
        p.ellipse(x, y, rx, ry, STONE.l);
        p.rect(x - 1, y - 1, 2, 1, STONE.h);
      }
    },
  },

  monument: {
    w: 13, h: 28, ax: 6, ay: 27, shadow: 7,
    lights: [{ x: 6, y: 11, r: 10, color: LIGHT_COLORS.gold }],
    draw(p) {
      p.rect(0, 23, 13, 5, STONE.m);
      p.rect(0, 23, 13, 1, STONE.h);
      p.rect(0, 27, 13, 1, STONE.d);
      p.rect(12, 24, 1, 3, STONE.d);
      p.rect(3, 25, 7, 1, STONE.d);
      p.rect(2, 20, 9, 3, STONE.m);
      p.rect(2, 20, 9, 1, STONE.h);
      p.rect(10, 21, 1, 2, STONE.d);
      for (let y = 4; y <= 19; y++) {
        const hw = 1.6 + ((y - 4) / 15) * 0.9;
        const x0 = Math.round(6.5 - hw);
        const x1 = Math.round(6.5 + hw) - 1;
        for (let x = x0; x <= x1; x++) {
          p.dot(x, y, x === x0 ? STONE.h : x === x1 ? STONE.d : STONE.l);
        }
      }
      p.dot(6, 1, GOLD.l);
      p.rect(5, 2, 3, 1, GOLD.m);
      p.rect(5, 3, 3, 1, GOLD.d);
      p.dot(5, 2, GOLD.l);
      p.dot(6, 10, GOLD.l);
      p.dot(5, 11, GOLD.m);
      p.dot(7, 11, GOLD.d);
      p.dot(6, 12, GOLD.d);
    },
  },

  bottle: {
    w: 10, h: 7, ax: 5, ay: 6, shadow: 4,
    lights: [{ x: 4, y: 4, r: 13, color: LIGHT_COLORS.sea }],
    draw(p) {
      p.grid(0, 1, [
        "..........",
        ".GGGGGG...",
        "GgppppgGgc",
        "Ggppppgggc",
        ".dddddd...",
      ], { G: "#b5f0da", g: "#5fbf9f", d: "#2f7f6a", p: "#f6efdc", c: "#a8754d" });
    },
  },

  sculpture: {
    w: 19, h: 24, ax: 9, ay: 23, shadow: 8,
    draw(p) {
      p.rect(2, 19, 15, 5, STONE.m);
      p.rect(2, 19, 15, 1, STONE.h);
      p.rect(2, 23, 15, 1, STONE.d);
      p.shade(0, 2, 18, 18, (x, y) => {
        const dx = x + 0.5 - 8.5;
        const dy = y + 0.5 - 10.5;
        const d = Math.hypot(dx, dy);
        if (d > 8 || d < 4.6) return null;
        const a = Math.atan2(dy, dx);
        if (a > 0.25 && a < 1.45) return null;
        const v = 2.2 - (dx / 8) * 0.9 - (dy / 8) * 0.9;
        return CORAL[pickTone(v, 4)];
      });
      p.shade(10, 1, 18, 9, (x, y) => {
        const d = Math.hypot(x + 0.5 - 14, y + 0.5 - 5);
        if (d > 3.3 || d < 1.6) return null;
        return x < 14 ? GOLD.l : GOLD.m;
      });
    },
  },

  dock: {
    w: 14, h: 42, ax: 7, ay: 0, flat: true, nightArt: true,
    lights: [{ x: 10, y: 27, r: 28, color: LIGHT_COLORS.lamp }],
    draw(p, _v, night) {
      for (const py of [6, 18, 30, 39]) {
        p.rect(1, py, 2, 3, WOOD.d);
        p.rect(11, py, 2, 3, WOOD.d);
      }
      for (let y = 0; y < 40; y++) {
        const gap = y % 3 === 2;
        p.rect(2, y, 10, 1, gap ? WOOD.d : Math.floor(y / 3) % 2 ? PLANK.m : PLANK.l);
      }
      p.rect(2, 0, 1, 40, WOOD.m);
      p.rect(11, 0, 1, 40, WOOD.m);
      p.rect(3, 37, 2, 2, IRON.m);
      p.rect(10, 28, 1, 9, IRON.m);
      p.rect(9, 25, 3, 1, IRON.d);
      p.rect(9, 26, 3, 2, night ? "#ffe27a" : "#f2e6b4");
    },
  },

  bridge: {
    w: 24, h: 12, ax: 12, ay: 6, flat: true,
    draw(p) {
      for (let x = 0; x < 24; x++) {
        const arch = Math.round(1.6 * Math.sin((Math.PI * x) / 23));
        const top = 4 - arch;
        p.dot(x, top - 2, WOOD.m);
        if (x % 5 === 1) p.rect(x, top - 2, 1, 2, WOOD.d);
        p.rect(x, top, 1, 5, x % 3 === 2 ? PLANK.d : PLANK.m);
        p.dot(x, top, PLANK.h);
        p.dot(x, top + 6, WOOD.m);
        if (x % 5 === 1) p.rect(x, top + 5, 1, 3, WOOD.d);
      }
    },
  },

  bunting: {
    w: 46, h: 20, ax: 23, ay: 19, outline: false, shadow: 0,
    draw(p) {
      for (const x of [1, 44]) {
        p.rect(x, 2, 1, 18, WOOD.m);
        p.rect(x + 1, 2, 1, 18, WOOD.d);
        p.rect(x, 1, 2, 1, GOLD.m);
      }
      const ropeY = (x: number) => Math.round(3 + 5 * (1 - ((x - 22.5) / 21.5) ** 2));
      for (let x = 2; x < 44; x++) p.dot(x, ropeY(x), "#e9dcc0");
      const colors = [CORAL[2], GOLD.m, "#5fb2dc", "#62b456", "#f6efdc"];
      for (let i = 0, x = 4; x < 42; i++, x += 5) {
        const y = ropeY(x);
        const c = colors[i % colors.length];
        p.rect(x - 1, y + 1, 4, 1, c);
        p.rect(x, y + 2, 2, 1, c);
        p.dot(x, y + 3, c);
      }
    },
  },

  brand: {
    w: 20, h: 15, ax: 10, ay: 14, flat: true,
    draw(p) {
      p.ellipse(10, 12, 9.5, 2.6, "#6dc1e1");
      p.ellipse(10, 11, 8, 2.4, "#efcf8c");
      p.ellipse(10, 10.4, 6, 1.8, "#4fa344");
      for (let y = 4; y <= 10; y++) p.dot(y < 7 ? 11 : 10, y, y % 2 ? "#8f6140" : "#6e4730");
      p.grid(4, 0, [
        "...##..##...",
        ".####.#####.",
        "##..###...##",
        "#....#.....#",
      ], { "#": "#3c8a45" });
      p.dot(9, 3, "#7a4a28");
      p.dot(11, 3, "#6a3e20");
    },
  },

  stump: {
    w: 10, h: 7, ax: 5, ay: 6, shadow: 4,
    draw(p) {
      p.rect(2, 2, 6, 4, BARK.m);
      p.rect(2, 2, 1, 4, BARK.l);
      p.rect(7, 2, 1, 4, BARK.d);
      p.rect(1, 5, 1, 1, BARK.d);
      p.rect(8, 5, 1, 1, BARK.d);
      p.rect(0, 6, 2, 1, BARK.d);
      p.rect(8, 6, 2, 1, BARK.d);
      p.ellipse(5, 2, 2.6, 1, "#dcb77e");
      p.rect(4, 2, 2, 1, "#b48b56");
      p.dot(5, 1, "#efd29c");
    },
  },

  pebbles: {
    w: 12, h: 6, ax: 6, ay: 4, flat: true,
    draw(p) {
      p.ellipse(3, 3, 2, 1.2, ROCK_PAL[2]);
      p.dot(2, 2, ROCK_PAL[4]);
      p.ellipse(8, 2, 2.2, 1.3, ROCK_PAL[1]);
      p.dot(7, 1, ROCK_PAL[3]);
      p.ellipse(6, 4, 1.4, 0.8, ROCK_PAL[2]);
      p.dot(10, 4, ROCK_PAL[1]);
    },
  },

  flag: {
    w: 10, h: 19, ax: 2, ay: 18, variants: FLAG_COLORS.length, shadow: 3,
    draw(p, v) {
      const c = FLAG_COLORS[v % FLAG_COLORS.length];
      const dark = shadeHex(c, 0.72);
      const light = shadeHex(c, 1.18);
      p.rect(1, 1, 1, 17, WOOD.l);
      p.rect(2, 1, 1, 17, WOOD.d);
      p.rect(1, 0, 2, 1, GOLD.m);
      for (let x = 3; x <= 9; x++) {
        const off = x >= 6 && x <= 8 ? 1 : 0;
        const y0 = 2 + off;
        const h = x === 9 ? 4 : 5;
        p.rect(x, y0, 1, h, c);
        p.dot(x, y0, light);
        p.dot(x, y0 + h - 1, dark);
      }
      p.rect(0, 17, 4, 2, STONE.m);
      p.rect(0, 17, 4, 1, STONE.l);
    },
  },

  stake: {
    w: 11, h: 16, ax: 5, ay: 15, shadow: 3,
    draw(p) {
      p.rect(4, 5, 2, 10, PLANK.m);
      p.rect(5, 5, 1, 10, PLANK.d);
      p.dot(4, 15, PLANK.d);
      p.rect(0, 0, 11, 6, PLANK.d);
      p.rect(1, 1, 9, 4, PLANK.l);
      p.rect(1, 1, 9, 1, PLANK.h);
      p.rect(3, 3, 5, 1, WOOD.d);
      p.dot(5, 2, CORAL[2]);
      p.rect(6, 7, 3, 1, GOLD.m);
      p.rect(8, 8, 1, 3, GOLD.m);
      p.dot(7, 8, GOLD.d);
    },
  },

  buoy: {
    w: 9, h: 13, ax: 4, ay: 11, shadow: 0,
    draw(p) {
      p.rect(4, 0, 1, 6, IRON.m);
      p.rect(5, 0, 3, 2, GOLD.m);
      p.ellipse(4, 8, 3.5, 3, "#f4efe6");
      p.rect(1, 7, 7, 2, CORAL[2]);
      p.rect(1, 9, 7, 1, CORAL[1]);
      p.dot(2, 6, "#ffffff");
      p.rect(0, 11, 9, 1, "#cdeaf8");
    },
  },

  shell: {
    w: 5, h: 4, ax: 2, ay: 3, outline: false,
    draw(p) {
      p.grid(0, 0, [".ab..", "abbb.", "abcbb", ".ddd."], {
        a: CORAL[4],
        b: CORAL[3],
        c: "#fff1ea",
        d: CORAL[1],
      });
    },
  },

  icon_wood: {
    w: 13, h: 9, ax: 6, ay: 8,
    draw(p) {
      p.rect(3, 1, 9, 7, BARK.m);
      p.rect(3, 1, 9, 1, BARK.l);
      p.rect(3, 7, 9, 1, BARK.d);
      p.rect(6, 3, 4, 1, BARK.d);
      p.rect(8, 5, 3, 1, BARK.d);
      p.ellipse(3, 4, 2.5, 3.4, "#e8c48a");
      p.ellipse(3, 4, 1.4, 2, "#c99a5c");
      p.dot(3, 4, "#a67a45");
    },
  },

  icon_stone: {
    w: 11, h: 9, ax: 5, ay: 8,
    draw(p) {
      const rows = [[3, 7], [2, 8], [1, 9], [0, 10], [0, 10], [0, 10], [1, 9]];
      rows.forEach(([x0, x1], j) => {
        for (let x = x0; x <= x1; x++) {
          const v = 2.4 - ((x - 5) / 5) * 0.9 - ((j - 3) / 3) * 1.1;
          p.dot(x, j + 1, ROCK_PAL[pickTone(v, 4)]);
        }
      });
      p.dot(3, 3, "#ffffff");
    },
  },

  icon_shell: {
    w: 11, h: 9, ax: 5, ay: 8,
    draw(p) {
      for (let y = 0; y < 7; y++) {
        const hw = Math.round(5 * Math.sin(((y + 1) / 8) * Math.PI * 0.62 + 0.5));
        for (let x = 5 - hw; x <= 5 + hw; x++) {
          const rib = (x - 5 + 20) % 2 === 0;
          p.dot(x, y, y === 0 ? CORAL[4] : rib ? CORAL[3] : CORAL[2]);
        }
      }
      p.rect(3, 7, 5, 1, CORAL[1]);
      p.rect(4, 8, 3, 1, CORAL[0]);
    },
  },

  towel: {
    w: 9, h: 14, ax: 4, ay: 7, flat: true, variants: 2,
    draw(p, v) {
      const stripe = v % 2 ? "#5fb2dc" : CORAL[2];
      for (let y = 0; y < 14; y++) {
        p.rect(0, y, 9, 1, Math.floor(y / 2) % 2 ? "#f6efdc" : stripe);
      }
      for (let x = 0; x < 9; x += 2) {
        p.clear(x, 0);
        p.clear(x, 13);
      }
    },
  },
};

/* ------------------------------------------------------------------ */
/* Extra, non-catalogue art                                            */
/* ------------------------------------------------------------------ */

function drawBoat(p: Painter) {
  const hull: [number, number, string][] = [
    [1, 26, PLANK.h], [1, 26, "#f4efe6"], [2, 25, "#f4efe6"], [3, 24, "#3e6fa8"], [4, 23, "#f4efe6"], [5, 22, WOOD.m], [7, 20, WOOD.d],
  ];
  hull.forEach(([x0, x1, c], j) => {
    p.rect(x0, 26 + j, x1 - x0 + 1, 1, c);
    if (c === "#f4efe6") p.rect(x1 - 3, 26 + j, 4, 1, "#d9d0c0");
  });
  p.rect(13, 2, 1, 24, WOOD.d);
  for (let y = 3; y <= 24; y++) {
    const f = (y - 3) / 21;
    const x1 = 14 + Math.round(f * 11);
    for (let x = 14; x <= x1; x++) {
      p.dot(x, y, x < 16 ? "#ddd5c4" : (y - 3) % 6 === 5 ? "#e6dfd0" : "#f8f4ea");
    }
  }
  for (let y = 6; y <= 22; y++) {
    const f = (y - 6) / 16;
    for (let x = 12 - Math.round(f * 7); x <= 12; x++) p.dot(x, y, x === 12 ? "#d6cebd" : "#efe8da");
  }
  p.rect(13, 0, 1, 2, WOOD.d);
  p.rect(14, 0, 3, 1, CORAL[2]);
  p.rect(14, 1, 2, 1, CORAL[2]);
}

/**
 * The wanderer, 10x15. Directions: 0 facing you, 1 walking away, 2 left,
 * 3 right (a mirror of left). Frames: 0 standing, 1 and 2 the walk cycle.
 */
function drawAvatar(p: Painter, variant: number, color: string, frame: number, dir = 0) {
  if (dir === 3) {
    const tmp = document.createElement("canvas");
    tmp.width = 10;
    tmp.height = 15;
    drawAvatar(new Painter(tmp.getContext("2d")!), variant, color, frame, 2);
    p.ctx.save();
    p.ctx.translate(p.ox + 10, p.oy);
    p.ctx.scale(-1, 1);
    p.ctx.drawImage(tmp, 0, 0);
    p.ctx.restore();
    return;
  }
  const skin = "#f2c29a";
  const skinD = "#d9a27a";
  const eye = "#2a2030";
  const pants = "#3a3f5a";
  const shoe = "#2a2430";
  const shirtD = shadeHex(color, 0.72);
  const shirtL = shadeHex(color, 1.18);
  if (frame === 0) {
    p.rect(3, 12, 2, 2, pants);
    p.rect(5, 12, 2, 2, pants);
    p.rect(3, 14, 2, 1, shoe);
    p.rect(5, 14, 2, 1, shoe);
  } else {
    const a = frame === 1 ? 2 : 6;
    const b = frame === 1 ? 6 : 2;
    p.rect(a, 12, 2, 2, pants);
    p.rect(a, 14, 2, 1, shoe);
    p.rect(b, 12, 2, 1, pants);
    p.rect(b, 13, 2, 1, shoe);
  }
  if (dir === 1) {
    drawAvatarBack(p, variant, color, shirtD, shirtL, skin);
    return;
  }
  if (dir === 2) {
    drawAvatarSide(p, variant, color, shirtD, shirtL, skin, skinD, eye, frame);
    return;
  }
  p.rect(2, 8, 6, 4, color);
  p.rect(7, 8, 1, 4, shirtD);
  p.rect(2, 8, 1, 4, shirtL);
  p.rect(1, 9, 1, 3, color);
  p.rect(8, 9, 1, 3, shirtD);
  p.dot(1, 12, skin);
  p.dot(8, 12, skin);
  p.rect(2, 2, 6, 6, skin);
  p.rect(7, 2, 1, 6, skinD);
  p.dot(3, 5, eye);
  p.dot(6, 5, eye);
  switch (variant % 4) {
    case 0:
      p.rect(2, 1, 6, 3, color);
      p.rect(2, 3, 6, 1, shirtL);
      p.rect(4, 0, 2, 1, "#ffffff");
      break;
    case 1: {
      const hair = "#6b4429";
      p.rect(2, 1, 6, 2, hair);
      p.rect(1, 2, 1, 5, hair);
      p.rect(8, 2, 1, 5, hair);
      p.rect(2, 3, 3, 1, hair);
      break;
    }
    case 2: {
      const hair = "#2a2030";
      p.rect(2, 1, 6, 2, hair);
      p.dot(2, 0, hair);
      p.dot(4, 0, hair);
      p.dot(6, 0, hair);
      p.dot(7, 3, hair);
      break;
    }
    default:
      p.rect(0, 3, 10, 1, "#e3c06a");
      p.rect(2, 1, 6, 2, "#ecd38a");
      p.rect(2, 2, 6, 1, color);
  }
}

function drawAvatarBack(p: Painter, variant: number, color: string, shirtD: string, shirtL: string, skin: string) {
  p.rect(2, 8, 6, 4, shirtD);
  p.rect(3, 8, 4, 3, color);
  p.rect(1, 9, 1, 3, shirtD);
  p.rect(8, 9, 1, 3, shirtD);
  p.dot(1, 12, skin);
  p.dot(8, 12, skin);
  p.rect(2, 2, 6, 6, skin);
  switch (variant % 4) {
    case 0:
      p.rect(2, 4, 6, 3, "#4a3020");
      p.rect(2, 1, 6, 3, color);
      p.rect(2, 3, 6, 1, shirtL);
      break;
    case 1:
      p.rect(2, 1, 6, 6, "#6b4429");
      p.rect(1, 2, 1, 6, "#6b4429");
      p.rect(8, 2, 1, 6, "#6b4429");
      p.rect(3, 2, 3, 1, "#7f5434");
      break;
    case 2:
      p.rect(2, 1, 6, 5, "#2a2030");
      p.dot(2, 0, "#2a2030");
      p.dot(4, 0, "#2a2030");
      p.dot(6, 0, "#2a2030");
      break;
    default:
      p.rect(2, 4, 6, 3, "#c08a4a");
      p.rect(0, 3, 10, 1, "#e3c06a");
      p.rect(2, 1, 6, 2, "#ecd38a");
      p.rect(2, 2, 6, 1, color);
  }
}

function drawAvatarSide(
  p: Painter,
  variant: number,
  color: string,
  shirtD: string,
  shirtL: string,
  skin: string,
  skinD: string,
  eye: string,
  frame: number
) {
  p.rect(3, 8, 5, 4, color);
  p.rect(3, 8, 1, 4, shirtL);
  p.rect(7, 8, 1, 4, shirtD);
  const swing = frame === 1 ? -1 : frame === 2 ? 1 : 0;
  p.rect(5 + swing, 9, 1, 3, shirtD);
  p.dot(5 + swing, 12, skin);
  p.rect(2, 2, 6, 6, skin);
  p.rect(7, 2, 1, 6, skinD);
  p.dot(1, 5, skin);
  p.dot(3, 5, eye);
  switch (variant % 4) {
    case 0:
      p.rect(5, 4, 3, 3, "#4a3020");
      p.rect(2, 1, 6, 3, color);
      p.rect(0, 3, 3, 1, shirtL);
      p.rect(2, 3, 6, 1, shirtL);
      p.dot(5, 0, "#ffffff");
      break;
    case 1: {
      const hair = "#6b4429";
      p.rect(2, 1, 6, 2, hair);
      p.rect(5, 2, 4, 6, hair);
      p.rect(2, 3, 2, 1, hair);
      break;
    }
    case 2: {
      const hair = "#2a2030";
      p.rect(2, 1, 6, 2, hair);
      p.rect(6, 3, 2, 3, hair);
      p.dot(3, 0, hair);
      p.dot(5, 0, hair);
      p.dot(7, 0, hair);
      break;
    }
    default:
      p.rect(6, 4, 2, 3, "#c08a4a");
      p.rect(0, 3, 10, 1, "#e3c06a");
      p.rect(2, 1, 6, 2, "#ecd38a");
      p.rect(2, 2, 6, 1, color);
  }
}

function shadeHex(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `rgb(${r},${g},${b})`;
}

/* ------------------------------------------------------------------ */
/* Baking: padding, selective outline, hit mask, hover glow           */
/* ------------------------------------------------------------------ */

export const PAD = 2;

export interface Sprite {
  canvas: HTMLCanvasElement;
  glow: HTMLCanvasElement;
  mask: Uint8Array;
  w: number; // canvas size, padding included
  h: number;
  ax: number; // anchor in canvas pixels
  ay: number;
  def: SpriteDef;
}

function bake(
  w: number,
  h: number,
  ax: number,
  ay: number,
  outline: boolean,
  draw: (p: Painter) => void,
  def: SpriteDef
): Sprite {
  const cw = w + PAD * 2;
  const chh = h + PAD * 2;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = chh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  draw(new Painter(ctx, PAD, PAD));

  const img = ctx.getImageData(0, 0, cw, chh);
  const d = img.data;
  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < cw && y < chh && d[(y * cw + x) * 4 + 3] > 127;

  if (outline) {
    const out = new Uint8ClampedArray(d);
    for (let y = 0; y < chh; y++) {
      for (let x = 0; x < cw; x++) {
        if (solid(x, y)) continue;
        let src = -1;
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          if (solid(x + dx, y + dy)) {
            src = ((y + dy) * cw + x + dx) * 4;
            break;
          }
        }
        if (src < 0) continue;
        const o = (y * cw + x) * 4;
        out[o] = d[src] * 0.3 + 12;
        out[o + 1] = d[src + 1] * 0.3 + 14;
        out[o + 2] = d[src + 2] * 0.38 + 24;
        out[o + 3] = 255;
      }
    }
    img.data.set(out);
    ctx.putImageData(img, 0, 0);
  }

  const mask = new Uint8Array(cw * chh);
  for (let i = 0; i < cw * chh; i++) mask[i] = img.data[i * 4 + 3] > 127 ? 1 : 0;

  const glow = document.createElement("canvas");
  glow.width = cw;
  glow.height = chh;
  const gctx = glow.getContext("2d")!;
  gctx.fillStyle = "#fff8e0";
  for (let y = 0; y < chh; y++) {
    for (let x = 0; x < cw; x++) {
      if (mask[y * cw + x]) continue;
      const near =
        (x > 0 && mask[y * cw + x - 1]) ||
        (x < cw - 1 && mask[y * cw + x + 1]) ||
        (y > 0 && mask[(y - 1) * cw + x]) ||
        (y < chh - 1 && mask[(y + 1) * cw + x]);
      if (near) gctx.fillRect(x, y, 1, 1);
    }
  }

  return { canvas, glow, mask, w: cw, h: chh, ax: ax + PAD, ay: ay + PAD, def };
}

const FALLBACK: SpriteDef = {
  w: 12, h: 12, ax: 6, ay: 11, shadow: 5,
  draw(p) {
    p.rect(1, 2, 10, 10, PLANK.m);
    p.rect(1, 2, 10, 1, PLANK.h);
    p.rect(1, 11, 10, 1, PLANK.d);
    p.line(1, 2, 10, 11, PLANK.d);
  },
};

const cache = new Map<string, Sprite>();

export function spriteDef(type: string): SpriteDef {
  return SPRITES[type] ?? FALLBACK;
}

export function variantFor(uid: string, type: string, explicit?: number): number {
  const n = spriteDef(type).variants ?? 1;
  if (explicit !== undefined) return explicit % n;
  return hashString(uid) % n;
}

export function getSprite(type: string, variant = 0, night = false): Sprite {
  const def = spriteDef(type);
  const isNight = night && !!def.nightArt;
  const key = `${type}:${variant}:${isNight ? 1 : 0}`;
  let s = cache.get(key);
  if (!s) {
    s = bake(def.w, def.h, def.ax, def.ay, def.outline !== false, (p) => def.draw(p, variant, isNight), def);
    cache.set(key, s);
  }
  return s;
}

const AVATAR_DEF: SpriteDef = { w: 10, h: 15, ax: 5, ay: 14, shadow: 4, draw() {} };

export function getAvatarSprite(variant: number, color: string, frame = 0, dir = 0): Sprite {
  const key = `avatar:${variant}:${color}:${frame}:${dir}`;
  let s = cache.get(key);
  if (!s) {
    s = bake(10, 15, 5, 14, true, (p) => drawAvatar(p, variant, color, frame, dir), AVATAR_DEF);
    cache.set(key, s);
  }
  return s;
}

const BOAT_DEF: SpriteDef = { w: 28, h: 34, ax: 14, ay: 33, draw: drawBoat };

export function getBoatSprite(): Sprite {
  let s = cache.get("boat");
  if (!s) {
    s = bake(28, 34, 14, 33, true, drawBoat, BOAT_DEF);
    cache.set("boat", s);
  }
  return s;
}

/* Clouds ------------------------------------------------------------ */

const CLOUD_SHAPES: Blob[][] = [
  [[9, 13, 6], [17, 9, 8], [27, 10, 7.5], [35, 13, 5.5], [22, 14, 6]],
  [[8, 12, 5], [15, 8, 6.5], [23, 7, 7], [31, 10, 6], [39, 13, 4.5], [20, 13, 6]],
  [[7, 10, 5], [14, 7, 6.5], [21, 10, 5.5]],
];

export interface CloudSprite {
  canvas: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  w: number;
  h: number;
}

export function getCloud(i: number): CloudSprite {
  const key = `cloud:${i}`;
  const hit = cloudCache.get(key);
  if (hit) return hit;
  const blobs = CLOUD_SHAPES[i % CLOUD_SHAPES.length];
  let w = 0;
  let h = 0;
  for (const [x, y, r] of blobs) {
    w = Math.max(w, Math.ceil(x + r) + 2);
    h = Math.max(h, Math.ceil(y + r) + 2);
  }
  const flat = h - 4;
  const inside = (x: number, y: number) =>
    y <= flat &&
    blobs.some(([bx, by, r]) => (x + 0.5 - bx) ** 2 + (y + 0.5 - by) ** 2 < r * r);
  const make = (fill: (x: number, y: number) => string | null) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const p = new Painter(c.getContext("2d")!);
    p.shade(0, 0, w - 1, h - 1, fill);
    return c;
  };
  const canvas = make((x, y) => {
    if (inside(x, y)) {
      if (!inside(x, y - 1) || !inside(x - 1, y)) return "#ffffff";
      if (!inside(x, y + 1) || y >= flat - 1) return "#c4d9ee";
      if (!inside(x, y + 2)) return "#dce9f6";
      return "#f3f8fd";
    }
    if (inside(x, y - 1) || inside(x, y + 1) || inside(x - 1, y) || inside(x + 1, y)) {
      return "#9fc3e3";
    }
    return null;
  });
  const shadow = make((x, y) => (inside(x, y) ? "#000000" : null));
  const sprite = { canvas, shadow, w, h };
  cloudCache.set(key, sprite);
  return sprite;
}

const cloudCache = new Map<string, CloudSprite>();

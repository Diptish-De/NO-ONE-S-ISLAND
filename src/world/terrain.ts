import { bayer, fbm, hash2, valueNoise, worley } from "./noise";
import { ART_H, ART_W, CHUNK, toArtX, toArtY, toWorldX, toWorldY } from "./space";

/* ------------------------------------------------------------------ */
/* Land raised from the sea                                            */
/* ------------------------------------------------------------------ */

// Chunks a visitor has raised from the sea. They are merged into the island's
// shape field, so new land grows organically out of the old coastline.
// Read at module load so the very first terrain build already includes them.
const RAISED_KEY = "noi-raised";
const RAISE_R = 60;

function parseChunks(list: unknown): [number, number][] {
  if (!Array.isArray(list)) return [];
  return list
    .map((k) => String(k).split(",").map(Number))
    .filter((p): p is [number, number] => p.length === 2 && p.every(Number.isFinite));
}

let raised: [number, number][] = (() => {
  try {
    return parseChunks(JSON.parse(globalThis.localStorage?.getItem(RAISED_KEY) || "[]"));
  } catch {
    return [];
  }
})();
let version = 0;

/** Replace the raised chunk list and rebuild the terrain on next access. */
export function setRaisedChunks(keys: string[]) {
  raised = parseChunks(keys);
  gridCache = null;
  canvasCache = null;
  version++;
}

/** Bumped whenever the terrain changes shape. */
export function terrainVersion(): number {
  return version;
}

export function raisedChunks(): readonly [number, number][] {
  return raised;
}

function raisedField(wx: number, wy: number, f: number): number {
  for (const [cx, cy] of raised) {
    const dx = Math.abs(wx - (cx + 0.5) * CHUNK) / RAISE_R;
    const dy = Math.abs(wy - (cy + 0.5) * CHUNK) / RAISE_R;
    if (dx > 1.25 || dy > 1.25) continue;
    const d = Math.sqrt(Math.sqrt(dx ** 4 + dy ** 4));
    f = Math.max(f, (1 - d) * 0.42 + (fbm(wx / 26, wy / 26, 29, 2) - 0.5) * 0.1);
  }
  return f;
}

/* ------------------------------------------------------------------ */
/* Terrain types                                                       */
/* ------------------------------------------------------------------ */

export const T = {
  WATER: 0,
  SAND: 1,
  GRASS: 2,
  HILL: 3,
  CLIFF: 4,
  PATH: 5,
  POND: 6,
  STAIRS: 7,
  FALL: 8,
  PLAZA: 9,
  ROCK: 10,
} as const;

/* ------------------------------------------------------------------ */
/* Island layout (world units)                                         */
/* ------------------------------------------------------------------ */

type Pt = [number, number];

const ISLAND = { cx: 600, cy: 400, rx: 468, ry: 286 };

const BEACHES = [
  { x: 805, y: 668, rx: 320, ry: 128 }, // the long south-east beach
  { x: 285, y: 592, rx: 105, ry: 52 }, // a small south-west cove
];

export const HILL = { x: 872, y: 205, rx: 168, ry: 92 };
export const POND = { x: 835, y: 440, rx: 72, ry: 40 };
export const PLAZA = { x: 585, y: 410, r: 44 };
export const CLEARING = { x: 410, y: 352, r: 22 };
export const FOREST = { x: 300, y: 300, rx: 215, ry: 180 };

export const PATHS: { w: number; pts: Pt[] }[] = [
  // plaza → beach stairs → dock
  { w: 13, pts: [[585, 410], [592, 462], [598, 515], [603, 565], [607, 610]] },
  // plaza → north → hill stairs
  { w: 12, pts: [[585, 410], [604, 350], [660, 318], [735, 306], [790, 302], [808, 284]] },
  // hill top → lighthouse
  { w: 11, pts: [[808, 284], [850, 258], [895, 230], [928, 212]] },
  // plaza → campfire clearing
  { w: 11, pts: [[585, 410], [520, 392], [462, 372], [415, 354]] },
  // plaza → east, over the stream
  { w: 11, pts: [[585, 410], [650, 444], [730, 478], [800, 500], [880, 504], [955, 488]] },
];

export const STREAM: Pt[] = [
  [835, 468], [839, 500], [845, 535], [852, 575], [861, 625], [870, 680], [878, 740],
];

const ISLETS: { x: number; y: number; r: number; rock: boolean }[] = [
  { x: 40, y: 236, r: 40, rock: false },
  { x: 1172, y: 296, r: 30, rock: false },
  { x: 1138, y: 690, r: 20, rock: true },
  { x: 118, y: 700, r: 27, rock: false },
  { x: 400, y: 792, r: 13, rock: true },
  { x: 990, y: 792, r: 15, rock: true },
  { x: 250, y: 40, r: 18, rock: true },
  { x: 925, y: 22, r: 25, rock: false },
  { x: -70, y: 520, r: 17, rock: true },
  { x: 1300, y: 520, r: 23, rock: false },
  { x: 1240, y: 120, r: 12, rock: true },
  { x: -40, y: 60, r: 14, rock: true },
];

const MAIN_CLIFF = 14;
const HILL_CLIFF = 10;
const ISLET_CLIFF = 7;

/* ------------------------------------------------------------------ */
/* Shape fields                                                        */
/* ------------------------------------------------------------------ */

function islandField(wx: number, wy: number): number {
  const dx = (wx - ISLAND.cx) / ISLAND.rx;
  const dy = (wy - ISLAND.cy) / ISLAND.ry;
  const r = Math.hypot(dx, dy);
  const t = Math.atan2(dy, dx);
  let edge =
    1 +
    0.045 * Math.sin(3 * t + 0.6) +
    0.035 * Math.sin(5 * t + 2.2) +
    0.02 * Math.sin(9 * t + 4.1);
  edge += (fbm(wx / 95, wy / 95, 11, 3) - 0.5) * 0.24;
  let f = edge - r;
  for (const lobe of LOBES) {
    const d = Math.hypot(wx - lobe.x, (wy - lobe.y) * 1.2) / lobe.r;
    f = Math.max(f, (1 - d) * 0.34 + (fbm(wx / 40, wy / 40, 13, 2) - 0.5) * 0.08);
  }
  for (const bay of BAYS) {
    const d = Math.hypot(wx - bay.x, (wy - bay.y) * 1.15) / bay.r;
    f = Math.min(f, (d - 1) * 0.3 + (fbm(wx / 30, wy / 30, 17, 2) - 0.5) * 0.06);
  }
  return raised.length ? raisedField(wx, wy, f) : f;
}

const LOBES = [
  { x: 165, y: 468, r: 88 },
  { x: 990, y: 228, r: 72 },
  { x: 690, y: 128, r: 64 },
  { x: 1015, y: 470, r: 58 },
];

const BAYS = [
  { x: 200, y: 178, r: 62 },
  { x: 1088, y: 372, r: 44 },
  { x: 432, y: 716, r: 52 },
  { x: 470, y: 96, r: 40 },
];

/** Quantise a tone value: flat areas, dithered only near the boundary. */
function tone(v: number, b: number, max: number, band = 0.3): number {
  const base = Math.floor(v);
  const f = v - base;
  const idx = f > 1 - band && b < (f - (1 - band)) / band ? base + 1 : base;
  return Math.max(0, Math.min(max, idx));
}

function inBeach(wx: number, wy: number): boolean {
  const n = (fbm(wx / 70, wy / 70, 31, 2) - 0.5) * 0.45;
  for (const b of BEACHES) {
    const dx = (wx - b.x) / b.rx;
    const dy = (wy - b.y) / b.ry;
    if (dx * dx + dy * dy + n < 1) return true;
  }
  return false;
}

function blob(
  wx: number,
  wy: number,
  b: { x: number; y: number; rx: number; ry: number },
  seed: number,
  wobble: number
): boolean {
  const dx = (wx - b.x) / b.rx;
  const dy = (wy - b.y) / b.ry;
  return dx * dx + dy * dy + (fbm(wx / 45, wy / 45, seed, 2) - 0.5) * wobble < 1;
}

/** Soft 0..1 membership of the western forest. */
export function forestAmount(wx: number, wy: number): number {
  const dx = (wx - FOREST.x) / FOREST.rx;
  const dy = (wy - FOREST.y) / FOREST.ry;
  const d = Math.sqrt(dx * dx + dy * dy) + (fbm(wx / 60, wy / 60, 51, 2) - 0.5) * 0.5;
  return Math.max(0, Math.min(1, (1.1 - d) * 2.2));
}

function segDist(px: number, py: number, a: Pt, b: Pt): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const len2 = vx * vx + vy * vy;
  let t = len2 ? ((px - a[0]) * vx + (py - a[1]) * vy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t));
}

function polyDist(px: number, py: number, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    best = Math.min(best, segDist(px, py, pts[i], pts[i + 1]));
  }
  return best;
}

/** Negative inside a path, measured in world units from its edge. */
function pathEdge(wx: number, wy: number): number {
  let best = Infinity;
  for (const p of PATHS) {
    best = Math.min(best, polyDist(wx, wy, p.pts) - p.w / 2);
  }
  return best + (valueNoise(wx / 9, wy / 9, 71) - 0.5) * 5;
}

function inStream(wx: number, wy: number): boolean {
  const w = 4.6 + (wy > 560 ? 2 : 0);
  return polyDist(wx, wy, STREAM) < w + (valueNoise(wx / 8, wy / 8, 73) - 0.5) * 2.5;
}

/* ------------------------------------------------------------------ */
/* Grid                                                                */
/* ------------------------------------------------------------------ */

export interface TerrainGrid {
  type: Uint8Array;
  level: Uint8Array;
  aux: Uint8Array; // cliff / stair depth
  aux2: Uint8Array; // cliff height, or stair edge flag
  rocky: Uint8Array; // 1 when the top surface is bare rock
  waterDist: Uint8Array; // water pixels: distance to land. Land pixels: distance to water.
}

let gridCache: TerrainGrid | null = null;

export function getTerrain(): TerrainGrid {
  if (gridCache) return gridCache;

  const N = ART_W * ART_H;
  const type = new Uint8Array(N);
  const level = new Uint8Array(N);
  const cliffH = new Uint8Array(N);
  const land = new Uint8Array(N);
  const rocky = new Uint8Array(N);
  const aux = new Uint8Array(N);
  const aux2 = new Uint8Array(N);

  // Pass 1: elevation.
  let bx0 = ISLAND.cx - ISLAND.rx * 1.3;
  let bx1 = ISLAND.cx + ISLAND.rx * 1.3;
  let by0 = ISLAND.cy - ISLAND.ry * 1.3;
  let by1 = ISLAND.cy + ISLAND.ry * 1.3;
  for (const [cx, cy] of raised) {
    bx0 = Math.min(bx0, cx * CHUNK - RAISE_R);
    bx1 = Math.max(bx1, (cx + 1) * CHUNK + RAISE_R);
    by0 = Math.min(by0, cy * CHUNK - RAISE_R);
    by1 = Math.max(by1, (cy + 1) * CHUNK + RAISE_R);
  }
  const ix0 = Math.max(0, toArtX(bx0));
  const ix1 = Math.min(ART_W - 1, toArtX(bx1));
  const iy0 = Math.max(0, toArtY(by0));
  const iy1 = Math.min(ART_H - 1, toArtY(by1));

  for (let ay = 0; ay < ART_H; ay++) {
    for (let ax = 0; ax < ART_W; ax++) {
      const i = ay * ART_W + ax;
      const wx = toWorldX(ax);
      const wy = toWorldY(ay);

      for (const isl of ISLETS) {
        const reach = isl.r * 1.5;
        if (Math.abs(wx - isl.x) > reach || Math.abs(wy - isl.y) > reach) continue;
        const d =
          Math.hypot(wx - isl.x, (wy - isl.y) * 1.15) / isl.r +
          (fbm(wx / 14, wy / 14, 91, 2) - 0.5) * 0.55;
        if (d < 1) {
          level[i] = 1;
          cliffH[i] = ISLET_CLIFF;
          land[i] = 1;
          rocky[i] = isl.rock ? 1 : 0;
        }
      }
      if (level[i]) continue;
      if (ax < ix0 || ax > ix1 || ay < iy0 || ay > iy1) continue;

      const f = islandField(wx, wy);
      if (f <= 0) continue;
      land[i] = 1;
      if (f > 0.034 && !inBeach(wx, wy)) {
        if (blob(wx, wy, HILL, 61, 0.4)) {
          level[i] = 2;
          cliffH[i] = HILL_CLIFF;
        } else {
          level[i] = 1;
          cliffH[i] = MAIN_CLIFF;
        }
      }
    }
  }

  // Pass 2: surfaces and cliff faces, top to bottom.
  for (let ay = 0; ay < ART_H; ay++) {
    for (let ax = 0; ax < ART_W; ax++) {
      const i = ay * ART_W + ax;
      const L = level[i];
      const wx = toWorldX(ax);
      const wy = toWorldY(ay);

      let k = 0;
      let top = -1;
      for (let s = 1; s <= MAIN_CLIFF && ay - s >= 0; s++) {
        const j = i - s * ART_W;
        if (level[j] > L) {
          if (s <= cliffH[j]) {
            k = s;
            top = j;
          }
          break;
        }
      }

      if (k > 0) {
        land[i] = 1;
        aux[i] = k;
        const pe = pathEdge(wx, wy);
        if (type[top] === T.POND) {
          type[i] = T.FALL;
        } else if (pe < 5 && !rocky[top]) {
          type[i] = T.STAIRS;
          aux2[i] = pe > 1.5 ? 1 : 0;
        } else {
          type[i] = T.CLIFF;
          aux2[i] = cliffH[top];
          rocky[i] = rocky[top];
        }
        continue;
      }

      if (L >= 1) {
        if (rocky[i]) {
          type[i] = T.ROCK;
        } else if (L === 1 && (blob(wx, wy, POND, 81, 0.35) || inStream(wx, wy))) {
          type[i] = T.POND;
        } else if (L === 1 && Math.hypot(wx - PLAZA.x, (wy - PLAZA.y) * 1.25) < PLAZA.r) {
          type[i] = T.PLAZA;
        } else if (
          pathEdge(wx, wy) < 0 ||
          Math.hypot(wx - CLEARING.x, wy - CLEARING.y) <
            CLEARING.r + (valueNoise(wx / 7, wy / 7, 5) - 0.5) * 8
        ) {
          type[i] = T.PATH;
        } else {
          type[i] = L === 2 ? T.HILL : T.GRASS;
        }
      } else if (land[i]) {
        type[i] = inStream(wx, wy) ? T.POND : T.SAND;
      } else {
        type[i] = T.WATER;
      }
    }
  }

  // Pass 3: chamfer distances (water→land and land→water).
  const waterDist = new Uint8Array(N);
  const INF = 60000;
  const dw = new Uint16Array(N);
  const dl = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    const isWater = type[i] === T.WATER;
    dw[i] = isWater ? INF : 0;
    dl[i] = isWater ? 0 : INF;
  }
  const relax = (d: Uint16Array) => {
    for (let y = 0; y < ART_H; y++) {
      for (let x = 0; x < ART_W; x++) {
        const i = y * ART_W + x;
        let v = d[i];
        if (x > 0) v = Math.min(v, d[i - 1] + 3);
        if (y > 0) {
          v = Math.min(v, d[i - ART_W] + 3);
          if (x > 0) v = Math.min(v, d[i - ART_W - 1] + 4);
          if (x < ART_W - 1) v = Math.min(v, d[i - ART_W + 1] + 4);
        }
        d[i] = v;
      }
    }
    for (let y = ART_H - 1; y >= 0; y--) {
      for (let x = ART_W - 1; x >= 0; x--) {
        const i = y * ART_W + x;
        let v = d[i];
        if (x < ART_W - 1) v = Math.min(v, d[i + 1] + 3);
        if (y < ART_H - 1) {
          v = Math.min(v, d[i + ART_W] + 3);
          if (x < ART_W - 1) v = Math.min(v, d[i + ART_W + 1] + 4);
          if (x > 0) v = Math.min(v, d[i + ART_W - 1] + 4);
        }
        d[i] = v;
      }
    }
  };
  relax(dw);
  relax(dl);
  for (let i = 0; i < N; i++) {
    const d = type[i] === T.WATER ? dw[i] : dl[i];
    waterDist[i] = Math.min(255, Math.round(d / 3));
  }

  gridCache = { type, level, aux, aux2, rocky, waterDist };
  return gridCache;
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

function idxOf(wx: number, wy: number): number {
  const ax = toArtX(wx);
  const ay = toArtY(wy);
  if (ax < 0 || ay < 0 || ax >= ART_W || ay >= ART_H) return -1;
  return ay * ART_W + ax;
}

export function terrainAt(wx: number, wy: number): number {
  const i = idxOf(wx, wy);
  return i < 0 ? T.WATER : getTerrain().type[i];
}

/** Art-pixel distance from a land point to the nearest open water. */
export function shoreDistance(wx: number, wy: number): number {
  const i = idxOf(wx, wy);
  return i < 0 ? 0 : getTerrain().waterDist[i];
}

/* ------------------------------------------------------------------ */
/* Painting                                                            */
/* ------------------------------------------------------------------ */

const hex = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return (255 << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255);
};
const C = (list: string[]) => list.map(hex);

export const OCEAN_DEEP = "#2d68b0";

const WATER_C = {
  foam: hex("#eaf7fc"),
  foam2: hex("#b9e3f3"),
  s1: hex("#5fb2dc"),
  s2: hex("#4c99d2"),
  s3: hex("#3f86c8"),
  s4: hex("#3577bf"),
  deep: hex(OCEAN_DEEP),
  deepDark: hex("#2960a6"),
  deepLight: hex("#3270b8"),
};
const SAND_C = C(["#d6ab6c", "#e2bc77", "#efcf8c", "#f7e1ab"]);
const WET_C = C(["#cfa572", "#dcb67f"]);
export const GRASS_C = C(["#2c6638", "#3a873e", "#4ea345", "#69bb4c", "#8bd05e"]);
const ROCK_C = C(["#3a3129", "#5a4b3b", "#7a6951", "#9b8767", "#baa785", "#d3c4a0"]);
const STAIR_C = C(["#5e5040", "#8b7a60", "#b9a786", "#e0d4b4"]);
const PATH_C = C(["#b28750", "#c79c5a", "#d8af6b", "#e7c58a", "#f0d9a8"]);
const PLAZA_C = C(["#7f7363", "#9b8f7b", "#bdb29b", "#d4cbb6"]);
const POND_C = C(["#28598b", "#3576bb", "#4790cf", "#6fbde4", "#d8f1fb"]);
const FALL_C = C(["#4b9bd6", "#8fd0ef", "#cfeefa", "#ffffff"]);
const ISLET_ROCK_C = C(["#7c7262", "#978d7a", "#b2a892", "#cbc2ad"]);
const FLOWER_C = C(["#ffffff", "#ffe27a", "#ff9fb7", "#b9d4ff"]);

let canvasCache: HTMLCanvasElement | null = null;

export function renderTerrain(): HTMLCanvasElement {
  if (canvasCache) return canvasCache;
  const g = getTerrain();
  const canvas = document.createElement("canvas");
  canvas.width = ART_W;
  canvas.height = ART_H;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(ART_W, ART_H);
  const buf = new Uint32Array(img.data.buffer);
  const { type, aux, aux2, waterDist, rocky } = g;

  const typeAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= ART_W || y >= ART_H ? T.WATER : type[y * ART_W + x];
  const isTop = (t: number) =>
    t === T.GRASS || t === T.HILL || t === T.PATH || t === T.PLAZA || t === T.POND;

  for (let ay = 0; ay < ART_H; ay++) {
    for (let ax = 0; ax < ART_W; ax++) {
      const i = ay * ART_W + ax;
      const t = type[i];
      const b = bayer(ax, ay);
      const h = hash2(ax, ay, 3);
      let col = WATER_C.deep;

      switch (t) {
        case T.WATER: {
          const d = waterDist[i];
          if (d <= 1) col = WATER_C.foam;
          else if (d === 2) col = b < 0.5 ? WATER_C.foam2 : WATER_C.s1;
          else {
            const v = d + (valueNoise(ax / 6, ay / 6, 9) - 0.5) * 2.5;
            if (v < 3.5) col = WATER_C.s1;
            else if (v < 4.5) col = b < 0.5 ? WATER_C.s1 : WATER_C.s2;
            else if (v < 6) col = WATER_C.s2;
            else if (v < 7) col = b < 0.5 ? WATER_C.s2 : WATER_C.s3;
            else if (v < 9.5) col = WATER_C.s3;
            else if (v < 10.5) col = b < 0.5 ? WATER_C.s3 : WATER_C.s4;
            else if (v < 14) col = WATER_C.s4;
            else if (v < 16) col = b < 0.5 ? WATER_C.s4 : WATER_C.deep;
            else if (d < 160) {
              const n = fbm(ax / 46, ay / 30, 5, 2);
              const fade = Math.min(1, (160 - d) / 40);
              if (n < 0.4 && b < fade * 0.9) col = WATER_C.deepDark;
              else if (n > 0.66 && b < fade * 0.6) col = WATER_C.deepLight;
            }
          }
          break;
        }
        case T.SAND: {
          const wd = waterDist[i];
          if (wd <= 1) col = WET_C[0];
          else if (wd === 2) col = b < 0.5 ? WET_C[1] : SAND_C[2];
          else {
            const n = fbm(ax / 9, ay / 7, 3, 2);
            const v = 2.1 + (n - 0.5) * 2.2;
            col = SAND_C[Math.max(1, tone(v, b, 3))];
            if (h < 0.025) col = SAND_C[0];
            else if (h > 0.997) col = hex("#f59a8a");
          }
          break;
        }
        case T.GRASS:
        case T.HILL: {
          const wx = toWorldX(ax);
          const wy = toWorldY(ay);
          const forest = t === T.GRASS ? forestAmount(wx, wy) : 0;
          const n = fbm(ax / 26, ay / 22, 41, 3);
          let v = 2.35 + (n - 0.5) * 2.2 - forest * 1.25 + (t === T.HILL ? 0.4 : 0);
          const below = typeAt(ax, ay + 1);
          const above = typeAt(ax, ay - 1);
          if (below === T.CLIFF || below === T.STAIRS || below === T.FALL) v = 1;
          else if (!isTop(above) && above !== T.CLIFF && above !== T.STAIRS) v = 4.2;
          else if (!isTop(typeAt(ax - 1, ay)) || !isTop(typeAt(ax + 1, ay))) v -= 1.1;
          col = GRASS_C[tone(v, b, 4)];
          if (forest < 0.3 && h > 0.9985) col = FLOWER_C[Math.floor(hash2(ax, ay, 9) * 4)];
          break;
        }
        case T.CLIFF: {
          const k = aux[i];
          const ch = aux2[i] || MAIN_CLIFF;
          const w = worley(ax / 4.2, ay / 3.1, 13);
          const local = (w.cy - ay / 3.1) * 1.1 + (w.cx - ax / 4.2) * 0.45;
          let v = 3.3 + local * 2.1 - (k / ch) * 1.5 + (h - 0.5) * 0.5;
          if (w.d2 - w.d1 < 0.13) v = 0.7;
          if (typeAt(ax, ay + 1) === T.WATER || k === ch) v = Math.min(v, 1);
          col = ROCK_C[tone(v, b, 5, 0.45)];
          if (!rocky[i]) {
            if (k === 1 && h < 0.6) col = GRASS_C[1];
            else if (k === 2 && h < 0.22) col = GRASS_C[0];
          }
          break;
        }
        case T.STAIRS: {
          const k = aux[i];
          const s = k % 3;
          col = aux2[i] ? STAIR_C[0] : STAIR_C[s === 1 ? 3 : s === 2 ? 2 : 1];
          break;
        }
        case T.FALL: {
          col = FALL_C[(ay + (ax % 3)) % 4];
          break;
        }
        case T.POND: {
          const up = typeAt(ax, ay - 1);
          const down = typeAt(ax, ay + 1);
          const water = (q: number) => q === T.POND || q === T.FALL || q === T.WATER;
          if (!water(up)) col = POND_C[0];
          else if (!water(down)) col = POND_C[3];
          else if (!water(typeAt(ax - 1, ay)) || !water(typeAt(ax + 1, ay))) col = POND_C[2];
          else {
            col = POND_C[1];
            const n = valueNoise(ax / 4, ay / 3, 17);
            if (n > 0.7 && b < 0.4) col = POND_C[2];
            const lily = hash2(ax >> 1, ay >> 1, 33);
            if (lily < 0.035 && water(typeAt(ax, ay - 2)) && water(typeAt(ax, ay + 2))) {
              col = GRASS_C[2];
              if (hash2(ax, ay, 34) < 0.25) col = FLOWER_C[2];
            }
          }
          break;
        }
        case T.PATH: {
          let edge = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const q = typeAt(ax + dx, ay + dy);
            if (q === T.GRASS || q === T.HILL) edge = true;
          }
          const n = valueNoise(ax / 3, ay / 3, 61);
          const v = edge ? 0.6 : 2.2 + (n - 0.5) * 2;
          col = PATH_C[Math.max(0, Math.min(4, Math.floor(v + b - 0.5)))];
          if (!edge && h < 0.03) col = PATH_C[0];
          else if (!edge && h > 0.985) col = PATH_C[4];
          break;
        }
        case T.PLAZA: {
          let edge = false;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (typeAt(ax + dx, ay + dy) !== T.PLAZA) edge = true;
          }
          if (edge) col = PLAZA_C[0];
          else {
            const row = Math.floor(ay / 2);
            const mortar = ay % 2 === 0 || (ax + (row % 2) * 2) % 4 === 0;
            col = mortar ? PLAZA_C[1] : hash2(ax >> 2, row, 8) > 0.5 ? PLAZA_C[2] : PLAZA_C[3];
          }
          break;
        }
        case T.ROCK: {
          const n = valueNoise(ax / 3, ay / 3, 19);
          const above = typeAt(ax, ay - 1);
          let v = 1.6 + (n - 0.5) * 2;
          if (above !== T.ROCK) v = 3.4;
          col = ISLET_ROCK_C[Math.max(0, Math.min(3, Math.floor(v + b - 0.5)))];
          break;
        }
      }
      buf[i] = col;
    }
  }

  // Grass tufts: tiny "v" marks in a darker tone.
  for (let ay = 2; ay < ART_H - 2; ay++) {
    for (let ax = 2; ax < ART_W - 2; ax++) {
      const i = ay * ART_W + ax;
      const t = type[i];
      if ((t !== T.GRASS && t !== T.HILL) || hash2(ax, ay, 77) > 0.007) continue;
      if (type[i - ART_W] !== t || type[i + ART_W] !== t) continue;
      const dark = GRASS_C[1];
      const light = GRASS_C[4];
      buf[i] = dark;
      buf[i - ART_W - 1] = dark;
      buf[i - ART_W + 1] = dark;
      buf[i - 2 * ART_W - 1] = light;
    }
  }

  ctx.putImageData(img, 0, 0);
  canvasCache = canvas;
  return canvas;
}

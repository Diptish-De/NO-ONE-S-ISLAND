// Where you can walk
// ------------------
// A coarse grid (2x2 art pixels per cell) built from the terrain, with the
// dock and bridge laid over the water and solid things (trunks, walls, rocks)
// cut out. Used for collision, click-to-walk pathfinding and reachability.

import { ART_H, ART_W, OX, OY, PX, toArtX, toArtY } from "../world/space";
import { T, getTerrain } from "../world/terrain";
import { createStore } from "./store";

export const CELL = 2;
const GW = ART_W / CELL;
const GH = ART_H / CELL;

const WALK_T = new Uint8Array(16);
for (const t of [T.GRASS, T.HILL, T.SAND, T.PATH, T.PLAZA, T.STAIRS]) WALK_T[t] = 1;

// Solid footprint of each type: [half width, height] in art pixels, from the anchor up.
const SOLID: Record<string, [number, number]> = {
  oak: [2, 2],
  pine: [2, 2],
  palm: [1, 2],
  rock: [5, 4],
  house: [13, 7],
  cabin: [12, 7],
  hut: [11, 6],
  treehouse: [5, 3],
  lighthouse: [8, 6],
  fountain: [10, 6],
  campfire: [3, 2],
  monument: [3, 3],
  sculpture: [6, 4],
  sign: [1, 1],
  lamp: [1, 1],
};

// Walkable surfaces over water, relative to the anchor: [x0, y0, x1, y1] in art pixels.
const SURFACE: Record<string, [number, number, number, number]> = {
  dock: [-5, 0, 4, 39],
  bridge: [-12, -3, 11, 2],
};

export interface Footprinted {
  type: string;
  x: number;
  y: number;
}

export interface Point {
  x: number;
  y: number;
}

const cellCenter = (i: number, j: number): Point => ({
  x: (i * CELL + 1 - OX) * PX,
  y: (j * CELL + 1 - OY) * PX,
});

export class WalkGrid {
  readonly cells = new Uint8Array(GW * GH);
  private reach = new Uint8Array(GW * GH);
  // A* scratch, stamped so it never needs clearing.
  private stamp = new Uint32Array(GW * GH);
  private closed = new Uint32Array(GW * GH);
  private gScore = new Float32Array(GW * GH);
  private parent = new Int32Array(GW * GH);
  private run = 0;

  build(objects: Footprinted[]) {
    const t = getTerrain().type;
    const c = this.cells;
    for (let j = 0; j < GH; j++) {
      const r0 = j * CELL * ART_W;
      const r1 = r0 + ART_W;
      for (let i = 0; i < GW; i++) {
        const x = i * CELL;
        c[j * GW + i] = WALK_T[t[r0 + x]] & WALK_T[t[r0 + x + 1]] & WALK_T[t[r1 + x]] & WALK_T[t[r1 + x + 1]];
      }
    }
    const fill = (ax0: number, ay0: number, ax1: number, ay1: number, v: number) => {
      const i0 = Math.max(0, Math.floor(ax0 / CELL));
      const i1 = Math.min(GW - 1, Math.floor(ax1 / CELL));
      const j0 = Math.max(0, Math.floor(ay0 / CELL));
      const j1 = Math.min(GH - 1, Math.floor(ay1 / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) c[j * GW + i] = v;
    };
    for (const o of objects) {
      const s = SURFACE[o.type];
      if (!s) continue;
      const ax = toArtX(o.x);
      const ay = toArtY(o.y);
      fill(ax + s[0], ay + s[1], ax + s[2], ay + s[3], 1);
    }
    for (const o of objects) {
      const s = SOLID[o.type];
      if (!s) continue;
      const ax = toArtX(o.x);
      const ay = toArtY(o.y);
      fill(ax - s[0], ay - s[1], ax + s[0], ay, 0);
    }
  }

  private cellOf(wx: number, wy: number): number {
    const i = Math.floor(toArtX(wx) / CELL);
    const j = Math.floor(toArtY(wy) / CELL);
    if (i < 0 || j < 0 || i >= GW || j >= GH) return -1;
    return j * GW + i;
  }

  walkable(wx: number, wy: number): boolean {
    const k = this.cellOf(wx, wy);
    return k >= 0 && this.cells[k] === 1;
  }

  /** Can a pair of feet stand here? Checks a little either side. */
  canStand(wx: number, wy: number): boolean {
    return this.walkable(wx - 4, wy) && this.walkable(wx + 4, wy) && this.walkable(wx, wy - 2);
  }

  /** Nearest standable point, searching outward in rings. */
  nearestWalkable(wx: number, wy: number, maxRadius = 60): Point | null {
    if (this.canStand(wx, wy)) return { x: wx, y: wy };
    for (let r = 4; r <= maxRadius; r += 4) {
      const steps = Math.max(8, Math.round((r * Math.PI * 2) / 5));
      let best: Point | null = null;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2;
        const x = wx + Math.cos(a) * r;
        const y = wy + Math.sin(a) * r;
        if (this.canStand(x, y)) {
          best = { x, y };
          break;
        }
      }
      if (best) return best;
    }
    return null;
  }

  /** Flood fill from a point; afterwards `isReached` answers reachability. */
  computeReach(from: Point) {
    this.reach.fill(0);
    const start = this.cellOf(from.x, from.y);
    if (start < 0 || !this.cells[start]) return;
    const queue = new Int32Array(GW * GH);
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    this.reach[start] = 1;
    while (head < tail) {
      const k = queue[head++];
      const i = k % GW;
      const j = (k - i) / GW;
      if (i > 0 && this.cells[k - 1] && !this.reach[k - 1]) (this.reach[k - 1] = 1), (queue[tail++] = k - 1);
      if (i < GW - 1 && this.cells[k + 1] && !this.reach[k + 1]) (this.reach[k + 1] = 1), (queue[tail++] = k + 1);
      if (j > 0 && this.cells[k - GW] && !this.reach[k - GW]) (this.reach[k - GW] = 1), (queue[tail++] = k - GW);
      if (j < GH - 1 && this.cells[k + GW] && !this.reach[k + GW]) (this.reach[k + GW] = 1), (queue[tail++] = k + GW);
    }
  }

  /** Is any part of the world-space rectangle reachable on foot? */
  reachableIn(x0: number, y0: number, x1: number, y1: number): boolean {
    const i0 = Math.max(0, Math.floor(toArtX(x0) / CELL));
    const i1 = Math.min(GW - 1, Math.floor(toArtX(x1 - 1) / CELL));
    const j0 = Math.max(0, Math.floor(toArtY(y0) / CELL));
    const j1 = Math.min(GH - 1, Math.floor(toArtY(y1 - 1) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.reach[j * GW + i]) return true;
    return false;
  }

  /** A reachable standing spot inside a rectangle, closest to a preferred point. */
  spotIn(x0: number, y0: number, x1: number, y1: number, prefer: Point): Point | null {
    let best: Point | null = null;
    let bestD = Infinity;
    for (let y = y0 + 6; y < y1 - 3; y += 6) {
      for (let x = x0 + 6; x < x1 - 3; x += 6) {
        const k = this.cellOf(x, y);
        if (k < 0 || !this.reach[k] || !this.canStand(x, y)) continue;
        const d = Math.hypot(x - prefer.x, y - prefer.y);
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private lineClear(a: Point, b: Point): boolean {
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.ceil(dist / 2);
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (!this.canStand(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
    }
    return true;
  }

  /** A* over the grid; returns smoothed world-space waypoints (excluding the start). */
  findPath(from: Point, to: Point): Point[] | null {
    const goalPt = this.nearestWalkable(to.x, to.y, 90);
    const startPt = this.nearestWalkable(from.x, from.y, 20);
    if (!goalPt || !startPt) return null;
    const s = this.cellOf(startPt.x, startPt.y);
    const g = this.cellOf(goalPt.x, goalPt.y);
    if (s < 0 || g < 0) return null;
    if (s === g) return [goalPt];

    const run = ++this.run;
    const gi = g % GW;
    const gj = (g - gi) / GW;
    const h = (k: number) => {
      const i = k % GW;
      const dx = Math.abs(i - gi);
      const dy = Math.abs((k - i) / GW - gj);
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };

    // Binary heap of [f, cell].
    const heapF: number[] = [];
    const heapK: number[] = [];
    const push = (f: number, k: number) => {
      let n = heapF.length;
      heapF.push(f);
      heapK.push(k);
      while (n > 0) {
        const p = (n - 1) >> 1;
        if (heapF[p] <= f) break;
        heapF[n] = heapF[p];
        heapK[n] = heapK[p];
        n = p;
      }
      heapF[n] = f;
      heapK[n] = k;
    };
    const pop = (): number => {
      const top = heapK[0];
      const lastF = heapF.pop()!;
      const lastK = heapK.pop()!;
      const len = heapF.length;
      if (len) {
        let n = 0;
        for (;;) {
          const l = 2 * n + 1;
          if (l >= len) break;
          const r = l + 1;
          const c = r < len && heapF[r] < heapF[l] ? r : l;
          if (heapF[c] >= lastF) break;
          heapF[n] = heapF[c];
          heapK[n] = heapK[c];
          n = c;
        }
        heapF[n] = lastF;
        heapK[n] = lastK;
      }
      return top;
    };

    this.stamp[s] = run;
    this.gScore[s] = 0;
    this.parent[s] = -1;
    push(h(s), s);
    let found = false;
    let expanded = 0;
    const cells = this.cells;

    while (heapF.length) {
      const k = pop();
      if (this.closed[k] === run) continue;
      this.closed[k] = run;
      if (k === g) {
        found = true;
        break;
      }
      if (++expanded > 90000) break;
      const i = k % GW;
      const j = (k - i) / GW;
      const base = this.gScore[k];
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
          const n = nj * GW + ni;
          if (!cells[n] || this.closed[n] === run) continue;
          if (di && dj && (!cells[j * GW + ni] || !cells[nj * GW + i])) continue;
          const cost = base + (di && dj ? 1.414 : 1);
          if (this.stamp[n] === run && cost >= this.gScore[n]) continue;
          this.stamp[n] = run;
          this.gScore[n] = cost;
          this.parent[n] = k;
          push(cost + h(n), n);
        }
      }
    }
    if (!found) return null;

    const raw: Point[] = [];
    for (let k = g; k !== -1; k = this.parent[k]) {
      const i = k % GW;
      raw.push(cellCenter(i, (k - i) / GW));
    }
    raw.reverse();
    raw[raw.length - 1] = goalPt;

    // String-pull: skip waypoints while there's a clear straight line.
    const out: Point[] = [];
    let anchor = startPt;
    let idx = 0;
    while (idx < raw.length) {
      let far = idx;
      while (far + 1 < raw.length && this.lineClear(anchor, raw[far + 1])) far++;
      out.push(raw[far]);
      anchor = raw[far];
      idx = far + 1;
    }
    return out;
  }
}

/** The island's one walk grid, rebuilt whenever objects or terrain change. */
export const walkGrid = new WalkGrid();
/** Bumped after every rebuild, for anything that caches reachability. */
export const gridVersion = createStore(0);

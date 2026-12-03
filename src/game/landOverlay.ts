// Paints territory onto the ground layer: tints follow the actual land (so
// borders stop at the coastline), owners get solid edges in their colour,
// wild chunks a faint dashed grid, and a running survey gets hazard stripes.

import { ART_W, OX, OY } from "../world/space";
import { T, getTerrain } from "../world/terrain";
import {
  CHUNK_ART,
  CX0,
  CX1,
  CY0,
  CY1,
  YOU_FLAG,
  chunkKey,
  flagColor,
  holderOf,
  type Holder,
  type Survey,
} from "./land";

export interface OverlayInput {
  land: readonly string[];
  survey: Survey | null;
  mapMode: boolean;
  claimable: ReadonlySet<string>;
  hover: string | null;
  selected: string | null;
}

type RGBA = [number, number, number, number];

const hexRgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const GOLD = hexRgb(flagColor(YOU_FLAG));
const COMMONS_RGB: [number, number, number] = [220, 240, 255];
const WHITE: [number, number, number] = [255, 252, 238];

function holderId(h: Holder): string {
  switch (h.kind) {
    case "neighbour":
      return `n:${h.owner.id}`;
    case "commons":
      return "commons";
    default:
      return h.kind;
  }
}

interface Style {
  id: string;
  fill: RGBA | null; // tint over land pixels
  seaFill: RGBA | null; // tint over water pixels too
  edge: RGBA | null; // solid edge where the holder changes
  grid: RGBA | null; // dashed edge everywhere else
  stripes: boolean;
}

export function paintLandOverlay(ctx: CanvasRenderingContext2D, s: OverlayInput) {
  const x0 = OX + CX0 * CHUNK_ART;
  const y0 = OY + CY0 * CHUNK_ART;
  const cols = CX1 - CX0 + 1;
  const rows = CY1 - CY0 + 1;
  const w = cols * CHUNK_ART;
  const h = rows * CHUNK_ART;
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  const styles: Style[] = [];
  for (let cy = CY0; cy <= CY1; cy++) {
    for (let cx = CX0; cx <= CX1; cx++) {
      const key = chunkKey(cx, cy);
      const holder = holderOf(key, s.land);
      const id = holderId(holder);
      const surveying = s.survey?.key === key;
      const claimable = s.claimable.has(key);
      const st: Style = { id, fill: null, seaFill: null, edge: null, grid: null, stripes: surveying };
      if (holder.kind === "you") {
        st.fill = [...GOLD, s.mapMode ? 82 : 22];
        st.edge = [...GOLD, 255];
      } else if (s.mapMode) {
        if (holder.kind === "neighbour") {
          const c = hexRgb(flagColor(holder.owner.flag));
          st.fill = [...c, 70];
          st.edge = [...c, 235];
        } else if (holder.kind === "commons") {
          st.fill = [...COMMONS_RGB, 54];
          st.edge = [...COMMONS_RGB, 200];
        } else if (holder.kind === "wild") {
          st.grid = [...WHITE, 120];
          if (claimable) {
            st.fill = [...GOLD, 40];
            st.grid = [...GOLD, 230];
          }
        } else if (claimable) {
          st.seaFill = [...GOLD, 34];
          st.grid = [...GOLD, 200];
        }
      }
      if (surveying) st.grid = [...GOLD, 255];
      styles.push(st);
    }
  }

  const g = getTerrain();
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const styleAt = (cx: number, cy: number): Style | null =>
    cx < CX0 || cx > CX1 || cy < CY0 || cy > CY1 ? null : styles[(cy - CY0) * cols + (cx - CX0)];

  for (let py = 0; py < h; py++) {
    const ay = y0 + py;
    const cy = CY0 + Math.floor(py / CHUNK_ART);
    const ly = py % CHUNK_ART;
    for (let px = 0; px < w; px++) {
      const ax = x0 + px;
      const cx = CX0 + Math.floor(px / CHUNK_ART);
      const lx = px % CHUNK_ART;
      const st = styles[(cy - CY0) * cols + (cx - CX0)];
      const land = g.type[ay * ART_W + ax] !== T.WATER;
      let c: RGBA | null = null;

      if (st.stripes) {
        c = ((lx + ly) >> 2) % 2 === 0 ? [...GOLD, 110] : [...GOLD, 30];
      } else if (land && st.fill) {
        c = st.fill;
      } else if (st.seaFill) {
        c = st.seaFill;
      }

      // Edges: draw on this chunk's side when the neighbour across differs.
      const onEdge = lx === 0 || ly === 0 || lx === CHUNK_ART - 1 || ly === CHUNK_ART - 1;
      if (onEdge && (land || st.seaFill || st.stripes)) {
        const differs = (o: Style | null) => !o || o.id !== st.id;
        const border =
          (lx === 0 && differs(styleAt(cx - 1, cy))) ||
          (lx === CHUNK_ART - 1 && differs(styleAt(cx + 1, cy))) ||
          (ly === 0 && differs(styleAt(cx, cy - 1))) ||
          (ly === CHUNK_ART - 1 && differs(styleAt(cx, cy + 1)));
        if (st.edge && border) c = st.edge;
        else if (st.grid && ((lx + ly) & 3) < 2) c = st.grid;
      }

      if (c) {
        const o = (py * w + px) * 4;
        d[o] = c[0];
        d[o + 1] = c[1];
        d[o + 2] = c[2];
        d[o + 3] = c[3];
      }
    }
  }

  const ring = (key: string | null, color: RGBA, width: number) => {
    if (!key) return;
    const [cx, cy] = key.split(",").map(Number);
    if (cx < CX0 || cx > CX1 || cy < CY0 || cy > CY1) return;
    const bx = (cx - CX0) * CHUNK_ART;
    const by = (cy - CY0) * CHUNK_ART;
    for (let k = 0; k < width; k++) {
      for (let i = 0; i < CHUNK_ART; i++) {
        for (const [px, py] of [
          [bx + i, by + k],
          [bx + i, by + CHUNK_ART - 1 - k],
          [bx + k, by + i],
          [bx + CHUNK_ART - 1 - k, by + i],
        ]) {
          const o = (py * w + px) * 4;
          d[o] = color[0];
          d[o + 1] = color[1];
          d[o + 2] = color[2];
          d[o + 3] = color[3];
        }
      }
    }
  };
  if (s.mapMode) {
    ring(s.hover, [...WHITE, 200], 1);
    ring(s.selected, [...WHITE, 255], 2);
  }

  ctx.putImageData(img, x0, y0);
}

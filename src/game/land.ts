// Land ownership
// --------------
// The world is cut into square chunks (CHUNK world units a side). Every land
// chunk is held by a neighbour, by everyone (the commons), by you, or by
// nobody (wild). You start with a single chunk and grow chunk by chunk, under
// a few rules: new land must touch your land, costs supplies, takes time to
// survey, one survey runs at a time, and your island level caps how much you
// can hold. From level 3 you can also raise new land from the sea.

import { ART_W, CHUNK, OX, OY, PX } from "../world/space";
import { FLAG_COLORS } from "../world/sprites";
import { T, getTerrain, terrainVersion } from "../world/terrain";

export const CHUNK_ART = CHUNK / PX;
export const CX0 = -2;
export const CX1 = 14;
export const CY0 = -2;
export const CY1 = 10;

/* ------------------------------------------------------------------ */
/* Chunk geometry                                                      */
/* ------------------------------------------------------------------ */

export const chunkKey = (cx: number, cy: number) => `${cx},${cy}`;

export function parseKey(key: string): [number, number] {
  const [a, b] = key.split(",").map(Number);
  return [a, b];
}

export function chunkAt(x: number, y: number): string {
  return chunkKey(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
}

export function chunkCenter(key: string) {
  const [cx, cy] = parseKey(key);
  return { x: (cx + 0.5) * CHUNK, y: (cy + 0.5) * CHUNK };
}

export function inGrid(key: string): boolean {
  const [cx, cy] = parseKey(key);
  return cx >= CX0 && cx <= CX1 && cy >= CY0 && cy <= CY1;
}

export function neighbours(key: string): string[] {
  const [cx, cy] = parseKey(key);
  return [
    chunkKey(cx + 1, cy),
    chunkKey(cx - 1, cy),
    chunkKey(cx, cy + 1),
    chunkKey(cx, cy - 1),
  ].filter(inGrid);
}

/** A short, map-style name: column letter + row number, e.g. "H6". */
export function plotName(key: string): string {
  const [cx, cy] = parseKey(key);
  return `${String.fromCharCode(65 + cx - CX0)}${cy - CY0 + 1}`;
}

export function allChunks(): string[] {
  const out: string[] = [];
  for (let cy = CY0; cy <= CY1; cy++) for (let cx = CX0; cx <= CX1; cx++) out.push(chunkKey(cx, cy));
  return out;
}

/* ------------------------------------------------------------------ */
/* What a chunk is made of                                             */
/* ------------------------------------------------------------------ */

export interface ChunkInfo {
  land: number; // 0..1, anything that isn't open sea
  walk: number; // 0..1, ground you can stand on
  grass: number;
  sand: number;
  hill: number;
}

let infoCache = { v: -1, map: new Map<string, ChunkInfo>() };

export function chunkInfo(key: string): ChunkInfo {
  const v = terrainVersion();
  if (infoCache.v !== v) infoCache = { v, map: new Map() };
  const hit = infoCache.map.get(key);
  if (hit) return hit;
  const [cx, cy] = parseKey(key);
  const g = getTerrain();
  const n = CHUNK_ART * CHUNK_ART;
  let land = 0;
  let walk = 0;
  let grass = 0;
  let sand = 0;
  let hill = 0;
  for (let y = 0; y < CHUNK_ART; y++) {
    const ay = OY + cy * CHUNK_ART + y;
    for (let x = 0; x < CHUNK_ART; x++) {
      const ax = OX + cx * CHUNK_ART + x;
      const t = g.type[ay * ART_W + ax];
      if (t !== T.WATER) land++;
      if (t === T.GRASS) grass++;
      else if (t === T.SAND) sand++;
      else if (t === T.HILL) hill++;
      if (t === T.GRASS || t === T.HILL || t === T.SAND || t === T.PATH || t === T.PLAZA || t === T.STAIRS) walk++;
    }
  }
  const info = { land: land / n, walk: walk / n, grass: grass / n, sand: sand / n, hill: hill / n };
  infoCache.map.set(key, info);
  return info;
}

export const isLandChunk = (key: string) => chunkInfo(key).land >= 0.4;

/* ------------------------------------------------------------------ */
/* Owners                                                              */
/* ------------------------------------------------------------------ */

export interface Owner {
  id: string;
  name: string;
  flag: number; // index into FLAG_COLORS
  avatar: number;
  shirt: string;
  since: string;
  motto: string;
  home: string; // landmark uid their flag stands beside
  land: string[];
}

export const YOU_FLAG = 0;
export const flagColor = (i: number) => FLAG_COLORS[i % FLAG_COLORS.length];

export const NEIGHBOURS: Owner[] = [
  {
    id: "mira", name: "Mira", flag: 2, avatar: 1, shirt: "#79C9D1", since: "36 days ago",
    motto: "Keeps the light turning, mostly for the boats.", home: "lighthouse",
    land: ["9,2", "10,2", "10,3"],
  },
  {
    id: "ivo", name: "Ivo", flag: 6, avatar: 2, shirt: "#F5CF72", since: "21 days ago",
    motto: "Built a monument. Still deciding what for.", home: "monument0",
    land: ["7,2"],
  },
  {
    id: "sammy", name: "Sammy", flag: 1, avatar: 0, shirt: "#83BD78", since: "2 days ago",
    motto: "Wanted a quiet place near the sea.", home: "bluehouse",
    land: ["5,3", "5,4"],
  },
  {
    id: "oli", name: "Oli", flag: 3, avatar: 3, shirt: "#F28D79", since: "11 days ago",
    motto: "The kettle is always on.", home: "rosehip",
    land: ["4,4", "4,5"],
  },
  {
    id: "june", name: "June", flag: 4, avatar: 1, shirt: "#A88BC2", since: "8 days ago",
    motto: "Lives between the village and the wild green.", home: "cabin1",
    land: ["7,4", "7,3"],
  },
  {
    id: "wren", name: "Wren", flag: 7, avatar: 2, shirt: "#79C9D1", since: "15 days ago",
    motto: "Can see three islands from the lookout. Some days, four.", home: "treehouse0",
    land: ["3,2", "3,3"],
  },
  {
    id: "noah", name: "Noah", flag: 9, avatar: 0, shirt: "#F5CF72", since: "5 days ago",
    motto: "The windows stay open to the ocean.", home: "hut1",
    land: ["3,6"],
  },
  {
    id: "fenn", name: "Fenn", flag: 5, avatar: 3, shirt: "#83BD78", since: "18 days ago",
    motto: "Built a bridge just wide enough for two.", home: "bridge",
    land: ["8,5"],
  },
  {
    id: "sol", name: "Sol", flag: 6, avatar: 1, shirt: "#F28D79", since: "3 days ago",
    motto: "Lights the beach torches every evening.", home: "bonfire0",
    land: ["8,6", "9,6"],
  },
  {
    id: "uma", name: "Uma", flag: 3, avatar: 2, shirt: "#F5CF72", since: "4 days ago",
    motto: "Still hasn't taken the party bunting down.", home: "bunting0",
    land: ["7,6"],
  },
  {
    id: "ada", name: "Ada", flag: 1, avatar: 0, shirt: "#A88BC2", since: "12 days ago",
    motto: "Watches the part of the horizon that never changes.", home: "bench0",
    land: ["1,4"],
  },
];

/** Land that belongs to everyone. Nobody can claim it or build on it. */
export const COMMONS: Record<string, string> = {
  "6,4": "The Village Square",
  "6,6": "The Landing",
  "6,7": "The Little Dock",
  "8,4": "Reedwater Pond",
};

const BASE_OWNER = new Map<string, Owner>();
for (const o of NEIGHBOURS) for (const k of o.land) BASE_OWNER.set(k, o);

export type Holder =
  | { kind: "you" }
  | { kind: "neighbour"; owner: Owner }
  | { kind: "commons"; name: string }
  | { kind: "wild" }
  | { kind: "sea" };

export function holderOf(key: string, mine: readonly string[]): Holder {
  if (mine.includes(key)) return { kind: "you" };
  const owner = BASE_OWNER.get(key);
  if (owner) return { kind: "neighbour", owner };
  if (COMMONS[key]) return { kind: "commons", name: COMMONS[key] };
  return isLandChunk(key) ? { kind: "wild" } : { kind: "sea" };
}

export function ownerById(id: string): Owner | undefined {
  return NEIGHBOURS.find((o) => o.id === id);
}

/** May you chop, mine and gather here? Only on your own land or in the wild. */
export function canGatherIn(key: string, mine: readonly string[]): boolean {
  const h = holderOf(key, mine);
  return h.kind === "you" || h.kind === "wild";
}

/* ------------------------------------------------------------------ */
/* Levels and limits                                                   */
/* ------------------------------------------------------------------ */

export const LEVEL_XP = [0, 50, 140, 280, 460, 700];
export const LAND_CAP = [2, 4, 6, 9, 12, 16];
export const SEA_LEVEL = 3;

export interface LevelInfo {
  level: number;
  floor: number;
  next: number | null;
  progress: number; // 0..1 toward the next level
  cap: number;
}

export function levelInfo(xp: number): LevelInfo {
  let level = 1;
  while (level < LEVEL_XP.length && xp >= LEVEL_XP[level]) level++;
  const floor = LEVEL_XP[level - 1];
  const next = level < LEVEL_XP.length ? LEVEL_XP[level] : null;
  return {
    level,
    floor,
    next,
    progress: next === null ? 1 : (xp - floor) / (next - floor),
    cap: LAND_CAP[level - 1],
  };
}

export interface Resources {
  wood: number;
  stone: number;
  shells: number;
}

export interface Cost extends Resources {
  ms: number;
}

/** What the next chunk costs, given how many you already hold. */
export function expansionCost(owned: number, sea: boolean): Cost {
  const n = Math.max(0, owned - 1);
  const seconds = Math.min(240, 20 + 20 * n);
  if (sea) {
    return { wood: 12 + 6 * n, stone: 9 + 5 * n, shells: 6 + 3 * n, ms: Math.round(seconds * 1.5) * 1000 };
  }
  return { wood: 6 + 5 * n, stone: 3 + 3 * n, shells: 0, ms: seconds * 1000 };
}

export const canAfford = (res: Resources, cost: Resources) =>
  res.wood >= cost.wood && res.stone >= cost.stone && res.shells >= cost.shells;

export interface Survey {
  key: string;
  sea: boolean;
  start: number;
  end: number;
}

export interface Requirement {
  label: string;
  ok: boolean;
}

export interface ClaimPlan {
  mode: "first" | "land" | "sea" | null;
  cost: Cost | null;
  reqs: Requirement[];
  affordable: boolean;
  ok: boolean;
}

export interface ClaimContext {
  land: readonly string[];
  survey: Survey | null;
  res: Resources;
  level: LevelInfo;
  here: string | null; // chunk the avatar stands in
  reachable: (key: string) => boolean;
}

export function planClaim(key: string, ctx: ClaimContext): ClaimPlan {
  const holder = holderOf(key, ctx.land);
  const none: ClaimPlan = { mode: null, cost: null, reqs: [], affordable: false, ok: false };
  if (holder.kind !== "wild" && holder.kind !== "sea") return none;

  if (ctx.land.length === 0) {
    if (holder.kind === "sea") {
      return { ...none, reqs: [{ label: "Your first chunk has to be on land", ok: false }] };
    }
    const reqs = [
      { label: "You can walk to it", ok: ctx.reachable(key) },
      { label: "You're standing in it", ok: ctx.here === key },
    ];
    return { mode: "first", cost: null, reqs, affordable: true, ok: reqs.every((r) => r.ok) };
  }

  const sea = holder.kind === "sea";
  const cost = expansionCost(ctx.land.length, sea);
  const near = ctx.here !== null && (ctx.here === key || neighbours(key).includes(ctx.here));
  const reqs: Requirement[] = [
    { label: "Touches your land", ok: neighbours(key).some((k) => ctx.land.includes(k)) },
  ];
  if (sea) reqs.push({ label: `Island level ${SEA_LEVEL} to raise land`, ok: ctx.level.level >= SEA_LEVEL });
  reqs.push(
    { label: `Room to grow (${ctx.land.length}/${ctx.level.cap} chunks)`, ok: ctx.land.length < ctx.level.cap },
    { label: "Your surveyor is free", ok: !ctx.survey },
    { label: sea ? "You're on the shore next to it" : "You're in it, or right next to it", ok: near }
  );
  const affordable = canAfford(ctx.res, cost);
  return {
    mode: sea ? "sea" : "land",
    cost,
    reqs,
    affordable,
    ok: affordable && reqs.every((r) => r.ok),
  };
}

export function formatTime(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

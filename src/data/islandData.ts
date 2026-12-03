import { NEIGHBOURS, chunkAt } from "../game/land";
import type {
  ActivityEntry,
  CatalogItem,
  CategoryMeta,
  DiscoverySpot,
  WorldObject,
  ZoneLabel,
} from "../types/island";
import { hash2 } from "../world/noise";
import type { Npc } from "../world/renderer";
import { CHUNK } from "../world/space";
import {
  FOREST,
  HILL,
  PLAZA,
  T,
  forestAmount,
  raisedChunks,
  shoreDistance,
  terrainAt,
  terrainVersion,
} from "../world/terrain";

export const BUILD_CATEGORIES: CategoryMeta[] = [
  { name: "Nature", sprite: "oak", label: "Nature" },
  { name: "Buildings", sprite: "house", label: "Homes" },
  { name: "Decorations", sprite: "lamp", label: "Decor" },
  { name: "Paths", sprite: "stonepath", label: "Paths" },
  { name: "Special", sprite: "bottle", label: "Special" },
];

export const CATALOG: CatalogItem[] = [
  { id: "oak", name: "Oak tree", category: "Nature", cost: 0, size: 48, hint: "A shady old friend" },
  { id: "pine", name: "Pine tree", category: "Nature", cost: 0, size: 36, hint: "Smells like winter" },
  { id: "palm", name: "Palm tree", category: "Nature", cost: 0, size: 40, hint: "Likes sand and sunshine" },
  { id: "bush", name: "Berry bush", category: "Nature", cost: 0, size: 34, hint: "For birds and wanderers" },
  { id: "flowers", name: "Flower patch", category: "Nature", cost: 0, size: 26, hint: "A little colour" },
  { id: "mushroom", name: "Mushrooms", category: "Nature", cost: 0, size: 24, hint: "Best near the forest" },
  { id: "rock", name: "Small rock", category: "Nature", cost: 0, size: 30, hint: "Patient and dependable" },
  { id: "pond", name: "Tiny pond", category: "Nature", cost: 0, size: 84, hint: "A quiet place" },
  { id: "house", name: "Cottage", category: "Buildings", cost: 0, size: 84, hint: "Needs a clear patch" },
  { id: "cabin", name: "Log cabin", category: "Buildings", cost: 0, size: 80, hint: "Warm light, small rooms" },
  { id: "hut", name: "Beach hut", category: "Buildings", cost: 0, size: 76, hint: "Made for sea air" },
  { id: "treehouse", name: "Treehouse", category: "Buildings", cost: 0, size: 80, hint: "A room in the leaves" },
  { id: "bench", name: "Wooden bench", category: "Decorations", cost: 0, size: 40, hint: "Sit for a while" },
  { id: "campfire", name: "Campfire", category: "Decorations", cost: 0, size: 36, hint: "Someone was here" },
  { id: "lamp", name: "Street lamp", category: "Decorations", cost: 0, size: 22, hint: "A light after sunset" },
  { id: "torch", name: "Beach torch", category: "Decorations", cost: 0, size: 18, hint: "Flickers all night" },
  { id: "mailbox", name: "Mailbox", category: "Decorations", cost: 0, size: 24, hint: "No address needed" },
  { id: "birdhouse", name: "Birdhouse", category: "Decorations", cost: 0, size: 24, hint: "Tiny residents welcome" },
  { id: "sign", name: "Signboard", category: "Decorations", cost: 0, size: 38, hint: "Point nowhere" },
  { id: "fountain", name: "Fountain", category: "Decorations", cost: 0, size: 64, hint: "Make a small wish" },
  { id: "sandpath", name: "Sand path", category: "Paths", cost: 0, size: 32, hint: "A softer way through" },
  { id: "woodpath", name: "Wood path", category: "Paths", cost: 0, size: 32, hint: "Made from old boards" },
  { id: "stonepath", name: "Stone path", category: "Paths", cost: 0, size: 32, hint: "A well-worn step" },
  { id: "monument", name: "Monument", category: "Special", cost: 0, size: 36, hint: "For something unnamed" },
  { id: "bottle", name: "Message bottle", category: "Special", cost: 0, size: 24, hint: "Leave words on the shore" },
  { id: "sculpture", name: "Community sculpture", category: "Special", cost: 0, size: 52, hint: "Made by many hands" },
];

/* ------------------------------------------------------------------ */
/* Gathering                                                           */
/* ------------------------------------------------------------------ */

export interface HarvestRule {
  res: "wood" | "stone";
  amount: number;
  hits: number;
  regrowMs: number;
  verb: string;
  leaves: string; // what stays behind until it grows back
}

export const HARVEST: Record<string, HarvestRule> = {
  oak: { res: "wood", amount: 3, hits: 3, regrowMs: 4 * 60_000, verb: "Chop", leaves: "stump" },
  pine: { res: "wood", amount: 3, hits: 3, regrowMs: 4 * 60_000, verb: "Chop", leaves: "stump" },
  palm: { res: "wood", amount: 2, hits: 2, regrowMs: 4 * 60_000, verb: "Chop", leaves: "stump" },
  rock: { res: "stone", amount: 3, hits: 3, regrowMs: 5 * 60_000, verb: "Mine", leaves: "pebbles" },
};

/* ------------------------------------------------------------------ */
/* Placement helpers                                                   */
/* ------------------------------------------------------------------ */

type Ground = "soft" | "sand" | "shore" | "dock" | "any";

const SOFT = new Set<number>([T.GRASS, T.HILL]);
const WALK = new Set<number>([T.GRASS, T.HILL, T.SAND, T.PATH, T.PLAZA]);

function groundOk(x: number, y: number, ground: Ground): boolean {
  const t = terrainAt(x, y);
  switch (ground) {
    case "soft":
      return SOFT.has(t);
    case "sand":
      return t === T.SAND && shoreDistance(x, y) >= 3;
    case "shore":
      return t === T.SAND && shoreDistance(x, y) <= 3;
    case "dock":
      return t === T.SAND && terrainAt(x, y + 9) === T.WATER && terrainAt(x, y - 9) === T.SAND;
    default:
      return WALK.has(t);
  }
}

/** Ground under an object's base must be clear: no cliff edge, water or path. */
function footprintOk(x: number, y: number, half: number, ground: Ground): boolean {
  if (!groundOk(x, y, ground)) return false;
  if (half <= 0) return true;
  const allowed = ground === "sand" || ground === "shore" ? new Set<number>([T.SAND]) : SOFT;
  for (const [dx, dy] of [[-half, 0], [half, 0], [0, -9], [-half, -9], [half, -9]]) {
    if (!allowed.has(terrainAt(x + dx, y + dy))) return false;
  }
  return true;
}

function settle(
  x: number,
  y: number,
  ground: Ground,
  half = 0,
  accept: (x: number, y: number) => boolean = () => true
): [number, number] {
  for (let r = 0; r <= 150; r += 3) {
    const steps = Math.max(1, Math.round((r * Math.PI * 2) / 6));
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      const px = Math.round(x + Math.cos(a) * r);
      const py = Math.round(y + Math.sin(a) * r);
      if (footprintOk(px, py, half, ground) && accept(px, py)) return [px, py];
    }
  }
  return [x, y];
}

interface Landmark extends Omit<WorldObject, "x" | "y"> {
  at: [number, number];
  ground: Ground;
  half?: number;
  exact?: boolean;
}

const LANDMARKS: Landmark[] = [
  {
    uid: "lighthouse", type: "lighthouse", at: [935, 205], ground: "soft", half: 15,
    name: "The Lonely Lighthouse", creator: "Mira", built: "36 days ago",
    description: "Its lamp has been turning since before anyone remembers.",
  },
  {
    uid: "bluehouse", type: "house", variant: 0, at: [512, 372], ground: "soft", half: 42,
    name: "The Little Blue House", creator: "Sammy", built: "2 days ago",
    description: "Someone wanted a quiet place near the sea.",
  },
  {
    uid: "rosehip", type: "house", variant: 1, at: [478, 470], ground: "soft", half: 42,
    name: "Rosehip Cottage", creator: "Oli", built: "11 days ago",
    description: "There is always a kettle on, even when nobody is home.",
  },
  {
    uid: "cabin1", type: "cabin", at: [684, 404], ground: "soft", half: 38,
    name: "Fern Cabin", creator: "June", built: "8 days ago",
    description: "Built between the village and the wild green.",
  },
  {
    uid: "treehouse0", type: "treehouse", at: [300, 270], ground: "soft", half: 30,
    name: "The Lookout", creator: "Wren", built: "15 days ago",
    description: "You can see three islands from the top. Some days, four.",
  },
  {
    uid: "hut1", type: "hut", at: [292, 614], ground: "sand", half: 30,
    name: "The Salt Hut", creator: "Noah", built: "5 days ago",
    description: "The windows are always open to the ocean.",
  },
  {
    uid: "dock", type: "dock", at: [606, 690], ground: "dock",
    name: "The Little Dock", creator: "Unknown", built: "A long time ago",
    description: "A boat comes and goes, but nobody has seen its captain.",
  },
  {
    uid: "bridge", type: "bridge", at: [840, 502], ground: "any", exact: true,
    name: "Reedwater Bridge", creator: "Fenn", built: "18 days ago",
    description: "Just wide enough for two strangers to pass.",
  },
  {
    uid: "pond0", type: "pond", at: [835, 440], ground: "any", exact: true, terrain: true,
    name: "Reedwater Pond", creator: "The island", built: "Always here",
    description: "Dragonflies gather here on warm afternoons. The water runs off the cliff.",
  },
  {
    uid: "fountain0", type: "fountain", at: [585, 412], ground: "any", exact: true,
    name: "The Wishing Fountain", creator: "Pip", built: "9 days ago",
    description: "Three coins at the bottom. Nobody admits to throwing them.",
  },
  {
    uid: "bench0", type: "bench", at: [150, 420], ground: "soft", half: 12,
    name: "The Looking-Out Bench", creator: "Ada", built: "12 days ago",
    description: "For watching the part of the horizon that never changes.",
  },
  {
    uid: "camp0", type: "campfire", at: [410, 354], ground: "any", exact: true,
    name: "Last Night's Fire", creator: "Little Fox", built: "Last night",
    description: "The stones are still a little warm.",
  },
  {
    uid: "monument0", type: "monument", at: [700, 222], ground: "soft", half: 12,
    name: "Monument to Nothing", creator: "Ivo", built: "21 days ago",
    description: "Nobody knows what it celebrates. Maybe that is the point.",
  },
  {
    uid: "sign0", type: "sign", at: [566, 640], ground: "sand",
    name: "Welcome to Nowhere", creator: "AMIGOS.", built: "Day one",
    description: "The arrow points in both directions.",
  },
  {
    uid: "bottle0", type: "bottle", at: [955, 600], ground: "shore",
    name: "Sea-glass Bottle", creator: "A stranger", built: "Yesterday",
    description: "A note is rolled tightly inside.",
    message: "Somewhere, someone is also looking at this ocean.",
  },
  {
    uid: "bonfire0", type: "campfire", at: [832, 640], ground: "sand",
    name: "The Bonfire Circle", creator: "Sol", built: "3 days ago",
    description: "People bring stories here after dark.",
  },
  {
    uid: "bunting0", type: "bunting", at: [745, 612], ground: "sand", half: 0,
    name: "Party Bunting", creator: "Uma", built: "4 days ago",
    description: "Left up after a party that nobody remembers planning.",
  },
  {
    uid: "towel0", type: "towel", variant: 0, at: [900, 632], ground: "sand",
    name: "A Striped Towel", creator: "Rio", built: "This morning",
    description: "Still warm from the sun.",
  },
  {
    uid: "towel1", type: "towel", variant: 1, at: [926, 640], ground: "sand",
    name: "Another Towel", creator: "Moss", built: "This morning",
    description: "Someone always brings a friend.",
  },
  {
    uid: "mailbox0", type: "mailbox", at: [552, 384], ground: "soft",
    name: "Sammy's Mailbox", creator: "Sammy", built: "2 days ago",
    description: "Empty, but hopeful.",
  },
  {
    uid: "birdhouse0", type: "birdhouse", at: [455, 300], ground: "soft",
    name: "The Wren House", creator: "Wren", built: "15 days ago",
    description: "Currently rented by two very loud sparrows.",
  },
  ...([
    [548, 446], [628, 378], [612, 528], [782, 322], [455, 395],
  ] as [number, number][]).map(([x, y], i): Landmark => ({
    uid: `lamp${i}`, type: "lamp", at: [x, y], ground: "soft",
    name: "Street Lamp", creator: i % 2 ? "June" : "Pip", built: `${4 + i} days ago`,
    description: "It turns itself on when the light goes gold.",
  })),
  ...([
    [690, 628], [780, 660], [880, 600], [990, 560],
  ] as [number, number][]).map(([x, y], i): Landmark => ({
    uid: `torch${i}`, type: "torch", at: [x, y], ground: "sand",
    name: "Beach Torch", creator: "Sol", built: "3 days ago",
    description: "Lit every evening by someone nobody has met.",
  })),
];

/* ------------------------------------------------------------------ */
/* Generated scenery                                                   */
/* ------------------------------------------------------------------ */

const BLOCKERS = new Set<number>([
  T.PATH, T.PLAZA, T.POND, T.STAIRS, T.CLIFF, T.FALL, T.WATER, T.ROCK,
]);

function clearAround(x: number, y: number, r: number): boolean {
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (BLOCKERS.has(terrainAt(x + Math.cos(a) * r, y + Math.sin(a) * r))) return false;
  }
  return !BLOCKERS.has(terrainAt(x, y));
}

const NATURE_TEXT: Record<string, Pick<WorldObject, "name" | "description">> = {
  oak: { name: "Island Greenery", description: "It grows quietly, asking for nothing." },
  pine: { name: "An Old Pine", description: "Taller every year, by exactly one pinecone." },
  palm: { name: "Wind-bent Palm", description: "It leans toward wherever the wind went." },
  bush: { name: "Berry Bush", description: "Most of the berries are already spoken for." },
  flowers: { name: "Wildflowers", description: "Nobody planted these. They came anyway." },
  mushroom: { name: "Hidden Mushroom Patch", description: "Small red caps hidden beneath the leaves." },
  rock: { name: "Mossy Stone", description: "Patient. Dependable. A little damp." },
};

type Bounds = [number, number, number, number];

/**
 * Scenery is scattered over fixed grids with per-cell hashed randomness, so a
 * tree's position and id depend only on its own cell. Raising new land adds
 * scenery there without reshuffling the rest of the island.
 */
function generateScenery(settled: WorldObject[]): WorldObject[] {
  const raised = raisedChunks();
  const inRaised = (x: number, y: number) =>
    raised.some(([cx, cy]) => x >= cx * CHUNK - 30 && x < (cx + 1) * CHUNK + 30 && y >= cy * CHUNK - 30 && y < (cy + 1) * CHUNK + 30);

  const taken = settled.map((o) => ({
    x: o.x,
    y: o.y,
    r: o.type === "lamp" || o.type === "torch" ? 10 : (CATALOG.find((c) => c.id === o.type)?.size ?? 40) * 0.6,
  }));
  const out: WorldObject[] = [];
  const free = (x: number, y: number, r: number) =>
    taken.every((t) => Math.hypot(x - t.x, (y - t.y) * 1.4) > r + t.r);

  const add = (type: string, x: number, y: number, r: number) => {
    const rx = Math.round(x);
    const ry = Math.round(y);
    const keeper = hash2(rx, ry, 7) < 0.34;
    taken.push({ x, y, r });
    out.push({
      uid: `nature-${type}-${rx}-${ry}`,
      type,
      x: rx,
      y: ry,
      ambient: true,
      creator: keeper ? "The island" : "A visitor",
      built: keeper ? "Always here" : "Some time ago",
      ...NATURE_TEXT[type],
    });
  };

  /** Visit grid cells; cells outside `bounds` are only visited on raised land. */
  const scatter = (
    seed: number,
    step: number,
    jitter: number,
    bounds: Bounds,
    fn: (x: number, y: number, r: (k: number) => number) => void
  ) => {
    let x0 = bounds[0];
    let y0 = bounds[1];
    let x1 = bounds[2];
    let y1 = bounds[3];
    if (raised.length) {
      while (x0 > -240) x0 -= step;
      while (y0 > -240) y0 -= step;
      while (x1 < 1480) x1 += step;
      while (y1 < 1100) y1 += step;
    }
    for (let gy = y0; gy <= y1; gy += step) {
      for (let gx = x0; gx <= x1; gx += step) {
        const inside = gx >= bounds[0] && gx <= bounds[2] && gy >= bounds[1] && gy <= bounds[3];
        if (!inside && !inRaised(gx, gy)) continue;
        const r = (k: number) => hash2(gx, gy, seed * 97 + k);
        fn(gx + (r(0) - 0.5) * jitter, gy + (r(1) - 0.5) * jitter, r);
      }
    }
  };

  // Dense western forest.
  scatter(1, 25, 22, [FOREST.x - FOREST.rx, FOREST.y - FOREST.ry, FOREST.x + FOREST.rx, FOREST.y + FOREST.ry], (x, y, r) => {
    const f = forestAmount(x, y);
    if (f < 0.3 || r(2) > f + 0.15) return;
    if (terrainAt(x, y) !== T.GRASS || !clearAround(x, y, 8)) return;
    if (!free(x, y, 13)) return;
    add(r(3) < 0.36 ? "pine" : "oak", x, y, 13);
  });

  // Trees dotted across the rest of the high ground.
  scatter(2, 58, 40, [120, 110, 1080, 600], (x, y, r) => {
    if (Math.hypot(x - PLAZA.x, y - PLAZA.y) < 150 || r(2) > 0.42) return;
    const t = terrainAt(x, y);
    if ((t !== T.GRASS && t !== T.HILL) || !clearAround(x, y, 10)) return;
    if (!free(x, y, 24)) return;
    add(t === T.HILL || r(3) < 0.3 ? "pine" : "oak", x, y, 24);
  });

  // Palms on the sand.
  scatter(3, 44, 30, [150, 480, 1100, 720], (x, y, r) => {
    if (r(2) > 0.5 || terrainAt(x, y) !== T.SAND || shoreDistance(x, y) < 6) return;
    if (!free(x, y, 22)) return;
    add("palm", x, y, 22);
  });

  // Undergrowth: bushes, flowers, mushrooms, rocks.
  scatter(4, 34, 30, [120, 110, 1080, 640], (x, y, r) => {
    const t = terrainAt(x, y);
    const roll = r(2);
    if (t === T.SAND) {
      if (roll < 0.07 && free(x, y, 10)) add("rock", x, y, 10);
      return;
    }
    if ((t !== T.GRASS && t !== T.HILL) || !clearAround(x, y, 6)) return;
    const f = forestAmount(x, y);
    if (f > 0.55) {
      if (roll < 0.16 && free(x, y, 8)) add("mushroom", x, y, 8);
      else if (roll > 0.94 && free(x, y, 10)) add("rock", x, y, 10);
    } else if (f > 0.15) {
      if (roll < 0.22 && free(x, y, 12)) add("bush", x, y, 12);
    } else if (shoreDistance(x, y) < 14) {
      if (roll < 0.14 && free(x, y, 10)) add("rock", x, y, 10);
    } else if (roll < 0.16 && free(x, y, 9)) {
      add("flowers", x, y, 9);
    } else if (roll > 0.95 && free(x, y, 10)) {
      add("rock", x, y, 10);
    }
  });

  // A few things on the lighthouse hill.
  scatter(5, 40, 26, [HILL.x - HILL.rx, HILL.y - HILL.ry, HILL.x + HILL.rx, HILL.y + HILL.ry], (x, y, r) => {
    if (terrainAt(x, y) !== T.HILL || !clearAround(x, y, 6) || r(2) > 0.3) return;
    if (!free(x, y, 14)) return;
    add(r(3) < 0.5 ? "bush" : "flowers", x, y, 14);
  });

  return out;
}

/* ------------------------------------------------------------------ */
/* The assembled world                                                 */
/* ------------------------------------------------------------------ */

export interface World {
  objects: WorldObject[]; // landmarks, scenery and neighbours' flags
  npcs: Npc[];
  spawn: { x: number; y: number };
  discovery: DiscoverySpot[];
}

let worldCache: { v: number; world: World } | null = null;

/** Everything that isn't yours, built from the current terrain. */
export function getWorld(): World {
  const v = terrainVersion();
  if (worldCache && worldCache.v === v) return worldCache.world;

  const landmarks: WorldObject[] = LANDMARKS.map(({ at, ground, half, exact, ...rest }) => {
    const [x, y] = exact ? at : settle(at[0], at[1], ground, half ?? 0);
    return { ...rest, x, y };
  });
  const byUid = new Map(landmarks.map((o) => [o.uid, o]));
  const clear = (x: number, y: number, r: number) =>
    landmarks.every((o) => Math.hypot(x - o.x, (y - o.y) * 1.3) > r + (o.type === "lamp" || o.type === "torch" ? 8 : 26));

  // Each neighbour's flag stands on their land, near their home; they stand beside it.
  const flags: WorldObject[] = [];
  const npcs: Npc[] = [];
  for (const owner of NEIGHBOURS) {
    const home = byUid.get(owner.home);
    if (!home) continue;
    const mine = (x: number, y: number) => owner.land.includes(chunkAt(x, y)) && clear(x, y, 10);
    const [fx, fy] = settle(home.x + 30, home.y + 14, "any", 0, mine);
    flags.push({
      uid: `flag-${owner.id}`,
      type: "flag",
      variant: owner.flag,
      x: fx,
      y: fy,
      name: `${owner.name}'s flag`,
      creator: owner.name,
      built: owner.since,
      description: owner.motto,
    });
    const [nx, ny] = settle(fx + 14, fy + 4, "any", 0, (x, y) => mine(x, y) && Math.hypot(x - fx, y - fy) > 9);
    npcs.push({ id: owner.id, x: nx, y: ny, variant: owner.avatar, color: owner.shirt });
  }

  const scenery = generateScenery([...landmarks, ...flags]);
  const objects = [...landmarks, ...flags, ...scenery];
  const dock = byUid.get("dock")!;
  const at = (uid: string) => {
    const o = byUid.get(uid)!;
    return { x: o.x, y: o.y + 14 };
  };
  const mushroom = scenery.find((o) => o.type === "mushroom") ?? { x: 320, y: 285 };

  const world: World = {
    objects,
    npcs,
    spawn: { x: dock.x, y: dock.y + 96 },
    discovery: [
      { x: mushroom.x, y: mushroom.y + 10, title: "A hidden mushroom garden", copy: "It is cooler beneath the old trees." },
      { ...at("bench0"), title: "A bench facing forever", copy: "Someone left room for you." },
      { ...at("lighthouse"), title: "The lonely lighthouse", copy: "Its light keeps watch, even in daylight." },
      { ...at("monument0"), title: "A monument to nothing", copy: "Nobody remembers why it was built." },
      { x: byUid.get("bottle0")!.x, y: byUid.get("bottle0")!.y - 8, title: "A sea-glass secret", copy: "There are words inside this bottle." },
      { x: 862, y: 470, title: "The little waterfall", copy: "The pond is always leaving, and always full." },
      { ...at("treehouse0"), title: "A room in the leaves", copy: "The ladder creaks on the fourth rung." },
    ],
  };
  worldCache = { v, world };
  return world;
}

export const ZONE_LABELS: ZoneLabel[] = [
  { text: "The Forest", x: 285, y: 150 },
  { text: "The Village", x: 585, y: 300 },
  { text: "The North Light", x: 905, y: 108 },
  { text: "Reedwater", x: 836, y: 385 },
  { text: "The Beach", x: 830, y: 700 },
];

export const DEMO_ACTIVITY: ActivityEntry[] = [
  { actor: "Pip", action: "planted a palm tree.", timeAgo: "2m" },
  { actor: "Sol", action: "left a message in a bottle.", timeAgo: "8m" },
  { actor: "Mira", action: "surveyed a new chunk on the hill.", timeAgo: "14m" },
  { actor: "Uma", action: "built a tiny house by the beach.", timeAgo: "22m" },
  { actor: "Wren", action: "gathered wood in the forest.", timeAgo: "31m" },
];

/* ------------------------------------------------------------------ */
/* Goals                                                               */
/* ------------------------------------------------------------------ */

export interface Goal {
  id: "walk" | "claim" | "build" | "gather" | "expand" | "bottle";
  title: string;
  hint: string;
}

export const GOALS: Goal[] = [
  { id: "walk", title: "Stretch your legs", hint: "Walk with WASD or the arrow keys, or click the ground." },
  { id: "claim", title: "Plant your flag", hint: "Open Land (L), walk into a wild chunk and claim it. The first one is free." },
  { id: "build", title: "Make it yours", hint: "Pick something from the build bar and place it on your land." },
  { id: "gather", title: "Gather supplies", hint: "Walk up to a wild tree or rock and press E, or click it." },
  { id: "expand", title: "Grow your land", hint: "Survey a chunk that touches yours. It costs wood and stone, and takes a moment." },
  { id: "bottle", title: "Leave a trace", hint: "Put a message in a bottle on the shore for someone who hasn't arrived yet." },
];

/* ------------------------------------------------------------------ */
/* Visitors                                                            */
/* ------------------------------------------------------------------ */

export const AVATAR_COLORS = ["#F28D79", "#F5CF72", "#79C9D1", "#83BD78", "#A88BC2"];

export const ACTIVITY_AVATAR_COLORS = ["#F28D79", "#F5CF72", "#79C9D1"];

const NAME_ADJ = ["Quiet", "Sleepy", "Brave", "Lucky", "Gentle", "Curious", "Salty", "Sunny", "Misty", "Tiny", "Wandering", "Little"];
const NAME_NOUN = ["Otter", "Heron", "Fox", "Crab", "Gull", "Turtle", "Moth", "Seal", "Frog", "Puffin", "Hare", "Wanderer"];

export function randomVisitor() {
  const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
  return {
    name: `${pick(NAME_ADJ)} ${pick(NAME_NOUN)}`,
    avatar: Math.floor(Math.random() * 4),
    color: pick(AVATAR_COLORS),
  };
}

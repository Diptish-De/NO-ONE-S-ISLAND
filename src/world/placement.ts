import { chunkAt, holderOf } from "../game/land";
import type { CatalogItem, WorldObject } from "../types/island";
import { PX } from "./space";
import { spriteDef } from "./sprites";
import { T, shoreDistance, terrainAt } from "./terrain";

const WALKABLE = new Set<number>([T.GRASS, T.HILL, T.SAND, T.PATH, T.PLAZA]);
const SOFT = new Set<number>([T.GRASS, T.HILL]);

/** Grid step for placement, in world units (two art pixels). */
export const PLACE_STEP = PX * 2;

export function snapToGrid(x: number, y: number) {
  return {
    x: Math.round(x / PLACE_STEP) * PLACE_STEP,
    y: Math.round(y / PLACE_STEP) * PLACE_STEP,
  };
}

export interface PlaceVerdict {
  ok: boolean;
  reason?: string;
}

export function placeVerdict(
  item: CatalogItem,
  x: number,
  y: number,
  objects: WorldObject[],
  sizeOf: (type: string) => number,
  land: readonly string[]
): PlaceVerdict {
  const def = spriteDef(item.id);
  const here = terrainAt(x, y);
  const holder = holderOf(chunkAt(x, y), land);

  if (item.id === "bottle") {
    // Bottles are for strangers: any shore that isn't a neighbour's garden.
    if (holder.kind === "neighbour") return { ok: false, reason: `This beach is ${holder.owner.name}'s land.` };
    if (here !== T.SAND || shoreDistance(x, y) > 4) {
      return { ok: false, reason: "Bottles belong on the sand, right by the water." };
    }
  } else {
    if (holder.kind !== "you") {
      if (!land.length) return { ok: false, reason: "Claim a chunk first. Open Land (L) to find one." };
      if (holder.kind === "neighbour") return { ok: false, reason: `That's ${holder.owner.name}'s land. Build on yours.` };
      if (holder.kind === "commons") return { ok: false, reason: `${holder.name} belongs to everyone.` };
      return { ok: false, reason: "You can only build on your own land." };
    }
    if (item.id === "pond") {
      for (const [dx, dy] of [[0, 0], [-36, 0], [36, 0], [0, -15], [0, 15]]) {
        if (!SOFT.has(terrainAt(x + dx, y + dy))) return { ok: false, reason: "A pond needs a patch of grass." };
      }
    } else {
      if (!WALKABLE.has(here)) return { ok: false, reason: "That ground won't hold it." };
      const half = def.flat ? 0 : Math.round(def.w * 0.3) * PX;
      for (const [dx, dy] of [[-half, 0], [half, 0], [0, -6]]) {
        if (!WALKABLE.has(terrainAt(x + dx, y + dy))) return { ok: false, reason: "That ground won't hold it." };
      }
    }
  }

  const mine = item.size;
  const crowded = objects.some((o) => {
    if (o.terrain) return false;
    const d = Math.hypot(x - o.x, (y - o.y) * 1.3);
    return d <= (mine + sizeOf(o.type)) * 0.42;
  });
  return crowded ? { ok: false, reason: "That spot needs a little more room." } : { ok: true };
}

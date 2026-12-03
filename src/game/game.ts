// Your progress on the island: land, supplies, experience and what you've
// gathered. Kept in one small store and saved to localStorage.

import { setRaisedChunks } from "../world/terrain";
import type { Resources, Survey } from "./land";
import { createStore, readStorage, writeStorage } from "./store";

export interface GameState {
  land: string[]; // chunk keys, in the order you claimed them
  raised: string[]; // chunks you raised from the sea (also in land)
  flag: { x: number; y: number } | null;
  survey: Survey | null;
  res: Resources;
  xp: number;
  harvested: Record<string, number>; // object uid -> time it grows back
  pos: { x: number; y: number } | null;
  goal: number;
  goalsHidden: boolean;
}

const KEY = "noi-game";

const EMPTY: GameState = {
  land: [],
  raised: [],
  flag: null,
  survey: null,
  res: { wood: 0, stone: 0, shells: 0 },
  xp: 0,
  harvested: {},
  pos: null,
  goal: 0,
  goalsHidden: false,
};

function load(): GameState {
  try {
    const raw = JSON.parse(readStorage(KEY) || "null");
    if (!raw || typeof raw !== "object") return EMPTY;
    return {
      ...EMPTY,
      ...raw,
      res: { ...EMPTY.res, ...(raw.res || {}) },
      land: Array.isArray(raw.land) ? raw.land : [],
      raised: Array.isArray(raw.raised) ? raw.raised : [],
      harvested: raw.harvested && typeof raw.harvested === "object" ? raw.harvested : {},
    };
  } catch {
    return EMPTY;
  }
}

export const game = createStore<GameState>(load());

// The terrain reads raised chunks from their own key at startup; make sure it agrees.
if ((readStorage("noi-raised") || "[]") !== JSON.stringify(game.get().raised)) {
  writeStorage("noi-raised", JSON.stringify(game.get().raised));
  setRaisedChunks(game.get().raised);
}

let saveTimer = 0;
game.subscribe(() => {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => writeStorage(KEY, JSON.stringify(game.get())), 200);
});

export function addResources(delta: Partial<Resources>, xp = 0) {
  game.set((s) => ({
    ...s,
    xp: s.xp + xp,
    res: {
      wood: s.res.wood + (delta.wood ?? 0),
      stone: s.res.stone + (delta.stone ?? 0),
      shells: s.res.shells + (delta.shells ?? 0),
    },
  }));
}

export function addXp(xp: number) {
  game.set((s) => ({ ...s, xp: s.xp + xp }));
}

export function claimFirstChunk(key: string, flag: { x: number; y: number }) {
  game.set((s) => ({ ...s, land: [key], flag, xp: s.xp + 30 }));
}

export function startSurvey(key: string, sea: boolean, cost: Resources & { ms: number }) {
  const now = Date.now();
  game.set((s) => ({
    ...s,
    survey: { key, sea, start: now, end: now + cost.ms },
    res: {
      wood: s.res.wood - cost.wood,
      stone: s.res.stone - cost.stone,
      shells: s.res.shells - cost.shells,
    },
  }));
}

/** Finish the running survey. Raised chunks reshape the terrain. */
export function completeSurvey(): Survey | null {
  const s = game.get();
  if (!s.survey) return null;
  const done = s.survey;
  const raised = done.sea ? [...s.raised, done.key] : s.raised;
  if (done.sea) {
    writeStorage("noi-raised", JSON.stringify(raised));
    setRaisedChunks(raised);
  }
  game.set({ ...s, land: [...s.land, done.key], raised, survey: null, xp: s.xp + 30 });
  return done;
}

export function markHarvested(uid: string, regrowAt: number) {
  game.set((s) => ({ ...s, harvested: { ...s.harvested, [uid]: regrowAt } }));
}

/** Drop harvest records whose plants have grown back. Returns true if any did. */
export function regrow(now = Date.now()): boolean {
  const s = game.get();
  const entries = Object.entries(s.harvested);
  const left = entries.filter(([, t]) => t > now);
  if (left.length === entries.length) return false;
  game.set({ ...s, harvested: Object.fromEntries(left) });
  return true;
}

export function savePosition(x: number, y: number) {
  game.set((s) => ({ ...s, pos: { x: Math.round(x), y: Math.round(y) } }));
}

export function setGoal(goal: number) {
  game.set((s) => (s.goal >= goal ? s : { ...s, goal }));
}

export function setGoalsHidden(hidden: boolean) {
  game.set((s) => ({ ...s, goalsHidden: hidden }));
}

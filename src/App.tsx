import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityPanel } from "./components/ActivityPanel";
import { BottomControls } from "./components/BottomControls";
import { BuildPanel } from "./components/BuildPanel";
import { DeedCard } from "./components/DeedCard";
import { GoalCard } from "./components/GoalCard";
import { LandPanel } from "./components/LandPanel";
import { MessageBottleModal } from "./components/MessageBottleModal";
import { ObjectInspector } from "./components/ObjectInspector";
import { ProfileDrawer } from "./components/ProfileDrawer";
import { ResourceBar } from "./components/ResourceBar";
import { TerritoryBanner } from "./components/TerritoryBanner";
import { TopNav } from "./components/TopNav";
import { WelcomeScreen, type Visitor } from "./components/WelcomeScreen";
import { WorldCanvas } from "./components/WorldCanvas";
import { GOALS, HARVEST, getWorld, randomVisitor, type Goal } from "./data/islandData";
import { camera, panToward } from "./game/camera";
import {
  addXp,
  claimFirstChunk,
  completeSurvey,
  game,
  regrow,
  setGoal,
  setGoalsHidden,
  startSurvey,
} from "./game/game";
import {
  SEA_LEVEL,
  YOU_FLAG,
  allChunks,
  chunkAt,
  chunkCenter,
  chunkInfo,
  holderOf,
  levelInfo,
  neighbours,
  ownerById,
  parseKey,
  planClaim,
  plotName,
  type Holder,
} from "./game/land";
import { getController, playerState } from "./game/player";
import { readStorage, useStore, writeStorage } from "./game/store";
import { gridVersion, walkGrid, type Point } from "./game/walk";
import type { CatalogItem, Category, DiscoverySpot, WorldObject } from "./types/island";
import type { PlaceVerdict } from "./world/placement";
import { CHUNK, stepZoom } from "./world/space";
import { terrainVersion } from "./world/terrain";

function initialNight(): boolean {
  const saved = readStorage("noi-time");
  if (saved === "night") return true;
  if (saved === "day") return false;
  const hour = new Date().getHours();
  return hour >= 19 || hour < 6;
}

function loadVisitor(): Visitor {
  try {
    const v = JSON.parse(readStorage("noi-visitor") || "null");
    if (v && typeof v.name === "string") return v;
  } catch {
    /* fall through */
  }
  const fresh = randomVisitor();
  const legacyName = readStorage("noi-name");
  return legacyName ? { ...fresh, name: legacyName } : fresh;
}

function loadUserObjects(): WorldObject[] {
  try {
    const saved = JSON.parse(readStorage("noi-objects") || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

const chunkRect = (key: string) => {
  const [cx, cy] = parseKey(key);
  return [cx * CHUNK, cy * CHUNK, (cx + 1) * CHUNK, (cy + 1) * CHUNK] as const;
};

const holderKey = (h: Holder) => (h.kind === "neighbour" ? `n:${h.owner.id}` : h.kind === "commons" ? `c:${h.name}` : h.kind);

export function App() {
  const [entered, setEntered] = useState(() => readStorage("noi-entered") === "yes");
  const [visitor, setVisitorState] = useState(loadVisitor);
  const gs = useStore(game);
  const zoom = useStore(camera, (c) => c.zoom);
  const gridV = useStore(gridVersion);
  const here = useStore(playerState, (p) => chunkAt(p.x, p.y));
  const [terrainKey, setTerrainKey] = useState(() => terrainVersion());
  const world = useMemo(() => getWorld(), [terrainKey]);
  const [userObjects, setUserObjects] = useState<WorldObject[]>(loadUserObjects);
  const [activeCategory, setActiveCategory] = useState<Category | null>(null);
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [inspected, setInspected] = useState<WorldObject | null>(null);
  const [activityOpen, setActivityOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [pendingBottle, setPendingBottle] = useState<{ x: number; y: number } | null>(null);
  const [mapMode, setMapMode] = useState(false);
  const [deed, setDeed] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [celebration, setCelebration] = useState<{ eyebrow: string; title: string; copy: string } | null>(null);
  const [banner, setBanner] = useState<{ holder: Holder; plot: string; id: number } | null>(null);
  const [sound, setSound] = useState(true);
  const [night, setNightState] = useState(initialNight);
  const [walked, setWalked] = useState(() => game.get().goal > 0);
  const [now, setNow] = useState(() => Date.now());
  const toastTimer = useRef(0);
  const celebrateTimer = useRef(0);
  const walkedDistance = useRef(0);
  const finishing = useRef(false);
  const lastHolder = useRef("");
  const lastLevel = useRef(levelInfo(gs.xp).level);

  const level = levelInfo(gs.xp);
  const land = gs.land;

  const setVisitor = (v: Visitor) => {
    setVisitorState(v);
    writeStorage("noi-visitor", JSON.stringify(v));
  };

  const setNight = (value: boolean) => {
    setNightState(value);
    writeStorage("noi-time", value ? "night" : "day");
  };

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3000);
  }, []);

  const celebrate = useCallback((eyebrow: string, title: string, copy: string) => {
    setCelebration({ eyebrow, title, copy });
    window.clearTimeout(celebrateTimer.current);
    celebrateTimer.current = window.setTimeout(() => setCelebration(null), 4200);
  }, []);

  /* ---------------- the world you see ---------------- */

  const surveySpot = useMemo<Point | null>(() => {
    if (!gs.survey) return null;
    const c = chunkCenter(gs.survey.key);
    if (gs.survey.sea) return c;
    const [x0, y0, x1, y1] = chunkRect(gs.survey.key);
    return walkGrid.spotIn(x0, y0, x1, y1, c) ?? walkGrid.nearestWalkable(c.x, c.y, 44) ?? c;
    // Fixed for the life of a survey, so it doesn't chase grid rebuilds.
  }, [gs.survey?.key, gs.survey?.sea, terrainKey]);

  const objects = useMemo(() => {
    const out: WorldObject[] = [];
    for (const o of [...world.objects, ...userObjects]) {
      const rule = HARVEST[o.type];
      if (rule && gs.harvested[o.uid]) {
        out.push({
          ...o,
          type: rule.leaves,
          variant: 0,
          name: rule.leaves === "stump" ? "A Fresh Stump" : "Broken Stone",
          description: "Someone gathered here. It grows back in a few minutes.",
        });
      } else out.push(o);
    }
    if (gs.flag && land.length) {
      out.push({
        uid: "flag-you",
        type: "flag",
        variant: YOU_FLAG,
        x: gs.flag.x,
        y: gs.flag.y,
        name: `${visitor.name}'s flag`,
        creator: visitor.name,
        built: "The day you arrived",
        description: "Where you first planted your flag.",
      });
    }
    if (gs.survey && surveySpot) {
      out.push({
        uid: "survey-stake",
        type: gs.survey.sea ? "buoy" : "stake",
        x: Math.round(surveySpot.x),
        y: Math.round(surveySpot.y),
        name: gs.survey.sea ? "Survey Buoy" : "Surveyor's Stake",
        creator: visitor.name,
        built: "Just now",
        description: "Marking out new land.",
      });
    }
    return out;
  }, [world, userObjects, gs.harvested, gs.flag, land.length, gs.survey, surveySpot, visitor.name]);

  const userPlaced = userObjects;

  /* ---------------- land rules ---------------- */

  const reachable = useCallback(
    (key: string) => {
      const [x0, y0, x1, y1] = chunkRect(key);
      return walkGrid.reachableIn(x0, y0, x1, y1);
    },
    [gridV]
  );

  const claimable = useMemo(() => {
    const set = new Set<string>();
    if (!land.length) {
      for (const k of allChunks()) if (holderOf(k, land).kind === "wild" && reachable(k)) set.add(k);
    } else {
      for (const k of land) {
        for (const n of neighbours(k)) {
          const h = holderOf(n, land);
          if (h.kind === "wild" || (h.kind === "sea" && level.level >= SEA_LEVEL)) set.add(n);
        }
      }
    }
    if (gs.survey) set.delete(gs.survey.key);
    return set;
  }, [land, gs.survey, level.level, reachable, terrainKey]);

  const plan = deed
    ? planClaim(deed, { land, survey: gs.survey, res: gs.res, level, here, reachable })
    : null;

  const finishSurvey = useCallback(() => {
    const s = game.get().survey;
    if (!s || finishing.current) return;
    finishing.current = true;
    const done = () => {
      completeSurvey();
      finishing.current = false;
      if (s.sea) setTerrainKey(terrainVersion());
      celebrate(
        s.sea ? "New land" : "Survey done",
        `Plot ${plotName(s.key)} is yours`,
        s.sea ? "The sea gave up a little island, just for you." : "Your land just grew by one chunk."
      );
    };
    if (s.sea) {
      showToast("The sea is giving up a little land…");
      window.setTimeout(done, 80);
    } else done();
  }, [celebrate, showToast]);

  // One slow clock: finishes surveys and lets gathered plants grow back.
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      const s = game.get();
      if (s.survey && t >= s.survey.end) finishSurvey();
      if (Object.keys(s.harvested).length) regrow(t);
      if (s.survey || mapMode) setNow(t);
    }, 1000);
    return () => window.clearInterval(id);
  }, [finishSurvey, mapMode]);

  const claim = (key: string) => {
    const p = planClaim(key, { land, survey: gs.survey, res: gs.res, level, here, reachable });
    if (!p.ok) return;
    if (p.mode === "first") {
      const pc = getController();
      const at = pc ? { x: pc.x, y: pc.y } : chunkCenter(key);
      let flag = at;
      for (const [dx, dy] of [[16, -2], [-16, -2], [0, -14], [16, 10], [-16, 10]]) {
        const x = at.x + dx;
        const y = at.y + dy;
        if (chunkAt(x, y) === key && walkGrid.canStand(x, y)) {
          flag = { x, y };
          break;
        }
      }
      claimFirstChunk(key, { x: Math.round(flag.x), y: Math.round(flag.y) });
      celebrate("Flag planted", `Plot ${plotName(key)} is yours`, "Build anything here. When you're ready, grow it chunk by chunk.");
    } else if (p.cost) {
      startSurvey(key, p.mode === "sea", p.cost);
      showToast(p.mode === "sea" ? "Your surveyor rows out to mark the water." : "Your surveyor starts marking out the chunk.");
    }
    setDeed(null);
  };

  const walkToChunk = (key: string) => {
    const pc = getController();
    if (!pc) return;
    const center = chunkCenter(key);
    let target: Point | null = null;
    if (holderOf(key, land).kind === "sea") {
      for (const n of neighbours(key)) {
        if (!land.includes(n)) continue;
        const [x0, y0, x1, y1] = chunkRect(n);
        const spot = walkGrid.spotIn(x0, y0, x1, y1, center);
        if (spot && (!target || Math.hypot(spot.x - center.x, spot.y - center.y) < Math.hypot(target.x - center.x, target.y - center.y))) {
          target = spot;
        }
      }
    } else {
      const [x0, y0, x1, y1] = chunkRect(key);
      target = walkGrid.spotIn(x0, y0, x1, y1, center);
    }
    if (!target || !pc.walkTo(target)) showToast("There's no way to walk there from here.");
  };

  /* ---------------- goals and levels ---------------- */

  const goalDone = (id: Goal["id"]): boolean => {
    switch (id) {
      case "walk":
        return walked;
      case "claim":
        return land.length > 0;
      case "build":
        return userPlaced.some((o) => o.type !== "bottle" && land.includes(chunkAt(o.x, o.y)));
      case "gather":
        return (gs.res.wood >= 6 && gs.res.stone >= 3) || land.length > 1 || !!gs.survey;
      case "expand":
        return land.length > 1 || !!gs.survey;
      case "bottle":
        return userPlaced.some((o) => o.type === "bottle");
    }
  };

  useEffect(() => {
    if (!entered) return;
    let g = gs.goal;
    while (g < GOALS.length && goalDone(GOALS[g].id)) g++;
    if (g > gs.goal) {
      setGoal(g);
      addXp(15 * (g - gs.goal));
      celebrate("Goal complete · +15 XP", GOALS[g - 1].title, g < GOALS.length ? `Next: ${GOALS[g].title}` : "That's all of them. The island is yours to grow.");
    }
  });

  useEffect(() => {
    if (level.level > lastLevel.current) {
      celebrate(
        `Level ${level.level}`,
        `You can hold ${level.cap} chunks`,
        level.level === SEA_LEVEL ? "And you can now raise new land from the sea." : "Keep building and gathering to grow further."
      );
    }
    lastLevel.current = level.level;
  }, [level.level, level.cap, celebrate]);

  const goalProgress = (): string | null => {
    const g = GOALS[gs.goal];
    if (!g) return null;
    if (g.id === "gather") return `Wood ${Math.min(gs.res.wood, 6)}/6 · Stone ${Math.min(gs.res.stone, 3)}/3`;
    if (g.id === "expand" && land.length) {
      const room = land.length < level.cap;
      return room ? "Open Land (L) and pick a glowing +" : `Level up to hold more than ${level.cap}`;
    }
    return null;
  };

  /* ---------------- crossing into someone's land ---------------- */

  useEffect(() => {
    if (!entered) return;
    const holder = holderOf(here, land);
    const id = holderKey(holder);
    if (id === lastHolder.current) return;
    const first = lastHolder.current === "";
    lastHolder.current = id;
    if (first) return;
    setBanner({ holder, plot: plotName(here), id: Date.now() });
    const t = window.setTimeout(() => setBanner(null), 2600);
    return () => window.clearTimeout(t);
  }, [here, land, entered]);

  /* ---------------- building ---------------- */

  const cancelPlacing = useCallback(() => {
    setSelected(null);
    setPendingBottle(null);
  }, []);

  const saveUserObjects = (next: WorldObject[]) => {
    setUserObjects(next);
    writeStorage("noi-objects", JSON.stringify(next));
  };

  const handleSelectCatalogItem = (item: CatalogItem) => {
    setSelected(item);
    setInspected(null);
    setDeed(null);
  };

  const handlePlaceObject = (x: number, y: number, verdict: PlaceVerdict) => {
    if (!selected) return;
    if (!verdict.ok) {
      showToast(verdict.reason ?? "That spot won't work.");
      return;
    }
    if (selected.id === "bottle") {
      setPendingBottle({ x, y });
      return;
    }
    const newObject: WorldObject = {
      uid: `user-${Date.now()}`,
      type: selected.id,
      x,
      y,
      name: `Your ${selected.name}`,
      creator: visitor.name,
      description: "A small piece of someone, left here for the island.",
      built: "Just now",
      userPlaced: true,
    };
    saveUserObjects([...userObjects, newObject]);
    addXp(10);
    setSelected(null);
    showToast(
      userPlaced.length ? `Your ${selected.name.toLowerCase()} has found a home. +10 XP` : "It's not much. But it's yours. +10 XP"
    );
  };

  const handleSaveBottle = (message: string) => {
    if (!pendingBottle) return;
    const bottleObject: WorldObject = {
      uid: `user-${Date.now()}`,
      type: "bottle",
      x: pendingBottle.x,
      y: pendingBottle.y,
      name: "Your Message Bottle",
      creator: visitor.name,
      description: "A few words waiting for the right stranger.",
      built: "Just now",
      userPlaced: true,
      message,
    };
    saveUserObjects([...userObjects, bottleObject]);
    addXp(5);
    setPendingBottle(null);
    setSelected(null);
    showToast("Your words are safe with the ocean.");
  };

  const handleUndo = () => {
    const last = userObjects[userObjects.length - 1];
    if (!last) return;
    saveUserObjects(userObjects.slice(0, -1));
    showToast("Your last placement was undone.");
  };

  /* ---------------- camera and exploring ---------------- */

  const zoomBy = (dir: 1 | -1) => {
    const cam = camera.get();
    const next = stepZoom(cam.zoom, dir);
    const pc = getController();
    const pan =
      pc && pc.follow
        ? panToward(pc.x, pc.y, next)
        : { x: Math.round((cam.pan.x * next) / cam.zoom), y: Math.round((cam.pan.y * next) / cam.zoom) };
    camera.set({ zoom: next, pan, smooth: true });
  };

  const handleExplore = () => {
    const pc = getController();
    if (!pc) return;
    const options = world.discovery.filter((s) => Math.hypot(s.x - pc.x, s.y - pc.y) > 120);
    const spot: DiscoverySpot = options[Math.floor(Math.random() * options.length)] ?? world.discovery[0];
    setMapMode(false);
    const ok = pc.walkTo(spot, () => celebrate("You found", spot.title, spot.copy));
    showToast(ok ? "Off exploring…" : "The island feels quiet right now.");
  };

  const toggleMap = useCallback(() => {
    setMapMode((m) => !m);
    setActiveCategory(null);
    setSelected(null);
    setInspected(null);
    setDeed(null);
  }, []);

  /* ---------------- keyboard ---------------- */

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      if (e.key === "Escape") {
        if (!selected) setActiveCategory(null);
        cancelPlacing();
        setInspected(null);
        setActivityOpen(false);
        setProfileOpen(false);
        if (deed) setDeed(null);
        else setMapMode(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key.toLowerCase() === "l" && !pendingBottle && !profileOpen) toggleMap();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancelPlacing, toggleMap, deed, pendingBottle, profileOpen, selected]);

  if (!entered) {
    return (
      <WelcomeScreen
        visitor={visitor}
        onEnter={(v) => {
          setVisitor(v);
          setEntered(true);
          writeStorage("noi-entered", "yes");
        }}
      />
    );
  }

  const deedHolder = deed ? holderOf(deed, land) : null;
  const deedCounts = (() => {
    if (!deed) return { trees: 0, rocks: 0, built: 0 };
    let trees = 0;
    let rocks = 0;
    let built = 0;
    for (const o of objects) {
      if (chunkAt(o.x, o.y) !== deed) continue;
      if (o.ambient && HARVEST[o.type]) {
        if (HARVEST[o.type].res === "wood") trees++;
        else rocks++;
      } else if (!o.ambient && !o.uid.startsWith("flag-") && o.type !== "stake") built++;
    }
    return { trees, rocks, built };
  })();

  const inspectedNote = (() => {
    if (!inspected) return "";
    const h = holderOf(chunkAt(inspected.x, inspected.y), land);
    switch (h.kind) {
      case "you":
        return "On your land";
      case "neighbour":
        return `On ${h.owner.name}'s land`;
      case "commons":
        return `In ${h.name}`;
      case "wild":
        return "In the wild";
      default:
        return "Found on the island";
    }
  })();

  return (
    <div className={`app-shell ${night ? "is-night" : ""}`}>
      <WorldCanvas
        objects={objects}
        npcs={world.npcs}
        spawn={world.spawn}
        selected={selected}
        land={land}
        survey={gs.survey}
        surveySpot={surveySpot}
        mapMode={mapMode}
        claimable={claimable}
        selectedChunk={deed}
        night={night}
        player={{ variant: visitor.avatar, color: visitor.color, name: visitor.name || "Wanderer" }}
        terrainKey={terrainKey}
        locked={!!pendingBottle || profileOpen}
        onPlace={handlePlaceObject}
        onInspect={(obj) => {
          setInspected(obj);
          setDeed(null);
          setActivityOpen(false);
        }}
        onPlayer={() => setProfileOpen(true)}
        onOwner={(id) => {
          const owner = ownerById(id);
          if (!owner) return;
          setDeed(owner.land[0]);
          setInspected(null);
          setActivityOpen(false);
        }}
        onChunk={(key) => {
          setDeed(key);
          setInspected(null);
          setActivityOpen(false);
        }}
        onNotice={showToast}
        onWalked={(d) => {
          if (walked) return;
          walkedDistance.current += d;
          if (walkedDistance.current > 90) setWalked(true);
        }}
      />

      <TopNav
        sound={sound}
        setSound={setSound}
        night={night}
        setNight={setNight}
        onProfile={() => setProfileOpen(true)}
        onActivity={() => {
          setActivityOpen(!activityOpen);
          setInspected(null);
          setDeed(null);
        }}
        nickname={visitor.name}
        avatar={visitor.avatar}
        color={visitor.color}
      />

      <ResourceBar res={gs.res} level={level} xp={gs.xp} land={land.length} onLand={toggleMap} />

      <GoalCard
        goal={gs.goal}
        progress={goalProgress()}
        hidden={gs.goalsHidden}
        onToggle={() => setGoalsHidden(!gs.goalsHidden)}
        afterword={
          level.level < SEA_LEVEL
            ? `Reach level ${SEA_LEVEL} to raise new land from the sea.`
            : "Grow your land, fill it with things, leave a few words for strangers."
        }
      />

      <ActivityPanel open={activityOpen} setOpen={setActivityOpen} showTicker={!inspected && !deed} />

      {banner && !mapMode && (
        <TerritoryBanner key={banner.id} holder={banner.holder} plot={banner.plot} />
      )}

      <BuildPanel
        activeCategory={activeCategory}
        setActiveCategory={(cat) => {
          setActiveCategory(cat);
          if (cat) setDeed(null);
        }}
        selected={selected}
        onSelect={handleSelectCatalogItem}
        onCancel={cancelPlacing}
        night={night}
        mapMode={mapMode}
        onToggleMap={toggleMap}
        hasLand={land.length > 0}
        landPanel={
          <LandPanel land={land} level={level} res={gs.res} survey={gs.survey} now={now} onClose={() => setMapMode(false)} />
        }
      />

      <BottomControls
        zoom={zoom}
        zoomIn={() => zoomBy(1)}
        zoomOut={() => zoomBy(-1)}
        reset={() => getController()?.recenter()}
        undo={handleUndo}
        canUndo={userObjects.length > 0}
        explore={handleExplore}
      />

      {inspected && (
        <ObjectInspector object={inspected} night={night} landNote={inspectedNote} onClose={() => setInspected(null)} />
      )}

      {deed && deedHolder && (
        <DeedCard
          chunk={deed}
          holder={deedHolder}
          plan={plan}
          res={gs.res}
          info={chunkInfo(deed)}
          counts={deedCounts}
          ownerChunks={deedHolder.kind === "neighbour" ? deedHolder.owner.land.length : deedHolder.kind === "you" ? land.length : 0}
          you={visitor}
          surveying={gs.survey?.key === deed}
          onClaim={() => claim(deed)}
          onWalk={() => walkToChunk(deed)}
          onClose={() => setDeed(null)}
        />
      )}

      {pendingBottle && <MessageBottleModal onCancel={() => setPendingBottle(null)} onSave={handleSaveBottle} />}

      <ProfileDrawer
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        nickname={visitor.name}
        setNickname={(name) => setVisitor({ ...visitor, name })}
        avatar={visitor.avatar}
        setAvatar={(avatar) => setVisitor({ ...visitor, avatar })}
        color={visitor.color}
        setColor={(color) => setVisitor({ ...visitor, color })}
        placed={userPlaced.length}
        messages={userPlaced.filter((obj) => obj.message).length}
        land={land.length}
        level={level.level}
      />

      {toast && (
        <div className="toast px-dark" role="status" key={toast}>
          <span className="toast-leaf">◆</span>
          {toast}
        </div>
      )}

      {celebration && (
        <div className="discovery-toast px-panel" role="status" key={celebration.title}>
          <p className="eyebrow">{celebration.eyebrow}</p>
          <strong>{celebration.title}</strong>
          <span>{celebration.copy}</span>
        </div>
      )}
    </div>
  );
}

export default App;

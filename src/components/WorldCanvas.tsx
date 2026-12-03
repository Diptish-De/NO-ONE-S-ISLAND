import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATALOG, HARVEST, ZONE_LABELS } from "../data/islandData";
import { camera, clampPan } from "../game/camera";
import { addResources, game, markHarvested, savePosition } from "../game/game";
import {
  COMMONS,
  NEIGHBOURS,
  canGatherIn,
  chunkAt,
  chunkCenter,
  flagColor,
  formatTime,
  holderOf,
  YOU_FLAG,
  type Survey,
} from "../game/land";
import { paintLandOverlay } from "../game/landOverlay";
import { PlayerController, getController, playerState, setController } from "../game/player";
import { useStore } from "../game/store";
import { gridVersion, walkGrid, type Point } from "../game/walk";
import type { CatalogItem, WorldObject } from "../types/island";
import { placeVerdict, snapToGrid, type PlaceVerdict } from "../world/placement";
import type { Npc, Shell } from "../world/renderer";
import { OX, OY, PX, WORLD_H, WORLD_W, stepZoom, toArtX, toArtY } from "../world/space";
import { getAvatarSprite, getSprite, spriteDef, variantFor } from "../world/sprites";
import { T, shoreDistance, terrainAt } from "../world/terrain";
import { PixelObject } from "./Icons";
import { CameraIslandView, type IslandViewHandle, type LandOverlay } from "./IslandView";

interface WorldCanvasProps {
  objects: WorldObject[];
  npcs: Npc[];
  spawn: Point;
  selected: CatalogItem | null;
  land: string[];
  survey: Survey | null;
  surveySpot: Point | null;
  mapMode: boolean;
  claimable: ReadonlySet<string>;
  selectedChunk: string | null;
  night: boolean;
  player: { variant: number; color: string; name: string };
  terrainKey: number;
  locked: boolean;
  onPlace: (x: number, y: number, verdict: PlaceVerdict) => void;
  onInspect: (object: WorldObject) => void;
  onPlayer: () => void;
  onOwner: (ownerId: string) => void;
  onChunk: (key: string) => void;
  onNotice: (message: string) => void;
  onWalked: (distance: number) => void;
}

interface DragState {
  x: number;
  y: number;
  px: number;
  py: number;
  moved: boolean;
}

interface FloatText {
  id: number;
  text: string;
  x: number;
  y: number;
}

const REACH = 30;
const SHELL_COUNT = 12;
const sizeOf = (type: string) => CATALOG.find((c) => c.id === type)?.size ?? 30;

/* ------------------------------------------------------------------ */
/* The avatar, drawn as its own sprite between the objects and the     */
/* layer of things standing in front of it.                            */
/* ------------------------------------------------------------------ */

function PlayerSprite({ variant, color, glow }: { variant: number; color: string; glow: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let last = "";
    const draw = () => {
      const p = playerState.get();
      const s = getAvatarSprite(variant, color, p.frame, p.dir);
      if (canvas.width !== s.w) {
        canvas.width = s.w;
        canvas.height = s.h;
        canvas.style.width = `${s.w * PX}px`;
        canvas.style.height = `${s.h * PX}px`;
      }
      const key = `${p.frame}:${p.dir}`;
      if (key !== last) {
        last = key;
        ctx.clearRect(0, 0, s.w, s.h);
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = "#0b1f14";
        ctx.fillRect(s.ax - 3, s.ay, 7, 1);
        ctx.fillRect(s.ax - 2, s.ay + 1, 5, 1);
        ctx.globalAlpha = 1;
        ctx.drawImage(s.canvas, 0, 0);
      }
      canvas.style.transform = `translate(${(toArtX(p.x) - s.ax - OX) * PX}px, ${(toArtY(p.y) - s.ay - OY) * PX}px)`;
    };
    draw();
    return playerState.subscribe(draw);
  }, [variant, color]);
  return <canvas ref={ref} className={`player-sprite pixel-sprite ${glow ? "glow" : ""}`} aria-hidden="true" />;
}

function PlayerTag({ name }: { name: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const move = () => {
      const p = playerState.get();
      const el = ref.current;
      if (!el) return;
      el.style.left = `${(toArtX(p.x) - OX) * PX + PX / 2}px`;
      el.style.top = `${(toArtY(p.y) - OY - 17) * PX}px`;
    };
    move();
    return playerState.subscribe(move);
  }, []);
  return (
    <span ref={ref} className="player-tag">
      {name}
    </span>
  );
}

function SurveyLabel({ survey, spot }: { survey: Survey; spot: Point }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  const left = survey.end - now;
  const progress = Math.min(1, Math.max(0, (now - survey.start) / (survey.end - survey.start)));
  return (
    <span className="survey-label" style={{ left: spot.x, top: spot.y - 18 * PX }}>
      <b>{survey.sea ? "Raising land" : "Surveying"}</b>
      <i>
        <i style={{ width: `${progress * 100}%` }} />
      </i>
      <small>{left > 0 ? formatTime(left) : "Done!"}</small>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Shells wash up on beaches nobody has fenced off                     */
/* ------------------------------------------------------------------ */

function shellSpots(): Point[] {
  const out: Point[] = [];
  for (let y = -60; y < 1000; y += 9) {
    for (let x = -60; x < 1300; x += 9) {
      if (terrainAt(x, y) !== T.SAND) continue;
      const d = shoreDistance(x, y);
      if (d >= 2 && d <= 7) out.push({ x, y });
    }
  }
  return out;
}

export function WorldCanvas({
  objects,
  npcs,
  spawn,
  selected,
  land,
  survey,
  surveySpot,
  mapMode,
  claimable,
  selectedChunk,
  night,
  player,
  terrainKey,
  locked,
  onPlace,
  onInspect,
  onPlayer,
  onOwner,
  onChunk,
  onNotice,
  onWalked,
}: WorldCanvasProps) {
  const viewRef = useRef<IslandViewHandle>(null);
  const dragRef = useRef<DragState | null>(null);
  const wheelRef = useRef(0);
  const zoom = useStore(camera, (c) => c.zoom);
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<{ x: number; y: number; ok: boolean } | null>(null);
  const [hover, setHover] = useState<{ uid: string; x: number; y: number } | null>(null);
  const [hoverChunk, setHoverChunk] = useState<string | null>(null);
  const [near, setNear] = useState<string | null>(null);
  const [shells, setShells] = useState<Shell[]>([]);
  const [floats, setFloats] = useState<FloatText[]>([]);
  const [marker, setMarker] = useState<{ id: number; x: number; y: number } | null>(null);
  const harvestRef = useRef<{ uid: string; hits: number } | null>(null);
  const floatId = useRef(0);

  const byUid = useMemo(() => new Map(objects.map((o) => [o.uid, o])), [objects]);
  const landmarks = useMemo(() => objects.filter((o) => !o.ambient), [objects]);
  const harvestables = useMemo(() => objects.filter((o) => o.ambient && HARVEST[o.type]), [objects]);

  // Everything the long-lived callbacks below need, always current.
  const live = useRef({ byUid, harvestables, land, shells, onNotice, onWalked, locked, player });
  live.current = { byUid, harvestables, land, shells, onNotice, onWalked, locked, player };

  /* ---------------- walk grid and avatar ---------------- */

  useEffect(() => {
    walkGrid.build(objects);
    walkGrid.computeReach(spawn);
    gridVersion.set((v) => v + 1);
  }, [objects, terrainKey, spawn]);

  useEffect(() => {
    const saved = game.get().pos;
    const start =
      saved && walkGrid.canStand(saved.x, saved.y) ? saved : walkGrid.nearestWalkable(spawn.x, spawn.y) ?? spawn;
    const pc = new PlayerController(start, () => walkGrid, () => viewRef.current?.size() ?? { w: innerWidth, h: innerHeight });
    pc.onMoveEnd = (x, y) => savePosition(x, y);
    pc.onWalk = (d) => live.current.onWalked(d);
    pc.attach();
    setController(pc);
    return () => {
      pc.detach();
      setController(null);
    };
    // The avatar is created once; later spawn changes don't teleport it.
  }, []);

  useEffect(() => {
    const pc = getController();
    if (pc) pc.enabled = !locked;
    if (locked) harvestRef.current = null;
  }, [locked]);

  const addFloat = useCallback((text: string, x: number, y: number) => {
    const id = ++floatId.current;
    setFloats((f) => [...f, { id, text, x, y }]);
    window.setTimeout(() => setFloats((f) => f.filter((t) => t.id !== id)), 1200);
  }, []);

  /* ---------------- shells ---------------- */

  const spots = useMemo(() => shellSpots(), [terrainKey]);
  const pickSpot = useCallback(
    (taken: Shell[]): Shell | null => {
      for (let tries = 0; tries < 40 && spots.length; tries++) {
        const s = spots[Math.floor(Math.random() * spots.length)];
        const h = holderOf(chunkAt(s.x, s.y), live.current.land);
        if (h.kind === "neighbour") continue;
        if (taken.some((t) => Math.hypot(t.x - s.x, t.y - s.y) < 60)) continue;
        return { id: `shell-${Math.round(s.x)}-${Math.round(s.y)}-${Date.now() % 10000}`, x: s.x, y: s.y };
      }
      return null;
    },
    [spots]
  );

  useEffect(() => {
    const list: Shell[] = [];
    for (let i = 0; i < SHELL_COUNT; i++) {
      const s = pickSpot(list);
      if (s) list.push(s);
    }
    setShells(list);
  }, [pickSpot]);

  /* ---------------- gathering ---------------- */

  const gather = useCallback(
    (uid: string) => {
      const { byUid: map, land: mine, onNotice: notice } = live.current;
      const obj = map.get(uid);
      const rule = obj && HARVEST[obj.type];
      const pc = getController();
      if (!obj || !rule || !obj.ambient || !pc) return false;
      const key = chunkAt(obj.x, obj.y);
      if (!canGatherIn(key, mine)) {
        const h = holderOf(key, mine);
        notice(
          h.kind === "neighbour"
            ? `That belongs to ${h.owner.name}. Gather in the wild or on your own land.`
            : "Leave the village's trees be. Gather in the wild or on your own land."
        );
        return true;
      }
      if (harvestRef.current?.uid === uid) return true;
      const dist = Math.hypot(pc.x - obj.x, (pc.y - obj.y) * 1.3);
      if (dist > REACH) {
        const side = pc.x < obj.x ? -1 : 1;
        const ok = pc.walkTo({ x: obj.x + side * 14, y: obj.y + 6 }, () => gather(uid));
        if (!ok) notice("You can't reach that from here.");
        return true;
      }
      pc.face(obj.x, obj.y - 4);
      harvestRef.current = { uid, hits: 0 };
      const tree = rule.res === "wood";
      const hit = () => {
        const h = harvestRef.current;
        const r = viewRef.current?.renderer();
        if (!h || h.uid !== uid) return;
        if (Math.hypot(pc.x - obj.x, (pc.y - obj.y) * 1.3) > REACH + 8) {
          harvestRef.current = null;
          return;
        }
        r?.shake(uid);
        r?.burst(obj.x, obj.y - (tree ? 36 : 8), tree ? "leaf" : "stone", 6);
        h.hits++;
        if (h.hits < rule.hits) {
          window.setTimeout(hit, 330);
          return;
        }
        harvestRef.current = null;
        r?.burst(obj.x, obj.y - 10, tree ? "wood" : "stone", 14);
        addResources({ [rule.res]: rule.amount }, rule.amount * 2);
        markHarvested(uid, Date.now() + rule.regrowMs);
        addFloat(`+${rule.amount} ${rule.res}`, obj.x, obj.y - (tree ? 90 : 30));
      };
      hit();
      return true;
    },
    [addFloat]
  );

  // E to gather whatever you're standing next to.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "e" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || live.current.locked) return;
      if (near) gather(near);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [near, gather]);

  /* ---------------- reacting to the avatar moving ---------------- */

  useEffect(() => {
    const onMove = () => {
      const p = playerState.get();
      const L = live.current;
      viewRef.current?.renderer()?.setPlayer({ x: p.x, y: p.y, variant: L.player.variant, color: L.player.color });

      let best: string | null = null;
      let bestD = REACH;
      for (const o of L.harvestables) {
        const d = Math.hypot(p.x - o.x, (p.y - o.y) * 1.3);
        if (d < bestD && canGatherIn(chunkAt(o.x, o.y), L.land)) {
          best = o.uid;
          bestD = d;
        }
      }
      setNear(best);

      const shell = L.shells.find((s) => Math.hypot(s.x - p.x, s.y - p.y) < 11);
      if (shell) {
        setShells((list) => list.filter((s) => s.id !== shell.id));
        L.shells = L.shells.filter((s) => s.id !== shell.id);
        addResources({ shells: 1 }, 1);
        addFloat("+1 shell", shell.x, shell.y - 20);
        viewRef.current?.renderer()?.burst(shell.x, shell.y - 3, "sparkle", 8);
        window.setTimeout(() => {
          setShells((list) => {
            const next = pickSpot(list);
            return next ? [...list, next] : list;
          });
        }, 20000 + Math.random() * 25000);
      }
    };
    onMove();
    return playerState.subscribe(onMove);
  }, [addFloat, pickSpot, player.variant, player.color, objects]);

  /* ---------------- land overlay ---------------- */

  const overlay = useMemo<LandOverlay>(
    () => ({
      key: [land.join(";"), survey?.key ?? "", mapMode ? 1 : 0, [...claimable].join(";"), hoverChunk ?? "", selectedChunk ?? ""].join("|"),
      paint: (ctx) =>
        paintLandOverlay(ctx, { land, survey, mapMode, claimable, hover: hoverChunk, selected: selectedChunk }),
    }),
    [land, survey, mapMode, claimable, hoverChunk, selectedChunk]
  );

  const territoryLabels = useMemo(() => {
    if (!mapMode) return [];
    const groups: { key: string; name: string; color: string; chunks: string[]; you?: boolean }[] = [
      ...NEIGHBOURS.map((o) => ({ key: o.id, name: o.name, color: flagColor(o.flag), chunks: o.land })),
      ...Object.entries(COMMONS)
        .filter(([k]) => holderOf(k, land).kind === "commons" && k !== "6,7")
        .map(([k, name]) => ({ key: k, name, color: "#dcefff", chunks: [k] })),
    ];
    if (land.length) groups.push({ key: "you", name: "Your land", color: flagColor(YOU_FLAG), chunks: land, you: true });
    return groups.map((g) => {
      const pts = g.chunks.map(chunkCenter);
      return {
        ...g,
        x: pts.reduce((a, p) => a + p.x, 0) / pts.length,
        y: pts.reduce((a, p) => a + p.y, 0) / pts.length,
      };
    });
  }, [mapMode, land]);

  /* ---------------- pointer input ---------------- */

  const hoverName = hover
    ? hover.uid === "player"
      ? `${player.name} (you)`
      : hover.uid.startsWith("npc:")
        ? `${NEIGHBOURS.find((o) => `npc:${o.id}` === hover.uid)?.name ?? "A neighbour"}`
        : byUid.get(hover.uid)?.name
    : null;

  const updatePointer = (clientX: number, clientY: number, rect: DOMRect) => {
    const view = viewRef.current;
    if (!view) return;
    const w = view.toWorld(clientX, clientY);
    if (selected) {
      const snap = snapToGrid(w.x, w.y);
      setPreview({ ...snap, ok: placeVerdict(selected, snap.x, snap.y, objects, sizeOf, land).ok });
      return;
    }
    if (mapMode) {
      setHoverChunk(chunkAt(w.x, w.y));
      setHover(null);
      return;
    }
    const uid = view.hitTest(w.x, w.y);
    setHover(uid ? { uid, x: clientX - rect.left, y: clientY - rect.top } : null);
  };

  const click = (clientX: number, clientY: number) => {
    const view = viewRef.current;
    const pc = getController();
    if (!view) return;
    const w = view.toWorld(clientX, clientY);
    if (selected) {
      const snap = snapToGrid(w.x, w.y);
      onPlace(snap.x, snap.y, placeVerdict(selected, snap.x, snap.y, objects, sizeOf, land));
      return;
    }
    if (mapMode) {
      onChunk(chunkAt(w.x, w.y));
      return;
    }
    const uid = view.hitTest(w.x, w.y);
    if (uid === "player") return onPlayer();
    if (uid?.startsWith("npc:")) return onOwner(uid.slice(4));
    if (uid?.startsWith("flag-")) {
      const flag = byUid.get(uid);
      if (flag) onChunk(chunkAt(flag.x, flag.y));
      return;
    }
    if (uid) {
      const obj = byUid.get(uid);
      if (!obj) return;
      if (obj.ambient && HARVEST[obj.type] && canGatherIn(chunkAt(obj.x, obj.y), land)) {
        gather(uid);
        return;
      }
      onInspect(obj);
      return;
    }
    if (!pc) return;
    harvestRef.current = null;
    if (pc.walkTo(w)) setMarker({ id: Date.now(), x: w.x, y: w.y });
    else onNotice("You can't get there from here.");
  };

  return (
    <main
      className={`world-viewport ${selected ? "placing" : ""} ${mapMode ? "map-mode" : ""} ${
        dragging ? "dragging" : ""
      } ${hover && !selected ? "over-object" : ""} ${zoom < 0.5 ? "far" : ""}`}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
        const cam = camera.get();
        dragRef.current = { x: e.clientX, y: e.clientY, px: cam.pan.x, py: cam.pan.y, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = dragRef.current;
        if (d) {
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.abs(dx) + Math.abs(dy) > 6) {
            d.moved = true;
            setDragging(true);
            setHover(null);
            const pc = getController();
            if (pc) pc.follow = false;
          }
          if (d.moved) {
            const z = camera.get().zoom;
            camera.set({ zoom: z, pan: clampPan({ x: d.px + dx, y: d.py + dy }, z), smooth: false });
            return;
          }
        }
        updatePointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
      }}
      onPointerUp={(e) => {
        const d = dragRef.current;
        dragRef.current = null;
        setDragging(false);
        if (!d || d.moved) return;
        click(e.clientX, e.clientY);
      }}
      onPointerCancel={() => {
        dragRef.current = null;
        setDragging(false);
      }}
      onPointerLeave={() => {
        if (!dragRef.current) {
          setHover(null);
          setPreview(null);
          setHoverChunk(null);
        }
      }}
      onWheel={(e) => {
        const now = performance.now();
        if (now - wheelRef.current < 160 || Math.abs(e.deltaY) < 2) return;
        wheelRef.current = now;
        const view = viewRef.current;
        if (!view) return;
        const cam = camera.get();
        const next = stepZoom(cam.zoom, e.deltaY < 0 ? 1 : -1);
        if (next === cam.zoom) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const { w, h } = view.size();
        const wx = (sx - w / 2 - cam.pan.x) / cam.zoom + WORLD_W / 2;
        const wy = (sy - h / 2 - cam.pan.y) / cam.zoom + WORLD_H / 2;
        camera.set({
          zoom: next,
          pan: clampPan({ x: sx - w / 2 - (wx - WORLD_W / 2) * next, y: sy - h / 2 - (wy - WORLD_H / 2) * next }, next),
          smooth: true,
        });
      }}
    >
      <CameraIslandView
        ref={viewRef}
        objects={objects}
        night={night}
        hoverUid={hover && hover.uid !== "player" ? hover.uid : null}
        smoothCamera={!dragging}
        terrainKey={terrainKey}
        overlay={overlay}
        npcs={npcs}
        shells={shells}
        between={<PlayerSprite variant={player.variant} color={player.color} glow={hover?.uid === "player"} />}
      >
        {!mapMode &&
          ZONE_LABELS.map((z) => (
            <span key={z.text} className="zone-label" style={{ left: z.x, top: z.y }}>
              {z.text}
            </span>
          ))}

        {territoryLabels.map((t) => (
          <span
            key={t.key}
            className={`owner-label ${t.you ? "is-you" : ""}`}
            style={{ left: t.x, top: t.y, ["--owner" as string]: t.color }}
          >
            <i />
            {t.name}
          </span>
        ))}

        {mapMode &&
          [...claimable].map((key) => {
            const c = chunkCenter(key);
            return (
              <button
                key={key}
                className={`claim-marker ${selectedChunk === key ? "active" : ""}`}
                style={{ left: c.x, top: c.y }}
                onClick={() => onChunk(key)}
                aria-label={land.length ? "Expand into this chunk" : "Claim this chunk"}
              >
                +
              </button>
            );
          })}

        {survey && surveySpot && <SurveyLabel survey={survey} spot={surveySpot} />}

        <PlayerTag name={player.name} />

        {near && !selected && !mapMode && byUid.get(near) && (
          <button
            className="interact-prompt"
            style={{
              left: byUid.get(near)!.x,
              top: byUid.get(near)!.y - spriteDef(byUid.get(near)!.type).h * PX + 6,
            }}
            onClick={() => gather(near)}
          >
            <kbd>E</kbd>
            {HARVEST[byUid.get(near)!.type]?.verb ?? "Use"}
          </button>
        )}

        {floats.map((f) => (
          <span key={f.id} className="float-text" style={{ left: f.x, top: f.y }}>
            {f.text}
          </span>
        ))}

        {marker && <span key={marker.id} className="walk-marker" style={{ left: marker.x, top: marker.y }} />}

        {landmarks.map((o) => {
          if (o.terrain) {
            return (
              <button
                key={o.uid}
                className="world-focus"
                style={{ left: o.x - 60, top: o.y - 30, width: 120, height: 60 }}
                onFocus={() => setHover({ uid: o.uid, x: -1, y: -1 })}
                onBlur={() => setHover(null)}
                onClick={() => onInspect(o)}
                aria-label={`Inspect ${o.name}`}
              />
            );
          }
          const s = getSprite(o.type, variantFor(o.uid, o.type, o.variant));
          const def = spriteDef(o.type);
          return (
            <button
              key={o.uid}
              className="world-focus"
              style={{
                left: o.x - def.ax * PX,
                top: o.y - def.ay * PX,
                width: (s.w - 4) * PX,
                height: (s.h - 4) * PX,
              }}
              onFocus={() => setHover({ uid: o.uid, x: -1, y: -1 })}
              onBlur={() => setHover(null)}
              onClick={() => (o.uid.startsWith("flag-") ? onChunk(chunkAt(o.x, o.y)) : onInspect(o))}
              aria-label={`Inspect ${o.name}`}
            />
          );
        })}

        {selected && preview && (
          <div
            className={`placement-preview ${preview.ok ? "valid" : "invalid"}`}
            style={{ left: preview.x, top: preview.y }}
          >
            <span className="placement-tile" style={{ width: Math.max(30, sizeOf(selected.id) * 0.9) }} />
            <PixelObject type={selected.id} night={night} scale={PX} anchored />
          </div>
        )}
      </CameraIslandView>

      {hoverName && hover && hover.x >= 0 && !dragging && (
        <div className="world-tooltip" style={{ left: hover.x, top: hover.y }}>
          {hoverName}
        </div>
      )}
    </main>
  );
}

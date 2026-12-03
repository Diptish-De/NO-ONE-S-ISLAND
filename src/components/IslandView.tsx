import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { camera } from "../game/camera";
import { useStore } from "../game/store";
import type { PanOffset } from "../types/island";
import {
  WorldRenderer,
  oceanBackground,
  type Npc,
  type RenderableObject,
  type Shell,
} from "../world/renderer";
import { WORLD_H, WORLD_W } from "../world/space";

export interface IslandViewHandle {
  hitTest(wx: number, wy: number): string | null;
  /** Converts a client (screen) point into world units, honouring any camera tween. */
  toWorld(clientX: number, clientY: number): { x: number; y: number };
  size(): { w: number; h: number };
  renderer(): WorldRenderer | null;
}

export interface LandOverlay {
  key: string;
  paint(ctx: CanvasRenderingContext2D): void;
}

interface IslandViewProps {
  objects: RenderableObject[];
  zoom: number;
  pan: PanOffset;
  night: boolean;
  hoverUid?: string | null;
  smoothCamera?: boolean;
  animate?: boolean;
  className?: string;
  /** Repaint the ground when this changes (land raised from the sea). */
  terrainKey?: number;
  overlay?: LandOverlay | null;
  npcs?: Npc[];
  shells?: Shell[];
  /** Rendered between the objects and the layer of things standing in front: the avatar. */
  between?: ReactNode;
  children?: ReactNode;
}

export const IslandView = forwardRef<IslandViewHandle, IslandViewProps>(function IslandView(
  {
    objects,
    zoom,
    pan,
    night,
    hoverUid = null,
    smoothCamera = true,
    animate = true,
    className = "",
    terrainKey = 0,
    overlay = null,
    npcs,
    shells,
    between,
    children,
  },
  ref
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const terrainRef = useRef<HTMLCanvasElement>(null);
  const waterRef = useRef<HTMLCanvasElement>(null);
  const landRef = useRef<HTMLCanvasElement>(null);
  const objectsRef = useRef<HTMLCanvasElement>(null);
  const occluderRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<WorldRenderer | null>(null);
  const firstNight = useRef(night);
  const paintedTerrain = useRef(terrainKey);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useLayoutEffect(() => {
    const renderer = new WorldRenderer(
      {
        terrain: terrainRef.current!,
        water: waterRef.current!,
        objects: objectsRef.current!,
        occluder: occluderRef.current!,
        fx: fxRef.current!,
      },
      animate
    );
    renderer.onBackground = (color) => {
      if (rootRef.current) rootRef.current.style.backgroundColor = color;
    };
    renderer.setNight(firstNight.current, true);
    rendererRef.current = renderer;
    renderer.start();
    return () => {
      renderer.stop();
      rendererRef.current = null;
    };
  }, [animate]);

  useEffect(() => {
    if (paintedTerrain.current === terrainKey) return;
    paintedTerrain.current = terrainKey;
    rendererRef.current?.refreshTerrain();
  }, [terrainKey]);

  useEffect(() => {
    rendererRef.current?.setObjects(objects);
  }, [objects]);

  useEffect(() => {
    rendererRef.current?.setNight(night);
  }, [night]);

  useEffect(() => {
    rendererRef.current?.setHover(hoverUid);
  }, [hoverUid]);

  useEffect(() => {
    rendererRef.current?.setNpcs(npcs ?? []);
  }, [npcs]);

  useEffect(() => {
    rendererRef.current?.setShells(shells ?? []);
  }, [shells]);

  const overlayKey = overlay ? `${overlay.key}|${terrainKey}` : "";
  useEffect(() => {
    const canvas = landRef.current!;
    const ctx = canvas.getContext("2d")!;
    if (canvas.width !== terrainRef.current!.width) {
      canvas.width = terrainRef.current!.width;
      canvas.height = terrainRef.current!.height;
    }
    if (overlay) overlay.paint(ctx);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
    // overlayKey captures everything the painter reads.
  }, [overlayKey]);

  useEffect(() => {
    const el = rootRef.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useImperativeHandle(ref, () => ({
    hitTest: (wx, wy) => rendererRef.current?.hitTest(wx, wy) ?? null,
    toWorld: (clientX, clientY) => {
      const r = stageRef.current!.getBoundingClientRect();
      const k = r.width / WORLD_W;
      return { x: (clientX - r.left) / k, y: (clientY - r.top) / k };
    },
    size: () => size,
    renderer: () => rendererRef.current,
  }));

  const dpr = window.devicePixelRatio || 1;
  const tx = Math.round((size.w / 2 + pan.x - (WORLD_W / 2) * zoom) * dpr) / dpr;
  const ty = Math.round((size.h / 2 + pan.y - (WORLD_H / 2) * zoom) * dpr) / dpr;

  return (
    <div
      ref={rootRef}
      className={`island-view ${className}`}
      style={{ backgroundColor: oceanBackground(firstNight.current ? 1 : 0) }}
    >
      <div
        ref={stageRef}
        className={`world-stage ${smoothCamera ? "smooth" : ""}`}
        style={
          {
            transform: `translate(${tx}px, ${ty}px) scale(${zoom})`,
            "--inv": 1 / zoom,
          } as CSSProperties
        }
      >
        <canvas ref={terrainRef} className="world-layer" />
        <canvas ref={waterRef} className="world-layer" />
        <canvas ref={landRef} className="world-layer" />
        <canvas ref={objectsRef} className="world-layer" />
        {between}
        <canvas ref={occluderRef} className="world-layer" />
        <canvas ref={fxRef} className="world-layer" />
        {children}
      </div>
    </div>
  );
});

type CameraViewProps = Omit<IslandViewProps, "zoom" | "pan">;

/** An IslandView driven by the shared camera store (re-renders only itself as the camera moves). */
export const CameraIslandView = forwardRef<IslandViewHandle, CameraViewProps>(function CameraIslandView(
  props,
  ref
) {
  const cam = useStore(camera);
  return (
    <IslandView
      ref={ref}
      {...props}
      zoom={cam.zoom}
      pan={cam.pan}
      smoothCamera={props.smoothCamera !== false && cam.smooth}
    />
  );
});

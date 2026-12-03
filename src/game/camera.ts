import type { PanOffset } from "../types/island";
import { WORLD_H, WORLD_W, fitZoom } from "../world/space";
import { createStore } from "./store";

export interface CameraState {
  zoom: number;
  pan: PanOffset;
  /** Animate the move (button presses) or jump (drags, following the avatar). */
  smooth: boolean;
}

/** Home camera: the island centred between the top bar and the build bar. */
export function homePan(zoom: number): PanOffset {
  return { x: 0, y: -Math.round(4 + 26 * zoom) };
}

export function clampPan(p: PanOffset, zoom: number): PanOffset {
  return {
    x: Math.round(Math.max(-760 * zoom, Math.min(760 * zoom, p.x))),
    y: Math.round(Math.max(-560 * zoom, Math.min(560 * zoom, p.y))),
  };
}

/** Pan that puts a world point at the centre of the view (a little above, for the HUD). */
export function panToward(x: number, y: number, zoom: number): PanOffset {
  return clampPan({ x: (WORLD_W / 2 - x) * zoom, y: (WORLD_H / 2 - y) * zoom - 12 }, zoom);
}

const startZoom = fitZoom(window.innerWidth, window.innerHeight);

export const camera = createStore<CameraState>({
  zoom: startZoom,
  pan: homePan(startZoom),
  smooth: true,
});

export function setCamera(zoom: number, pan: PanOffset, smooth = true) {
  camera.set({ zoom, pan: clampPan(pan, zoom), smooth });
}

// Coordinate spaces
// -----------------
// World units: the 1200 x 822 space objects, saves and discovery spots use.
// Art pixels:  one pixel of pixel art. One art pixel = PX world units.
// The art canvas is larger than the world so the ocean (and its islets and
// clouds) extends past the island in every direction.

export const PX = 3;
export const WORLD_W = 1200;
export const WORLD_H = 822;

export const OX = 300; // art-pixel position of world (0, 0)
export const OY = 233;
export const ART_W = 1000;
export const ART_H = 740;

export const STAGE_LEFT = -OX * PX;
export const STAGE_TOP = -OY * PX;

/** Land is owned in square chunks: 96 world units, 32 art pixels a side. */
export const CHUNK = 96;

export const toArtX = (wx: number) => Math.floor(wx / PX) + OX;
export const toArtY = (wy: number) => Math.floor(wy / PX) + OY;
export const toWorldX = (ax: number) => (ax - OX) * PX + PX / 2;
export const toWorldY = (ay: number) => (ay - OY) * PX + PX / 2;

/** Zoom levels that keep every art pixel an exact number of device pixels. */
export function zoomLevels(dpr = window.devicePixelRatio || 1): number[] {
  const levels: number[] = [];
  for (let s = 1; s <= 16; s++) {
    const z = s / (PX * dpr);
    if (z >= 0.24 && z <= 2.4) levels.push(z);
  }
  return levels;
}

export function fitZoom(viewW: number, viewH: number): number {
  const levels = zoomLevels();
  // Narrow portrait screens may crop the island's tips a little in exchange for detail.
  const widthBudget = viewW < 600 ? viewW + 140 : viewW - 32;
  const target = Math.min(widthBudget / 1020, (viewH - 150) / 700);
  let best = levels[0];
  for (const z of levels) if (z <= target) best = z;
  return best;
}

export function stepZoom(zoom: number, dir: 1 | -1): number {
  const levels = zoomLevels();
  let idx = 0;
  let bestDiff = Infinity;
  levels.forEach((z, i) => {
    const diff = Math.abs(z - zoom);
    if (diff < bestDiff) {
      bestDiff = diff;
      idx = i;
    }
  });
  return levels[Math.max(0, Math.min(levels.length - 1, idx + dir))];
}

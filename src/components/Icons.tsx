import { useEffect, useRef, type CSSProperties } from "react";
import type { IconName } from "../types/island";
import { getAvatarSprite, getSprite, type Sprite } from "../world/sprites";

/* Pixel icons: each is a tiny character grid rendered as crisp SVG rects. */
const ICONS: Record<IconName, string[]> = {
  plus: ["........", "...##...", "...##...", ".######.", ".######.", "...##...", "...##...", "........"],
  minus: ["........", "........", "........", ".######.", ".######.", "........", "........", "........"],
  close: ["........", ".##..##.", ".######.", "..####..", "..####..", ".######.", ".##..##.", "........"],
  chevron: ["........", "..##....", "..###...", "...###..", "...###..", "..###...", "..##....", "........"],
  arrow: ["........", "....##..", ".....##.", "########", "########", ".....##.", "....##..", "........"],
  sound: ["...#.....", "..##...#.", "####.#..#", "####..#.#", "####..#.#", "####.#..#", "..##...#.", "...#....."],
  mute: ["...#.....", "..##.....", "####.#..#", "####..##.", "####..##.", "####.#..#", "..##.....", "...#....."],
  sun: ["....#....", ".#.....#.", "...###...", "..#####..", "#.#####.#", "..#####..", "...###...", ".#.....#.", "....#...."],
  moon: ["...###...", "..###..#.", ".###.....", ".###.....", ".###.....", ".####....", "..######.", "...####..", "........."],
  bell: ["....#....", "...###...", "..#####..", "..#####..", "..#####..", ".#######.", "#########", ".........", "...###..."],
  user: ["...###...", "..#####..", "..#####..", "...###...", ".........", ".#######.", "#########", "#########", "........."],
  target: ["....#....", "..#####..", ".#..#..#.", ".#.....#.", "###.#.###", ".#.....#.", ".#..#..#.", "..#####..", "....#...."],
  undo: [".........", "..#......", ".##......", "########.", ".##.....#", "..#.....#", "........#", "...#####.", "........."],
  compass: ["....#....", "....#....", "...###...", "..#####..", "####.####", "..#####..", "...###...", "....#....", "....#...."],
  flag: [".#.......", ".#####...", ".######..", ".#######.", ".######..", ".#.......", ".#.......", ".#.......", "###......"],
  grid: ["#########", "#...#...#", "#...#...#", "#########", "#...#...#", "#...#...#", "#########"],
  check: [".......##", "......##.", "##...##..", ".##.##...", "..###....", "...#....."],
  clock: ["..#####..", ".#.....#.", "#...#...#", "#...#...#", "#...###.#", "#.......#", ".#.....#.", "..#####.."],
  lock: ["..###..", ".#...#.", ".#...#.", "#######", "###.###", "###.###", "#######"],
  star: ["....#....", "...###...", "#########", ".#######.", "..#####..", ".###.###.", ".##...##."],
  walk: ["..##.....", "..##.....", ".####....", "#.##.#...", "..##.....", ".#..#....", "#....#..."],
  hammer: [".#####...", "#######..", ".#####...", "...###...", "....##...", ".....##..", "......##.", ".......##", "........#"],
};

const pathCache = new Map<IconName, string>();

function iconPath(name: IconName): string {
  const hit = pathCache.get(name);
  if (hit) return hit;
  let d = "";
  ICONS[name].forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (row[x] !== "#") {
        x++;
        continue;
      }
      let end = x;
      while (end < row.length && row[end] === "#") end++;
      d += `M${x} ${y}h${end - x}v1h-${end - x}z`;
      x = end;
    }
  });
  pathCache.set(name, d);
  return d;
}

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const rows = ICONS[name];
  const w = rows[0].length;
  const h = rows.length;
  const cell = Math.max(1, Math.round(size / Math.max(w, h)));
  return (
    <svg
      className="pixel-icon"
      width={w * cell}
      height={h * cell}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={iconPath(name)} />
    </svg>
  );
}

/* Sprites ------------------------------------------------------------ */

function SpriteCanvas({
  sprite,
  scale,
  anchored,
  className = "",
  style,
}: {
  sprite: Sprite;
  scale: number;
  anchored?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = sprite.w;
    c.height = sprite.h;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, sprite.w, sprite.h);
    ctx.drawImage(sprite.canvas, 0, 0);
  }, [sprite]);
  return (
    <canvas
      ref={ref}
      className={`pixel-sprite ${className}`}
      aria-hidden="true"
      style={{
        width: sprite.w * scale,
        height: sprite.h * scale,
        ...(anchored
          ? { position: "absolute", left: -sprite.ax * scale, top: -sprite.ay * scale }
          : null),
        ...style,
      }}
    />
  );
}

function fitScale(sprite: Sprite, fit: number, max = 4) {
  return Math.max(1, Math.min(max, Math.floor(fit / Math.max(sprite.w, sprite.h))));
}

export function PixelObject({
  type,
  variant = 0,
  night = false,
  scale,
  fit,
  maxScale = 4,
  anchored,
  className,
}: {
  type: string;
  variant?: number;
  night?: boolean;
  scale?: number;
  fit?: number;
  maxScale?: number;
  anchored?: boolean;
  className?: string;
}) {
  const sprite = getSprite(type, variant, night);
  const s = scale ?? (fit ? fitScale(sprite, fit, maxScale) : 3);
  return <SpriteCanvas sprite={sprite} scale={s} anchored={anchored} className={className} />;
}

export function PixelAvatar({
  variant = 0,
  color = "#F28D79",
  scale = 2,
  className,
}: {
  variant?: number;
  color?: string;
  scale?: number;
  className?: string;
}) {
  return (
    <SpriteCanvas
      sprite={getAvatarSprite(variant, color, 0)}
      scale={scale}
      className={`pixel-avatar ${className ?? ""}`}
    />
  );
}

export function BrandMark({ scale = 2 }: { scale?: number }) {
  return <SpriteCanvas sprite={getSprite("brand")} scale={scale} className="brand-mark" />;
}

import type { LevelInfo, Resources } from "../game/land";
import { Icon, PixelObject } from "./Icons";

interface ResourceBarProps {
  res: Resources;
  level: LevelInfo;
  xp: number;
  land: number;
  onLand: () => void;
}

/** Your level, supplies and land: the strip under the top bar. */
export function ResourceBar({ res, level, xp, land, onLand }: ResourceBarProps) {
  const toNext = level.next === null ? "Max level" : `${level.next - xp} XP to level ${level.level + 1}`;
  return (
    <div className="resource-bar px-dark" aria-label="Your level and supplies">
      <div className="level-chip" title={`Level ${level.level} · ${toNext}`}>
        <span className="level-star">
          <Icon name="star" size={18} />
          <b>{level.level}</b>
        </span>
        <span className="level-meter" aria-label={toNext}>
          <i style={{ width: `${Math.round(level.progress * 100)}%` }} />
        </span>
      </div>
      <span className="res" title="Wood: chop trees in the wild">
        <PixelObject type="icon_wood" scale={2} />
        <b key={res.wood}>{res.wood}</b>
      </span>
      <span className="res" title="Stone: break rocks in the wild">
        <PixelObject type="icon_stone" scale={2} />
        <b key={res.stone}>{res.stone}</b>
      </span>
      <span className="res" title="Shells: pick them up on the beach">
        <PixelObject type="icon_shell" scale={2} />
        <b key={res.shells}>{res.shells}</b>
      </span>
      <button className="res land-count" onClick={onLand} title="Your land (L)">
        <Icon name="grid" size={16} />
        <b key={land}>
          {land}/{level.cap}
        </b>
      </button>
    </div>
  );
}

import {
  SEA_LEVEL,
  LAND_CAP,
  expansionCost,
  formatTime,
  plotName,
  type LevelInfo,
  type Resources,
  type Survey,
} from "../game/land";
import { Icon } from "./Icons";
import { CostChips } from "./DeedCard";

interface LandPanelProps {
  land: string[];
  level: LevelInfo;
  res: Resources;
  survey: Survey | null;
  now: number;
  onClose: () => void;
}

/** The land map's summary: what you hold, what the next chunk costs, and the rules. */
export function LandPanel({ land, level, res, survey, now, onClose }: LandPanelProps) {
  const full = land.length >= level.cap;
  const nextCap = level.level < LAND_CAP.length ? LAND_CAP[level.level] : null;

  return (
    <section className="land-panel px-panel" aria-label="Land map">
      <header className="tray-head">
        <div>
          <p className="eyebrow">Land map · L</p>
          <h2>{land.length ? "Your land" : "Find your spot"}</h2>
        </div>
        <div className="land-stats">
          <span>
            <b>
              {land.length}/{level.cap}
            </b>
            chunks
          </span>
          <span>
            <b>{level.level}</b>
            level
          </span>
        </div>
        <button className="px-btn icon-only small" onClick={onClose} aria-label="Close land map">
          <Icon name="close" size={14} />
        </button>
      </header>

      {!land.length && (
        <p className="land-copy">
          Every chunk belongs to a neighbour, to everyone, or to nobody yet. Dashed chunks are wild. Walk into one and
          plant your flag: <strong>your first chunk is free.</strong>
        </p>
      )}

      {land.length > 0 && survey && (
        <div className="land-survey">
          <span>
            <Icon name="clock" size={14} /> {survey.sea ? "Raising" : "Surveying"} plot {plotName(survey.key)}
          </span>
          <i>
            <i style={{ width: `${Math.min(100, ((now - survey.start) / (survey.end - survey.start)) * 100)}%` }} />
          </i>
          <small>{formatTime(survey.end - now)} left</small>
        </div>
      )}

      {land.length > 0 && !survey && (
        <div className="land-next">
          <span className="land-next-label">Next chunk</span>
          <CostChips cost={expansionCost(land.length, false)} res={res} />
          {full ? (
            <p className="land-note warn">
              <Icon name="lock" size={12} /> You hold all you can for now.
              {nextCap ? ` Reach level ${level.level + 1} to hold ${nextCap}.` : ""}
            </p>
          ) : (
            <p className="land-note">Tap a glowing + next to your land. Stand in it or beside it to survey.</p>
          )}
        </div>
      )}

      <ul className="land-rules">
        <li>
          <Icon name="grid" size={12} /> Grow one chunk at a time, always touching your land
        </li>
        <li>
          <Icon name="clock" size={12} /> One survey at a time, and each takes longer
        </li>
        <li>
          <Icon name="star" size={12} />{" "}
          {level.level >= SEA_LEVEL ? "You can raise land from the sea" : `Raise land from the sea at level ${SEA_LEVEL}`}
        </li>
      </ul>

      <div className="land-legend" aria-hidden="true">
        <span className="you">You</span>
        <span className="neighbour">Neighbours</span>
        <span className="commons">Everyone&apos;s</span>
        <span className="wild">Wild</span>
      </div>
    </section>
  );
}

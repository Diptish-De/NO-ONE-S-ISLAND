import { useEffect, useState } from "react";
import { ACTIVITY_AVATAR_COLORS, DEMO_ACTIVITY } from "../data/islandData";
import { Icon, PixelAvatar } from "./Icons";

interface ActivityPanelProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  showTicker: boolean;
}

export function ActivityPanel({ open, setOpen, showTicker }: ActivityPanelProps) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setIdx((i) => (i + 1) % DEMO_ACTIVITY.length), 4200);
    return () => window.clearInterval(id);
  }, []);

  const entry = DEMO_ACTIVITY[idx];

  return (
    <>
      {!open && showTicker && (
        <button className="activity-ticker px-dark" onClick={() => setOpen(true)} key={idx}>
          <span className="live-dot" />
          <span className="ticker-text">
            <strong>{entry.actor}</strong> {entry.action}
          </span>
          <small>{entry.timeAgo}</small>
        </button>
      )}

      <aside className={`activity-panel px-panel ${open ? "open" : ""}`} aria-hidden={!open}>
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Demo activity</p>
            <h2>What&apos;s happening?</h2>
          </div>
          <button
            className="px-btn icon-only small"
            onClick={() => setOpen(false)}
            aria-label="Close activity"
            tabIndex={open ? 0 : -1}
          >
            <Icon name="close" size={14} />
          </button>
        </div>

        <ul className="activity-list">
          {DEMO_ACTIVITY.map((e, i) => (
            <li key={e.actor}>
              <span className="activity-avatar">
                <PixelAvatar variant={i % 4} color={ACTIVITY_AVATAR_COLORS[i % 3]} scale={2} />
              </span>
              <p>
                <strong>{e.actor}</strong> {e.action}
                <small>{e.timeAgo} ago</small>
              </p>
            </li>
          ))}
        </ul>

        <div className="stat-row">
          <div>
            <strong>24</strong>
            <span>contributors today</span>
          </div>
          <div>
            <strong>147</strong>
            <span>things placed</span>
          </div>
          <div>
            <strong>38</strong>
            <span>messages left</span>
          </div>
        </div>

        <p className="prototype-label">Prototype data · not live</p>
      </aside>
    </>
  );
}

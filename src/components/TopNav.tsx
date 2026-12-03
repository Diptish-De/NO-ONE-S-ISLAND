import { BrandMark, Icon, PixelAvatar } from "./Icons";

interface TopNavProps {
  sound: boolean;
  setSound: (value: boolean) => void;
  night: boolean;
  setNight: (value: boolean) => void;
  onProfile: () => void;
  onActivity: () => void;
  nickname: string;
  avatar: number;
  color: string;
}

export function TopNav({
  sound,
  setSound,
  night,
  setNight,
  onProfile,
  onActivity,
  nickname,
  avatar,
  color,
}: TopNavProps) {
  return (
    <header className="top-nav">
      <div className="brand-plaque px-panel">
        <BrandMark scale={2} />
        <div>
          <strong>No One&apos;s Island</strong>
          <small>
            World 001 <i /> 128 demo visitors <i /> Nowhere, Pacific
          </small>
        </div>
      </div>

      <div className="nav-actions">
        <button
          className={`px-btn time-toggle ${night ? "is-night" : ""}`}
          onClick={() => setNight(!night)}
          aria-pressed={night}
          aria-label={night ? "Switch to daytime" : "Switch to night-time"}
        >
          <Icon name={night ? "moon" : "sun"} />
          <span>{night ? "Night" : "Day"}</span>
        </button>
        <button
          className="px-btn icon-only"
          onClick={() => setSound(!sound)}
          aria-pressed={!sound}
          aria-label={sound ? "Mute sound" : "Unmute sound"}
        >
          <Icon name={sound ? "sound" : "mute"} />
        </button>
        <button className="px-btn icon-only activity-button" onClick={onActivity} aria-label="Island activity">
          <Icon name="bell" />
          <i className="badge-dot" />
        </button>
        <button className="px-btn profile-chip" onClick={onProfile} aria-label="Your visitor profile">
          <PixelAvatar variant={avatar} color={color} scale={2} />
          <span>{nickname || "Wanderer"}</span>
        </button>
      </div>
    </header>
  );
}

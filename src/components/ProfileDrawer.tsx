import { AVATAR_COLORS } from "../data/islandData";
import { Icon, PixelAvatar } from "./Icons";

interface ProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  nickname: string;
  setNickname: (value: string) => void;
  avatar: number;
  setAvatar: (value: number) => void;
  color: string;
  setColor: (value: string) => void;
  placed: number;
  messages: number;
  land: number;
  level: number;
}

export function ProfileDrawer({
  open,
  onClose,
  nickname,
  setNickname,
  avatar,
  setAvatar,
  color,
  setColor,
  placed,
  messages,
  land,
  level,
}: ProfileDrawerProps) {
  return (
    <div className={`drawer-backdrop ${open ? "open" : ""}`} onMouseDown={onClose} aria-hidden={!open}>
      <section
        className="profile-drawer px-panel"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Your little corner"
      >
        <div className="panel-heading">
          <div>
            <p className="eyebrow">Anonymous visitor</p>
            <h2>Your little corner</h2>
          </div>
          <button className="px-btn icon-only small" onClick={onClose} aria-label="Close profile" tabIndex={open ? 0 : -1}>
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="profile-stage">
          <PixelAvatar variant={avatar} color={color} scale={6} />
        </div>

        <label className="field">
          <span>What should the island call you?</span>
          <input
            className="px-input"
            maxLength={20}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            tabIndex={open ? 0 : -1}
          />
        </label>

        <span className="field-label">Choose a wanderer</span>
        <div className="avatar-options">
          {[0, 1, 2, 3].map((variant) => (
            <button
              key={variant}
              className={`option-slot ${variant === avatar ? "selected" : ""}`}
              onClick={() => setAvatar(variant)}
              aria-label={`Wanderer style ${variant + 1}`}
              aria-pressed={variant === avatar}
              tabIndex={open ? 0 : -1}
            >
              <PixelAvatar variant={variant} color={color} scale={3} />
            </button>
          ))}
        </div>

        <span className="field-label">Pick a colour</span>
        <div className="color-options">
          {AVATAR_COLORS.map((swatch) => (
            <button
              key={swatch}
              aria-label={`Colour ${swatch}`}
              aria-pressed={swatch === color}
              className={swatch === color ? "selected" : ""}
              style={{ background: swatch }}
              onClick={() => setColor(swatch)}
              tabIndex={open ? 0 : -1}
            />
          ))}
        </div>

        <div className="stat-row">
          <div>
            <strong>{placed}</strong>
            <span>things placed</span>
          </div>
          <div>
            <strong>{land}</strong>
            <span>chunks of land</span>
          </div>
          <div>
            <strong>{level}</strong>
            <span>island level</span>
          </div>
        </div>

        <div className="favorite-zone">
          <span>Messages in bottles</span>
          <strong>{messages ? `${messages} left on the shore` : "None yet"}</strong>
          <small>Someone will find them.</small>
        </div>

        <button className="px-btn primary wide" onClick={onClose} tabIndex={open ? 0 : -1}>
          Save my visitor
        </button>
      </section>
    </div>
  );
}

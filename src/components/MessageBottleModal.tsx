import { useState } from "react";
import { Icon, PixelObject } from "./Icons";

interface MessageBottleModalProps {
  onCancel: () => void;
  onSave: (message: string) => void;
}

export function MessageBottleModal({ onCancel, onSave }: MessageBottleModalProps) {
  const [message, setMessage] = useState("");

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <section
        className="message-modal px-panel"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Write a message in a bottle"
      >
        <button className="px-btn icon-only small modal-close" onClick={onCancel} aria-label="Close">
          <Icon name="close" size={14} />
        </button>

        <div className="bottle-animation" aria-hidden="true">
          <PixelObject type="bottle" scale={6} />
        </div>

        <p className="eyebrow">A note for later</p>
        <h2>What should the ocean keep?</h2>
        <p className="modal-lede">Leave a few words for someone you may never meet.</p>

        <label className="letter">
          <textarea
            autoFocus
            maxLength={120}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Somewhere, someone is also looking at this ocean."
          />
          <span>{message.length} / 120</span>
        </label>

        <div className="modal-actions">
          <button className="text-button" onClick={onCancel}>
            Cancel
          </button>
          <button className="px-btn primary" disabled={!message.trim()} onClick={() => onSave(message.trim())}>
            Seal the bottle
          </button>
        </div>
      </section>
    </div>
  );
}

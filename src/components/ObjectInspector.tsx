import type { WorldObject } from "../types/island";
import { variantFor } from "../world/sprites";
import { terrainAt, T } from "../world/terrain";
import { Icon, PixelObject } from "./Icons";

interface ObjectInspectorProps {
  object: WorldObject;
  night: boolean;
  landNote: string;
  onClose: () => void;
}

export function ObjectInspector({ object, night, landNote, onClose }: ObjectInspectorProps) {
  const ground = terrainAt(object.x, object.y);
  const groundClass = ground === T.SAND ? "sand" : ground === T.PATH || ground === T.PLAZA ? "path" : "grass";

  return (
    <aside className="inspector px-panel" aria-label={object.name}>
      <button className="px-btn icon-only small inspector-close" onClick={onClose} aria-label="Close">
        <Icon name="close" size={14} />
      </button>

      <div className={`inspector-art ground-${object.terrain ? "water" : groundClass} ${night ? "is-night" : ""}`}>
        {!object.terrain && (
          <PixelObject
            type={object.type}
            variant={variantFor(object.uid, object.type, object.variant)}
            night={night}
            fit={104}
            maxScale={6}
          />
        )}
      </div>

      <p className="eyebrow">{landNote}</p>
      <h2>{object.name}</h2>
      <blockquote>“{object.description}”</blockquote>

      <dl className="inspector-meta">
        <div>
          <dt>Placed by</dt>
          <dd>{object.creator}</dd>
        </div>
        <div>
          <dt>Built</dt>
          <dd>{object.built}</dd>
        </div>
      </dl>

      {object.message && (
        <div className="bottle-note">
          <span>A note from the sea</span>
          <p>“{object.message}”</p>
        </div>
      )}

      {!object.userPlaced && (
        <p className="keepsake">This belongs to another visitor. You can look, but it stays right here.</p>
      )}
    </aside>
  );
}

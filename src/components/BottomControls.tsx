import { Icon } from "./Icons";

interface BottomControlsProps {
  zoom: number;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
  undo: () => void;
  canUndo: boolean;
  explore: () => void;
}

export function BottomControls({ zoom, zoomIn, zoomOut, reset, undo, canUndo, explore }: BottomControlsProps) {
  return (
    <div className="map-controls">
      <button className="px-btn accent explore-btn" onClick={explore} title="Walk somewhere worth seeing">
        <Icon name="compass" />
        <span>Explore</span>
      </button>
      <div className="control-stack px-panel">
        <button onClick={zoomIn} aria-label="Zoom in">
          <Icon name="plus" size={16} />
        </button>
        <span className="zoom-level">{Math.round(zoom * 100)}%</span>
        <button onClick={zoomOut} aria-label="Zoom out">
          <Icon name="minus" size={16} />
        </button>
        <i />
        <button onClick={reset} aria-label="Find yourself" title="Find yourself">
          <Icon name="target" size={18} />
        </button>
        <button onClick={undo} disabled={!canUndo} aria-label="Undo your last placement">
          <Icon name="undo" size={18} />
        </button>
      </div>
    </div>
  );
}

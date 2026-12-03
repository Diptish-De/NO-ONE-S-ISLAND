import type { ReactNode } from "react";
import { BUILD_CATEGORIES, CATALOG } from "../data/islandData";
import type { CatalogItem, Category } from "../types/island";
import { Icon, PixelObject } from "./Icons";

interface BuildPanelProps {
  activeCategory: Category | null;
  setActiveCategory: (category: Category | null) => void;
  selected: CatalogItem | null;
  onSelect: (item: CatalogItem) => void;
  onCancel: () => void;
  night: boolean;
  mapMode: boolean;
  onToggleMap: () => void;
  landPanel: ReactNode;
  hasLand: boolean;
}

export function BuildPanel({
  activeCategory,
  setActiveCategory,
  selected,
  onSelect,
  onCancel,
  night,
  mapMode,
  onToggleMap,
  landPanel,
  hasLand,
}: BuildPanelProps) {
  const items = activeCategory ? CATALOG.filter((item) => item.category === activeCategory) : [];

  return (
    <div className="build-dock">
      {selected ? (
        <div className="placing-banner px-dark" role="status">
          <span className="placing-art">
            <PixelObject type={selected.id} night={night} fit={40} />
          </span>
          <div>
            <strong>Placing: {selected.name}</strong>
            <span>{selected.id === "bottle" ? "Any shore that isn't a neighbour's" : "Click a spot on your land"} · Esc to cancel</span>
          </div>
          <button className="px-btn small" onClick={onCancel}>
            Cancel
          </button>
        </div>
      ) : mapMode ? (
        landPanel
      ) : (
        activeCategory && (
          <section className="build-tray px-panel" aria-label={`${activeCategory} catalogue`}>
            <header className="tray-head">
              <div>
                <p className="eyebrow">{activeCategory}</p>
                <h2>Leave something behind</h2>
              </div>
              <p className="free-note">
                {hasLand ? "Building is free. Land takes work." : "Claim a chunk first: things go on your own land."}
              </p>
              <button
                className="px-btn icon-only small"
                onClick={() => setActiveCategory(null)}
                aria-label="Close catalogue"
              >
                <Icon name="close" size={14} />
              </button>
            </header>
            <div className="item-grid">
              {items.map((item) => (
                <button key={item.id} className="item-slot" onClick={() => onSelect(item)} title={item.hint}>
                  <span className="slot-art">
                    <PixelObject type={item.id} night={night} fit={96} />
                  </span>
                  <strong>{item.name}</strong>
                  <small>{item.hint}</small>
                </button>
              ))}
            </div>
          </section>
        )
      )}

      <nav className="build-bar px-panel" aria-label="Build categories">
        <button
          className={`cat-btn land-btn ${mapMode ? "active" : ""}`}
          aria-pressed={mapMode}
          onClick={() => {
            if (selected) onCancel();
            onToggleMap();
          }}
          title="Land map (L)"
        >
          <span className="cat-art">
            <PixelObject type="flag" variant={0} fit={34} />
          </span>
          <span className="cat-name">Land</span>
        </button>
        <span className="build-divider" aria-hidden="true" />
        {BUILD_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.name;
          return (
            <button
              key={cat.name}
              className={`cat-btn ${active ? "active" : ""}`}
              aria-pressed={active}
              onClick={() => {
                if (selected) onCancel();
                if (mapMode) onToggleMap();
                setActiveCategory(active ? null : cat.name);
              }}
            >
              <span className="cat-art">
                <PixelObject type={cat.sprite} fit={34} />
              </span>
              <span className="cat-name">{cat.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

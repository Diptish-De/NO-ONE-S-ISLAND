export type Category =
  | "Nature"
  | "Buildings"
  | "Decorations"
  | "Paths"
  | "Special";

export interface CatalogItem {
  id: string;
  name: string;
  category: Category;
  cost: number;
  size: number;
  hint: string;
}

export interface WorldObject {
  uid: string;
  type: string;
  x: number;
  y: number;
  name: string;
  creator: string;
  description: string;
  built: string;
  userPlaced?: boolean;
  message?: string;
  /** Sprite variant (roof colour, tree shape). Derived from uid when absent. */
  variant?: number;
  /** Background scenery: drawn and inspectable, but not keyboard-focusable. */
  ambient?: boolean;
  /** Part of the painted terrain (e.g. the pond) rather than a sprite. */
  terrain?: boolean;
}

export interface DiscoverySpot {
  x: number;
  y: number;
  title: string;
  copy: string;
}

export interface ActivityEntry {
  actor: string;
  action: string;
  timeAgo: string;
}

export interface PanOffset {
  x: number;
  y: number;
}

export interface ZoneLabel {
  text: string;
  x: number;
  y: number;
}

export type IconName =
  | "sound"
  | "mute"
  | "sun"
  | "moon"
  | "bell"
  | "minus"
  | "plus"
  | "target"
  | "undo"
  | "close"
  | "chevron"
  | "compass"
  | "user"
  | "hammer"
  | "arrow"
  | "flag"
  | "grid"
  | "check"
  | "clock"
  | "lock"
  | "star"
  | "walk";

export interface CategoryMeta {
  name: Category;
  sprite: string;
  label: string;
}

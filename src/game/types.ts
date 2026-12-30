import type { LauncherType } from "@/data/launchers";

export type Quality = "high" | "low";
export type CameraMode = "map" | "chase" | "impact";
export type Lang = "fa" | "en";

export interface Profile {
  coins: number;
  unlocked: string[];
  launchers: LauncherType[];
  unlimitedAccess: boolean;
  instantReload: boolean;
  /** Highest cleared wave per map id. */
  best: Record<string, number>;
  lang: Lang;
  muted: boolean;
  updatedAt: number;
}

export type LauncherState = "ready" | "arming" | "firing" | "reloading";

export interface LauncherView {
  id: number;
  type: LauncherType;
  ammo: string;
  level: number;
  state: LauncherState;
  /** 0..1 reload completion. */
  progress: number;
  hp: number;
  hasTarget: boolean;
  inRange: boolean;
}

export interface MissionResult {
  win: boolean;
  stars: number;
  reward: number;
  destroyed: number;
  fired: number;
  time: number;
}

export interface Toast {
  id: number;
  key: string;
  tone: "info" | "warn" | "good";
}

export interface HudState {
  screen: "loading" | "menu" | "play" | "error";
  paused: boolean;
  mapId: string;
  wave: number;
  camera: CameraMode;
  coins: number;
  launchers: LauncherView[];
  selected: number | null;
  placing: { type: LauncherType; valid: boolean; moving: boolean } | null;
  progress: number;
  goal: number;
  /** Named-target missions only. */
  objective: { done: number; total: number } | null;
  time: number;
  timeLimit: number;
  inFlight: number;
  incoming: number;
  /** The camera is following a launch or watching an impact. */
  riding: boolean;
  speed: 1 | 2;
  result: MissionResult | null;
  toast: Toast | null;
  thumbs: Record<string, string>;
  profile: Profile;
  sync: "local" | "server";
  touch: boolean;
}

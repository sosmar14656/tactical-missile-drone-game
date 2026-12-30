import type { WeaponCategory } from "./arsenal";

export type LauncherType = "tel" | "silo" | "catapult" | "swarm";

export interface LauncherSpec {
  type: LauncherType;
  accepts: WeaponCategory;
  cost: number;
  unlockCost: number;
  /** Rounds per trigger pull at each upgrade level. */
  salvo: [number, number, number];
  /** Seconds between rounds in one salvo. */
  interval: number;
  reloadScale: number;
  hp: number;
  footprint: number;
  defaultAmmo: string;
}

export const LAUNCHERS: Record<LauncherType, LauncherSpec> = {
  tel: { type: "tel", accepts: "missile", cost: 700, unlockCost: 0, salvo: [1, 1, 2], interval: 0.9, reloadScale: 1, hp: 120, footprint: 14, defaultAmmo: "fateh-110" },
  silo: { type: "silo", accepts: "missile", cost: 1600, unlockCost: 2400, salvo: [1, 2, 3], interval: 1.1, reloadScale: 0.8, hp: 420, footprint: 13, defaultAmmo: "fateh-110" },
  catapult: { type: "catapult", accepts: "drone", cost: 350, unlockCost: 0, salvo: [1, 1, 2], interval: 0.8, reloadScale: 0.7, hp: 80, footprint: 12, defaultAmmo: "shahed-136" },
  swarm: { type: "swarm", accepts: "drone", cost: 1100, unlockCost: 0, salvo: [5, 7, 9], interval: 0.32, reloadScale: 1.6, hp: 110, footprint: 14, defaultAmmo: "shahed-131" },
};

export const LAUNCHER_TYPES = Object.keys(LAUNCHERS) as LauncherType[];
export const STARTER_LAUNCHERS = LAUNCHER_TYPES.filter((t) => LAUNCHERS[t].unlockCost === 0);
export const MAX_LEVEL = 3;
export const MAX_LAUNCHERS = 10;

export const upgradeCost = (type: LauncherType, level: number) => Math.round(LAUNCHERS[type].cost * (level === 1 ? 0.8 : 1.4));
export const levelDamage = (level: number) => 1 + (level - 1) * 0.15;
export const levelReload = (level: number) => 1 - (level - 1) * 0.2;

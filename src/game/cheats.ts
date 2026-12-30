import type { Profile } from "./types";

const UNLIMITED_CODE = "io12";

export const isCheatCode = (input: string) => input.trim().toLowerCase() === UNLIMITED_CODE;

export function enableUnlimited(p: Profile): void {
  p.unlimitedAccess = true;
}

/** Earned unlocks and coins are untouched, so disabling restores them. */
export function disableUnlimited(p: Profile): void {
  p.unlimitedAccess = false;
  p.instantReload = false;
}

export const weaponUnlocked = (p: Profile, id: string) => p.unlimitedAccess || p.unlocked.includes(id);
export const launcherUnlocked = (p: Profile, type: string) => p.unlimitedAccess || (p.launchers as string[]).includes(type);
export const canAfford = (p: Profile, cost: number) => p.unlimitedAccess || p.coins >= cost;

/** Deducts coins unless unlimited access is active. */
export function spend(p: Profile, cost: number): boolean {
  if (p.unlimitedAccess) return true;
  if (p.coins < cost) return false;
  p.coins -= cost;
  return true;
}

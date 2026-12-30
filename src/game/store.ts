import { defaultProfile } from "./profile";
import type { HudState } from "./types";

export const initialHud = (): HudState => ({
  screen: "loading", paused: false, mapId: "saffron", wave: 1, camera: "chase", coins: 0, launchers: [], selected: null, placing: null,
  progress: 0, goal: 0.6, objective: null, time: 0, timeLimit: 420, inFlight: 0, incoming: 0, riding: false, speed: 1, result: null, toast: null, thumbs: {}, profile: defaultProfile(), sync: "local", touch: false,
});

/** Tiny external store: the engine writes, React subscribes. */
export class HudStore {
  private state = initialHud();
  private readonly subs = new Set<() => void>();

  get = (): HudState => this.state;

  set(patch: Partial<HudState>): void {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((f) => f());
  }

  subscribe = (f: () => void): (() => void) => {
    this.subs.add(f);
    return () => this.subs.delete(f);
  };
}

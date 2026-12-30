import { createContext, useContext, useSyncExternalStore } from "react";
import type { Game } from "@/game/Game";
import type { HudState, Lang } from "@/game/types";
import { STRINGS, type StringKey } from "./i18n";

export const GameContext = createContext<Game | null>(null);

export function useGame(): Game {
  const g = useContext(GameContext);
  if (!g) throw new Error("GameContext missing");
  return g;
}

export function useHud(): HudState {
  const { store } = useGame();
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export function useT(): { t: (k: StringKey) => string; lang: Lang } {
  const { lang } = useHud().profile;
  return { t: (k) => STRINGS[lang][k], lang };
}

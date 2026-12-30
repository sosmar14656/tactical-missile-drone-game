"use client";

import { useState } from "react";
import { MAPS, WAVES } from "@/data/maps";
import { useGame, useHud, useT } from "./context";
import { fmt } from "./i18n";
import { Icon } from "./icons";

export function MainMenu({ onCheat, onHelp }: { onCheat: () => void; onHelp: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  const { profile, mapId } = hud;
  const cleared = profile.best[mapId] ?? 0;
  const highest = profile.unlimitedAccess ? WAVES : Math.min(WAVES, cleared + 1);
  const [picked, setPicked] = useState<number | null>(null);
  const wave = Math.min(picked ?? highest, highest);
  return (
    <main className="pointer-events-none absolute inset-0 flex flex-col justify-end sm:justify-center">
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/75 to-ink/10 sm:bg-gradient-to-l sm:from-ink/95 sm:via-ink/60 sm:to-transparent ltr:sm:bg-gradient-to-r" />
      <div className="no-scroll safe-b pointer-events-auto relative max-h-dvh w-full overflow-y-auto px-5 pt-6 sm:max-w-lg sm:px-12">
        <h1 className="font-display text-[clamp(4rem,17vw,7.5rem)] leading-[0.95] text-bone short:text-6xl">{t("title")}</h1>
        <p className="mt-2 max-w-sm leading-7 text-bone/85">{t("tagline")}</p>

        <h2 className="mt-6 mb-2 text-sm font-bold text-sand">{t("chooseMap")}</h2>
        <ul className="thin-scroll max-h-[30dvh] overflow-y-auto border-y border-line sm:max-h-[36dvh] short:max-h-none">
          {MAPS.map((m) => (
            <li key={m.id} className="border-b border-line last:border-0">
              <button
                type="button"
                aria-pressed={m.id === mapId}
                onClick={() => {
                  setPicked(null);
                  game.previewMap(m.id);
                }}
                className={`flex min-h-14 w-full items-center gap-3 px-3 py-2 text-start transition-colors ${m.id === mapId ? "bg-sand text-ink" : "hover:bg-raised"}`}
              >
                <span className="flex-1">
                  <span className="block font-bold">{lang === "fa" ? m.nameFa : m.nameEn}</span>
                  <span className={`block text-sm ${m.id === mapId ? "text-ink/80" : "text-dim"}`}>{lang === "fa" ? m.briefFa : m.briefEn}</span>
                </span>
                <span className="text-sm tabular-nums" aria-hidden="true">
                  {fmt(profile.best[m.id] ?? 0, lang)}/{fmt(WAVES, lang)}
                </span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex items-center gap-2" role="group" aria-label={t("wave")}>
          <span className="me-1 text-sm font-bold text-sand">{t("wave")}</span>
          {Array.from({ length: WAVES }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" disabled={n > highest} aria-pressed={n === wave} onClick={() => setPicked(n)} className={`btn btn-icon tabular-nums ${n === wave ? "border-sand text-sand" : ""}`}>
              {fmt(n, lang)}
            </button>
          ))}
        </div>

        <button type="button" className="btn btn-primary mt-5 min-h-14 w-full text-xl short:sticky short:bottom-2 short:z-10 short:min-h-12" onClick={() => game.startMission(mapId, wave)}>
          {t("start")}
        </button>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <button type="button" className={`btn px-2 ${profile.unlimitedAccess ? "border-good text-good" : ""}`} onClick={onCheat}>
            <Icon name="key" size={18} />
            {t("cheat")}
          </button>
          <button type="button" className="btn px-2" onClick={onHelp}>
            <Icon name="help" size={18} />
            {t("help")}
          </button>
          <button type="button" className="btn px-2" lang={lang === "fa" ? "en" : "fa"} onClick={() => game.setLang(lang === "fa" ? "en" : "fa")}>
            {lang === "fa" ? "English" : "فارسی"}
          </button>
        </div>
      </div>
    </main>
  );
}

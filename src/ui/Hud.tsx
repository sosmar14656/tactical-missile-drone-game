"use client";

import { useEffect, useState } from "react";
import { weapon } from "@/data/arsenal";
import { mapById } from "@/data/maps";
import { MAX_LEVEL, upgradeCost } from "@/data/launchers";
import type { CameraMode, LauncherView } from "@/game/types";
import { useGame, useHud, useT } from "./context";
import { clock, fmt, LAUNCHER_TEXT, pct, STATE_TEXT, STRINGS, type StringKey } from "./i18n";
import { Icon } from "./icons";

const CAMERAS: { mode: CameraMode; icon: "map" | "chase" | "impact" }[] = [
  { mode: "map", icon: "map" },
  { mode: "chase", icon: "chase" },
  { mode: "impact", icon: "impact" },
];

function TopBar({ onCheat }: { onCheat: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  const { unlimitedAccess } = hud.profile;
  const { objective } = mapById(hud.mapId);
  return (
    <div className="safe-t flex flex-wrap items-start justify-between gap-2 px-2.5 sm:px-4">
      <section className="panel pointer-events-auto order-1 min-w-32 flex-1 px-3 py-2 sm:min-w-56 sm:flex-none">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sand" aria-label={t("coins")}>
            <Icon name="coin" />
            <span className="text-xl leading-7 font-extrabold tabular-nums">{unlimitedAccess ? "∞" : fmt(hud.coins, lang)}</span>
          </span>
          <span className="text-sm tabular-nums text-dim" aria-label={t("time")}>
            {clock(unlimitedAccess ? hud.time : hud.timeLimit - hud.time, lang)}
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-xs">
          <span className="text-dim">{t(objective ? "objective" : "goal")}</span>
          <div className="relative h-2 flex-1 bg-ink" role="progressbar" aria-valuenow={Math.round(hud.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("goal")}>
            <div className="h-full bg-signal transition-[width] duration-300" style={{ width: `${hud.progress * 100}%` }} />
            {!objective && <div className="absolute -inset-y-0.5 w-0.5 bg-bone" style={{ insetInlineStart: `${hud.goal * 100}%` }} />}
          </div>
          <span className="tabular-nums">{hud.objective ? `${fmt(hud.objective.done, lang)}/${fmt(hud.objective.total, lang)}` : pct(hud.progress, lang)}</span>
        </div>
        {objective && <p className="mt-1 max-w-52 text-xs leading-5 text-sand">{lang === "fa" ? objective.fa : objective.en}</p>}
      </section>

      <div className="panel pointer-events-auto order-3 flex w-full p-1 sm:order-2 sm:w-auto" role="group" aria-label={t("camera")}>
        {CAMERAS.map(({ mode, icon }, i) => (
          <button
            key={mode}
            type="button"
            aria-pressed={hud.camera === mode}
            onClick={() => game.setCamera(mode)}
            title={`${i + 1}`}
            className={`flex min-h-11 flex-1 items-center justify-center gap-2 rounded px-4 font-bold transition-colors ${hud.camera === mode ? "bg-sand text-ink" : "hover:bg-raised"}`}
          >
            <Icon name={icon} />
            {t(mode)}
          </button>
        ))}
      </div>

      <div className="pointer-events-auto order-2 flex gap-1.5 sm:order-3">
        <button type="button" className={`btn px-2.5 text-sm sm:text-base ${unlimitedAccess ? "border-good text-good" : ""}`} onClick={onCheat}>
          <Icon name="key" size={18} />
          {t("cheat")}
        </button>
        <button type="button" className="btn btn-icon tabular-nums" onClick={() => game.setSpeed(hud.speed === 1 ? 2 : 1)} aria-label={t("speed")} aria-pressed={hud.speed === 2}>
          <span dir="ltr">{fmt(hud.speed, lang)}×</span>
        </button>
        <button type="button" className="btn btn-icon max-lg:hidden" onClick={() => game.toggleMute()} aria-label={t("sound")} aria-pressed={!hud.profile.muted}>
          <Icon name={hud.profile.muted ? "mute" : "sound"} />
        </button>
        <button type="button" className="btn btn-icon max-lg:hidden" onClick={() => game.setLang(lang === "fa" ? "en" : "fa")} aria-label={lang === "fa" ? "English" : "فارسی"}>
          {lang === "fa" ? "EN" : "فا"}
        </button>
        <button type="button" className="btn btn-icon" onClick={() => game.setPaused(true)} aria-label={t("pause")}>
          <Icon name="pause" />
        </button>
      </div>
    </div>
  );
}

function Notices() {
  const hud = useHud();
  const { t, lang } = useT();
  const [hidden, setHidden] = useState(0);
  const id = hud.toast?.id ?? 0;
  useEffect(() => {
    if (!id) return;
    const h = setTimeout(() => setHidden(id), 3200);
    return () => clearTimeout(h);
  }, [id]);
  const toast = hud.toast && hud.toast.id !== hidden ? hud.toast : null;
  const color = toast?.tone === "warn" ? "border-signal" : toast?.tone === "good" ? "border-good" : "border-line";
  return (
    <div className="mt-2 flex flex-col items-center gap-2 px-3" aria-live="polite">
      {hud.incoming > 0 && <p className="rounded bg-signal px-4 py-2 font-bold text-[#1b0d05]">{t("incoming")}</p>}
      {toast && <p className={`panel ${color} px-4 py-2 text-center`}>{STRINGS[lang][toast.key as StringKey] ?? toast.key}</p>}
    </div>
  );
}

function LauncherStrip({ onBuild }: { onBuild: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  return (
    <div className="no-scroll pointer-events-auto flex gap-1.5 overflow-x-auto p-0.5">
      <button type="button" className="btn shrink-0 border-sand px-3 text-sand" onClick={onBuild}>
        <Icon name="plus" size={18} />
        {t("build")}
      </button>
      {hud.launchers.map((l) => {
        const w = weapon(l.ammo);
        return (
          <button
            key={l.id}
            type="button"
            aria-pressed={l.id === hud.selected}
            onClick={() => game.selectById(l.id)}
            className={`btn relative shrink-0 overflow-hidden px-3 text-sm ${l.id === hud.selected ? "border-sand" : ""}`}
          >
            <span className={`size-2 rounded-full ${l.state === "ready" ? "bg-good" : l.state === "reloading" ? "bg-dim" : "bg-signal"}`} />
            {lang === "fa" ? w.nameFa : w.nameEn}
            {l.state === "reloading" && <span className="absolute inset-x-0 bottom-0 h-1 origin-right bg-sand ltr:origin-left" style={{ transform: `scaleX(${l.progress})` }} />}
          </button>
        );
      })}
    </div>
  );
}

function LauncherCard({ l, onArsenal }: { l: LauncherView; onArsenal: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  const w = weapon(l.ammo);
  const free = hud.profile.unlimitedAccess;
  const cost = l.level < MAX_LEVEL ? upgradeCost(l.type, l.level) : 0;
  const busy = l.state === "arming" || l.state === "firing";
  return (
    <section className="panel pointer-events-auto min-w-0 flex-1 p-2 sm:max-w-md">
      <button type="button" onClick={onArsenal} className="flex w-full items-center gap-3 rounded bg-raised p-2 text-start hover:bg-line/60" aria-label={t("change")}>
        {hud.thumbs[l.ammo] ? (
          // eslint-disable-next-line @next/next/no-img-element -- in-memory data URL
          <img src={hud.thumbs[l.ammo]} alt="" width={92} height={40} className="w-20 shrink-0 sm:w-24" />
        ) : (
          <span className="h-10 w-20 shrink-0 sm:w-24" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{lang === "fa" ? w.nameFa : w.nameEn}</span>
          <span className="block truncate text-xs text-dim">
            {LAUNCHER_TEXT[lang][l.type].name}، {t("level")} {fmt(l.level, lang)}
          </span>
        </span>
        <Icon name="swap" />
      </button>
      <p className={`mt-1.5 truncate px-1 text-xs ${l.hasTarget && l.inRange ? "text-dim" : "font-bold text-sand"}`}>
        {!l.hasTarget ? t("pickTarget") : !l.inRange ? t("farTarget") : `${STATE_TEXT[lang][l.state]}، ${fmt(w.cost, lang)} ${t("coins")} ${t("perShot")}`}
      </p>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
        <button type="button" className="btn flex-col gap-0 px-1 py-1 text-xs" disabled={l.level >= MAX_LEVEL || (!free && hud.coins < cost)} onClick={() => game.upgrade()}>
          <Icon name="up" size={18} />
          {l.level >= MAX_LEVEL ? t("max") : free ? t("upgrade") : fmt(cost, lang)}
        </button>
        <button type="button" className="btn flex-col gap-0 px-1 py-1 text-xs" disabled={l.state !== "ready"} onClick={() => game.beginMove()}>
          <Icon name="move" size={18} />
          {t("move")}
        </button>
        <button type="button" className="btn flex-col gap-0 px-1 py-1 text-xs" disabled={l.state !== "ready"} onClick={() => game.rotatePlacement()}>
          <Icon name="rotate" size={18} />
          {t("rotate")}
        </button>
        <button type="button" className="btn flex-col gap-0 px-1 py-1 text-xs" disabled={busy} onClick={() => game.sell()}>
          <Icon name="sell" size={18} />
          {t("sell")}
        </button>
      </div>
    </section>
  );
}

function FireButtons({ l }: { l: LauncherView | undefined }) {
  const game = useGame();
  const { t } = useT();
  const ready = l?.state === "ready";
  const C = 2 * Math.PI * 46;
  return (
    <div className="pointer-events-auto flex shrink-0 flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => game.fire()}
        disabled={!l}
        className={`relative grid size-24 place-items-center rounded-full border-4 border-ink/70 font-display text-3xl transition-[background-color,transform] active:scale-95 sm:size-28 ${ready ? "bg-signal text-[#1b0d05] hover:bg-[#ff7d47]" : "bg-raised text-dim"}`}
      >
        <svg viewBox="0 0 100 100" className="absolute -inset-1 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="46" fill="none" stroke="var(--color-sand)" strokeWidth="4" strokeDasharray={C} strokeDashoffset={C * (1 - (l?.progress ?? 0))} />
        </svg>
        {t("fire")}
      </button>
      <button type="button" className="btn px-4" onClick={() => game.fireAll()}>
        {t("fireAll")}
      </button>
    </div>
  );
}

function PlacementBar() {
  const game = useGame();
  const { placing } = useHud();
  const { t } = useT();
  if (!placing) return null;
  return (
    <div className="panel pointer-events-auto mx-auto w-full max-w-md p-3">
      <p className={`text-center text-sm ${placing.valid ? "" : "font-bold text-signal"}`}>{t(placing.valid ? "placeHint" : "badPlace")}</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" className="btn btn-primary min-h-12 flex-1" disabled={!placing.valid} onClick={() => game.confirmPlace()}>
          <Icon name="check" />
          {t("confirm")}
        </button>
        <button type="button" className="btn min-h-12" onClick={() => game.rotatePlacement()}>
          <Icon name="rotate" />
          {t("rotate")}
        </button>
        <button type="button" className="btn min-h-12" onClick={() => game.cancelPlace()}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}

export function Hud({ onCheat, onArsenal, onBuild }: { onCheat: () => void; onArsenal: () => void; onBuild: () => void }) {
  const hud = useHud();
  const { t } = useT();
  const l = hud.launchers.find((x) => x.id === hud.selected);
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
      <div>
        <TopBar onCheat={onCheat} />
        <Notices />
      </div>
      <div className="safe-b px-2.5 sm:px-4">
        {hud.placing ? (
          <PlacementBar />
        ) : (
          <div className="flex items-end justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <LauncherStrip onBuild={onBuild} />
              {hud.riding ? null : l ? <LauncherCard l={l} onArsenal={onArsenal} /> : <p className="panel max-w-md p-3 text-sm">{t("noLauncher")}</p>}
            </div>
            <FireButtons l={l} />
          </div>
        )}
      </div>
    </div>
  );
}

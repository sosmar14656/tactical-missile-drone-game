"use client";

import { useState } from "react";
import { WAVES } from "@/data/maps";
import { useGame, useHud, useT } from "./context";
import { Dialog } from "./Dialog";
import { clock, fmt, HELP, pct } from "./i18n";
import { Icon } from "./icons";

export function CheatDialog({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const { profile } = useHud();
  const { t } = useT();
  const [code, setCode] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <Dialog title={t("cheatTitle")} onClose={onClose}>
      {profile.unlimitedAccess ? (
        <div>
          <p className="flex items-center gap-2 text-lg font-bold text-good">
            <Icon name="check" />
            {t("cheatActive")}
          </p>
          <p className="mt-2 leading-7 text-dim">{t("cheatDesc")}</p>
          <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 border-y border-line py-4">
            <span>
              <span className="block font-bold">{t("instant")}</span>
              <span className="text-sm text-dim">{t("instantDesc")}</span>
            </span>
            <input type="checkbox" role="switch" checked={profile.instantReload} onChange={(e) => game.setInstantReload(e.target.checked)} className="size-6 shrink-0 accent-signal" />
          </label>
          <button type="button" className="btn mt-5 w-full" onClick={() => game.resetCheat()}>
            {t("cheatOff")}
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setBad(!game.applyCheat(code));
          }}
        >
          <label htmlFor="cheat-code" className="font-bold">
            {t("cheatPrompt")}
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="cheat-code"
              dir="ltr"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setBad(false);
              }}
              data-autofocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={bad}
              aria-describedby="cheat-error"
              className="min-h-12 min-w-0 flex-1 rounded border border-line bg-ink px-4 text-lg"
            />
            <button type="submit" className="btn btn-primary min-h-12" disabled={!code.trim()}>
              {t("cheatApply")}
            </button>
          </div>
          <p id="cheat-error" role="alert" className="mt-2 min-h-6 text-sm text-signal">
            {bad ? t("cheatBad") : ""}
          </p>
        </form>
      )}
    </Dialog>
  );
}

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const hud = useHud();
  const { t, lang } = useT();
  const h = HELP[lang];
  return (
    <Dialog title={t("help")} onClose={onClose}>
      <ul className="space-y-2 leading-7">
        {(hud.touch ? h.touch : h.mouse).map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <ul className="mt-5 space-y-2 border-t border-line pt-5 leading-7 text-dim">
        {h.tips.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </Dialog>
  );
}

export function PauseDialog({ onCheat, onHelp }: { onCheat: () => void; onHelp: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  return (
    <Dialog title={t("paused")} onClose={() => game.setPaused(false)}>
      <button type="button" data-autofocus className="btn btn-primary min-h-12 w-full text-lg" onClick={() => game.setPaused(false)}>
        {t("resume")}
      </button>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn" onClick={() => game.restart()}>{t("restart")}</button>
        <button type="button" className="btn" onClick={() => game.toMenu()}>{t("menu")}</button>
        <button type="button" className="btn" onClick={() => game.toggleMute()}>
          <Icon name={hud.profile.muted ? "mute" : "sound"} />
          {t("sound")}: {t(hud.profile.muted ? "off" : "on")}
        </button>
        <button type="button" className="btn" onClick={() => game.setLang(lang === "fa" ? "en" : "fa")}>{lang === "fa" ? "English" : "فارسی"}</button>
        <button type="button" className="btn" onClick={onHelp}>{t("help")}</button>
        <button type="button" className="btn" onClick={onCheat}>{t("cheat")}</button>
      </div>
      <p className="mt-5 text-sm text-dim">{t(hud.sync === "server" ? "savedServer" : "savedLocal")}</p>
    </Dialog>
  );
}

export function ResultDialog() {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  const r = hud.result;
  if (!r) return null;
  const rows: [string, string][] = [
    [t("goal"), pct(r.destroyed, lang)],
    [t("shots"), fmt(r.fired, lang)],
    [t("time"), clock(r.time, lang)],
  ];
  if (r.win) rows.push([t("reward"), hud.profile.unlimitedAccess ? "∞" : fmt(r.reward, lang)]);
  return (
    <Dialog title={t(r.win ? "win" : "lose")} onClose={null}>
      {r.win && (
        <div className="mb-3 flex gap-1 text-sand" role="img" aria-label={`${r.stars}/3`}>
          {[1, 2, 3].map((i) => (
            <span key={i} className={i <= r.stars ? "" : "text-line"}>
              <Icon name="star" size={34} fill={i <= r.stars} />
            </span>
          ))}
        </div>
      )}
      <p className="leading-7">{t(r.win ? "winText" : "loseText")}</p>
      <dl className="my-5 divide-y divide-line border-y border-line">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between py-2.5">
            <dt className="text-dim">{k}</dt>
            <dd className="font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-2">
        {r.win && (
          <button type="button" data-autofocus className="btn btn-primary col-span-2 min-h-12 text-lg" onClick={() => game.nextWave()}>
            {t(hud.wave < WAVES ? "next" : "nextMap")}
          </button>
        )}
        <button type="button" data-autofocus={r.win ? undefined : true} className={`btn ${r.win ? "" : "btn-primary"}`} onClick={() => game.restart()}>{t("again")}</button>
        <button type="button" className="btn" onClick={() => game.toMenu()}>{t("menu")}</button>
      </div>
    </Dialog>
  );
}

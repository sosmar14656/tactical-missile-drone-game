"use client";

import { useState } from "react";
import { DRONES, MISSILES, type WeaponCategory, type WeaponSpec } from "@/data/arsenal";
import { LAUNCHERS, LAUNCHER_TYPES } from "@/data/launchers";
import { launcherUnlocked, weaponUnlocked } from "@/game/cheats";
import { useGame, useHud, useT } from "./context";
import { Dialog } from "./Dialog";
import { fmt, GUIDANCE_TEXT, LAUNCHER_TEXT, PAYLOAD_TEXT, type StringKey } from "./i18n";
import { Icon } from "./icons";

const BARS: { key: StringKey; of: (w: WeaponSpec) => number }[] = [
  { key: "damage", of: (w) => w.damage / 560 },
  { key: "blast", of: (w) => w.blastRadius / 46 },
  { key: "velocity", of: (w) => w.speed / 235 },
  { key: "range", of: (w) => w.range / 1400 },
  { key: "evasion", of: (w) => w.maneuverability },
  { key: "stealth", of: (w) => 1 - w.rcs },
];

function WeaponCard({ w, usable, current, onPick }: { w: WeaponSpec; usable: boolean; current: boolean; onPick: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  const open = weaponUnlocked(hud.profile, w.id);
  return (
    <li className={`flex flex-col rounded-md border bg-raised/60 p-2.5 sm:p-3 ${current ? "border-sand" : "border-line"}`}>
      <div className="flex h-20 items-center justify-center">
        {hud.thumbs[w.id] && (
          // eslint-disable-next-line @next/next/no-img-element -- in-memory data URL
          <img src={hud.thumbs[w.id]} alt="" width={184} height={80} className={open ? "" : "opacity-45"} />
        )}
      </div>
      <h3 className="mt-1 font-bold">{lang === "fa" ? w.nameFa : w.nameEn}</h3>
      <p className="text-xs text-dim">
        {PAYLOAD_TEXT[lang][w.payloadType]}، {GUIDANCE_TEXT[lang][w.guidanceType]}
      </p>
      <dl className="mt-3 mb-3 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1 text-xs">
        {BARS.map((b) => (
          <div key={b.key} className="contents">
            <dt className="text-dim">{t(b.key)}</dt>
            <dd className="h-1.5 bg-ink">
              <div className="h-full bg-sand" style={{ width: `${Math.max(4, b.of(w) * 100)}%` }} />
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm tabular-nums text-dim">
          <span className="font-bold text-bone">{fmt(w.cost, lang)}</span> {t("perShot")}
        </span>
        {!open ? (
          <button type="button" className="btn px-3 text-sm" onClick={() => game.unlockWeapon(w.id)} disabled={hud.coins < w.unlockCost}>
            <Icon name="lock" size={16} />
            {t("unlock")} {fmt(w.unlockCost, lang)}
          </button>
        ) : current ? (
          <span className="flex min-h-11 items-center gap-1 text-sm font-bold text-sand">
            <Icon name="check" size={16} />
            {t("selected")}
          </span>
        ) : (
          usable && (
            <button type="button" className="btn px-4 text-sm" onClick={onPick}>
              {t("select")}
            </button>
          )
        )}
      </div>
    </li>
  );
}

export function ArsenalSheet({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t } = useT();
  const sel = hud.launchers.find((l) => l.id === hud.selected);
  const accepts = sel ? LAUNCHERS[sel.type].accepts : null;
  const [tab, setTab] = useState<WeaponCategory>(accepts ?? "missile");
  const list = tab === "missile" ? MISSILES : DRONES;
  return (
    <Dialog title={t("arsenal")} onClose={onClose} wide>
      <div className="mb-4 flex gap-2" role="tablist">
        {(["missile", "drone"] as const).map((c) => (
          <button key={c} type="button" role="tab" aria-selected={tab === c} onClick={() => setTab(c)} className={`btn flex-1 sm:flex-none ${tab === c ? "border-sand text-sand" : ""}`}>
            {t(c === "missile" ? "missiles" : "drones")}
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
        {list.map((w) => (
          <WeaponCard
            key={w.id}
            w={w}
            usable={accepts === w.category}
            current={sel?.ammo === w.id}
            onPick={() => {
              game.setAmmo(w.id);
              onClose();
            }}
          />
        ))}
      </ul>
    </Dialog>
  );
}

export function BuildSheet({ onClose }: { onClose: () => void }) {
  const game = useGame();
  const hud = useHud();
  const { t, lang } = useT();
  return (
    <Dialog title={t("build")} onClose={onClose}>
      <ul className="divide-y divide-line">
        {LAUNCHER_TYPES.map((type) => {
          const l = LAUNCHERS[type];
          const open = launcherUnlocked(hud.profile, type);
          const price = open ? l.cost : l.unlockCost;
          return (
            <li key={type} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div>
                <h3 className="font-bold">{LAUNCHER_TEXT[lang][type].name}</h3>
                <p className="text-sm text-dim">{LAUNCHER_TEXT[lang][type].desc}</p>
                <p className="mt-0.5 text-xs text-dim">
                  {t("salvo")}: <span className="text-bone">{l.salvo.map((n) => fmt(n, lang)).join(" / ")}</span>
                </p>
              </div>
              <button
                type="button"
                className={`btn min-w-28 tabular-nums ${open ? "btn-primary" : ""}`}
                disabled={!hud.profile.unlimitedAccess && hud.coins < price}
                onClick={() => {
                  if (!open) return void game.unlockLauncher(type);
                  onClose();
                  game.beginPlace(type);
                }}
              >
                <Icon name={open ? "coin" : "lock"} size={17} />
                {fmt(price, lang)}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

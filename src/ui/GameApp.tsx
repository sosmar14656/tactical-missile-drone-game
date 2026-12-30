"use client";

import { useEffect, useRef, useState } from "react";
import { Game } from "@/game/Game";
import { GameContext, useHud, useT } from "./context";
import { CheatDialog, HelpDialog, PauseDialog, ResultDialog } from "./Dialogs";
import { Hud } from "./Hud";
import { STRINGS } from "./i18n";
import { MainMenu } from "./MainMenu";
import { ArsenalSheet, BuildSheet } from "./Sheets";

type Modal = "cheat" | "help" | "arsenal" | "build" | null;

function Screens() {
  const hud = useHud();
  const { t, lang } = useT();
  const [modal, setModal] = useState<Modal>(null);
  const close = () => setModal(null);
  const open = (m: Modal) => () => setModal(m);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
  }, [lang]);

  if (hud.screen === "loading") return <p className="absolute inset-0 grid place-items-center bg-ink text-lg">{t("loading")}</p>;
  return (
    <>
      {hud.screen === "menu" && <MainMenu onCheat={open("cheat")} onHelp={open("help")} />}
      {hud.screen === "play" && <Hud onCheat={open("cheat")} onArsenal={open("arsenal")} onBuild={open("build")} />}
      {hud.screen === "play" && hud.paused && !modal && <PauseDialog onCheat={open("cheat")} onHelp={open("help")} />}
      {hud.result && <ResultDialog />}
      {modal === "cheat" && <CheatDialog onClose={close} />}
      {modal === "help" && <HelpDialog onClose={close} />}
      {modal === "arsenal" && hud.screen === "play" && !hud.result && <ArsenalSheet onClose={close} />}
      {modal === "build" && hud.screen === "play" && !hud.result && <BuildSheet onClose={close} />}
    </>
  );
}

export default function GameApp() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let g: Game | null = null;
    // Wait two frames so the loading text paints before the heavy build.
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => {
        try {
          g = new Game(canvas.current!);
          g.boot();
          setGame(g);
        } catch (e) {
          console.error(e);
          setFailed(true);
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf);
      g?.dispose();
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-ink">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none select-none" />
      {failed ? (
        <div className="absolute inset-0 grid place-content-center gap-4 bg-ink p-8 text-center">
          <p className="max-w-sm leading-7">{STRINGS.fa.noGpu}</p>
          <button type="button" className="btn btn-primary mx-auto" onClick={() => location.reload()}>
            {STRINGS.fa.retry}
          </button>
        </div>
      ) : game ? (
        <GameContext.Provider value={game}>
          <Screens />
        </GameContext.Provider>
      ) : (
        <p className="absolute inset-0 grid place-items-center bg-ink text-lg">{STRINGS.fa.loading}</p>
      )}
    </div>
  );
}

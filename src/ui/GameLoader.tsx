"use client";

import dynamic from "next/dynamic";

/** Three.js needs the DOM, so the game only ever loads in the browser. */
export const GameLoader = dynamic(() => import("./GameApp"), {
  ssr: false,
  loading: () => <div className="grid h-dvh place-items-center bg-ink text-bone">در حال بارگیری…</div>,
});

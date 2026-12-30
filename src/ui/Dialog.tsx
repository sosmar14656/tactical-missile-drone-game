"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "./context";
import { Icon } from "./icons";

interface Props {
  title: string;
  onClose: (() => void) | null;
  wide?: boolean;
  children: ReactNode;
}

/** Native modal dialog: bottom sheet on phones, centered panel on larger screens. */
export function Dialog({ title, onClose, wide, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useT();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose?.();
      }}
      className={`sheet fixed inset-x-0 bottom-0 top-auto m-0 max-h-[86dvh] w-full max-w-none overflow-hidden rounded-t-lg border border-line bg-panel p-0 sm:inset-0 sm:m-auto sm:h-fit sm:rounded-md ${wide ? "sm:max-w-5xl" : "sm:max-w-md"}`}
    >
      <div className="flex max-h-[86dvh] flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line ps-5 pe-2 py-2">
          <h2 className="font-display text-2xl">{title}</h2>
          {onClose ? (
            <button type="button" className="btn btn-icon border-transparent bg-transparent" onClick={onClose} aria-label={t("close")}>
              <Icon name="close" />
            </button>
          ) : (
            <span className="h-11" />
          )}
        </header>
        <div className="thin-scroll safe-b overflow-y-auto overscroll-contain p-5">{children}</div>
      </div>
    </dialog>
  );
}

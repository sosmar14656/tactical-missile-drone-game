export interface InputHandlers {
  tap(x: number, y: number, touch: boolean): void;
  hover(x: number, y: number): void;
  /** One-finger or primary-button drag. Return true to consume it. */
  drag(x: number, y: number, dx: number, dy: number, touch: boolean): void;
  orbit(dx: number, dy: number): void;
  twist(a: number): void;
  zoom(f: number): void;
  key(code: string): void;
  gesture(touch: boolean): void;
}

interface Pt {
  x: number;
  y: number;
}

const TAP_SLOP = 9;

/** Normalizes mouse, touch and keyboard into game gestures. */
export class Input {
  private readonly pts = new Map<number, Pt>();
  private button = 0;
  private start: Pt = { x: 0, y: 0 };
  private moved = false;
  private multi = false;
  private pinch = 0;
  private angle = 0;
  private mid: Pt = { x: 0, y: 0 };
  readonly held = new Set<string>();
  private readonly abort = new AbortController();

  constructor(private readonly el: HTMLElement, private readonly h: InputHandlers) {
    const o = { signal: this.abort.signal };
    el.style.touchAction = "none";
    el.addEventListener("pointerdown", this.down, o);
    el.addEventListener("pointermove", this.move, o);
    el.addEventListener("pointerup", this.up, o);
    el.addEventListener("pointercancel", this.up, o);
    el.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        h.zoom(Math.exp(Math.max(-90, Math.min(90, e.deltaY)) * 0.0016));
      },
      { ...o, passive: false },
    );
    window.addEventListener("keydown", (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) {
        // Let a focused button keep its own Space activation.
        if (e.code === "Space" && t?.tagName === "BUTTON") return;
        e.preventDefault();
      }
      if (!e.repeat) {
        this.held.add(e.code);
        h.key(e.code);
      }
    }, o);
    window.addEventListener("keyup", (e) => this.held.delete(e.code), o);
    window.addEventListener("blur", () => this.held.clear(), o);
  }

  private at(e: PointerEvent): Pt {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pair(): void {
    const [a, b] = [...this.pts.values()];
    this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
    this.angle = Math.atan2(b.y - a.y, b.x - a.x);
    this.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private down = (e: PointerEvent): void => {
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* Pointer already released. */
    }
    const p = this.at(e);
    this.pts.set(e.pointerId, p);
    this.h.gesture(e.pointerType !== "mouse");
    if (this.pts.size === 1) {
      this.start = p;
      this.moved = false;
      this.multi = false;
      this.button = e.button;
    } else {
      this.multi = true;
      if (this.pts.size === 2) this.pair();
    }
  };

  private move = (e: PointerEvent): void => {
    const p = this.at(e);
    const old = this.pts.get(e.pointerId);
    if (!old) {
      if (e.pointerType === "mouse") this.h.hover(p.x, p.y);
      return;
    }
    this.pts.set(e.pointerId, p);
    if (this.pts.size === 2) {
      const { pinch, angle, mid } = this;
      this.pair();
      if (pinch > 0) this.h.zoom(pinch / Math.max(20, this.pinch));
      let da = this.angle - angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.h.twist(da);
      this.h.orbit((this.mid.x - mid.x) * 0.8, (this.mid.y - mid.y) * 1.1);
      return;
    }
    if (this.multi || this.pts.size > 2) return;
    if (!this.moved && Math.hypot(p.x - this.start.x, p.y - this.start.y) < TAP_SLOP) return;
    this.moved = true;
    const dx = p.x - old.x;
    const dy = p.y - old.y;
    if (e.pointerType === "mouse" && (this.button === 0 ? e.shiftKey : this.button === 1)) this.h.drag(p.x, p.y, dx, dy, false);
    else if (e.pointerType === "mouse" && this.button === 2) this.h.drag(p.x, p.y, dx, dy, false);
    else if (e.pointerType === "mouse") this.h.orbit(dx, dy);
    else this.h.drag(p.x, p.y, dx, dy, true);
  };

  private up = (e: PointerEvent): void => {
    if (!this.pts.delete(e.pointerId)) return;
    if (e.type === "pointercancel") return;
    if (this.pts.size === 0 && !this.moved && !this.multi && this.button === 0) {
      const p = this.at(e);
      this.h.tap(p.x, p.y, e.pointerType !== "mouse");
    }
  };

  dispose(): void {
    this.abort.abort();
  }
}

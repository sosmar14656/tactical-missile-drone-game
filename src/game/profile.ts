import { ARSENAL, STARTER_WEAPONS } from "@/data/arsenal";
import { LAUNCHER_TYPES, STARTER_LAUNCHERS } from "@/data/launchers";
import { MAPS, WAVES } from "@/data/maps";
import type { Profile } from "./types";

const KEY = "atashbar.profile.v1";
const ID_KEY = "atashbar.player";

export function defaultProfile(): Profile {
  return {
    coins: 4200, unlocked: [...STARTER_WEAPONS], launchers: [...STARTER_LAUNCHERS], unlimitedAccess: false, instantReload: false,
    best: {}, lang: "fa", muted: false, updatedAt: 0,
  };
}

/** Validates untrusted profile data; shared by the client and the API route. */
export function sanitizeProfile(raw: unknown): Profile {
  const d = defaultProfile();
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, f: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : f);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const best: Record<string, number> = {};
  if (r.best && typeof r.best === "object") for (const m of MAPS) best[m.id] = num((r.best as Record<string, unknown>)[m.id], 0, WAVES);
  const weapons = new Set([...d.unlocked, ...strings(r.unlocked)]);
  const launchers = new Set<string>([...d.launchers, ...strings(r.launchers)]);
  return {
    coins: num(r.coins, d.coins, 1e9),
    unlocked: ARSENAL.filter((w) => weapons.has(w.id)).map((w) => w.id),
    launchers: LAUNCHER_TYPES.filter((t) => launchers.has(t)),
    unlimitedAccess: r.unlimitedAccess === true,
    instantReload: r.unlimitedAccess === true && r.instantReload === true,
    best,
    lang: r.lang === "en" ? "en" : "fa",
    muted: r.muted === true,
    updatedAt: num(r.updatedAt, 0, 1e15),
  };
}

export function loadLocal(): Profile {
  try {
    return sanitizeProfile(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return defaultProfile();
  }
}

function playerId(): string | null {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

/** localStorage is the source of truth; the server is a best-effort mirror. */
export class ProfileSync {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly id = playerId();
  online = false;

  constructor(private readonly onStatus: (online: boolean) => void) {}

  private async call(method: "GET" | "PUT", body?: Profile): Promise<unknown> {
    if (!this.id) throw new Error("no player id");
    const res = await fetch("/api/profile", {
      method,
      headers: { "x-player-id": this.id, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`profile ${res.status}`);
    return res.json();
  }

  private status(v: boolean): void {
    this.online = v;
    this.onStatus(v);
  }

  /** Returns the server copy when it is newer than the local one. */
  async pull(local: Profile): Promise<Profile | null> {
    try {
      const { profile } = (await this.call("GET")) as { profile: unknown };
      this.status(true);
      if (!profile) return null;
      const p = sanitizeProfile(profile);
      return p.updatedAt > local.updatedAt ? p : null;
    } catch {
      this.status(false);
      return null;
    }
  }

  save(p: Profile): void {
    p.updatedAt = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* Private mode: progress lasts for this session only. */
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.call("PUT", p).then(
        () => this.status(true),
        () => this.status(false),
      );
    }, 900);
  }
}

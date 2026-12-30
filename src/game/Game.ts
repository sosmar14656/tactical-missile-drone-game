import * as THREE from "three";
import { weapon } from "@/data/arsenal";
import { LAUNCHERS, MAX_LAUNCHERS, MAX_LEVEL, upgradeCost, type LauncherType } from "@/data/launchers";
import { mapById, MAPS, WAVES } from "@/data/maps";
import { Launcher, type FireTarget } from "@/entities/Launcher";
import type { Projectile } from "@/entities/Projectile";
import { CameraRig, type ChaseSubject } from "@/scene/CameraRig";
import { Effects } from "@/scene/Effects";
import { clamp } from "@/scene/noise";
import { Stage } from "@/scene/Stage";
import { renderThumbs } from "@/scene/thumbs";
import { canAfford, disableUnlimited, enableUnlimited, isCheatCode, launcherUnlocked, spend, weaponUnlocked } from "./cheats";
import { Input } from "./Input";
import { loadLocal, ProfileSync } from "./profile";
import { Sound } from "./Sound";
import { HudStore } from "./store";
import type { CameraMode, Lang, Profile, Quality, Toast } from "./types";
import { World } from "./World";

const SUPPLY_PER_SECOND = 8;

/** Wires the simulation, camera, input, audio, profile and HUD together. */
export class Game {
  readonly store = new HudStore();
  private readonly stage: Stage;
  private readonly fx: Effects;
  private readonly rig: CameraRig;
  private readonly sound = new Sound();
  private readonly input: Input;
  private readonly sync: ProfileSync;
  private readonly profile: Profile;
  private readonly quality: Quality;
  private world: World | null = null;
  private raf = 0;
  private last = 0;
  private clock = 0;
  private hudTick = 0;
  private supply = 0;
  private slow = 1;
  private slowGoal = 1;
  private follow: Projectile | null = null;
  private followLauncher: Launcher | null = null;
  private holdImpact = 0;
  private selected: Launcher | null = null;
  private ghost: { l: Launcher; type: LauncherType; valid: boolean; moving: Launcher | null } | null = null;
  private endTimer = -1;
  private toastId = 0;
  private readonly ro: ResizeObserver;
  private readonly chaseSubject: ChaseSubject = { pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), profile: { back: 26, up: 6, side: 9, fov: 60 }, progress: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.quality = coarse || (navigator.hardwareConcurrency ?? 8) < 4 ? "low" : "high";
    this.stage = new Stage(canvas, this.quality);
    this.fx = new Effects(this.stage, this.quality);
    this.stage.scene.add(this.fx.group);
    this.rig = new CameraRig(this.stage.camera);
    this.profile = loadLocal();
    this.sound.setMuted(this.profile.muted);
    this.sync = new ProfileSync((online) => this.store.set({ sync: online ? "server" : "local" }));
    this.store.set({ touch: coarse });
    this.pushProfile(false);

    this.input = new Input(canvas, {
      tap: (x, y, touch) => this.tap(x, y, touch),
      hover: (x, y) => this.ghost && this.moveGhost(x, y),
      drag: (x, y, dx, dy, touch) => (this.ghost && touch ? this.moveGhost(x, y) : this.rig.pan(dx, dy)),
      orbit: (dx, dy) => this.rig.orbit(dx, dy),
      twist: (a) => this.rig.twist(a),
      zoom: (f) => this.rig.zoom(f),
      key: (c) => this.key(c),
      gesture: (touch) => {
        this.sound.unlock();
        if (touch !== this.store.get().touch) this.store.set({ touch });
      },
    });
    this.ro = new ResizeObserver(() => this.stage.resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)));
    this.ro.observe(canvas);
    this.stage.resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight));
    document.addEventListener("visibilitychange", this.onVisibility);

    void this.sync.pull(this.profile).then((remote) => {
      if (!remote) return;
      Object.assign(this.profile, remote);
      this.sound.setMuted(this.profile.muted);
      this.pushProfile(false);
    });
  }

  /** Builds the menu backdrop, then starts the loop. */
  boot(): void {
    this.load(MAPS[0].id, 1);
    this.menuCamera(true);
    this.store.set({ screen: "menu" });
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
    this.makeThumbs();
  }

  private makeThumbs(): void {
    const gen = renderThumbs(this.stage.renderer);
    const thumbs: Record<string, string> = {};
    const step = () => {
      if (!this.raf) return;
      for (let i = 0; i < 2; i++) {
        const r = gen.next();
        if (r.done) return this.store.set({ thumbs });
        thumbs[r.value[0]] = r.value[1];
      }
      setTimeout(step, 24);
    };
    setTimeout(step, 60);
  }

  private onVisibility = (): void => {
    if (document.hidden && this.store.get().screen === "play") this.setPaused(true);
  };

  // --- profile ------------------------------------------------------------

  private pushProfile(save = true): void {
    if (save) this.sync.save(this.profile);
    this.store.set({ profile: { ...this.profile, unlocked: [...this.profile.unlocked], launchers: [...this.profile.launchers], best: { ...this.profile.best } }, coins: this.profile.coins });
  }

  private toast(key: string, tone: Toast["tone"] = "info"): void {
    this.store.set({ toast: { id: ++this.toastId, key, tone } });
    if (tone === "warn") this.sound.ui("bad");
  }

  private pay(cost: number): boolean {
    if (!spend(this.profile, cost)) {
      this.toast("noCoins", "warn");
      return false;
    }
    this.pushProfile();
    return true;
  }

  // --- missions -----------------------------------------------------------

  private load(mapId: string, wave: number): void {
    this.world?.dispose();
    this.fx.clear();
    this.sound.stopAll();
    this.follow = null;
    this.followLauncher = null;
    this.selected = null;
    this.ghost = null;
    this.endTimer = -1;
    this.slow = this.slowGoal = 1;
    this.holdImpact = 0;
    const map = mapById(mapId);
    this.stage.applyTheme(map.theme);
    const world = (this.world = new World(map, wave, this.fx, this.sound, {
      shake: (a, at) => this.rig.shake(a, at),
      launched: (p) => this.onLaunched(p),
      ended: (p, hit) => this.onEnded(p, hit),
      destroyed: (s) => {
        if (this.store.get().screen !== "play") return;
        if (!this.profile.unlimitedAccess) {
          this.profile.coins += Math.round(s.value * 1.2);
          this.pushProfile();
        }
        if (s.kind === "powerplant") this.toast("powerCut", "good");
        else if (s.kind === "ammo" || s.kind === "fuel") this.toast("secondary", "good");
        else if (s.kind === "radar") this.toast("radarDown", "good");
        if (this.selected?.target?.structure === s) this.refreshOverlay();
      },
      launcherLost: (l) => {
        this.toast("launcherLost", "warn");
        if (this.selected === l) this.select(null);
      },
      incoming: () => {
        this.toast("incoming", "warn");
        this.sound.ui("alert");
      },
    }, this.quality));
    this.stage.scene.add(world.group);
    this.rig.terrain = world.terrain;
    this.rig.clearImpact();
    this.store.set({ mapId, wave, progress: 0, goal: world.mission.goal, objective: world.objectives.length ? { done: 0, total: world.objectives.length } : null, time: 0, timeLimit: world.mission.timeLimit, result: null, placing: null, launchers: [], selected: null });
  }

  private menuCamera(snap = false): void {
    this.rig.setMode("map");
    const c = this.world!.map.city;
    this.rig.jump(c.x - 10, c.z + 26, 250, 0.5, 0.4);
    if (snap) this.rig.snap();
  }

  previewMap(mapId: string): void {
    if (this.store.get().screen !== "menu") return;
    if (this.world?.map.id !== mapId) this.load(mapId, 1);
    this.menuCamera(true);
  }

  startMission(mapId: string, wave: number): void {
    this.sound.unlock();
    this.load(mapId, wave);
    const w = this.world!;
    this.profile.coins = Math.max(this.profile.coins, w.mission.budget);
    this.pushProfile();
    // A ready-to-fire pair so the first tap on Fire already does something.
    const cx = w.map.passes[0];
    const spot = (x: number, z: number, type: LauncherType) => {
      for (let i = 0; i < 40; i++) {
        const px = clamp(x + (i % 8) * 9 * (i % 2 ? 1 : -1), -300, 300);
        const pz = z + Math.floor(i / 8) * 14;
        if (w.canPlace(px, pz, LAUNCHERS[type].footprint)) return w.addLauncher(type, px, pz, Math.PI);
      }
      return w.addLauncher(type, x, z, Math.PI);
    };
    const tel = spot(cx - 26, 208, "tel");
    const swarm = spot(cx + 24, 214, "swarm");
    for (const l of [tel, swarm]) {
      const t = w.suggestTarget(l);
      if (t) l.setTarget(t);
    }
    this.rig.setMode("chase");
    this.rig.jump(tel.pos.x + (this.stage.camera.aspect < 0.8 ? 2 : 18), tel.pos.z - 24, 112, 0.35, 0.36);
    this.rig.snap();
    this.store.set({ screen: "play", paused: false, camera: "chase", speed: 1 });
    this.select(tel);
    this.toast("ready");
  }

  toMenu(): void {
    this.load(this.store.get().mapId, 1);
    this.menuCamera(true);
    this.store.set({ screen: "menu", paused: false });
  }

  setPaused(paused: boolean): void {
    if (this.store.get().result) return;
    this.store.set({ paused });
    if (paused) this.sound.stopAll();
  }

  private finish(win: boolean): void {
    const w = this.world!;
    const s = this.store.get();
    const ratio = w.time / w.mission.timeLimit;
    const stars = win ? (ratio < 0.4 ? 3 : ratio < 0.75 ? 2 : 1) : 0;
    const reward = win ? Math.round(w.mission.reward * (0.8 + stars * 0.2)) : 0;
    if (win) {
      this.profile.best[s.mapId] = Math.max(this.profile.best[s.mapId] ?? 0, s.wave);
      if (!this.profile.unlimitedAccess) this.profile.coins += reward;
      this.pushProfile();
    }
    this.sound.stopAll();
    this.sound.ui(win ? "ok" : "bad");
    this.store.set({ result: { win, stars, reward, destroyed: w.structures.progress, fired: w.fired, time: w.time } });
  }

  nextWave(): void {
    const s = this.store.get();
    if (s.wave < WAVES) return this.startMission(s.mapId, s.wave + 1);
    const i = MAPS.findIndex((m) => m.id === s.mapId);
    this.startMission(MAPS[(i + 1) % MAPS.length].id, 1);
  }

  restart(): void {
    const s = this.store.get();
    this.startMission(s.mapId, s.wave);
  }

  // --- selection and placement -------------------------------------------

  private select(l: Launcher | null): void {
    this.selected = l;
    this.refreshOverlay();
    this.publish();
  }

  selectById(id: number): void {
    const l = this.world?.launchers.find((x) => x.id === id);
    if (!l) return;
    this.sound.ui("tap");
    this.select(l);
    if (this.rig.free) this.rig.focus(l.pos.x, l.pos.z - 25);
  }

  private refreshOverlay(): void {
    const o = this.world?.overlays;
    if (!o) return;
    const l = this.selected;
    if (!l) return o.clear();
    o.setSelection(l.pos, l.spec.footprint * 0.85, l.ammo.range);
    const st = l.target?.structure;
    o.setTarget(l.target?.pos ?? null, Math.max(9, st ? st.radius * 1.1 : l.ammo.blastRadius * 0.6));
    o.setPath(this.world!.preview(l), l.inRange);
  }

  beginPlace(type: LauncherType): void {
    const w = this.world;
    if (!w) return;
    if (!launcherUnlocked(this.profile, type)) return this.toast("locked", "warn");
    if (w.launchers.length >= MAX_LAUNCHERS) return this.toast("maxLaunchers", "warn");
    if (!canAfford(this.profile, LAUNCHERS[type].cost)) return this.toast("noCoins", "warn");
    this.startGhost(type, null);
  }

  /** Relocate the selected launcher. */
  beginMove(): void {
    if (this.selected?.state === "ready") this.startGhost(this.selected.type, this.selected);
    else this.toast("busy", "warn");
  }

  private startGhost(type: LauncherType, moving: Launcher | null): void {
    const w = this.world!;
    this.cancelPlace();
    this.setCamera("map");
    const f = moving ? moving.pos : this.rig.target;
    const x = clamp(f.x, -300, 300);
    const z = clamp(f.z, 150, 320);
    const l = new Launcher(type, x, z, moving?.yaw ?? Math.PI, w.terrain);
    w.group.add(l.group);
    this.ghost = { l, type, valid: true, moving };
    if (moving) moving.group.visible = false;
    w.overlays.clear();
    w.overlays.showZone(true);
    this.rig.jump(x, z, 190, this.rig.yaw, 0.95);
    this.checkGhost();
  }

  private moveGhost(x: number, y: number): void {
    const p = this.groundAt(x, y);
    if (!p || !this.ghost) return;
    this.ghost.l.moveTo(p.x, p.z);
    this.checkGhost();
  }

  private checkGhost(): void {
    const g = this.ghost;
    if (!g) return;
    const w = this.world!;
    const others = w.launchers;
    const i = g.moving ? others.indexOf(g.moving) : -1;
    if (i >= 0) others.splice(i, 1);
    g.valid = w.canPlace(g.l.pos.x, g.l.pos.z, g.l.spec.footprint);
    if (i >= 0) others.splice(i, 0, g.moving!);
    g.l.tintGhost(g.valid);
    const old = this.store.get().placing;
    if (!old || old.valid !== g.valid || old.type !== g.type) this.store.set({ placing: { type: g.type, valid: g.valid, moving: !!g.moving } });
  }

  rotatePlacement(): void {
    if (this.ghost) this.ghost.l.setYaw(this.ghost.l.yaw + Math.PI / 8);
    else if (this.selected?.state === "ready") this.selected.rotate(Math.PI / 8);
    this.sound.ui("tap");
  }

  confirmPlace(): void {
    const g = this.ghost;
    const w = this.world;
    if (!g || !w) return;
    if (!g.valid) return this.toast("badSpot", "warn");
    const { x, z } = g.l.pos;
    const yaw = g.l.yaw;
    let l = g.moving;
    if (l) {
      l.moveTo(x, z);
      l.setYaw(yaw);
    } else {
      if (!this.pay(LAUNCHERS[g.type].cost)) return;
      l = w.addLauncher(g.type, x, z, yaw);
    }
    this.cancelPlace();
    this.fx.dustRing(x, z, 9, 18);
    this.rig.shake(0.18);
    this.sound.ui("ok");
    const t = l.target ?? w.suggestTarget(l);
    if (t) l.setTarget(t);
    this.select(l);
  }

  cancelPlace(): void {
    const g = this.ghost;
    if (!g) return;
    if (g.moving) g.moving.group.visible = true;
    g.l.dispose();
    this.ghost = null;
    this.world?.overlays.showZone(false);
    this.store.set({ placing: null });
    this.refreshOverlay();
  }

  // --- weapons ------------------------------------------------------------

  setAmmo(id: string): void {
    const l = this.selected;
    const w = weapon(id);
    if (!l) return;
    if (w.category !== l.spec.accepts) return;
    if (!weaponUnlocked(this.profile, id)) return;
    if (l.state !== "ready") return this.toast("busy", "warn");
    l.setAmmo(w);
    this.sound.ui("ok");
    this.refreshOverlay();
    this.publish();
  }

  unlockWeapon(id: string): boolean {
    if (weaponUnlocked(this.profile, id)) return true;
    if (!spend(this.profile, weapon(id).unlockCost)) {
      this.toast("noCoins", "warn");
      return false;
    }
    this.profile.unlocked.push(id);
    this.pushProfile();
    this.sound.ui("ok");
    return true;
  }

  unlockLauncher(type: LauncherType): boolean {
    if (launcherUnlocked(this.profile, type)) return true;
    if (!spend(this.profile, LAUNCHERS[type].unlockCost)) {
      this.toast("noCoins", "warn");
      return false;
    }
    this.profile.launchers.push(type);
    this.pushProfile();
    this.sound.ui("ok");
    return true;
  }

  upgrade(): void {
    const l = this.selected;
    if (!l || l.level >= MAX_LEVEL) return;
    if (!this.pay(upgradeCost(l.type, l.level))) return;
    l.level++;
    l.hp = l.spec.hp * (1 + (l.level - 1) * 0.3);
    this.sound.ui("ok");
    this.fx.sparks(l.pos.x, l.pos.y + 5, l.pos.z, 20, 16);
    this.publish();
  }

  sell(): void {
    const l = this.selected;
    if (!l || !this.world) return;
    if (l.state === "arming" || l.state === "firing") return this.toast("busy", "warn");
    if (!this.profile.unlimitedAccess) {
      this.profile.coins += Math.round(l.spec.cost * 0.5);
      this.pushProfile();
    }
    this.world.removeLauncher(l);
    this.select(this.world.launchers[0] ?? null);
  }

  private ensureTarget(l: Launcher): boolean {
    if (l.target?.structure && !l.target.structure.alive) {
      const t = this.world!.suggestTarget(l);
      if (t) l.setTarget(t);
    }
    return !!l.target;
  }

  private shoot(l: Launcher): "ok" | "noTarget" | "range" | "coins" | "busy" {
    if (l.state !== "ready") return "busy";
    if (!this.ensureTarget(l)) return "noTarget";
    if (!l.inRange) return "range";
    const rounds = this.profile.unlimitedAccess ? l.salvo : Math.min(l.salvo, Math.floor(this.profile.coins / l.ammo.cost));
    if (rounds < 1) return "coins";
    spend(this.profile, rounds * l.ammo.cost);
    l.fire(rounds);
    return "ok";
  }

  fire(): void {
    const l = this.selected;
    if (!this.world || this.ghost || this.endTimer >= 0) return;
    if (!l) return this.toast("selectLauncher", "warn");
    const r = this.shoot(l);
    if (r !== "ok") return this.toast(r === "coins" ? "noCoins" : r === "range" ? "outOfRange" : r, "warn");
    this.pushProfile();
    if (this.store.get().camera !== "map" && !this.follow) this.followLauncher = l;
    this.refreshOverlay();
    this.publish();
  }

  fireAll(): void {
    if (!this.world || this.ghost || this.endTimer >= 0) return;
    let n = 0;
    let first: Launcher | null = null;
    for (const l of this.world.launchers) {
      if (this.shoot(l) !== "ok") continue;
      n++;
      first ??= l;
    }
    if (!n) return this.toast("noneReady", "warn");
    this.pushProfile();
    if (this.store.get().camera !== "map" && !this.follow) this.followLauncher = first;
    this.refreshOverlay();
    this.publish();
  }

  // --- camera -------------------------------------------------------------

  setCamera(mode: CameraMode): void {
    this.store.set({ camera: mode });
    this.rig.setMode(mode);
    this.rig.clearImpact();
    this.holdImpact = 0;
    this.slowGoal = 1;
    if (mode === "map") {
      this.follow = null;
      this.followLauncher = null;
      return;
    }
    if (!this.follow) this.follow = this.pickFollow();
    if (mode === "impact" && this.follow) this.planImpact(this.follow);
  }

  private pickFollow(): Projectile | null {
    const mine = this.world?.projectiles.filter((p) => !p.hostile && !p.dead) ?? [];
    return mine.sort((a, b) => a.eta - b.eta)[0] ?? null;
  }

  private planImpact(p: Projectile): void {
    const s = this.world!.structures;
    const approach = p.target.pos.clone().sub(p.pos).setY(0).normalize();
    this.rig.planImpact(p.target.pos, approach, p.spec.blastRadius, (a, b) => s.occluders(a, b));
  }

  private onLaunched(p: Projectile): void {
    const mode = this.store.get().camera;
    if (mode === "map" || this.follow || this.holdImpact > 0) return;
    this.follow = p;
    this.followLauncher = null;
    if (mode === "impact") this.planImpact(p);
  }

  private onEnded(p: Projectile, hit: boolean): void {
    if (p !== this.follow) return;
    this.follow = null;
    if (!hit) {
      this.toast("intercepted", "warn");
      if (this.rig.inImpact) this.rig.watch(p.pos);
      else this.rig.planImpact(p.pos, p.dir.clone().setY(0).normalize(), 8, () => 0);
    } else if (!this.rig.inImpact) {
      this.planImpact(p);
    }
    this.holdImpact = hit ? 4.6 : 1.8;
    this.slowGoal = hit ? 0.3 : 0.6;
  }

  private updateFollow(dt: number): ChaseSubject | null {
    if (this.holdImpact > 0) {
      this.holdImpact -= dt;
      if (this.holdImpact < 3.7) this.slowGoal = 1;
      if (this.holdImpact <= 0) {
        this.rig.clearImpact();
        this.slowGoal = 1;
        if (this.store.get().camera !== "map") {
          this.follow = this.pickFollow();
          if (this.follow && this.store.get().camera === "impact") this.planImpact(this.follow);
        }
      }
      return null;
    }
    const s = this.chaseSubject;
    const p = this.follow;
    if (p) {
      s.pos.copy(p.pos);
      s.dir.copy(p.dir);
      s.profile = p.spec.cameraProfile;
      s.progress = p.progress;
      // Hand over to the terminal camera for the last moments of flight.
      if (!this.rig.inImpact && p.eta < 1.5 && p.progress > 0.5) this.planImpact(p);
      this.slowGoal = p.eta < 0.32 && p.progress > 0.5 ? 0.2 : 1;
      return s;
    }
    const l = this.followLauncher;
    if (l) {
      if (l.state === "ready" || l.hp <= 0) this.followLauncher = null;
      s.pos.copy(l.pos);
      s.pos.y += 6;
      s.dir.set(Math.sin(l.yaw), 0.05, Math.cos(l.yaw)).normalize();
      s.profile = { back: 34, up: 5, side: 10, fov: 56 };
      s.progress = 0;
      return s;
    }
    return null;
  }

  // --- input --------------------------------------------------------------

  private readonly caster = new THREE.Raycaster();

  private groundAt(x: number, y: number): THREE.Vector3 | null {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.caster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), this.stage.camera);
    const out = new THREE.Vector3();
    return this.world?.terrain.raycast(this.caster.ray.origin, this.caster.ray.direction, out) ? out : null;
  }

  private tap(x: number, y: number, touch: boolean): void {
    const s = this.store.get();
    const w = this.world;
    if (!w || s.screen !== "play" || s.paused || s.result) return;
    if (this.ghost) {
      this.moveGhost(x, y);
      if (!touch) this.confirmPlace();
      return;
    }
    if (!this.rig.free) return;
    const p = this.groundAt(x, y);
    const { origin, direction } = this.caster.ray;
    // Own launchers first, then buildings under the cursor, then bare ground.
    let own: Launcher | null = null;
    let near = Infinity;
    for (const l of w.launchers) {
      const c = l.pos.clone().setY(l.pos.y + 3);
      const d = this.caster.ray.distanceToPoint(c);
      const along = c.sub(origin).length();
      if (d < Math.max(8, along * 0.03) && d < near) {
        near = d;
        own = l;
      }
    }
    if (own) return this.selectById(own.id);
    const hit = w.structures.pickRay(origin, direction) ?? (p ? w.structures.pick(p.x, p.z) : null);
    const target: FireTarget | null = hit ? { pos: w.structures.aimPoint(hit), structure: hit } : p ? { pos: p, structure: null } : null;
    if (!target) return;
    const l = this.selected;
    if (!l) return this.toast("selectLauncher", "warn");
    l.setTarget(target);
    this.sound.ui("tap");
    this.refreshOverlay();
    if (!l.inRange) this.toast("outOfRange", "warn");
    this.publish();
  }

  private key(code: string): void {
    const s = this.store.get();
    if (s.screen !== "play" || s.result) return;
    if (code === "KeyP") return this.setPaused(!s.paused);
    if (s.paused) return;
    const cams: Record<string, CameraMode> = { Digit1: "map", Digit2: "chase", Digit3: "impact" };
    if (cams[code]) return this.setCamera(cams[code]);
    if (code === "Space" || code === "Digit4") return this.ghost ? this.confirmPlace() : this.fire();
    if (code === "KeyF" || code === "Digit5") return this.fireAll();
    if (code === "KeyR") return this.rotatePlacement();
    if (code === "Escape") return this.ghost ? this.cancelPlace() : this.setPaused(true);
    if (code === "KeyX") return this.setSpeed(s.speed === 1 ? 2 : 1);
    if (code === "KeyM") return this.toggleMute();
    if (code === "Tab" || code === "KeyN") {
      const list = this.world?.launchers ?? [];
      const i = this.selected ? list.indexOf(this.selected) : -1;
      if (list.length) this.selectById(list[(i + 1) % list.length].id);
    }
  }

  private keyboardCamera(dt: number): void {
    const h = this.input.held;
    if (!h.size) return;
    const v = 620 * dt;
    const dx = (h.has("KeyA") || h.has("ArrowLeft") ? 1 : 0) - (h.has("KeyD") || h.has("ArrowRight") ? 1 : 0);
    const dy = (h.has("KeyW") || h.has("ArrowUp") ? 1 : 0) - (h.has("KeyS") || h.has("ArrowDown") ? 1 : 0);
    if (dx || dy) this.rig.pan(dx * v, dy * v);
    if (h.has("KeyQ")) this.rig.twist(dt * 1.6);
    if (h.has("KeyE")) this.rig.twist(-dt * 1.6);
  }

  // --- settings and cheats --------------------------------------------------

  setSpeed(speed: 1 | 2): void {
    this.store.set({ speed });
  }

  toggleMute(): void {
    this.profile.muted = !this.profile.muted;
    this.sound.setMuted(this.profile.muted);
    this.pushProfile();
  }

  setLang(lang: Lang): void {
    this.profile.lang = lang;
    this.pushProfile();
  }

  applyCheat(code: string): boolean {
    if (!isCheatCode(code)) {
      this.sound.ui("bad");
      return false;
    }
    enableUnlimited(this.profile);
    this.pushProfile();
    this.sound.ui("ok");
    this.publish();
    return true;
  }

  setInstantReload(on: boolean): void {
    if (!this.profile.unlimitedAccess) return;
    this.profile.instantReload = on;
    this.pushProfile();
  }

  resetCheat(): void {
    disableUnlimited(this.profile);
    // Swap any round the player has not earned back to the starter round.
    for (const l of this.world?.launchers ?? []) if (!weaponUnlocked(this.profile, l.ammo.id) && l.state === "ready") l.setAmmo(weapon(l.spec.defaultAmmo));
    this.refreshOverlay();
    this.pushProfile();
    this.publish();
  }

  // --- loop ---------------------------------------------------------------

  private publish(): void {
    const w = this.world;
    if (!w) return;
    this.store.set({
      launchers: w.launchers.map((l) => ({
        id: l.id, type: l.type, ammo: l.ammo.id, level: l.level, state: l.state, progress: l.progress,
        hp: clamp(l.hp / (l.spec.hp * (1 + (l.level - 1) * 0.3))), hasTarget: !!l.target, inRange: l.inRange,
      })),
      selected: this.selected?.id ?? null,
      progress: w.progress,
      objective: w.objectives.length ? { done: w.objectivesDown, total: w.objectives.length } : null,
      riding: !this.rig.free,
      time: w.time,
      inFlight: w.projectiles.length - w.hostileCount,
      incoming: w.hostileCount,
    });
  }

  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const ms = now - this.last;
    this.last = now;
    const dt = Math.min(0.05, ms / 1000);
    const s = this.store.get();
    const w = this.world;
    if (!w) return;
    const playing = s.screen === "play" && !s.paused && !s.result;
    this.clock += dt;

    if (s.screen === "menu") this.rig.orbit(-dt * 7, 0);
    else if (playing) this.keyboardCamera(dt);
    const subject = playing ? this.updateFollow(dt) : null;
    this.slow += (this.slowGoal - this.slow) * Math.min(1, dt * (this.slowGoal < this.slow ? 12 : 3));

    const frozen = s.paused || (s.screen === "play" && !!s.result);
    const scale = frozen ? 0 : this.slow * (s.screen === "play" ? s.speed : 1);
    if (scale > 0) {
      const total = dt * scale;
      const steps = Math.ceil(total / 0.034);
      for (let i = 0; i < steps; i++) w.update(total / steps, this.profile.instantReload, playing, this.slow);
      this.fx.update(total);
    }
    if (!frozen) this.rig.update(dt, subject);
    const free = this.rig.free;
    w.overlays.setVisible(playing && free);
    w.structures.setMarkers(playing && free);
    w.overlays.update(this.clock);
    w.terrain.update(this.clock, this.stage.camera.position, this.quality === "high" ? 950 : 520);
    this.stage.focusShadows(this.rig.focusPoint, this.rig.viewDistance);
    this.fx.prepare();
    this.sound.listen(this.stage.camera);
    this.stage.render(this.clock, ms);

    if (!playing) return;
    if (this.endTimer < 0 && w.progress >= w.mission.goal) {
      this.endTimer = 3.4;
      this.toast("goalReached", "good");
    }
    if (this.endTimer >= 0) {
      this.endTimer -= dt;
      if (this.endTimer < 0) return this.finish(true);
    } else if (w.time > w.mission.timeLimit && !this.profile.unlimitedAccess) {
      return this.finish(false);
    }
    // Steady supply so a player can always afford another shot eventually.
    if (!this.profile.unlimitedAccess) {
      this.supply += dt * s.speed * SUPPLY_PER_SECOND;
      const whole = Math.floor(this.supply);
      this.supply -= whole;
      this.profile.coins += whole;
    }
    this.hudTick -= dt;
    if (this.hudTick <= 0) {
      this.hudTick = 0.14;
      this.publish();
      if (this.store.get().coins !== this.profile.coins) this.store.set({ coins: this.profile.coins });
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.ro.disconnect();
    this.input.dispose();
    this.world?.dispose();
    this.sound.dispose();
    this.stage.dispose();
  }
}

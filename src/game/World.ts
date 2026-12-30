import * as THREE from "three";
import type { WeaponSpec } from "@/data/arsenal";
import { weapon } from "@/data/arsenal";
import { levelDamage, type LauncherType } from "@/data/launchers";
import { buildLayout, missionSpec, PLAYER_ZONE, type MapDef, type MissionSpec } from "@/data/maps";
import { AirDefense } from "@/entities/AirDefense";
import { Bomblets } from "@/entities/Bomblets";
import { Launcher, type FireTarget, type LaunchEvents } from "@/entities/Launcher";
import { Projectile } from "@/entities/Projectile";
import { Structures, type Structure } from "@/entities/Structures";
import { Debris } from "@/physics/Debris";
import { buildPath, type FlightPath } from "@/physics/trajectory";
import type { Effects } from "@/scene/Effects";
import { rand } from "@/scene/noise";
import { Overlays } from "@/scene/Overlays";
import { Terrain, WATER_Y } from "@/scene/Terrain";
import { scorchTexture } from "@/scene/textures";
import type { Sound } from "./Sound";
import type { Quality } from "./types";

export interface WorldEvents {
  shake(amount: number, at: THREE.Vector3): void;
  launched(p: Projectile, l: Launcher): void;
  /** Called for impacts and for mid-air kills. */
  ended(p: Projectile, hit: boolean): void;
  destroyed(s: Structure): void;
  launcherLost(l: Launcher): void;
  incoming(): void;
}

const HOSTILE: WeaponSpec = {
  ...weapon("fateh-110"),
  id: "hostile-strike",
  speed: 118,
  blastRadius: 17,
  damage: 95,
  shape: { ...weapon("dezful").shape, color: 0x7d3b2c, accent: 0x2a2523 } as WeaponSpec["shape"],
};

/** One loaded mission: terrain, targets, launchers and everything in flight. */
export class World {
  readonly group = new THREE.Group();
  readonly terrain: Terrain;
  readonly structures: Structures;
  readonly debris: Debris;
  readonly overlays: Overlays;
  readonly bomblets: Bomblets;
  /** Structures that must fall; empty for percentage missions. */
  readonly objectives: Structure[];
  readonly defense: AirDefense;
  readonly mission: MissionSpec;
  readonly launchers: Launcher[] = [];
  projectiles: Projectile[] = [];
  time = 0;
  fired = 0;
  private events: { at: number; run: () => void }[] = [];
  private nextStrike: number;

  constructor(readonly map: MapDef, readonly wave: number, private readonly fx: Effects, private readonly sound: Sound, private readonly ev: WorldEvents, quality: Quality) {
    const layout = buildLayout(map, wave);
    this.mission = missionSpec(map, wave);
    this.terrain = new Terrain(map, layout, quality);
    this.terrain.attachDecals(scorchTexture());
    fx.terrain = this.terrain;
    fx.setTheme(map.theme);
    this.debris = new Debris(this.terrain, quality);
    this.debris.onSmoke = (p) => {
      if (Math.random() < 0.35) fx.smoke.spawn({ x: p.x, y: p.y, z: p.z, size: 1, grow: 3, life: 1.4, color: new THREE.Color(0.4, 0.38, 0.36), alpha: 0.4 });
    };
    this.structures = new Structures(map, layout, this.terrain, fx, this.debris, quality);
    this.structures.onDestroyed = (s) => this.onDestroyed(s);
    this.structures.blocks.onCollapse = (x, y, z, size) => {
      fx.collapse(x, y, z, size);
      fx.dustRing(x, z, size * 1.5, 18, new THREE.Color(0.5, 0.46, 0.4), 0.7);
      sound.explosion(new THREE.Vector3(x, y, z), 9);
      ev.shake(0.25, new THREE.Vector3(x, y, z));
    };
    this.defense = new AirDefense(this.structures, this.terrain, fx, {
      samLaunch: (p) => sound.sam(p),
      gun: (p) => sound.gun(p),
      burst: (p) => sound.explosion(p, 7),
      kill: (p) => this.intercepted(p),
    }, Math.min(1.2, 0.8 + (map.tier + wave) * 0.05));
    this.objectives = map.objective ? this.structures.list.filter((s) => map.objective!.kinds.includes(s.kind)) : [];
    if (map.objective) this.structures.highlight(map.objective.kinds);
    this.overlays = new Overlays(this.terrain);
    this.bomblets = new Bomblets(this.terrain);
    this.group.add(this.bomblets.group);
    this.group.add(this.terrain.group, this.structures.group, this.debris.group, this.defense.group, this.overlays.group);
    this.nextStrike = this.mission.retaliation ? this.mission.retaliation + 25 : Infinity;
  }

  get objectivesDown(): number {
    return this.objectives.filter((s) => !s.alive).length;
  }

  /** Mission progress on the same 0..1 scale as `mission.goal`. */
  get progress(): number {
    return this.objectives.length ? this.objectivesDown / this.objectives.length : this.structures.progress;
  }

  later(seconds: number, run: () => void): void {
    this.events.push({ at: this.time + seconds, run });
  }

  // --- launchers -----------------------------------------------------------

  canPlace(x: number, z: number, footprint: number): boolean {
    const p = PLAYER_ZONE;
    if (Math.abs(x - p.x) > p.rx - 4 || Math.abs(z - p.z) > p.rz - 4) return false;
    if (this.terrain.slopeAt(x, z) > 0.34 || this.terrain.heightAt(x, z) < WATER_Y + 2) return false;
    return this.launchers.every((l) => Math.hypot(l.pos.x - x, l.pos.z - z) > (l.spec.footprint + footprint) * 0.62);
  }

  addLauncher(type: LauncherType, x: number, z: number, yaw: number): Launcher {
    const l = new Launcher(type, x, z, yaw, this.terrain);
    this.launchers.push(l);
    this.group.add(l.group);
    return l;
  }

  removeLauncher(l: Launcher): void {
    const i = this.launchers.indexOf(l);
    if (i >= 0) this.launchers.splice(i, 1);
    l.dispose();
  }

  /** Best reachable target: value first, then proximity. */
  suggestTarget(l: Launcher): FireTarget | null {
    let best: Structure | null = null;
    let score = -Infinity;
    for (const s of this.structures.list) {
      if (!s.alive) continue;
      const d = Math.hypot(s.pos.x - l.pos.x, s.pos.z - l.pos.z);
      if (d > l.ammo.range) continue;
      const claimed = this.launchers.some((o) => o !== l && o.target?.structure === s) ? 260 : 0;
      // Slow rounds should not be sent straight at a live SAM site.
      const guarded = l.ammo.speed < 150 && this.structures.list.some((o) => o.alive && (o.kind === "sam" || o.kind === "shorad") && o.pos.distanceTo(s.pos) < 130);
      const v = (guarded ? -600 : 0) + s.value * (s.military ? 1.3 : 1) - d * 0.6 - claimed - (s.kind === "bunker" ? 300 : 0) + (this.objectives.includes(s) ? 500 : 0);
      if (v > score) {
        score = v;
        best = s;
      }
    }
    return best ? { pos: this.structures.aimPoint(best), structure: best } : null;
  }

  preview(l: Launcher): FlightPath | null {
    if (!l.target) return null;
    const flat = l.target.pos.clone().sub(l.pos).setY(0).normalize();
    const missile = l.ammo.category === "missile";
    const up = l.type === "silo" ? 1.57 : missile ? (l.ammo.flight === "cruise" ? 0.62 : 1.4) : 0.4;
    const dir = flat.multiplyScalar(Math.cos(up)).setY(Math.sin(up)).normalize();
    return buildPath(l.ammo, l.pos.clone().setY(l.pos.y + 5), dir, l.target.pos, this.terrain);
  }

  readonly launchEvents: LaunchEvents = {
    ignite: (l, pos, dir) => {
      const missile = l.ammo.category === "missile";
      const power = missile ? (l.ammo.sound.profile === "heavy" ? 1.35 : 1) : 0.42;
      this.fx.ignition(pos, dir, power);
      this.sound.launch(pos, l.ammo);
      this.ev.shake(missile ? 0.42 * power : 0.12, pos);
    },
    launch: (l, pos, dir, shot) => {
      if (!l.target) return;
      // Swarm members spread over the aim point and fly separate lanes.
      const n = l.salvo;
      const spread = n > 1 ? (shot - (n - 1) / 2) * (l.ammo.category === "drone" ? 11 : 16) : 0;
      const pos2 = l.target.pos.clone();
      if (n > 1 && shot > 0) pos2.add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(l.ammo.blastRadius * 0.55));
      const target: FireTarget = { pos: pos2, structure: l.target.structure };
      const p = new Projectile(l.ammo, buildPath(l.ammo, pos, dir, pos2, this.terrain, spread), target, levelDamage(l.level));
      this.projectiles.push(p);
      this.group.add(p.model.group);
      this.fired++;
      this.fx.dustRing(pos.x, pos.z, l.ammo.category === "missile" ? 13 : 5, 22);
      this.ev.shake(l.ammo.category === "missile" ? 0.5 : 0.15, pos);
      this.ev.launched(p, l);
    },
  };

  // --- damage --------------------------------------------------------------

  explode(p: THREE.Vector3, radius: number, damage: number, spec?: WeaponSpec, hostile = false): void {
    const ground = this.terrain.surfaceAt(p.x, p.z);
    const water = this.terrain.heightAt(p.x, p.z) < WATER_Y;
    const at = p.clone();
    at.y = Math.max(at.y, ground + 0.5);
    const low = at.y - ground < radius * 0.45;
    this.fx.explosion(at, radius, { water: water && low, hot: spec?.payloadType === "thermobaric" ? 1.25 : 1 });
    this.sound.explosion(at, radius);
    this.ev.shake(0.18 + radius * 0.018, at);
    if (low && !water) {
      this.terrain.crater(at.x, at.z, radius * 0.72, Math.min(3, radius * 0.07));
      this.debris.burst(at, Math.round(8 + radius * 0.8), 1.1, radius * 1.3, new THREE.Color(this.map.theme.dust).multiplyScalar(0.42), 2);
    }
    if (!hostile) this.structures.blast(at, radius, damage, spec?.payloadType ?? "he");
    else {
      for (const l of [...this.launchers]) {
        const d = Math.max(0, l.pos.distanceTo(at) - 7);
        if (d < radius) l.hp -= damage * (1 - d / radius);
        if (l.hp > 0) continue;
        this.explode(l.pos, 19, 0, undefined, false);
        this.fx.addFire(l.pos, 5, 20);
        this.ev.launcherLost(l);
        this.removeLauncher(l);
      }
    }
  }

  private impact(p: Projectile): void {
    const { spec } = p;
    const at = p.pos.clone();
    if (spec.payloadType === "cluster") {
      // The carrier opens above the target. The first canister falls on the aim
      // point itself and the rest land in a pattern around it.
      const burst = at.clone();
      burst.y = Math.max(burst.y, this.terrain.surfaceAt(at.x, at.z) + 16);
      this.fx.explosion(burst, 6, { air: true, hot: 0.8 });
      this.sound.explosion(burst, 9);
      this.ev.shake(0.2, burst);
      const n = 10;
      const aims = Array.from({ length: n }, (_, i) => {
        const a = i * 2.4 + rand(0.3);
        const r = i ? spec.blastRadius * (0.3 + 0.55 * (i / n)) : 0;
        return new THREE.Vector3(p.target.pos.x + Math.cos(a) * r, p.target.pos.y, p.target.pos.z + Math.sin(a) * r);
      });
      this.bomblets.spawn(burst, aims, (hit, i) => this.explode(hit, spec.blastRadius * 0.42, spec.damage * p.damageScale * (i ? 0.3 : 0.65), spec));
    } else {
      this.explode(at, spec.blastRadius, spec.damage * p.damageScale, spec, p.hostile);
      if (spec.payloadType === "thermobaric") this.later(0.16, () => this.explode(at.clone().setY(at.y + 5), spec.blastRadius * 0.75, spec.damage * 0.35, spec));
    }
  }

  private intercepted(p: Projectile): void {
    if (p.dead) return;
    this.fx.explosion(p.pos, 9 + p.spec.blastRadius * 0.2, { air: true });
    this.sound.explosion(p.pos, 15);
    this.debris.burst(p.pos, 7, 0.9, 16, new THREE.Color(0.2, 0.2, 0.2), 1);
    this.retire(p);
    this.ev.ended(p, false);
  }

  private retire(p: Projectile): void {
    this.sound.stopEngine(p);
    p.dispose();
  }

  private onDestroyed(s: Structure): void {
    if (s.kind === "ammo" || s.kind === "fuel") {
      const n = s.kind === "ammo" ? 9 : 5;
      this.explode(s.pos.clone().setY(s.pos.y + 3), s.kind === "ammo" ? 30 : 27, 130);
      for (let i = 0; i < n; i++) {
        this.later(0.25 + i * rand(0.18, 0.42), () => {
          const at = s.pos.clone().add(new THREE.Vector3(rand(-12, 12), 2, rand(-12, 12)));
          this.explode(at, rand(9, 17), 60);
          this.fx.sparks(at.x, at.y, at.z, 26, 52);
        });
      }
    } else if (s.kind === "powerplant") {
      this.explode(s.pos.clone().setY(s.pos.y + 5), 22, 40);
      this.structures.blocks.setPower(false, this.map.theme.night);
    } else if (s.military) {
      this.later(0.3, () => this.explode(s.pos.clone().setY(s.pos.y + 2), 14, 40));
    }
    this.ev.destroyed(s);
  }

  // --- counter-strikes -----------------------------------------------------

  private strike(): void {
    const from = this.structures.list.filter((s) => s.alive && (s.kind === "hq" || s.kind === "bunker" || s.kind === "hangar"));
    if (!from.length || !this.launchers.length) return;
    const src = from[Math.floor(Math.random() * from.length)];
    const l = this.launchers[Math.floor(Math.random() * this.launchers.length)];
    const pos = l.pos.clone().add(new THREE.Vector3(rand(-13, 13), 0, rand(-13, 13)));
    const start = src.pos.clone().setY(src.pos.y + src.height + 3);
    const path = buildPath(HOSTILE, start, new THREE.Vector3(0, 1, 0), pos, this.terrain);
    const p = new Projectile(HOSTILE, path, { pos, structure: null }, 1, true);
    this.projectiles.push(p);
    this.group.add(p.model.group);
    this.fx.ignition(start, new THREE.Vector3(0, 1, 0), 1);
    this.ev.incoming();
  }

  get hostileCount(): number {
    return this.projectiles.filter((p) => p.hostile).length;
  }

  // --- simulation ----------------------------------------------------------

  update(dt: number, instant: boolean, active: boolean, timeScale: number): void {
    this.time += dt;
    const due = this.events.filter((e) => e.at <= this.time);
    if (due.length) {
      this.events = this.events.filter((e) => e.at > this.time);
      due.forEach((e) => e.run());
    }
    if (active && this.time > this.nextStrike) {
      this.nextStrike = this.time + this.mission.retaliation * rand(0.8, 1.25);
      this.strike();
    }
    for (const l of this.launchers) l.update(dt, instant, this.launchEvents);
    for (const p of [...this.projectiles]) {
      if (p.dead) continue;
      if (p.update(dt, this.fx, this.debris, this.terrain, this.structures)) {
        this.impact(p);
        this.retire(p);
        this.ev.ended(p, true);
      } else {
        this.sound.engine(p, p.spec, p.pos, p.vel, p.powered || p.spec.category === "drone", timeScale);
      }
    }
    this.defense.update(dt, this.projectiles);
    this.projectiles = this.projectiles.filter((p) => !p.dead);
    this.structures.update(dt);
    this.debris.update(dt);
    this.bomblets.update(dt, this.fx);
  }

  dispose(): void {
    this.projectiles.forEach((p) => this.retire(p));
    this.launchers.forEach((l) => l.dispose());
    this.overlays.dispose();
    this.bomblets.dispose();
    this.structures.dispose();
    this.debris.dispose();
    this.terrain.dispose();
    this.group.removeFromParent();
  }
}

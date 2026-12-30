import * as THREE from "three";
import type { WeaponSpec } from "@/data/arsenal";
import { speedAt, weave, type FlightPath } from "@/physics/trajectory";
import type { Debris } from "@/physics/Debris";
import type { Effects } from "@/scene/Effects";
import { rand, smoothstep } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";
import type { FireTarget } from "./Launcher";
import type { Structures } from "./Structures";
import { WeaponModel } from "./weaponMeshes";

const FWD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
let nextId = 1;

/** One missile or drone in flight, friendly or hostile. */
export class Projectile {
  readonly id = nextId++;
  readonly model: WeaponModel;
  readonly pos = new THREE.Vector3();
  readonly dir = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  s = 0;
  t = 0;
  speed = 0;
  hp: number;
  /** Interceptors currently chasing this projectile. */
  chasers = 0;
  dead = false;
  private staged = false;
  private roll = 0;
  private readonly tail = new THREE.Vector3();
  private readonly prevTail = new THREE.Vector3();
  private readonly trail: THREE.Color;
  private readonly flameCol: THREE.Color;
  private readonly off = new THREE.Vector3();
  private readonly prevDir = new THREE.Vector3();
  private readonly phase = rand(6.28);

  constructor(readonly spec: WeaponSpec, readonly path: FlightPath, readonly target: FireTarget, readonly damageScale: number, readonly hostile = false) {
    this.model = new WeaponModel(spec);
    this.hp = spec.hp;
    this.trail = new THREE.Color(spec.trail.color);
    this.flameCol = new THREE.Color(spec.trail.flame || 0xffa050);
    path.curve.getPointAt(0, this.pos);
    path.curve.getTangentAt(0, this.dir);
    this.prevDir.copy(this.dir);
    this.orient(0);
    this.prevTail.copy(this.tail);
  }

  get progress(): number {
    return this.s / this.path.length;
  }

  get eta(): number {
    return (this.path.length - this.s) / Math.max(8, this.speed);
  }

  get powered(): boolean {
    return this.progress < this.path.burnout;
  }

  private orient(dt: number): void {
    const g = this.model.group;
    g.position.copy(this.pos);
    g.quaternion.setFromUnitVectors(FWD, this.dir);
    // Remove the arbitrary roll from setFromUnitVectors, then bank into turns.
    const m = new THREE.Matrix4().lookAt(this.dir, new THREE.Vector3(), Math.abs(this.dir.y) > 0.995 ? new THREE.Vector3(0, 0, -1) : UP);
    g.quaternion.setFromRotationMatrix(m);
    if (this.spec.category === "drone" || this.spec.flight === "cruise" || this.spec.flight === "glide") {
      const turn = this.prevDir.x * this.dir.z - this.prevDir.z * this.dir.x;
      const want = dt > 0 ? THREE.MathUtils.clamp((turn / dt) * 1.5, -0.9, 0.9) : 0;
      this.roll += (want - this.roll) * Math.min(1, dt * 4);
      g.rotateZ(this.roll);
    } else {
      g.rotateZ(this.t * 0.8);
    }
    this.prevDir.copy(this.dir);
    this.tail.copy(this.pos).addScaledVector(this.dir, this.model.tailZ);
  }

  /** Returns true when the projectile reaches a surface and should detonate. */
  update(dt: number, fx: Effects, debris: Debris, terrain: Terrain, structures: Structures): boolean {
    const { spec, path } = this;
    this.t += dt;
    this.speed = speedAt(spec, path, this.progress, this.t);
    this.s += this.speed * dt;
    const u = Math.min(1, this.progress);
    path.curve.getPointAt(u, this.pos);
    path.curve.getTangentAt(u, this.dir);
    weave(spec, u, this.t, this.off, this.dir);
    if (spec.category === "drone") {
      const k = smoothstep(0.06, 0.15, u) * smoothstep(0.98, 0.85, u);
      this.off.set(Math.sin(this.t * 1.1 + this.phase) * 1.4 * k, Math.sin(this.t * 1.7 + this.phase) * 0.9 * k, 0);
    }
    this.pos.add(this.off);
    this.vel.copy(this.dir).multiplyScalar(this.speed);
    this.orient(dt);

    if (!this.staged && u > path.staging) {
      this.staged = true;
      const b = this.model.dropBooster();
      if (b) {
        debris.throwMesh(b, this.vel.clone().multiplyScalar(0.55).add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3))), new THREE.Vector3(rand(-2, 2), rand(-1, 1), rand(-2, 2)), 0.6, 26, true);
        fx.spot(this.tail, 14, new THREE.Color(5, 3, 1.4), 0.25);
        fx.sparks(this.tail.x, this.tail.y, this.tail.z, 8, 14);
      }
      this.tail.copy(this.pos).addScaledVector(this.dir, this.model.tailZ);
    }

    const w = spec.trail.width;
    const burning = this.powered;
    if (spec.category === "missile" && spec.flight !== "cruise") {
      this.model.setFlame(burning ? w * 0.52 : 0);
      if (burning) {
        fx.exhaust(this.prevTail, this.tail, this.trail, w * 0.95, true, 2.4);
        fx.spot(this.tail, w * 4.6, this.flameCol.clone().multiplyScalar(2.6), 0.04, 0.8);
        fx.groundWash(this.pos.x, this.pos.z, this.pos.y - terrain.surfaceAt(this.pos.x, this.pos.z), 1.1);
      } else if (u > path.terminal) {
        const k = smoothstep(path.terminal, path.terminal + 0.12, u);
        const nose = this.pos.clone().addScaledVector(this.dir, spec.shape.len * 0.32);
        fx.plasma(nose, 3.6 + k * 3.4, k * (spec.flight === "ballistic" ? 0.55 : 1));
        fx.exhaust(this.prevTail, this.tail, this.trail, w * 0.34, false, 6);
      } else {
        fx.exhaust(this.prevTail, this.tail, this.trail, w * 0.25, false, 11);
      }
    } else {
      const boost = u < path.staging;
      const jet = spec.trail.flame > 0;
      this.model.setFlame(boost ? 1.1 : jet ? 0.4 : 0);
      if (boost) {
        fx.exhaust(this.prevTail, this.tail, this.trail, 1.7, true, 2.4);
        fx.spot(this.tail, 7, this.flameCol.clone().multiplyScalar(2), 0.04, 0.7);
      } else {
        fx.exhaust(this.prevTail, this.tail, this.trail, w, false, jet ? 6 : 9);
      }
    }
    this.prevTail.copy(this.tail);

    // Cluster carriers open in the air instead of hitting the target.
    if (spec.payloadType === "cluster" && u > path.terminal && this.pos.y < this.target.pos.y + 30) return true;
    if (this.progress >= 1) return true;
    if (u > 0.25 && this.pos.y < terrain.surfaceAt(this.pos.x, this.pos.z) + 0.4) return true;
    return !this.hostile && u > 0.6 && structures.heightCheck(this.pos) !== null;
  }

  dispose(): void {
    this.dead = true;
    this.model.dispose();
  }
}

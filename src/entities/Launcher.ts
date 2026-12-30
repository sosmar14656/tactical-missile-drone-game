import * as THREE from "three";
import { weapon, type WeaponSpec } from "@/data/arsenal";
import { LAUNCHERS, levelReload, type LauncherSpec, type LauncherType } from "@/data/launchers";
import type { LauncherState } from "@/game/types";
import { clamp, damp } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";
import { Kit } from "./kit";
import { truck } from "./props";
import type { Structure } from "./Structures";
import { WeaponModel } from "./weaponMeshes";

export interface FireTarget {
  pos: THREE.Vector3;
  structure: Structure | null;
}

export interface LaunchEvents {
  ignite(l: Launcher, pos: THREE.Vector3, dir: THREE.Vector3): void;
  launch(l: Launcher, pos: THREE.Vector3, dir: THREE.Vector3, shot: number): void;
}

const HULL: Record<LauncherType, number> = { tel: 0x7a7350, silo: 0x9a958a, catapult: 0x6d7358, swarm: 0x80754f };

interface Rig {
  body: THREE.Group;
  arm: THREE.Group;
  /** Muzzle anchors inside the arm. */
  slots: THREE.Vector3[];
  hatches: THREE.Object3D[];
}

function buildRig(type: LauncherType): Rig {
  const body = new THREE.Group();
  const arm = new THREE.Group();
  const slots: THREE.Vector3[] = [];
  const hatches: THREE.Object3D[] = [];
  const color = HULL[type];

  if (type === "tel") {
    const k = truck(new Kit(), 17, 5, color);
    for (const m of [1, -1]) for (const z of [-7.2, 1]) k.box(0.5, 1.5, 0.5, 0x33372e, [m * 1.75, 0.8, z]).box(1, 0.15, 1, 0x33372e, [m * 1.75, 0.1, z]);
    k.box(1.2, 0.9, 1.6, 0x4a4c3a, [0, 2.5, 4.2]);
    body.add(k.mesh());
    const a = new Kit().box(1.1, 0.45, 13, 0x4c4b39, [0, 0.2, 6.2]).box(2.2, 0.35, 0.8, 0x4c4b39, [0, 0.2, 0.6]);
    for (const z of [1.6, 5.4, 9.2]) a.box(1.7, 0.3, 0.45, 0x2f3029, [0, 0.52, z]).box(0.18, 0.9, 0.45, 0x2f3029, [0.8, 0.85, z]).box(0.18, 0.9, 0.45, 0x2f3029, [-0.8, 0.85, z]);
    arm.add(a.mesh());
    arm.position.set(0, 2.35, -7.4);
    slots.push(new THREE.Vector3(0, 1.35, 0));
  } else if (type === "silo") {
    const k = new Kit().post(8, 7.4, 2.2, 0x8d897e, [0, 0.7, 0], 28).post(5.2, 5.2, 0.3, 0x57564f, [0, 1.9, 0], 28).post(3.1, 3.1, 0.1, 0x070707, [0, 2.08, 0], 28);
    k.add(new THREE.TorusGeometry(3.2, 0.32, 8, 32).rotateX(Math.PI / 2), 0xc9a23a, [0, 2.15, 0]);
    for (let i = 0; i < 4; i++) k.box(1.3, 1.2, 1.3, 0x6c6a62, [Math.cos(i * 1.57 + 0.78) * 6.4, 2.2, Math.sin(i * 1.57 + 0.78) * 6.4]);
    k.box(2.6, 2.3, 3.2, 0x7b776b, [9.6, 1, 0]);
    body.add(k.mesh());
    for (const m of [1, -1]) {
      const h = new THREE.Group();
      const door = new Kit().add(new THREE.CylinderGeometry(3.15, 3.15, 0.55, 20, 1, false, m > 0 ? 0 : Math.PI, Math.PI), 0x77786c, [-m * 3.2, 0, 0]).box(1.2, 0.3, 2.4, 0xb23f26, [-m * 1.6, 0.3, 0]);
      h.add(door.mesh());
      h.position.set(m * 3.2, 2.45, 0);
      body.add(h);
      hatches.push(h);
    }
    arm.position.set(0, 0, 0);
    arm.rotation.x = -Math.PI / 2;
    slots.push(new THREE.Vector3(0, 0, 0));
  } else if (type === "catapult") {
    const k = new Kit().box(2.4, 0.5, 9, 0x3b3f33, [0, 1.2, 0]).box(1.8, 1.3, 1.8, color, [0, 2, -3.2]);
    for (const m of [1, -1]) for (const z of [-2.6, -0.8]) k.add(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 14).rotateZ(Math.PI / 2), 0x1b1b1a, [m * 1.5, 0.75, z]);
    k.box(0.3, 1.2, 0.3, 0x3b3f33, [0, 0.6, 4.3]).box(0.2, 0.2, 3, 0x3b3f33, [0, 1, 5.6]);
    body.add(k.mesh());
    const a = new Kit().box(0.3, 0.45, 11, 0x9a9c8c, [0.45, 0, 4.6]).box(0.3, 0.45, 11, 0x9a9c8c, [-0.45, 0, 4.6]).box(1.5, 0.35, 1.3, 0xb23f26, [0, 0.35, 1.4]);
    for (let i = 0; i < 6; i++) a.box(1.1, 0.14, 0.14, 0x3b3f33, [0, -0.1, i * 1.9]);
    a.box(0.25, 3, 0.25, 0x3b3f33, [0, -1.3, 8]);
    arm.add(a.mesh());
    arm.position.set(0, 2.5, -3.4);
    slots.push(new THREE.Vector3(0, 1.1, 2.4));
  } else {
    body.add(truck(new Kit(), 14, 4, color).mesh());
    const a = new Kit();
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) - 1) * 1.5;
      const y = Math.floor(i / 3) * 1.15 + 0.6;
      a.box(1.46, 0.06, 7, 0x6b6448, [x, y - 0.55, 3]).box(1.46, 0.06, 7, 0x6b6448, [x, y + 0.55, 3]).box(0.06, 1.1, 7, 0x5d573e, [x - 0.72, y, 3]).box(0.06, 1.1, 7, 0x5d573e, [x + 0.72, y, 3]);
      a.box(1.36, 1, 0.08, 0x0f100e, [x, y, 1]).add(new THREE.ConeGeometry(0.34, 1.3, 8).rotateX(Math.PI / 2), 0xcfcab9, [x, y, 5.5]);
      slots.push(new THREE.Vector3(x, y, 3));
    }
    a.box(4.7, 3.6, 0.2, 0x6b6448, [0, 1.75, -0.5]);
    arm.add(a.mesh());
    arm.position.set(0, 2.2, -5.6);
  }
  body.add(arm);
  return { body, arm, slots, hatches };
}

let nextId = 1;

export class Launcher {
  readonly id = nextId++;
  readonly group = new THREE.Group();
  readonly spec: LauncherSpec;
  level = 1;
  hp: number;
  yaw: number;
  state: LauncherState = "ready";
  target: FireTarget | null = null;
  ammo: WeaponSpec;
  private readonly rig: Rig;
  private loaded: WeaponModel | null = null;
  private lift = 0;
  private hold = 0;
  private timer = 0;
  private reloadTotal = 1;
  private shots = 0;
  private shot = 0;
  private lit = false;
  private recoil = 0;
  private recoilV = 0;
  private yawGoal: number;

  constructor(readonly type: LauncherType, x: number, z: number, yaw: number, private readonly terrain: Terrain) {
    this.spec = LAUNCHERS[type];
    this.hp = this.spec.hp;
    this.ammo = weapon(this.spec.defaultAmmo);
    this.yaw = this.yawGoal = yaw;
    this.rig = buildRig(type);
    this.group.add(this.rig.body);
    this.moveTo(x, z);
    this.load();
  }

  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  moveTo(x: number, z: number): void {
    this.group.position.set(x, this.terrain.surfaceAt(x, z), z);
    this.orient();
  }

  rotate(a: number): void {
    this.yawGoal += a;
  }

  setYaw(y: number): void {
    this.yaw = this.yawGoal = y;
    this.orient();
  }

  private orient(): void {
    const n = this.terrain.normalAt(this.pos.x, this.pos.z);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw));
  }

  setAmmo(w: WeaponSpec): void {
    this.ammo = w;
    this.load();
  }

  setTarget(t: FireTarget): void {
    this.target = t;
    if (this.type === "silo") return;
    // Trucks turn themselves when the target is far outside their arc.
    const want = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
    const diff = Math.atan2(Math.sin(want - this.yawGoal), Math.cos(want - this.yawGoal));
    if (Math.abs(diff) > 0.75) this.yawGoal += diff;
  }

  get inRange(): boolean {
    return !!this.target && Math.hypot(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z) <= this.ammo.range;
  }

  get salvo(): number {
    return this.spec.salvo[this.level - 1];
  }

  get progress(): number {
    return this.state === "reloading" ? clamp(1 - this.timer / this.reloadTotal) : this.state === "ready" ? 1 : 0;
  }

  private load(): void {
    this.loaded?.dispose();
    this.loaded = null;
    if (this.type === "swarm") return;
    const m = new WeaponModel(this.ammo);
    const s = this.rig.slots[0];
    const L = this.ammo.shape.len;
    if (this.type === "silo") m.group.position.set(0, 0, 2.9 - L / 2);
    else if (this.type === "tel") m.group.position.set(s.x, s.y, L / 2 - 0.2 + (m.geo.booster && this.ammo.flight === "cruise" ? 2.4 : 0));
    else m.group.position.set(s.x, s.y, s.z + L * 0.2);
    this.rig.arm.add(m.group);
    this.loaded = m;
  }

  /** World muzzle transform for one shot. */
  private muzzle(shot: number): { pos: THREE.Vector3; dir: THREE.Vector3 } {
    this.group.updateMatrixWorld(true);
    const local = this.loaded ? this.loaded.group.position.clone() : this.rig.slots[shot % this.rig.slots.length].clone();
    const pos = this.rig.arm.localToWorld(local);
    const dir = new THREE.Vector3(0, 0, 1).transformDirection(this.rig.arm.matrixWorld);
    return { pos, dir };
  }

  fire(rounds: number): boolean {
    if (this.state !== "ready" || rounds < 1) return false;
    this.state = "arming";
    this.shots = rounds;
    this.shot = 0;
    this.timer = 0;
    this.lit = false;
    return true;
  }

  private get elevation(): number {
    if (this.type === "tel") return this.ammo.flight === "cruise" ? 0.62 : 1.4;
    if (this.type === "swarm") return 0.52;
    if (this.type === "catapult") return 0.3;
    return 0;
  }

  update(dt: number, instant: boolean, ev: LaunchEvents): void {
    const diff = this.yawGoal - this.yaw;
    if (Math.abs(diff) > 0.001) {
      this.yaw += clamp(diff, -1.5 * dt, 1.5 * dt);
      this.orient();
    }
    const raise = this.state === "arming" || this.state === "firing" || this.hold > 0;
    this.hold -= dt;
    this.lift = clamp(this.lift + (raise ? dt / 1.15 : -dt / 2.2));
    const e = this.lift * this.lift * (3 - 2 * this.lift);

    // Spring-damped chassis kick.
    this.recoilV += (-this.recoil * 90 - this.recoilV * 7) * dt;
    this.recoil += this.recoilV * dt;
    this.rig.body.rotation.x = this.recoil;
    this.rig.body.position.y = -Math.abs(this.recoil) * 1.6;

    if (this.type === "silo") this.rig.hatches.forEach((h, i) => (h.rotation.z = (i ? 1 : -1) * e * 1.95));
    else this.rig.arm.rotation.x = -(this.type === "catapult" ? this.elevation : e * this.elevation);

    if (this.state === "arming") {
      if (this.lift >= 1 && Math.abs(diff) < 0.12) {
        this.state = "firing";
        this.timer = 0;
      }
    } else if (this.state === "firing") {
      this.timer -= dt;
      if (this.timer > 0) return;
      const { pos, dir } = this.muzzle(this.shot);
      if (!this.lit) {
        // Ignition first, liftoff a beat later.
        this.lit = true;
        this.timer = this.ammo.category === "missile" ? 0.55 : 0.12;
        const tail = pos.clone().addScaledVector(dir, -this.ammo.shape.len / 2);
        if (this.type === "silo") tail.y = this.pos.y + 2.4;
        ev.ignite(this, tail, dir);
        this.recoilV += this.ammo.category === "missile" ? -0.5 : -0.2;
        return;
      }
      this.lit = false;
      ev.launch(this, pos, dir, this.shot);
      if (this.loaded) this.loaded.group.visible = false;
      this.recoilV += this.type === "silo" ? 0 : this.ammo.category === "missile" ? -1.5 : -0.75;
      this.shot++;
      if (this.shot < this.shots) {
        this.timer = this.spec.interval;
        if (this.loaded) this.loaded.group.visible = true;
      } else {
        this.state = "reloading";
        this.hold = 1.6;
        this.reloadTotal = this.timer = instant ? 0.35 : this.ammo.reloadTime * this.spec.reloadScale * levelReload(this.level);
      }
    } else if (this.state === "reloading") {
      if (instant) this.timer = Math.min(this.timer, 0.35);
      this.timer -= dt;
      if (this.timer < this.reloadTotal * 0.22 && this.loaded) this.loaded.group.visible = true;
      if (this.timer <= 0) this.state = "ready";
    }
  }

  tintGhost(valid: boolean): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = false;
        o.material = valid ? ghostOk : ghostBad;
      }
    });
  }

  dispose(): void {
    this.loaded?.dispose();
    this.group.removeFromParent();
    this.rig.body.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

const ghostOk = new THREE.MeshBasicMaterial({ color: 0xd9c58a, transparent: true, opacity: 0.5, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: 0xff4a22, transparent: true, opacity: 0.5, depthWrite: false });

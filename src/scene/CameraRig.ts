import * as THREE from "three";
import type { CameraProfile } from "@/data/arsenal";
import type { CameraMode } from "@/game/types";
import { clamp, damp, lerp, smoothstep } from "./noise";
import type { Terrain } from "./Terrain";

export interface ChaseSubject {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  profile: CameraProfile;
  /** 0..1 flight progress. */
  progress: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Three camera behaviours (map orbit, chase, impact) that each output a pose;
 * the rig blends between poses and layers shake and FOV kick on top.
 */
export class CameraRig {
  mode: CameraMode = "map";
  readonly target = new THREE.Vector3(0, 0, 120);
  private readonly goal = new THREE.Vector3(0, 0, 120);
  yaw = 0;
  pitch = 0.72;
  dist = 330;
  private goalDist = 330;
  private goalYaw = 0;
  private goalPitch = 0.72;
  /** User orbit offset while chasing. */
  private lookYaw = 0;
  private lookPitch = 0;
  private trauma = 0;
  private kick = 0;
  private time = 0;
  private blend = 1;
  private readonly fromPos = new THREE.Vector3();
  private readonly fromLook = new THREE.Vector3();
  private readonly pos = new THREE.Vector3(0, 300, 500);
  private readonly look = new THREE.Vector3();
  private fov = 50;
  private readonly offset = new THREE.Vector3();
  private readonly heading = new THREE.Vector3(0, 0, -1);
  private impactCam: THREE.Vector3 | null = null;
  private readonly impactLook = new THREE.Vector3();
  private chaseReady = false;
  private riding = false;
  terrain!: Terrain;

  constructor(private readonly camera: THREE.PerspectiveCamera) {}

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    this.cut();
    this.mode = mode;
    this.lookYaw = this.lookPitch = 0;
    this.chaseReady = false;
  }

  /** Start a smooth transition from the current pose. */
  cut(): void {
    this.fromPos.copy(this.pos);
    this.fromLook.copy(this.look);
    this.blend = 0;
  }

  jump(x: number, z: number, dist: number, yaw: number, pitch: number): void {
    this.goal.set(x, this.terrain.surfaceAt(x, z), z);
    this.goalDist = dist;
    this.goalYaw = yaw;
    this.goalPitch = pitch;
  }

  snap(): void {
    this.target.copy(this.goal);
    this.dist = this.goalDist;
    this.yaw = this.goalYaw;
    this.pitch = this.goalPitch;
    this.blend = 1;
  }

  /** True while the user (not a missile) owns the camera. */
  get free(): boolean {
    return !this.riding && !this.impactCam;
  }

  orbit(dx: number, dy: number): void {
    if (this.free) {
      this.goalYaw -= dx * 0.0052;
      this.goalPitch = clamp(this.goalPitch + dy * 0.0042, 0.12, 1.5);
    } else {
      this.lookYaw -= dx * 0.0055;
      this.lookPitch = clamp(this.lookPitch + dy * 0.004, -0.5, 1.1);
    }
  }

  twist(a: number): void {
    if (this.free) this.goalYaw += a;
  }

  pan(dx: number, dy: number): void {
    if (!this.free) return this.orbit(dx, dy);
    const k = this.dist * 0.0017;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.goal.x = clamp(this.goal.x - (dx * c + dy * s) * k, -460, 460);
    this.goal.z = clamp(this.goal.z - (-dx * s + dy * c) * k, -450, 400);
  }

  zoom(f: number): void {
    this.goalDist = clamp(this.goalDist * f, 45, 620);
  }

  focus(x: number, z: number): void {
    this.goal.set(x, 0, z);
  }

  shake(amount: number, at?: THREE.Vector3): void {
    const d = at ? this.camera.position.distanceTo(at) : 0;
    const v = amount * clamp(1.25 - d / 420);
    if (v <= 0) return;
    this.trauma = Math.min(1, this.trauma + v);
    this.kick = Math.max(this.kick, v * 11);
  }

  /** Pick a vantage point beside the target that buildings do not block. */
  planImpact(target: THREE.Vector3, approach: THREE.Vector3, radius: number, blocked: (a: THREE.Vector3, b: THREE.Vector3) => number): void {
    const d = 62 + radius * 2.3;
    const base = Math.atan2(-approach.x, -approach.z);
    let best = Infinity;
    const p = new THREE.Vector3();
    const chosen = new THREE.Vector3();
    for (const a of [0.9, -0.9, 1.4, -1.4, 0.4, -0.4, 2.2, -2.2]) {
      p.set(target.x + Math.sin(base + a) * d, 0, target.z + Math.cos(base + a) * d);
      p.y = Math.max(target.y + 20 + radius * 0.7, this.terrain.surfaceAt(p.x, p.z) + 12);
      const score = blocked(p, target) * 10 + (this.terrain.lineOfSight(p, target) ? 0 : 30) + Math.abs(Math.abs(a) - 0.9);
      if (score < best) {
        best = score;
        chosen.copy(p);
      }
    }
    if (best >= 10) chosen.y += 45;
    this.impactCam = chosen;
    this.impactLook.copy(target);
    this.impactLook.y += 6;
    this.cut();
  }

  /** Turn the impact camera toward a mid-air event. */
  watch(p: THREE.Vector3): void {
    this.impactLook.copy(p);
    this.cut();
  }

  clearImpact(): void {
    if (!this.impactCam) return;
    this.impactCam = null;
    this.chaseReady = false;
    this.cut();
  }

  get inImpact(): boolean {
    return this.impactCam !== null;
  }

  update(dt: number, subject: ChaseSubject | null): void {
    this.time += dt;
    const k = damp(9, dt);
    this.goal.y += (this.terrain.surfaceAt(this.goal.x, this.goal.z) - this.goal.y) * damp(4, dt);
    this.target.lerp(this.goal, k);
    this.dist = lerp(this.dist, this.goalDist, k);
    this.yaw = lerp(this.yaw, this.goalYaw, k);
    this.pitch = lerp(this.pitch, this.goalPitch, k);
    this.blend = Math.min(1, this.blend + dt * 1.35);

    let fov = 48;
    const riding = this.mode !== "map" && subject !== null;
    if (riding !== this.riding) {
      if (!this.impactCam) this.cut();
      this.riding = riding;
      this.lookYaw = this.lookPitch = 0;
      this.chaseReady = false;
    }
    if (this.impactCam) {
      this.pos.copy(this.impactCam);
      const toward = subject ? clamp(subject.pos.distanceTo(this.impactLook) / 260) * 0.75 : 0;
      this.look.copy(this.impactLook);
      if (subject) this.look.lerp(subject.pos, toward);
      fov = subject ? 44 : 40;
    } else if (this.mode !== "map" && subject) {
      const p = subject.profile;
      if (!this.chaseReady) this.heading.copy(subject.dir);
      this.heading.lerp(subject.dir, damp(5, dt)).normalize();
      const flat = this.offset.set(this.heading.x, this.heading.y * 0.75, this.heading.z);
      if (flat.lengthSq() < 0.05) flat.set(0, 0, -1);
      flat.normalize();
      const side = new THREE.Vector3().crossVectors(this.heading, UP);
      if (side.lengthSq() < 0.02) side.set(1, 0, 0);
      side.normalize();
      // Start wide and to the side for liftoff, then settle in behind.
      const early = 1 - smoothstep(0.02, 0.16, subject.progress);
      const want = new THREE.Vector3()
        .addScaledVector(flat, -p.back * (1 - early * 0.35))
        .addScaledVector(side, p.side + early * p.back * 0.85)
        .addScaledVector(UP, p.up + early * 2);
      want.applyAxisAngle(UP, this.lookYaw);
      want.y += Math.sin(this.lookPitch) * p.back;
      this.pos.copy(subject.pos).add(want);
      const g = this.terrain.surfaceAt(this.pos.x, this.pos.z) + 3;
      if (this.pos.y < g) this.pos.y = g;
      this.look.copy(subject.pos).addScaledVector(this.heading, 14 * (1 - early));
      fov = lerp(p.fov, 52, early);
      this.chaseReady = true;
    } else {
      const c = Math.cos(this.pitch);
      this.pos.set(
        this.target.x + Math.sin(this.yaw) * c * this.dist,
        this.target.y + Math.sin(this.pitch) * this.dist,
        this.target.z + Math.cos(this.yaw) * c * this.dist,
      );
      const g = this.terrain.surfaceAt(this.pos.x, this.pos.z) + 6;
      if (this.pos.y < g) this.pos.y = g;
      this.look.copy(this.target);
    }

    if (this.blend < 1) {
      const t = this.blend * this.blend * (3 - 2 * this.blend);
      this.pos.lerpVectors(this.fromPos, this.pos.clone(), t);
      this.look.lerpVectors(this.fromLook, this.look.clone(), t);
    }

    this.camera.position.copy(this.pos);
    const s = this.trauma * this.trauma;
    if (s > 0.0005) {
      const f = this.time * 27;
      const amp = s * Math.min(9, 1.2 + this.pos.distanceTo(this.look) * 0.03);
      this.camera.position.x += Math.sin(f * 1.1) * amp;
      this.camera.position.y += Math.sin(f * 1.37 + 2) * amp * 0.8;
      this.camera.position.z += Math.cos(f * 0.93 + 1) * amp;
    }
    this.camera.lookAt(this.look);
    if (s > 0.0005) this.camera.rotateZ(Math.sin(this.time * 31) * s * 0.05);
    this.trauma = Math.max(0, this.trauma - dt * 1.15);
    this.kick *= Math.exp(-dt * 5.5);

    // Portrait screens need a wider vertical FOV to keep the subject framed.
    const portrait = this.camera.aspect < 0.8 ? 11 : 0;
    this.fov += (fov + portrait - this.fov) * damp(4, dt);
    this.camera.fov = this.fov + this.kick;
    this.camera.updateProjectionMatrix();
  }

  get focusPoint(): THREE.Vector3 {
    return this.look;
  }

  get viewDistance(): number {
    return this.pos.distanceTo(this.look);
  }
}

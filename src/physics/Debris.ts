import * as THREE from "three";
import type { Quality } from "@/game/types";
import { rand } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";

export const GRAVITY = 34;

/** Minimal rigid body: position, orientation, bounce, friction, sleep. */
export interface Body {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  half: number;
  rest: number;
  asleep: boolean;
}

const dq = new THREE.Quaternion();
const ax = new THREE.Vector3();

/** Integrates one body. Returns the impact speed on the step it hits ground. */
export function stepBody(b: Body, dt: number, ground: number): number {
  b.vel.y -= GRAVITY * dt;
  b.pos.addScaledVector(b.vel, dt);
  const w = b.spin.length();
  if (w > 0.001) b.quat.premultiply(dq.setFromAxisAngle(ax.copy(b.spin).divideScalar(w), w * dt)).normalize();
  const floor = ground + b.half;
  if (b.pos.y > floor) return 0;
  const hit = -b.vel.y;
  b.pos.y = floor;
  if (hit > 3) {
    b.vel.y = hit * 0.28;
    b.vel.x = b.vel.x * 0.62 + rand(-1, 1) * hit * 0.08;
    b.vel.z = b.vel.z * 0.62 + rand(-1, 1) * hit * 0.08;
    b.spin.multiplyScalar(0.6);
  } else {
    b.vel.y = 0;
    const f = Math.exp(-6 * dt);
    b.vel.x *= f;
    b.vel.z *= f;
    b.spin.multiplyScalar(Math.exp(-9 * dt));
    b.rest += dt;
    if (b.rest > 0.6) b.asleep = true;
  }
  return Math.max(0, hit);
}

interface Chunk extends Body {
  scale: THREE.Vector3;
  life: number;
}

interface FreeMesh extends Body {
  mesh: THREE.Object3D;
  life: number;
  smoking: boolean;
}

/** Pooled instanced rubble plus free-flying meshes (stages, wreck parts). */
export class Debris {
  readonly group = new THREE.Group();
  private readonly boxes: THREE.InstancedMesh;
  private readonly chunks: Chunk[] = [];
  private free: FreeMesh[] = [];
  private cursor = 0;
  private readonly max: number;
  private readonly m = new THREE.Matrix4();
  onSmoke: (p: THREE.Vector3) => void = () => {};

  constructor(private readonly terrain: Terrain, quality: Quality) {
    this.max = quality === "high" ? 700 : 260;
    this.boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), this.max);
    this.boxes.castShadow = this.boxes.receiveShadow = true;
    this.boxes.frustumCulled = false;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) {
      this.boxes.setMatrixAt(i, this.m);
      this.boxes.setColorAt(i, new THREE.Color(1, 1, 1));
      this.chunks.push({
        pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), scale: new THREE.Vector3(),
        half: 0, rest: 0, asleep: true, life: 0,
      });
    }
    this.group.add(this.boxes);
  }

  burst(p: THREE.Vector3, n: number, size: number, speed: number, color: THREE.Color, spread = 1): void {
    for (let i = 0; i < n; i++) {
      const k = this.cursor++ % this.max;
      const c = this.chunks[k];
      const a = rand(6.28);
      const e = rand(0.15, 1);
      const v = speed * rand(0.35, 1.1);
      c.pos.set(p.x + rand(-spread, spread), p.y + rand(spread), p.z + rand(-spread, spread));
      c.quat.setFromEuler(new THREE.Euler(rand(6), rand(6), rand(6)));
      c.vel.set(Math.cos(a) * v * (1 - e * 0.5), e * v, Math.sin(a) * v * (1 - e * 0.5));
      c.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
      c.scale.set(size * rand(0.4, 1.3), size * rand(0.25, 0.8), size * rand(0.4, 1.3));
      c.half = c.scale.y * 0.42;
      c.rest = 0;
      c.asleep = false;
      c.life = rand(14, 26);
      this.boxes.setColorAt(k, color);
    }
    if (this.boxes.instanceColor) this.boxes.instanceColor.needsUpdate = true;
  }

  throwMesh(mesh: THREE.Object3D, vel: THREE.Vector3, spin: THREE.Vector3, half: number, life = 30, smoking = false): void {
    this.group.add(mesh);
    if (this.free.length > 60) this.free.shift()!.mesh.removeFromParent();
    this.free.push({ mesh, pos: mesh.position, quat: mesh.quaternion, vel: vel.clone(), spin: spin.clone(), half, rest: 0, asleep: false, life, smoking });
  }

  update(dt: number): void {
    let dirty = false;
    for (let k = 0; k < this.max; k++) {
      const c = this.chunks[k];
      if (c.life <= 0) continue;
      c.life -= dt;
      if (!c.asleep) stepBody(c, dt, this.terrain.surfaceAt(c.pos.x, c.pos.z));
      else if (c.life > 1.2) continue;
      const s = Math.max(0, Math.min(1, c.life));
      this.m.compose(c.pos, c.quat, ax.copy(c.scale).multiplyScalar(s));
      this.boxes.setMatrixAt(k, this.m);
      dirty = true;
    }
    if (dirty) this.boxes.instanceMatrix.needsUpdate = true;

    for (const f of this.free) {
      f.life -= dt;
      if (!f.asleep) {
        stepBody(f, dt, this.terrain.surfaceAt(f.pos.x, f.pos.z));
        if (f.smoking) this.onSmoke(f.pos);
      }
      if (f.life < 2) f.pos.y -= dt * 2;
    }
    this.free = this.free.filter((f) => {
      if (f.life > 0) return true;
      f.mesh.removeFromParent();
      return false;
    });
  }

  dispose(): void {
    this.boxes.geometry.dispose();
    (this.boxes.material as THREE.Material).dispose();
    this.boxes.dispose();
  }
}

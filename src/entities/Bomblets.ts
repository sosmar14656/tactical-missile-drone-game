import * as THREE from "three";
import { GRAVITY } from "@/physics/Debris";
import type { Effects } from "@/scene/Effects";
import { rand } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";

interface Bomblet {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  roll: number;
  quat: THREE.Quaternion;
  life: number;
  onLand: (p: THREE.Vector3) => void;
}

const MAX = 120;
const UP = new THREE.Vector3(0, 1, 0);
const TRAIL = new THREE.Color(3.2, 1.5, 0.5);
const SMOKE = new THREE.Color(0.9, 0.88, 0.84);
// Canister with a pointed nose so its heading reads at a glance.
const GEO = (() => {
  const body = new THREE.CylinderGeometry(0.42, 0.42, 1.6, 8);
  const nose = new THREE.ConeGeometry(0.42, 0.7, 8).translate(0, 1.15, 0);
  const g = new THREE.BufferGeometry();
  const a = body.toNonIndexed();
  const b = nose.toNonIndexed();
  const pos = new Float32Array(a.getAttribute("position").array.length + b.getAttribute("position").array.length);
  pos.set(a.getAttribute("position").array as Float32Array, 0);
  pos.set(b.getAttribute("position").array as Float32Array, a.getAttribute("position").array.length);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
})();

/** Cluster submunitions: visible canisters that fall from an airburst and detonate on landing. */
export class Bomblets {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private items: Bomblet[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3(2.6, 2.6, 2.6);
  private readonly dir = new THREE.Vector3();

  constructor(private readonly terrain: Terrain) {
    this.mesh = new THREE.InstancedMesh(
      GEO,
      new THREE.MeshStandardMaterial({ color: 0xd9c070, metalness: 0.45, roughness: 0.35, emissive: 0xff7a1a, emissiveIntensity: 0.9 }),
      MAX,
    );
    this.mesh.castShadow = true;
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  /** Release one canister per aim point, timed so each lands on its own point. */
  spawn(from: THREE.Vector3, aims: THREE.Vector3[], onLand: (p: THREE.Vector3, index: number) => void): void {
    aims.forEach((aim, i) => {
      if (this.items.length >= MAX) return;
      const vy = rand(5, 11);
      const drop = Math.max(2, from.y - this.terrain.surfaceAt(aim.x, aim.z));
      const t = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * drop)) / GRAVITY;
      this.items.push({
        pos: from.clone(),
        prev: from.clone(),
        vel: new THREE.Vector3((aim.x - from.x) / t, vy, (aim.z - from.z) / t),
        roll: rand(-6, 6),
        quat: new THREE.Quaternion(),
        life: 6,
        onLand: (p) => onLand(p, i),
      });
    });
  }

  update(dt: number, fx: Effects): void {
    const alive: Bomblet[] = [];
    for (const b of this.items) {
      b.life -= dt;
      b.vel.y -= GRAVITY * dt;
      b.pos.addScaledVector(b.vel, dt);
      const ground = this.terrain.surfaceAt(b.pos.x, b.pos.z);
      if (b.pos.y <= ground + 0.8 || b.life <= 0) {
        b.onLand(new THREE.Vector3(b.pos.x, ground + 0.5, b.pos.z));
        continue;
      }
      if (b.vel.lengthSq() > 0.01) {
        this.dir.copy(b.vel).normalize();
        b.quat.setFromUnitVectors(UP, this.dir);
      }
      b.quat.multiply(new THREE.Quaternion().setFromAxisAngle(UP, b.roll * (6 - b.life)));
      fx.spot(b.pos, 5.2, TRAIL, 0.06, 1);
      fx.exhaust(b.prev, b.pos, SMOKE, 0.9, false, 2.2);
      b.prev.copy(b.pos);
      this.m.compose(b.pos, b.quat, this.s);
      this.mesh.setMatrixAt(alive.length, this.m);
      alive.push(b);
    }
    this.items = alive;
    this.mesh.count = alive.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.items = [];
    this.mesh.count = 0;
    this.mesh.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

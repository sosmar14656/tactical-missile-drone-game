import * as THREE from "three";
import type { Placement } from "@/data/maps";
import { stepBody, type Body, type Debris } from "@/physics/Debris";
import type { Effects } from "@/scene/Effects";
import { hash2, rand } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";
import { facadeTexture } from "@/scene/textures";

const enum S {
  Static,
  Toppling,
  Falling,
  Rest,
  Gone,
}

interface Block extends Body {
  style: number;
  index: number;
  floor: number;
  /** Column id inside the building grid; -1 for roof furniture. */
  col: number;
  size: THREE.Vector3;
  hp: number;
  state: S;
  landed: boolean;
}

export interface Building {
  x: number;
  z: number;
  y: number;
  half: number;
  height: number;
  floors: number;
  perFloor: number;
  blocks: Block[];
  alive: number;
  total: number;
  rubble: number;
}

interface Topple {
  blocks: { b: Block; rel: THREE.Vector3; q: THREE.Quaternion }[];
  pivot: THREE.Vector3;
  axis: THREE.Vector3;
  angle: number;
  omega: number;
  height: number;
  release: number;
}

const TINTS = [
  [0xb9c6cc, 0xdfe5e6, 0x8fa4ad, 0xcfd2cc],
  [0xffffff, 0xe9dcc4, 0xd8cdbb, 0xf3e6cf],
  [0xffffff, 0xe0c6a6, 0xd9b596, 0xf0dfc6],
];

/**
 * Every city building is a stack of instanced segments. Blasts knock segments
 * out, unsupported floors drop, and a gutted storey makes the rest topple.
 */
export class BlockField {
  readonly group = new THREE.Group();
  readonly buildings: Building[] = [];
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly mats: THREE.MeshStandardMaterial[] = [];
  private active: { b: Block; home: Building }[] = [];
  private topples: Topple[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly dirty = new Set<number>();
  onCollapse: (x: number, y: number, z: number, size: number) => void = () => {};

  constructor(places: Placement[], private readonly terrain: Terrain, private readonly fx: Effects, private readonly debris: Debris, night: number) {
    const counts = [0, 0, 0];
    for (const p of places) this.buildings.push(this.plan(p, counts));
    const box = new THREE.BoxGeometry(1, 1, 1);
    // Sides sample the window area, top and bottom sample the plain strip.
    const uv = box.getAttribute("uv") as THREE.BufferAttribute;
    const nor = box.getAttribute("normal");
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, 0.05 + uv.getX(i) * 0.9, 0.9 + uv.getY(i) * 0.08);
      else uv.setY(i, uv.getY(i) * 0.872);
    }
    for (let s = 0; s < 3; s++) {
      const f = facadeTexture(s);
      const mat = new THREE.MeshStandardMaterial({
        map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: night * 1.7,
        roughness: s === 0 ? 0.42 : 0.86, metalness: s === 0 ? 0.3 : 0.02,
      });
      const im = new THREE.InstancedMesh(box, mat, Math.max(1, counts[s]));
      im.count = counts[s];
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      this.mats.push(mat);
      this.meshes.push(im);
      this.group.add(im);
    }
    const c = new THREE.Color();
    this.buildings.forEach((b, i) => {
      const tint = TINTS[b.blocks[0].style][Math.floor(hash2(i, 3, 5) * 4)];
      for (const k of b.blocks) {
        this.write(k);
        this.meshes[k.style].setColorAt(k.index, c.setHex(tint).multiplyScalar(k.col < 0 ? 0.6 : 0.92 + hash2(k.index, 1, 1) * 0.12));
      }
    });
  }

  private plan(p: Placement, counts: number[]): Building {
    const tower = p.kind === "tower";
    const style = tower ? (p.v < 0.6 ? 0 : 1) : p.v < 0.5 ? 1 : 2;
    const nx = 2;
    const nz = tower || p.v > 0.35 ? 2 : 1;
    const floors = tower ? 6 + Math.floor(p.v * 7) : 2 + Math.floor(p.v * 3.2);
    const fh = 7;
    const w = tower ? 17 : 19 + p.v * 4;
    const d = nz === 1 ? 12 : tower ? 17 : 18 + (1 - p.v) * 5;
    const y = this.terrain.heightAt(p.x, p.z);
    const blocks: Block[] = [];
    const put = (x: number, by: number, z: number, sx: number, sy: number, sz: number, floor: number, col: number, st = style) => {
      blocks.push({
        style: st, index: counts[st]++, floor, col, size: new THREE.Vector3(sx, sy, sz), hp: tower ? 78 : 62, state: S.Static, landed: false,
        pos: new THREE.Vector3(x, by + sy / 2, z), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), half: Math.min(sx, sy, sz) * 0.42, rest: 0, asleep: false,
      });
    };
    for (let f = 0; f < floors; f++) {
      const k = tower && f >= floors * 0.66 ? 0.72 : 1;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const sx = (w * k) / nx;
          const sz = (d * k) / nz;
          put(p.x + (i - (nx - 1) / 2) * sx, y - 0.4 + f * fh, p.z + (j - (nz - 1) / 2) * sz, sx - 0.05, fh - 0.04, sz - 0.05, f, i * 2 + j);
        }
      }
    }
    const top = y - 0.4 + floors * fh;
    put(p.x + w * 0.1, top, p.z - d * 0.08, 4, 2.6, 4.4, floors, -1, 1);
    if (tower) put(p.x - 1.5, top, p.z + 1, 0.5, 13, 0.5, floors, -1, 1);
    else put(p.x - w * 0.25, top, p.z + d * 0.2, 2.4, 1.5, 3, floors, -1, 1);
    return { x: p.x, z: p.z, y, half: Math.max(w, d) / 2, height: floors * fh, floors, perFloor: nx * nz, blocks, alive: nx * nz * floors, total: nx * nz * floors, rubble: 0 };
  }

  private write(b: Block, scale = 1): void {
    this.m.compose(b.pos, b.quat, b.size.clone().multiplyScalar(scale));
    this.meshes[b.style].setMatrixAt(b.index, this.m);
    this.dirty.add(b.style);
  }

  setPower(on: boolean, night: number): void {
    for (const m of this.mats) m.emissiveIntensity = on ? night * 1.7 : 0;
  }

  private drop(b: Block, home: Building, vel: THREE.Vector3, spin: number): void {
    if (b.state === S.Static && b.col >= 0) home.alive--;
    b.state = S.Falling;
    b.vel.copy(vel);
    b.spin.set(rand(-spin, spin), rand(-spin, spin) * 0.5, rand(-spin, spin));
    b.asleep = false;
    b.rest = 0;
    this.active.push({ b, home });
  }

  private shatter(b: Block, home: Building, speed: number): void {
    if (b.state === S.Static && b.col >= 0) home.alive--;
    b.state = S.Gone;
    this.write(b, 0);
    this.debris.burst(b.pos, b.col < 0 ? 2 : 6, Math.min(3.4, b.size.y * 0.42), speed, new THREE.Color(0.5, 0.47, 0.42).multiplyScalar(rand(0.6, 1.1)), b.size.x * 0.35);
  }

  /** Returns buildings whose integrity changed. */
  blast(p: THREE.Vector3, radius: number, damage: number): Building[] {
    const touched: Building[] = [];
    const q = new THREE.Vector3();
    const c = new THREE.Color();
    for (const home of this.buildings) {
      if (Math.hypot(home.x - p.x, home.z - p.z) > radius + home.half * 1.5 || p.y > home.y + home.height + radius + 8) continue;
      let hit = false;
      for (const b of home.blocks) {
        if (b.state === S.Gone || b.state === S.Toppling) continue;
        q.copy(p).sub(b.pos);
        q.set(Math.max(0, Math.abs(q.x) - b.size.x / 2), Math.max(0, Math.abs(q.y) - b.size.y / 2), Math.max(0, Math.abs(q.z) - b.size.z / 2));
        const d = q.length();
        if (d >= radius) continue;
        const k = 1 - d / radius;
        const force = q.copy(b.pos).sub(p).normalize().multiplyScalar(k * (14 + damage * 0.06));
        force.y = Math.abs(force.y) + 5 * k;
        if (b.state === S.Falling || b.state === S.Rest) {
          if (b.state === S.Rest) this.active.push({ b, home });
          b.state = S.Falling;
          b.asleep = false;
          b.rest = 0;
          b.vel.add(force);
          continue;
        }
        b.hp -= damage * k ** 0.75;
        this.meshes[b.style].getColorAt(b.index, c);
        this.meshes[b.style].setColorAt(b.index, c.multiplyScalar(1 - k * 0.6));
        this.meshes[b.style].instanceColor!.needsUpdate = true;
        hit = true;
        if (b.hp > 0) continue;
        if (k > 0.55 || Math.random() < 0.3) this.shatter(b, home, 14 + damage * 0.05);
        else this.drop(b, home, force, 2.5);
      }
      if (hit) {
        this.settle(home, p);
        touched.push(home);
      }
    }
    return touched;
  }

  /** Structural check after damage: find failed storeys and unsupported columns. */
  private settle(home: Building, blast: THREE.Vector3): void {
    for (let f = 1; f <= home.floors; f++) {
      const below = home.blocks.filter((b) => b.floor === f - 1 && b.col >= 0 && b.state === S.Static);
      const above = home.blocks.filter((b) => b.floor >= f && b.state === S.Static);
      if (!above.length) break;
      if (below.length <= home.perFloor * 0.5) {
        this.topple(home, f, above, below, blast);
        break;
      }
      const cols = new Set(below.map((b) => b.col));
      for (const b of above) if (b.floor === f && b.col >= 0 && !cols.has(b.col)) this.drop(b, home, new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2)), 1.2);
    }
  }

  private topple(home: Building, floor: number, above: Block[], below: Block[], blast: THREE.Vector3): void {
    const dir = new THREE.Vector3();
    if (below.length) {
      for (const b of below) dir.add(b.pos);
      dir.divideScalar(below.length).sub(new THREE.Vector3(home.x, 0, home.z)).negate();
    } else {
      dir.set(blast.x - home.x, 0, blast.z - home.z);
    }
    dir.y = 0;
    if (dir.lengthSq() < 0.5) dir.set(rand(-1, 1), 0, rand(-1, 1));
    dir.normalize();
    const y = home.y + floor * 7 - 0.4;
    const height = home.height - floor * 7;
    this.onCollapse(home.x, y, home.z, home.half + height * 0.2);
    // Squat remains pancake straight down; tall ones lean over a hinge line.
    if (height < 15) {
      for (const b of above) this.drop(b, home, new THREE.Vector3(dir.x * rand(5), 0, dir.z * rand(5)), 1.1);
      return;
    }
    const pivot = new THREE.Vector3(home.x + dir.x * home.half * 0.55, y, home.z + dir.z * home.half * 0.55);
    for (const b of above) {
      if (b.col >= 0) home.alive--;
      b.state = S.Toppling;
    }
    this.topples.push({
      blocks: above.map((b) => ({ b, rel: b.pos.clone().sub(pivot), q: b.quat.clone() })),
      pivot, axis: new THREE.Vector3(0, 1, 0).cross(dir).normalize(), angle: 0, omega: 0.05, height, release: rand(0.42, 0.85),
    });
  }

  update(dt: number): void {
    const q = new THREE.Quaternion();
    for (const t of this.topples) {
      t.omega += (30 / Math.max(22, t.height)) * (Math.sin(t.angle) + 0.13) * dt;
      t.angle += t.omega * dt;
      // The failed storey also crushes, so the whole section sinks a little.
      t.pivot.y -= Math.min(5, t.angle * 9) * dt;
      q.setFromAxisAngle(t.axis, t.angle);
      const done = t.angle > t.release;
      for (const e of t.blocks) {
        e.b.pos.copy(e.rel).applyQuaternion(q).add(t.pivot);
        e.b.quat.copy(e.q).premultiply(q);
        this.write(e.b);
        if (done) {
          const v = t.axis.clone().multiplyScalar(t.omega).cross(e.b.pos.clone().sub(t.pivot));
          const home = this.buildings.find((h) => h.blocks.includes(e.b))!;
          this.drop(e.b, home, v, 0.9);
          e.b.spin.addScaledVector(t.axis, t.omega);
        }
      }
      if (done) t.blocks = [];
    }
    this.topples = this.topples.filter((t) => t.blocks.length);

    for (const { b, home } of this.active) {
      if (b.state !== S.Falling) continue;
      const inside = Math.abs(b.pos.x - home.x) < home.half && Math.abs(b.pos.z - home.z) < home.half;
      let ground = this.terrain.surfaceAt(b.pos.x, b.pos.z);
      if (inside) {
        ground += home.rubble;
        // Land on whatever part of the building is still standing.
        for (const o of home.blocks) {
          if (o.state !== S.Static || o.col < 0) continue;
          const top = o.pos.y + o.size.y / 2;
          if (b.pos.y - b.half > top - 4 && top > ground && Math.abs(o.pos.x - b.pos.x) < o.size.x / 2 && Math.abs(o.pos.z - b.pos.z) < o.size.z / 2) ground = top;
        }
      }
      const hit = stepBody(b, dt, ground);
      if (hit > 9 && !b.landed) {
        b.landed = true;
        this.fx.collapse(b.pos.x, ground, b.pos.z, b.size.x * 0.9);
        if (inside) home.rubble = Math.min(7, home.rubble + 0.55);
        if (hit > 16 && Math.random() < 0.62) {
          this.shatter(b, home, hit * 0.55);
          continue;
        }
        b.size.multiplyScalar(rand(0.55, 0.85));
        b.half = Math.min(b.size.x, b.size.y, b.size.z) * 0.42;
      }
      if (b.asleep) b.state = S.Rest;
      this.write(b);
    }
    this.active = this.active.filter((e) => e.b.state === S.Falling);
    for (const s of this.dirty) this.meshes[s].instanceMatrix.needsUpdate = true;
    this.dirty.clear();
  }

  dispose(): void {
    this.meshes[0]?.geometry.dispose();
    this.meshes.forEach((m) => m.dispose());
    this.mats.forEach((m) => m.dispose());
  }
}

import * as THREE from "three";
import type { MapDef, Placement, TargetKind } from "@/data/maps";
import type { PayloadType } from "@/data/arsenal";
import type { Quality } from "@/game/types";
import type { Debris } from "@/physics/Debris";
import type { Effects } from "@/scene/Effects";
import { rand } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";
import { markerTexture } from "@/scene/textures";
import { BlockField, type Building } from "./BlockField";
import { buildProp, type PropModel } from "./props";

export interface Structure {
  id: number;
  kind: TargetKind;
  pos: THREE.Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  value: number;
  alive: boolean;
  military: boolean;
  model: PropModel | null;
  building: Building | null;
  marker: THREE.Sprite | null;
}

const STATS: Record<TargetKind, { hp: number; value: number; military: boolean; glyph?: string }> = {
  building: { hp: 1, value: 60, military: false },
  tower: { hp: 1, value: 130, military: false },
  bridge: { hp: 220, value: 320, military: false, glyph: "base" },
  powerplant: { hp: 240, value: 520, military: false, glyph: "power" },
  pylon: { hp: 40, value: 50, military: false },
  radar: { hp: 90, value: 420, military: true, glyph: "radar" },
  sam: { hp: 110, value: 480, military: true, glyph: "sam" },
  shorad: { hp: 90, value: 360, military: true, glyph: "sam" },
  aaa: { hp: 70, value: 240, military: true, glyph: "aaa" },
  bunker: { hp: 520, value: 620, military: true, glyph: "base" },
  fuel: { hp: 90, value: 460, military: true, glyph: "fuel" },
  ammo: { hp: 120, value: 560, military: true, glyph: "ammo" },
  hq: { hp: 330, value: 780, military: true, glyph: "base" },
  hangar: { hp: 170, value: 380, military: true, glyph: "base" },
};

/** Owns everything that can be destroyed on the enemy side. */
export class Structures {
  readonly group = new THREE.Group();
  readonly list: Structure[] = [];
  readonly blocks: BlockField;
  readonly totalValue: number;
  destroyedValue = 0;
  onDestroyed: (s: Structure) => void = () => {};

  constructor(map: MapDef, layout: Placement[], private readonly terrain: Terrain, private readonly fx: Effects, private readonly debris: Debris, _quality: Quality) {
    const city = layout.filter((p) => p.kind === "building" || p.kind === "tower");
    this.blocks = new BlockField(city, terrain, fx, debris, map.theme.night);
    this.group.add(this.blocks.group);
    city.forEach((p, i) => {
      const b = this.blocks.buildings[i];
      this.add(p, new THREE.Vector3(b.x, b.y, b.z), b.half, b.height, null, b);
    });
    for (const p of layout) {
      if (p.kind === "building" || p.kind === "tower") continue;
      const model = buildProp(p.kind, p.v);
      const y = p.kind === "bridge" ? Math.max(-4, 0) - 4 : terrain.heightAt(p.x, p.z);
      const pos = new THREE.Vector3(p.x, y, p.z);
      model.group.position.copy(pos);
      model.group.rotation.y = p.rot || (p.kind === "bridge" ? 0 : Math.floor(p.v * 4) * 0.35);
      this.group.add(model.group);
      this.add(p, pos, model.radius, model.height, model, null);
    }
    this.totalValue = this.list.reduce((s, t) => s + t.value, 0);
  }

  private add(p: Placement, pos: THREE.Vector3, radius: number, height: number, model: PropModel | null, building: Building | null): void {
    const st = STATS[p.kind];
    let marker: THREE.Sprite | null = null;
    if (st.glyph) {
      marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(st.glyph), depthTest: false, sizeAttenuation: false, fog: false, toneMapped: false }));
      marker.scale.setScalar(0.034);
      marker.position.set(pos.x, pos.y + height + 12, pos.z);
      marker.renderOrder = 20;
      this.group.add(marker);
    }
    this.list.push({ id: this.list.length, kind: p.kind, pos, radius, height, hp: st.hp, maxHp: st.hp, value: st.value, alive: true, military: st.military, model, building, marker });
  }

  get progress(): number {
    return this.destroyedValue / this.totalValue;
  }

  /** Enlarge and tint the markers of mission objectives. */
  highlight(kinds: readonly TargetKind[]): void {
    for (const s of this.list) {
      if (!s.marker || !kinds.includes(s.kind)) continue;
      s.marker.scale.setScalar(0.05);
      s.marker.material.color.setHex(0xffd76a);
      s.marker.renderOrder = 21;
    }
  }

  setMarkers(visible: boolean): void {
    for (const s of this.list) if (s.marker) s.marker.visible = visible && s.alive;
  }

  /** Nearest structure under a designated point. */
  pick(x: number, z: number, slack = 5): Structure | null {
    let best: Structure | null = null;
    let bd = Infinity;
    for (const s of this.list) {
      if (!s.alive) continue;
      const d = Math.hypot(s.pos.x - x, s.pos.z - z) - s.radius;
      if (d < slack && d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  /** Ray test against bounding cylinders so tall buildings can be clicked. */
  pickRay(o: THREE.Vector3, d: THREE.Vector3): Structure | null {
    let best: Structure | null = null;
    let bt = Infinity;
    const box = new THREE.Box3();
    const ray = new THREE.Ray(o, d);
    const hit = new THREE.Vector3();
    for (const s of this.list) {
      if (!s.alive) continue;
      const r = s.kind === "bridge" ? 7 : s.radius * 0.9;
      box.min.set(s.pos.x - r, s.pos.y - 1, s.pos.z - r);
      box.max.set(s.pos.x + r, s.pos.y + s.height, s.pos.z + r);
      if (!ray.intersectBox(box, hit)) continue;
      const t = hit.distanceToSquared(o);
      if (t < bt) {
        bt = t;
        best = s;
      }
    }
    return best;
  }

  aimPoint(s: Structure, out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(s.pos);
    out.y += s.building ? Math.min(s.height * 0.35, 18) : s.kind === "bridge" ? 13 : Math.min(3, s.height * 0.3);
    return out;
  }

  /** How many standing objects sit between two points (for the impact camera). */
  occluders(a: THREE.Vector3, b: THREE.Vector3): number {
    let n = 0;
    const len = a.distanceTo(b);
    const d = b.clone().sub(a).divideScalar(len);
    for (const s of this.list) {
      if (!s.alive) continue;
      const t = (s.pos.x - a.x) * d.x + (s.pos.z - a.z) * d.z;
      const flat = Math.hypot(d.x, d.z);
      const along = t / (flat * flat || 1);
      if (along < 2 || along > len - 24) continue;
      const x = a.x + d.x * along;
      const z = a.z + d.z * along;
      if (Math.hypot(x - s.pos.x, z - s.pos.z) < s.radius && a.y + d.y * along < s.pos.y + s.height + 2) n++;
    }
    return n;
  }

  blast(p: THREE.Vector3, radius: number, damage: number, payload: PayloadType): void {
    this.blocks.blast(p, radius, damage);
    for (const s of this.list) {
      if (!s.alive) continue;
      if (s.building) {
        s.hp = s.building.alive / s.building.total;
        if (s.hp < 0.5) this.kill(s);
        continue;
      }
      const reach = s.kind === "bridge" ? 14 : s.radius * 0.7;
      const d = Math.max(0, Math.hypot(p.x - s.pos.x, p.z - s.pos.z) - reach);
      const dy = Math.max(0, p.y - (s.pos.y + s.height));
      const dist = Math.hypot(d, dy);
      if (dist >= radius) continue;
      const bonus = s.kind === "bunker" ? (payload === "penetrator" ? 2 : payload === "cluster" ? 0.5 : 0.8) : payload === "fragmentation" && s.military ? 1.25 : payload === "penetrator" ? 0.95 : 1;
      s.hp -= damage * bonus * (1 - dist / radius) ** 0.8;
      if (s.hp <= 0) this.kill(s);
    }
  }

  private kill(s: Structure): void {
    s.alive = false;
    this.destroyedValue += s.value;
    if (s.marker) s.marker.visible = false;
    if (s.model) {
      // Break the model into its parts and let them fly as rigid bodies.
      s.model.group.updateMatrixWorld(true);
      const parts: THREE.Mesh[] = [];
      s.model.group.traverse((o) => {
        if (o instanceof THREE.Mesh) parts.push(o);
      });
      for (const m of parts) {
        const wreck = new THREE.Mesh(m.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x57504a, roughness: 0.95 }));
        // Recenter so the part tumbles around its own middle.
        m.geometry.computeBoundingBox();
        const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
        const size = m.geometry.boundingBox!.getSize(new THREE.Vector3());
        wreck.geometry = m.geometry.clone().translate(-c.x, -c.y, -c.z);
        wreck.position.copy(c).applyMatrix4(m.matrixWorld);
        m.getWorldQuaternion(wreck.quaternion);
        wreck.castShadow = wreck.receiveShadow = true;
        const heavy = s.kind === "bunker" || s.kind === "bridge" || s.kind === "hq" ? 0.35 : 1;
        this.debris.throwMesh(
          wreck,
          new THREE.Vector3(rand(-11, 11) * heavy, rand(7, 24) * heavy, rand(-11, 11) * heavy),
          new THREE.Vector3(rand(-3, 3), rand(-2, 2), rand(-3, 3)).multiplyScalar(heavy),
          Math.min(size.x, size.y, size.z) * 0.32,
          55,
        );
      }
      s.model.group.removeFromParent();
      this.debris.burst(s.pos.clone().setY(s.pos.y + 3), 16, 1.6, 26, new THREE.Color(0.24, 0.22, 0.19), s.radius * 0.5);
    }
    if (s.kind !== "pylon" && (s.military || s.kind === "powerplant" || Math.random() < 0.45)) this.fx.addFire(s.pos, s.building ? 5 : 7, rand(24, 44));
    this.onDestroyed(s);
  }

  update(dt: number): void {
    this.blocks.update(dt);
    for (const s of this.list) if (s.kind === "radar" && s.alive && s.model?.spinner) s.model.spinner.rotation.y += dt * 1.1;
  }

  heightCheck(p: THREE.Vector3): Structure | null {
    for (const s of this.list) {
      if (!s.alive || !s.building) continue;
      if (Math.abs(p.x - s.pos.x) < s.radius * 0.9 && Math.abs(p.z - s.pos.z) < s.radius * 0.9 && p.y < s.pos.y + s.height && p.y > s.pos.y) return s;
    }
    return null;
  }

  groundAt(x: number, z: number): number {
    return this.terrain.surfaceAt(x, z);
  }

  dispose(): void {
    this.blocks.dispose();
    this.group.traverse((o) => {
      if (o instanceof THREE.Sprite) o.material.dispose();
      else if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.geometry.dispose();
    });
  }
}

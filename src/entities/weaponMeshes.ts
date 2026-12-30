import * as THREE from "three";
import type { CruiseShape, DroneShape, MissileShape, WeaponSpec } from "@/data/arsenal";
import { Kit, paint } from "./kit";

export interface WeaponGeometry {
  /** Upper stage / main airframe. */
  main: THREE.BufferGeometry;
  /** Droppable first stage or rocket booster. */
  booster: THREE.BufferGeometry | null;
  far: THREE.BufferGeometry;
  /** Nozzle Z for the main body and for the booster. */
  tail: number;
  boosterTail: number;
  length: number;
  prop: { z: number; r: number } | null;
}

const NOZZLE = 0x1c1c1c;
const cache = new Map<string, WeaponGeometry>();

function noseProfile(s: MissileShape, r: number, z0: number, z1: number): [number, number][] {
  const L = z1 - z0;
  const pts: [number, number][] = [];
  switch (s.nose) {
    case "cone":
      return [[r, z0], [r * 0.12, z1 - L * 0.04], [0, z1]];
    case "biconic":
      return [[r, z0], [r * 0.62, z0 + L * 0.42], [r * 0.1, z1 - L * 0.03], [0, z1]];
    case "triconic":
      return [[r, z0], [r * 0.93, z0 + L * 0.22], [r * 0.55, z0 + L * 0.5], [r * 0.1, z1 - L * 0.02], [0, z1]];
    case "blunt":
      for (let i = 0; i <= 8; i++) pts.push([r * Math.cos((i / 8) * 1.57), z0 + L * Math.sin((i / 8) * 1.57)]);
      return pts;
    default:
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        pts.push([r * Math.sqrt(Math.max(0, 1 - t ** 1.75)), z0 + L * t]);
      }
      return pts;
  }
}

function fins(k: Kit, n: number, r: number, span: number, chord: number, sweep: number, z: number, color: number, offset = Math.PI / 4): void {
  for (let i = 0; i < n; i++) {
    k.plate([[r * 0.7, 0], [r + span, 0], [r + span, chord * (1 - sweep)], [r * 0.7, chord]], 0.07, color, [0, 0, z], offset + (i / n) * Math.PI * 2);
  }
}

function buildMissile(s: MissileShape): WeaponGeometry {
  const half = s.len / 2;
  const r = s.dia / 2;
  const r2 = r * s.taper;
  const split = s.booster ? -half + (s.len - s.noseLen) * s.booster : -half;
  const noseZ = half - s.noseLen;
  const main = new Kit();
  main.tube(r2, r2, noseZ - split, s.color, [0, 0, (split + noseZ) / 2], 20);
  main.lathe([[0, split], [r2 * 0.62, split - 0.01], [r2 * 0.5, split + 0.12], [0, split + 0.2]], NOZZLE);

  if (s.nose === "wedge") {
    // Flattened glide body: a wide chined wedge with small control flaps.
    const L = s.noseLen;
    const wedge = new THREE.ConeGeometry(1, L, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2);
    main.add(wedge, s.accent, [0, -0.08, noseZ + L / 2], [0, 0, 0], [r2 * 2.1, r2 * 0.95, 1]);
    main.plate([[-r2 * 2, 0], [r2 * 2, 0], [r2 * 0.5, L * 0.72], [-r2 * 0.5, L * 0.72]], 0.09, 0x24282a, [0, -0.12, noseZ - 0.1]);
    main.plate([[-0.05, 0], [0.7, 0], [0.45, 0.8], [-0.05, 1.3]], 0.08, 0x24282a, [r2 * 1.1, 0.3, noseZ], 1.0);
    main.plate([[-0.05, 0], [0.7, 0], [0.45, 0.8], [-0.05, 1.3]], 0.08, 0x24282a, [-r2 * 1.1, 0.3, noseZ], Math.PI - 1.0);
  } else {
    main.lathe(noseProfile(s, r2, noseZ, half), s.accent, 20);
  }
  for (let b = 0; b < s.bands; b++) main.tube(r2 * 1.012, r2 * 1.012, 0.16, b % 2 ? 0x8f2f20 : s.accent, [0, 0, noseZ - 0.35 - b * 0.5], 20);
  if (s.canards) fins(main, s.canards.n, r2, s.canards.span, 0.75, 0.55, half - s.len * s.canards.at - 0.6, s.accent, 0);
  main.box(0.12, 0.14, (noseZ - split) * 0.8, 0x3a3a34, [0, r2, (split + noseZ) / 2]);

  let booster: THREE.BufferGeometry | null = null;
  const base = s.booster ? new Kit() : main;
  if (s.booster) {
    const inter = s.taper < 0.95 ? 0.7 : 0.25;
    base.tube(r, r, split - inter + half, s.color, [0, 0, (split - inter - half) / 2], 20);
    base.tube(r, r2, inter, s.accent, [0, 0, split - inter / 2], 20);
    base.tube(r * 1.012, r * 1.012, 0.2, 0x35352f, [0, 0, (split - half) * 0.5], 20);
    base.box(0.14, 0.16, (split + half) * 0.75, 0x3a3a34, [0, r, (split - half) / 2]);
  }
  if (s.fins.n) fins(base, s.fins.n, r, s.fins.span, s.fins.chord, s.fins.sweep, -half + 0.1, s.accent);
  base.lathe([[r * 0.98, -half], [r * 0.66, -half - 0.12], [r * 0.72, -half - 0.42], [r * 0.5, -half - 0.05], [0, -half + 0.02]], NOZZLE);
  if (s.booster) booster = base.build();

  const far = new Kit().tube(r, r2, s.len - s.noseLen, s.color, [0, 0, -s.noseLen / 2], 7).add(new THREE.ConeGeometry(r2, s.noseLen, 7).rotateX(Math.PI / 2), s.accent, [0, 0, noseZ + s.noseLen / 2]).build();
  return { main: main.build(), booster, far, tail: split, boosterTail: -half - 0.4, length: s.len, prop: null };
}

function buildCruise(s: CruiseShape): WeaponGeometry {
  const half = s.len / 2;
  const r = s.dia / 2;
  const k = new Kit();
  const profile: [number, number][] = [[r * 0.45, -half], [r * 0.8, -half + 0.8], [r, -half + 1.7], [r, half - 1.3]];
  for (let i = 1; i <= 7; i++) profile.push([r * Math.cos((i / 7) * 1.57), half - 1.3 + 1.3 * Math.sin((i / 7) * 1.57)]);
  k.lathe(profile, s.color, 20);
  k.tube(r * 1.015, r * 1.015, 0.22, s.accent, [0, 0, half - 1.6], 20);
  k.tube(r * 1.015, r * 1.015, 0.1, 0x33362f, [0, 0, 0.9], 20);
  const w = s.span / 2;
  const sw = s.sweep * w;
  for (const m of [1, -1]) {
    k.plate([[0, 0.5], [m * w, 0.5 - sw], [m * w, 0.05 - sw], [0, -0.55]], 0.09, s.color, [0, r * 0.55, 0]);
    k.plate([[0, 0.45], [m * 1.35, 0.1], [m * 1.35, -0.35], [0, -0.35]], 0.07, s.accent, [0, 0, -half + 0.7]);
  }
  k.plate([[0, 0.55], [1.25, 0.05], [1.25, -0.35], [0, -0.35]], 0.07, s.accent, [0, 0, -half + 0.7], Math.PI / 2);
  if (s.intake === "pod") {
    k.tube(0.27, 0.27, 1.9, 0x4c5557, [0, -r - 0.34, -half + 2], 14);
    k.tube(0.2, 0.2, 0.06, 0x111111, [0, -r - 0.34, -half + 2.96], 14);
    k.box(0.12, 0.4, 0.9, s.color, [0, -r - 0.05, -half + 2.1]);
  } else if (s.intake === "belly") {
    k.box(0.5, 0.42, 1.5, s.color, [0, -r - 0.05, -half + 2.4]);
    k.box(0.4, 0.3, 0.05, 0x111111, [0, -r - 0.05, -half + 3.17]);
  }
  k.lathe([[r * 0.42, -half + 0.02], [r * 0.3, -half - 0.1], [0, -half + 0.05]], NOZZLE, 12);
  const booster = new Kit()
    .tube(r * 0.85, r * 0.95, s.boosterLen, 0x54574c, [0, 0, -half - s.boosterLen / 2 - 0.02], 16)
    .lathe([[r * 0.8, -half - s.boosterLen], [r * 0.5, -half - s.boosterLen - 0.3], [0, -half - s.boosterLen]], NOZZLE, 12);
  fins(booster, 4, r * 0.85, 0.5, 0.7, 0.3, -half - s.boosterLen, 0x54574c);
  const far = new Kit().tube(r, r, s.len, s.color, [0, 0, 0], 6).box(s.span, 0.1, 0.6, s.color, [0, r * 0.5, 0]).build();
  return { main: k.build(), booster: booster.build(), far, tail: -half, boosterTail: -half - s.boosterLen - 0.3, length: s.len + s.boosterLen, prop: null };
}

function buildDrone(s: DroneShape): WeaponGeometry {
  const half = s.len / 2;
  const r = s.dia / 2;
  const w = s.span / 2;
  const k = new Kit();
  const body = (nose: number, z0 = -half, z1 = half, seg = 14) => {
    const pts: [number, number][] = [[r * 0.75, z0], [r, z0 + 0.5], [r, z1 - nose]];
    for (let i = 1; i <= 6; i++) pts.push([r * Math.cos((i / 6) * 1.57), z1 - nose + nose * Math.sin((i / 6) * 1.57)]);
    k.lathe(pts, s.color, seg);
  };
  let prop: WeaponGeometry["prop"] = null;
  const pusher = (z: number, radius: number) => {
    k.box(0.55, 0.5, 0.6, 0x2a2a28, [0, 0, z + 0.45]);
    k.add(new THREE.SphereGeometry(0.16, 8, 6), 0x1a1a1a, [0, 0, z]);
    prop = { z, r: radius };
  };
  const jetTail = (z: number) => k.lathe([[r * 0.7, z + 0.05], [r * 0.55, z - 0.2], [0, z + 0.1]], NOZZLE, 12);

  switch (s.layout) {
    case "delta":
      body(1.5);
      k.plate([[0, half - 1.3], [w * 0.95, -half + 0.9], [w * 0.95, -half + 0.2], [0, -half + 0.1]], 0.13, s.color);
      k.plate([[0, half - 1.3], [-w * 0.95, -half + 0.9], [-w * 0.95, -half + 0.2], [0, -half + 0.1]], 0.13, s.color);
      for (const m of [1, -1]) {
        k.plate([[-0.55, -0.5], [0.75, -0.5], [0.75, 0], [0, 0.65], [-0.55, 0.1]], 0.08, s.accent, [m * w * 0.95, 0, -half + 0.7], Math.PI / 2);
        k.box(w * 0.7, 0.03, 0.12, s.accent, [m * w * 0.5, 0.08, -half + 0.32]);
      }
      if (s.engine === "prop") pusher(-half - 0.35, 0.85);
      else {
        k.tube(0.26, 0.3, 1.5, s.accent, [0, r + 0.12, -half + 1], 12);
        k.tube(0.22, 0.22, 0.05, 0x0c0c0c, [0, r + 0.12, -half + 1.76], 12);
        jetTail(-half);
      }
      break;
    case "cropped":
      body(1.2);
      for (const m of [1, -1]) {
        k.plate([[0, 0.9], [m * w * 0.75, -half + 1.3], [m * w * 0.75, -half + 0.3], [0, -half + 0.3]], 0.13, s.color);
        k.plate([[0, 0], [1.1, -0.35], [1.1, -0.9], [0, -1]], 0.08, s.accent, [m * w * 0.75, 0, -half + 1.3], Math.PI / 2);
        k.plate([[0, 0.35], [m * 1.05, 0], [m * 1.05, -0.25], [0, -0.35]], 0.07, s.accent, [0, 0, half - 1.7]);
      }
      k.tube(r * 1.02, r * 1.02, 0.18, s.accent, [0, 0, half - 1.35], 14);
      pusher(-half - 0.35, 0.95);
      break;
    case "boom": {
      const back = -half * 0.35;
      body(1.3, back);
      k.plate([[-w, 0.15], [0, 0.55], [w, 0.15], [w, -0.35], [0, -0.55], [-w, -0.35]], 0.12, s.color, [0, r * 0.75, back + 1.3]);
      for (const m of [1, -1]) {
        k.tube(0.09, 0.11, half + 1.3, s.accent, [m * 1.25, r * 0.6, -half + (half + 1.3) / 2], 8);
        k.plate([[0, 0], [1.05, -0.3], [1.05, -0.8], [0, -0.85]], 0.07, s.color, [m * 1.25, r * 0.6, -half + 0.75], Math.PI / 2);
        k.box(0.12, 0.12, 1.25, 0x3a3f38, [m * 1.9, r * 0.35, back + 1.3]);
      }
      k.box(2.5, 0.07, 0.6, s.color, [0, r * 0.6 + 1.0, -half + 0.2]);
      k.add(new THREE.SphereGeometry(0.3, 12, 8), 0x1d2224, [0, -r * 0.95, half - 1.1]);
      pusher(back - 0.3, 0.85);
      break;
    }
    case "tube":
      body(0.9);
      k.plate([[-w, -0.05], [0, 0.45], [w, -0.05], [w, -0.45], [0, -0.45], [-w, -0.45]], 0.1, s.color, [0, r, 0.4]);
      for (const m of [1, -1]) k.box(0.05, 0.5, 0.45, s.accent, [m * w, r + 0.2, 0.15]);
      for (let i = 0; i < 4; i++) k.plate([[r * 0.6, 0], [r + 0.75, -0.1], [r + 0.75, -0.55], [r * 0.6, -0.6]], 0.06, s.accent, [0, 0, -half + 0.75], Math.PI / 4 + (i * Math.PI) / 2);
      pusher(-half - 0.3, 0.72);
      break;
    case "jetwing":
      body(2);
      for (const m of [1, -1]) {
        k.plate([[0, 0.9], [m * w, -0.9], [m * w, -1.5], [0, -0.9]], 0.12, s.color, [0, -0.1, 0]);
        k.plate([[0, 0.5], [m * 1.3, -0.1], [m * 1.3, -0.45], [0, -0.45]], 0.08, s.color, [0, 0.1, -half + 0.6]);
        k.box(0.07, 0.62, 0.55, s.accent, [m * 1.3, 0.2, -half + 0.35]);
      }
      k.tube(0.33, 0.36, 2, s.accent, [0, r + 0.2, -0.4], 14);
      k.tube(0.28, 0.28, 0.06, 0x0c0c0c, [0, r + 0.2, 0.62], 14);
      k.plate([[0, 0.7], [1.3, -0.2], [1.3, -0.6], [0, -0.6]], 0.08, s.accent, [0, r * 0.5, -half + 0.8], Math.PI / 2);
      k.tube(0.22, 0.22, 2.4, 0x5b6158, [0, -r - 0.3, 0.1], 10);
      jetTail(-half);
      break;
    case "vtail":
      body(1);
      k.plate([[-w, 0.1], [0, 0.3], [w, 0.1], [w, -0.25], [0, -0.35], [-w, -0.25]], 0.09, s.accent, [0, r, 0.45]);
      for (const m of [1, -1]) k.plate([[0, 0.3], [1.15, -0.05], [1.15, -0.4], [0, -0.35]], 0.06, s.accent, [0, 0.05, -half + 0.45], m > 0 ? 0.75 : Math.PI - 0.75);
      pusher(-half - 0.25, 0.55);
      break;
    case "stealth": {
      const cone = new THREE.ConeGeometry(1, s.len, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2);
      k.add(cone, s.color, [0, 0, 0], [0, 0, 0], [r * 2.4, r * 1.1, 1]);
      k.plate([[0, half], [w, -half + 0.6], [w * 0.8, -half], [0.6, -half + 0.45], [0, -half], [-0.6, -half + 0.45], [-w * 0.8, -half], [-w, -half + 0.6]], 0.12, s.color, [0, -0.05, 0]);
      k.box(0.6, 0.28, 1.2, s.accent, [0, r * 0.8, -0.7]);
      k.box(0.5, 0.2, 0.05, 0x080808, [0, r * 0.8, -0.08]);
      for (const m of [1, -1]) k.plate([[0, 0.45], [0.95, -0.2], [0.8, -0.55], [0, -0.45]], 0.06, s.accent, [m * w * 0.45, 0, -half + 0.7], m > 0 ? 1.1 : Math.PI - 1.1);
      break;
    }
    case "male":
      body(1.8);
      k.add(new THREE.SphereGeometry(r * 1.12, 14, 10), s.color, [0, r * 0.25, half - 1.6], [0, 0, 0], [1, 0.95, 1.7]);
      k.plate([[-w, -0.05], [0, 0.5], [w, -0.05], [w, -0.4], [0, -0.6], [-w, -0.4]], 0.14, s.color, [0, r * 0.7, 0.3]);
      for (const m of [1, -1]) {
        k.plate([[0, 0.5], [2, -0.05], [2, -0.5], [0, -0.5]], 0.08, s.color, [0, 0.1, -half + 0.6], m > 0 ? 0.7 : Math.PI - 0.7);
        k.tube(0.14, 0.14, 1.7, 0x3b4238, [m * 2.2, r * 0.3, 0.4], 8);
        k.tube(0.14, 0.14, 1.7, 0x3b4238, [m * 3.6, r * 0.3, 0.3], 8);
      }
      k.add(new THREE.SphereGeometry(0.36, 12, 8), 0x1d2224, [0, -r, half - 1.5]);
      pusher(-half - 0.35, 1.05);
      break;
  }
  const far = new Kit().tube(r, r * 0.6, s.len, s.color, [0, 0, 0], 5).plate([[0, half * 0.4], [w, -half * 0.5], [-w, -half * 0.5]], 0.1, s.color).build();
  return { main: k.build(), booster: null, far, tail: -half, boosterTail: -half, length: s.len, prop };
}

export function weaponGeometry(w: WeaponSpec): WeaponGeometry {
  let g = cache.get(w.id);
  if (!g) {
    const s = w.shape;
    g = s.kind === "missile" ? buildMissile(s) : s.kind === "cruise" ? buildCruise(s) : buildDrone(s);
    cache.set(w.id, g);
  }
  return g;
}

const propMat = new THREE.MeshBasicMaterial({ color: 0x30302e, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false });
const propGeo = new THREE.CircleGeometry(1, 20);
const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, vertexColors: true });
const flameGeo = (() => {
  // Vertex colors fade the additive plume to nothing at its tip.
  const g = new THREE.ConeGeometry(0.5, 1, 12, 5, true).translate(0, 0.5, 0);
  const p = g.getAttribute("position");
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill((1 - p.getY(i)) ** 1.8, i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g.rotateX(-Math.PI / 2);
})();

/** Weapon instance with a near model, a far LOD, and optional propeller/flame. */
export class WeaponModel {
  readonly group = new THREE.Group();
  readonly geo: WeaponGeometry;
  private readonly lod = new THREE.LOD();
  private readonly booster: THREE.Mesh | null;
  private readonly prop: THREE.Mesh | null = null;
  readonly flame: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  constructor(readonly spec: WeaponSpec) {
    this.geo = weaponGeometry(spec);
    const near = new THREE.Group();
    const main = new THREE.Mesh(this.geo.main, paint);
    main.castShadow = true;
    near.add(main);
    this.booster = this.geo.booster ? new THREE.Mesh(this.geo.booster, paint) : null;
    if (this.booster) {
      this.booster.castShadow = true;
      near.add(this.booster);
    }
    if (this.geo.prop) {
      this.prop = new THREE.Mesh(propGeo, propMat);
      this.prop.scale.setScalar(this.geo.prop.r);
      this.prop.position.z = this.geo.prop.z;
      near.add(this.prop);
    }
    this.lod.addLevel(near, 0);
    this.lod.addLevel(new THREE.Mesh(this.geo.far, paint), 260);
    this.group.add(this.lod);
    this.flame = new THREE.Mesh(flameGeo, flameMat.clone());
    this.flame.material.color.setHex(spec.trail.flame || 0xffa050).multiplyScalar(2.4);
    this.flame.visible = false;
    this.flame.renderOrder = 7;
    this.group.add(this.flame);
  }

  get tailZ(): number {
    return this.booster?.visible ? this.geo.boosterTail : this.geo.tail;
  }

  setFlame(size: number): void {
    this.flame.visible = size > 0.01;
    if (!this.flame.visible) return;
    const j = 0.85 + Math.random() * 0.3;
    this.flame.scale.set(size * 0.72, size * 0.72, size * 4.6 * j);
    this.flame.position.z = this.tailZ;
  }

  /** Hide the first stage and return it as a free mesh for the debris sim. */
  dropBooster(): THREE.Mesh | null {
    if (!this.booster?.visible) return null;
    this.group.updateMatrixWorld(true);
    const m = new THREE.Mesh(this.booster.geometry, paint);
    this.booster.matrixWorld.decompose(m.position, m.quaternion, m.scale);
    m.castShadow = true;
    this.booster.visible = false;
    return m;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.flame.material.dispose();
  }
}

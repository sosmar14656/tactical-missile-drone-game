import * as THREE from "three";
import type { TargetKind } from "@/data/maps";
import { Kit, paint, paintFlat } from "./kit";

export interface PropModel {
  group: THREE.Group;
  /** Rotating assembly (radar dish, gun turret). */
  spinner: THREE.Object3D | null;
  radius: number;
  height: number;
}

const OLIVE = 0x5d6248;
const DARK = 0x33372e;
const SAND = 0xa8976f;
const CONCRETE = 0x9b968a;
const STEEL = 0x7c8284;
const TYRE = 0x1b1b1a;

/** Shared heavy-truck chassis used by launchers and mobile air defense. */
export function truck(k: Kit, len: number, axles: number, color: number, cab = true): Kit {
  k.box(2.9, 0.6, len, DARK, [0, 1.5, 0]);
  k.box(3.1, 0.35, len * 0.72, color, [0, 1.95, -len * 0.12]);
  for (let i = 0; i < axles; i++) {
    const z = -len / 2 + 1.5 + (i * (len - 3)) / (axles - 1);
    for (const m of [1, -1]) {
      k.add(new THREE.CylinderGeometry(0.88, 0.88, 0.62, 14).rotateZ(Math.PI / 2), TYRE, [m * 1.42, 0.88, z]);
      k.add(new THREE.CylinderGeometry(0.4, 0.4, 0.66, 8).rotateZ(Math.PI / 2), color, [m * 1.44, 0.88, z]);
    }
  }
  if (cab) {
    const z = len / 2 - 1.3;
    k.box(3.1, 1.9, 2.7, color, [0, 2.7, z]);
    k.box(2.8, 0.75, 0.1, 0x18242a, [0, 3.05, z + 1.34]);
    k.box(3.14, 0.65, 1.2, 0x18242a, [0, 3.05, z + 0.3]);
    k.box(3, 0.35, 0.3, DARK, [0, 1.6, z + 1.5]);
    for (const m of [1, -1]) k.box(0.35, 0.25, 0.1, 0xf2e6b8, [m * 1.1, 2.05, z + 1.38]);
  }
  return k;
}

const make = (parts: THREE.Object3D[], radius: number, height: number, spinner: THREE.Object3D | null = null): PropModel => {
  const group = new THREE.Group();
  group.add(...parts);
  return { group, spinner, radius, height };
};

const move = (m: THREE.Object3D, x: number, y: number, z: number) => {
  m.position.set(x, y, z);
  return m;
};

export function buildProp(kind: TargetKind, v: number): PropModel {
  switch (kind) {
    case "radar": {
      const base = new Kit().box(9, 1, 9, CONCRETE, [0, 0.5, 0]).box(5, 3.4, 5, OLIVE, [0, 2.7, 0]).post(0.8, 0.6, 7, STEEL, [0, 7.5, 0]).box(3.6, 2, 2.4, DARK, [4.6, 2, -1]).mesh();
      const dish = new Kit();
      const bowl = new THREE.SphereGeometry(5.4, 20, 8, 0, Math.PI * 2, 0, 0.75).rotateX(-Math.PI / 2).scale(1, 0.72, 1).translate(0, 0, 5.4);
      dish.add(bowl, 0xb9bdb6, [0, 1.6, 0.4]).add(bowl.clone().scale(0.985, 0.985, 1), 0x8c918a, [0, 1.6, 0.5], [0, Math.PI, 0], [1, 1, -1]);
      for (const m of [1, -1]) dish.box(0.15, 0.15, 5, STEEL, [m * 1.2, 1.6, 2.6], [0, -m * 0.24, 0]);
      dish.box(0.7, 0.7, 0.9, DARK, [0, 1.6, 4.9]).box(2.4, 1.6, 1.8, OLIVE, [0, 1, -1]);
      const top = move(dish.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide })), 0, 11, 0);
      return make([base, top], 8, 17, top);
    }
    case "sam":
    case "shorad": {
      const big = kind === "sam";
      const t = truck(new Kit(), big ? 12 : 8.5, big ? 4 : 3, OLIVE).mesh();
      const rack = new Kit().box(2.6, 0.5, 2.6, DARK);
      const n = big ? 4 : 6;
      const L = big ? 7.4 : 3.6;
      for (let i = 0; i < n; i++) {
        const x = ((i % (n / 2)) - (n / 2 - 1) / 2) * (big ? 1.3 : 0.8);
        const y = 0.9 + Math.floor(i / (n / 2)) * (big ? 1.25 : 0.8);
        rack.tube(big ? 0.56 : 0.34, big ? 0.56 : 0.34, L, big ? 0x6d7255 : 0x767b60, [x, y, 1], 12).tube(big ? 0.5 : 0.3, big ? 0.5 : 0.3, 0.1, 0xc7bfa6, [x, y, 1 + L / 2], 12);
      }
      const r = move(rack.mesh(), 0, 2.4, big ? -2.6 : -1.6);
      r.rotation.x = big ? -1 : -0.6;
      const turret = new THREE.Group();
      turret.add(r);
      const bags = new Kit();
      for (let i = 0; i < 12; i++) bags.box(3.2, 1.3, 1.2, SAND, [Math.sin(i * 0.523) * 11, 0.6, Math.cos(i * 0.523) * 11], [0, i * 0.523, 0]);
      return make([t, turret, bags.mesh(paintFlat)], 10, 8, turret);
    }
    case "aaa": {
      const base = new Kit().post(3, 2.8, 0.8, CONCRETE, [0, 0.4, 0]).post(1, 0.8, 1.4, DARK, [0, 1.4, 0]);
      for (let i = 0; i < 10; i++) base.box(2.5, 1.2, 1, SAND, [Math.sin(i * 0.628) * 5.4, 0.6, Math.cos(i * 0.628) * 5.4], [0, i * 0.628, 0]);
      const gun = new Kit().box(1.7, 1.3, 2, OLIVE, [0, 0.4, 0]).box(2.4, 1.5, 0.2, OLIVE, [0, 0.8, 0.9]);
      for (const m of [1, -1]) gun.add(new THREE.CylinderGeometry(0.1, 0.14, 4.6, 8).rotateX(Math.PI / 2 - 0.7), DARK, [m * 0.45, 2.2, 2.4]);
      const t = move(gun.mesh(), 0, 2.1, 0);
      return make([base.mesh(paintFlat), t], 6, 5, t);
    }
    case "bunker": {
      const dome = new THREE.CylinderGeometry(7, 7, 18, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
      const shell = new Kit().add(dome, 0x8a8877, [0, -0.6, 0], [0, 0, 0], [1, 0.95, 1]).box(5, 5, 1.4, CONCRETE, [0, 2, 7.2]).box(3.2, 3.6, 0.4, 0x3c4440, [0, 1.7, 8]).mesh(paintFlat);
      const berm = new Kit();
      for (const m of [1, -1]) berm.box(3, 4, 16, 0x8f7e5c, [m * 10.4, 1, 0], [0, 0, m * 0.5]);
      const vents = new Kit().post(0.5, 0.5, 3, STEEL, [4, 6.6, -2]).post(0.5, 0.5, 3, STEEL, [-4, 6.6, 2]).mesh();
      return make([shell, berm.mesh(paintFlat), vents], 12, 8);
    }
    case "fuel": {
      const parts: THREE.Object3D[] = [];
      for (const [x, z, r] of [[-5.5, -5, 4.2], [5.5, -5, 4.2], [-5.5, 6, 4.2], [5.5, 6, 3.4]] as const) {
        const h = 6.5 + r * 0.2;
        const k = new Kit().post(r, r, h, 0xd2cfc3, [0, h / 2, 0], 22).add(new THREE.SphereGeometry(r, 22, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.26, 1), 0xbab7aa, [0, h, 0]);
        k.post(r * 1.01, r * 1.01, 0.5, 0xa2402a, [0, h - 1.4, 0], 22).box(0.2, h, 0.8, STEEL, [r + 0.15, h / 2, 0]);
        parts.push(move(k.mesh(), x, 0, z));
      }
      parts.push(new Kit().box(22, 0.35, 0.35, STEEL, [0, 1, 0.5]).box(0.35, 0.35, 20, STEEL, [0, 1, 0]).box(23, 1.1, 0.6, CONCRETE, [0, 0.5, -11]).box(23, 1.1, 0.6, CONCRETE, [0, 0.5, 11.5]).mesh());
      return make(parts, 13, 9);
    }
    case "ammo": {
      const hut = (x: number, z: number) => {
        const k = new Kit().box(8, 4, 10, 0x8d8b75, [0, 2, 0]).add(new THREE.CylinderGeometry(4.1, 4.1, 10.2, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), DARK, [0, 4, 0], [0, 0, 0], [1, 0.45, 1]).box(3.4, 3, 0.3, 0x4b2f22, [0, 1.6, 5.1]);
        return move(k.mesh(), x, 0, z);
      };
      const crates = new Kit();
      for (let i = 0; i < 12; i++) crates.box(1.7, 1.2, 2.6, i % 3 ? 0x5c5a36 : 0x74683f, [-4 + (i % 4) * 2.2, 0.6 + Math.floor(i / 8) * 1.2, 9 + (Math.floor(i / 4) % 2) * 3], [0, (i % 3) * 0.06, 0]);
      for (let i = 0; i < 5; i++) crates.tube(0.4, 0.4, 5.4, 0x70745a, [7 + i * 0.95, 0.5, 9.5], 8);
      return make([hut(-6, -3), hut(6, -3), crates.mesh()], 13, 7);
    }
    case "hq": {
      const a = new Kit().box(24, 9, 14, 0xa9a08a, [0, 4.5, 0]).box(24.4, 0.7, 14.4, 0x7d7666, [0, 9.2, 0]);
      for (let f = 0; f < 2; f++) for (let i = 0; i < 7; i++) for (const s of [1, -1]) a.box(2, 1.7, 0.15, 0x22303a, [-9.6 + i * 3.2, 2.9 + f * 3.8, s * 7.05]);
      const b = move(new Kit().box(10, 7, 10, 0xb5ac95, [0, 3.5, 0]).box(10.3, 1.6, 10.3, 0x22303a, [0, 4.4, 0]).box(10.6, 0.6, 10.6, 0x7d7666, [0, 7.2, 0]).mesh(), 4, 9.5, 0);
      const c = move(new Kit().post(0.35, 0.12, 15, STEEL, [0, 7.5, 0], 6).box(3, 0.12, 0.12, STEEL, [0, 11, 0]).box(2.2, 0.12, 0.12, STEEL, [0, 13, 0]).add(new THREE.SphereGeometry(1.7, 14, 10), 0xe2dfd4, [3.4, 1.4, 1]).mesh(), 4, 17, 0);
      return make([a.mesh(), b, c], 16, 26);
    }
    case "hangar": {
      const arch = new THREE.CylinderGeometry(9, 9, 24, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
      const shell = new Kit().add(arch, 0x858b84, [0, 0, 0], [0, 0, 0], [1, 0.95, 1]);
      for (let i = -2; i <= 2; i++) shell.add(new THREE.TorusGeometry(9.05, 0.18, 5, 20, Math.PI), DARK, [0, 0, i * 5.4], [0, 0, 0], [1, 0.95, 1]);
      const doors = new Kit().box(6.4, 7, 0.4, 0x5a615c, [-3.4, 3.5, 12.2]).box(6.4, 7, 0.4, 0x656d67, [3.4, 3.5, 12.4]).mesh();
      return make([shell.mesh(), doors], 14, 10);
    }
    case "powerplant": {
      const parts: THREE.Object3D[] = [];
      for (const x of [-6, 6]) {
        const pts: THREE.Vector2[] = [];
        for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector2(3.3 + 2.4 * (i / 10 - 0.72) ** 2 * 3.2, i * 2.1));
        parts.push(move(new Kit().add(new THREE.LatheGeometry(pts, 22), 0xbdb8ab, [0, 0, 0]).add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p.x - 0.25, p.y)).reverse(), 22), 0x5f5c55).mesh(), x, 0, -5));
      }
      const hall = new Kit().box(20, 8, 8, 0x8a8577, [0, 4, 7]).box(20.4, 0.6, 8.4, 0x5f5c55, [0, 8, 7]);
      for (let i = 0; i < 6; i++) hall.box(1.6, 3, 0.2, 0x26343c, [-8 + i * 3.2, 4.5, 11.05]);
      parts.push(hall.mesh());
      const stack = new Kit().post(1.3, 0.9, 26, 0xc6beb0, [0, 13, 0], 14).post(1.06, 1, 2.2, 0xa23c28, [0, 22, 0], 14).post(1.16, 1.1, 2.2, 0xa23c28, [0, 17, 0], 14).mesh();
      parts.push(move(stack, 11, 0, 4));
      return make(parts, 15, 24);
    }
    case "pylon": {
      const k = new Kit();
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) k.box(0.28, 24, 0.28, STEEL, [x * 1.5, 11.5, z * 1.5], [-z * 0.075, 0, x * 0.075]);
      for (let i = 1; i < 6; i++) {
        const w = 4.6 - i * 0.65;
        k.box(w, 0.16, 0.16, STEEL, [0, i * 3.7, w / 2]).box(w, 0.16, 0.16, STEEL, [0, i * 3.7, -w / 2]).box(0.16, 0.16, w, STEEL, [w / 2, i * 3.7, 0]).box(0.16, 0.16, w, STEEL, [-w / 2, i * 3.7, 0]);
      }
      k.box(0.3, 0.3, 11, STEEL, [0, 19, 0]).box(0.3, 0.3, 8, STEEL, [0, 22.5, 0]);
      for (const z of [-5, 5]) k.post(0.18, 0.18, 1.6, 0x5b3a2a, [0, 18, z], 6);
      return make([k.mesh()], 6, 24);
    }
    case "bridge": {
      const parts: THREE.Object3D[] = [];
      const L = 80;
      for (let i = 0; i < 6; i++) {
        const k = new Kit().box(11, 1.2, L / 6 - 0.1, 0x8d8a80, [0, 0, 0]).box(9, 0.1, L / 6 - 0.1, 0x3f3e3c, [0, 0.66, 0]);
        for (const m of [1, -1]) k.box(0.4, 1.4, L / 6 - 0.1, 0xb2aea2, [m * 5.3, 1, 0]);
        if (i % 2 === 0 || i === 5) k.box(8, 15, 2, 0x827f75, [0, -7.6, 0]);
        parts.push(move(k.mesh(), 0, 9, -L / 2 + (i + 0.5) * (L / 6)));
      }
      for (const z of [-15, 15]) {
        const k = new Kit().box(1.2, 26, 1.6, 0xa7533a, [-5.9, 13, 0]).box(1.2, 26, 1.6, 0xa7533a, [5.9, 13, 0]).box(12, 1.2, 1.3, 0xa7533a, [0, 24, 0]);
        for (const m of [1, -1]) for (const e of [1, -1]) k.box(0.18, 27.5, 0.18, 0x4b4b48, [m * 5.6, 12.6, e * 8.7], [e * 0.72, 0, 0]);
        parts.push(move(k.mesh(), 0, 9, z));
      }
      return make(parts, 22, 30);
    }
    default:
      return make([new Kit().box(8, 6 + v, 8, CONCRETE, [0, 3, 0]).mesh()], 7, 6);
  }
}

export const isPainted = (m: THREE.Material) => m === paint || m === paintFlat;

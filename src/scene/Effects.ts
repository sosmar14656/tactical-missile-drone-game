import * as THREE from "three";
import type { MapTheme } from "@/data/maps";
import type { Quality } from "@/game/types";
import { rand } from "./noise";
import { ParticleBatch } from "./Particles";
import type { Stage } from "./Stage";
import type { Terrain } from "./Terrain";
import { ringTexture } from "./textures";

const WHITE = new THREE.Color(1, 1, 1);
const FLASH = new THREE.Color(6, 4.2, 2.4);
const EMBER = new THREE.Color(5, 1.7, 0.35);
const SOOT = new THREE.Color(0.055, 0.05, 0.046);
const ASH = new THREE.Color(0.24, 0.22, 0.2);

interface Shock {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial | THREE.ShaderMaterial>;
  t: number;
  life: number;
  size: number;
  strength: number;
}

interface FireSpot {
  pos: THREE.Vector3;
  size: number;
  left: number;
  tick: number;
}

/** Everything that glows, billows or expands. Purely visual. */
export class Effects {
  readonly group = new THREE.Group();
  readonly smoke: ParticleBatch;
  readonly glow: ParticleBatch;
  private readonly rings: Shock[] = [];
  private readonly shells: Shock[] = [];
  private readonly lights: { light: THREE.PointLight; t: number; life: number; power: number }[] = [];
  private fires: FireSpot[] = [];
  private readonly wind = new THREE.Vector3(3.2, 0, 1.4);
  private readonly dust = new THREE.Color();
  private readonly amb = new THREE.Color();
  private readonly density: number;
  private readonly tmp = new THREE.Color();
  terrain!: Terrain;

  constructor(private readonly stage: Stage, quality: Quality) {
    this.density = quality === "high" ? 1 : 0.5;
    this.smoke = new ParticleBatch(quality === "high" ? 4200 : 1500, false);
    this.glow = new ParticleBatch(quality === "high" ? 1800 : 700, true);
    this.group.add(this.smoke.mesh, this.glow.mesh);

    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const sphere = new THREE.SphereGeometry(1, 24, 16);
    for (let i = 0; i < 10; i++) {
      const ring = new THREE.Mesh(
        plane,
        new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, opacity: 0, fog: false }),
      );
      const shell = new THREE.Mesh(
        sphere,
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { uA: { value: 0 } },
          vertexShader:
            "varying vec3 vN; varying vec3 vV; void main(){ vec4 m = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix*m; }",
          fragmentShader:
            "varying vec3 vN; varying vec3 vV; uniform float uA; void main(){ float f = pow(1.0-abs(dot(vN,vV)), 5.0); gl_FragColor = vec4(vec3(1.0,0.96,0.9), f*uA); }",
        }),
      );
      for (const [m, list] of [[ring, this.rings], [shell, this.shells]] as const) {
        m.visible = false;
        m.renderOrder = 4;
        this.group.add(m);
        list.push({ mesh: m, t: 0, life: 0, size: 1, strength: 0 });
      }
    }
    for (let i = 0; i < (quality === "high" ? 5 : 3); i++) {
      const light = new THREE.PointLight(0xffa35c, 0, 320, 1.6);
      this.group.add(light);
      this.lights.push({ light, t: 1, life: 1, power: 0 });
    }
  }

  setTheme(t: MapTheme): void {
    this.dust.setHex(t.dust);
    this.amb.setHex(t.skyHorizon).lerp(new THREE.Color(t.ground), 0.35).multiplyScalar(t.night > 0.5 ? 0.55 : 0.62);
  }

  clear(): void {
    this.fires = [];
    this.smoke.clear();
    this.glow.clear();
    for (const s of [...this.rings, ...this.shells]) {
      s.life = 0;
      s.mesh.visible = false;
    }
  }

  private shock(list: Shock[], x: number, y: number, z: number, size: number, life: number, strength: number): void {
    const s = list.reduce((a, b) => (a.life - a.t < b.life - b.t ? a : b));
    s.t = 0;
    s.life = life;
    s.size = size;
    s.strength = strength;
    s.mesh.position.set(x, y, z);
    s.mesh.visible = true;
  }

  flashLight(x: number, y: number, z: number, power: number, life: number): void {
    const l = this.lights.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
    l.light.position.set(x, y, z);
    l.t = 0;
    l.life = life;
    l.power = power;
  }

  sparks(x: number, y: number, z: number, n: number, speed: number, color = EMBER): void {
    for (let i = 0; i < n * this.density; i++) {
      const a = rand(6.28);
      const e = rand(-0.1, 1);
      const v = speed * rand(0.4, 1.2);
      const c = Math.sqrt(Math.max(0, 1 - e * e));
      this.glow.spawn({
        x, y, z, vx: Math.cos(a) * c * v, vy: e * v, vz: Math.sin(a) * c * v,
        size: rand(0.35, 0.8), grow: 0.3, life: rand(0.7, 1.9), color, drag: 0.5, lift: -26, streak: 0.045,
      });
    }
  }

  /** Expanding wall of dust hugging the ground. */
  dustRing(x: number, z: number, radius: number, n: number, tint?: THREE.Color, speed = 1): void {
    const col = tint ?? this.dust;
    const count = Math.ceil(n * this.density);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 6.283 + rand(-0.15, 0.15);
      const v = radius * rand(1.1, 2.1) * speed;
      const r = radius * 0.18;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      this.smoke.spawn({
        x: px, y: this.terrain.surfaceAt(px, pz) + radius * 0.06, z: pz, vx: Math.cos(a) * v, vy: rand(0.5, 3), vz: Math.sin(a) * v,
        size: radius * rand(0.22, 0.42), grow: 3.1, life: rand(1.8, 3.8), color: col, alpha: 0.5, drag: 2.3, lift: 0.5,
      });
    }
  }

  explosion(p: THREE.Vector3, radius: number, o: { air?: boolean; hot?: number; water?: boolean } = {}): void {
    const { x, y, z } = p;
    const r = radius;
    const hot = o.hot ?? 1;
    this.glow.spawn({ x, y: y + r * 0.15, z, size: Math.min(95, r * 3.6) * hot, grow: 0.5, life: 0.2, color: FLASH, alpha: 0.9 });
    this.glow.spawn({ x, y: y + r * 0.2, z, size: r * 2.6, grow: 1.6, life: 0.85, color: EMBER, alpha: 0.55 });
    this.flashLight(x, y + r * 0.6, z, r * r * 13, 0.7 + r * 0.012);

    const puffs = Math.ceil((14 + r * 0.9) * this.density);
    for (let i = 0; i < puffs; i++) {
      const a = rand(6.28);
      const e = o.air ? rand(-1, 1) : rand(0.02, 1);
      const c = Math.sqrt(1 - e * e);
      const v = r * rand(0.8, 2.5);
      this.smoke.spawn({
        x: x + rand(-1, 1), y: y + r * 0.12, z: z + rand(-1, 1), vx: Math.cos(a) * c * v, vy: e * v * 0.95, vz: Math.sin(a) * c * v,
        size: r * rand(0.4, 0.75), grow: 2.1, life: rand(1.3, 3.2), color: this.tmp.copy(SOOT).lerp(ASH, rand(0.5)), alpha: 0.95,
        heat: hot * rand(0.75, 1), drag: 3.1, lift: r * 0.16,
      });
    }
    this.sparks(x, y + 1, z, 12 + r, r * 2.6);
    if (r > 9) this.shock(this.shells, x, y, z, r * 3.6, 0.55, 0.55);
    if (o.air) return;

    if (o.water) {
      for (let i = 0; i < 22 * this.density; i++) {
        this.smoke.spawn({
          x: x + rand(-r, r) * 0.2, y, z: z + rand(-r, r) * 0.2, vx: rand(-r, r) * 0.5, vy: rand(1.4, 3.6) * r, vz: rand(-r, r) * 0.5,
          size: r * 0.3, grow: 2.4, life: rand(1, 2), color: WHITE, alpha: 0.6, drag: 1.1, lift: -r * 2,
        });
      }
      return;
    }
    // Rising stem and cap.
    for (let i = 0; i < (6 + r * 0.4) * this.density; i++) {
      const up = i / (6 + r * 0.4);
      this.smoke.spawn({
        x: x + rand(-r, r) * 0.22, y: y + r * 0.2, z: z + rand(-r, r) * 0.22, vx: rand(-1.5, 1.5), vy: r * (0.5 + up * 1.25), vz: rand(-1.5, 1.5),
        size: r * rand(0.4, 0.65), grow: 2.9, life: rand(3.2, 6.5), color: this.tmp.copy(SOOT).lerp(ASH, 0.25 + rand(0.5)), alpha: 0.85,
        heat: hot * 0.75 * (1 - up * 0.4), drag: 0.95, lift: 1.4,
      });
    }
    // Dirt jets.
    for (let i = 0; i < 12 * this.density; i++) {
      const a = rand(6.28);
      const v = r * rand(1.2, 2.6);
      this.smoke.spawn({
        x, y: y + 1, z, vx: Math.cos(a) * v * 0.55, vy: v, vz: Math.sin(a) * v * 0.55, size: r * 0.2, grow: 3, life: rand(1, 2),
        color: this.tmp.copy(this.dust).multiplyScalar(0.6), alpha: 0.8, drag: 1.3, lift: -r * 1.1,
      });
    }
    this.dustRing(x, z, r * 1.25, 16 + r * 0.5);
    this.shock(this.rings, x, this.terrain.surfaceAt(x, z) + 1.2, z, r * 4.2, 0.75, 0.5);
  }

  /** Falling masonry dust. */
  collapse(x: number, y: number, z: number, size: number): void {
    this.tmp.set(0.52, 0.48, 0.42);
    const c = this.tmp.clone();
    for (let i = 0; i < 5 * this.density; i++) {
      this.smoke.spawn({
        x: x + rand(-size, size) * 0.5, y: y + rand(size) * 0.4, z: z + rand(-size, size) * 0.5, vx: rand(-9, 9), vy: rand(1, 6), vz: rand(-9, 9),
        size: size * rand(0.5, 0.9), grow: 3, life: rand(2, 4.6), color: c, alpha: 0.6, drag: 1.7, lift: 0.7,
      });
    }
  }

  ignition(p: THREE.Vector3, dir: THREE.Vector3, power: number): void {
    const g = this.terrain.surfaceAt(p.x, p.z);
    this.glow.spawn({ x: p.x, y: p.y, z: p.z, size: 16 * power, grow: 0.6, life: 0.24, color: FLASH, alpha: 0.9 });
    this.flashLight(p.x, p.y + 2, p.z, 2600 * power, 0.9);
    this.dustRing(p.x, p.z, 11 * power, 30, undefined, 1.25);
    this.shock(this.rings, p.x, g + 0.9, p.z, 34 * power, 0.8, 0.4);
    for (let i = 0; i < 20 * this.density * power; i++) {
      const s = rand(12, 34);
      this.smoke.spawn({
        x: p.x, y: p.y, z: p.z, vx: -dir.x * s + rand(-9, 9), vy: Math.max(0, -dir.y * s * 0.3) + rand(0, 6), vz: -dir.z * s + rand(-9, 9),
        size: rand(2, 4) * power, grow: 3.6, life: rand(1.6, 4.2), color: this.tmp.setRGB(0.82, 0.78, 0.72), alpha: 0.75, heat: rand(0.55), drag: 1.8, lift: 1.2,
      });
    }
    this.sparks(p.x, p.y, p.z, 14 * power, 24);
  }

  /** Per-frame exhaust between two positions. */
  exhaust(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, width: number, burning: boolean, spacing: number): void {
    const len = from.distanceTo(to);
    const step = spacing * (this.smoke.load > 0.75 ? 2 : 1) / this.density;
    const n = Math.min(12, Math.max(len > step * 0.5 ? 1 : 0, Math.round(len / step)));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.smoke.spawn({
        x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t,
        vx: rand(-1, 1), vy: rand(-1, 1), vz: rand(-1, 1), size: width, grow: burning ? 3.4 : 2.4, life: burning ? rand(2.4, 4.6) : rand(0.7, 1.4),
        color, alpha: burning ? 0.7 : 0.24, drag: 0.6, lift: 0.25,
      });
      if (burning) this.glow.spawn({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t, size: width * 1.7, grow: 1.5, life: 0.32, color: EMBER, alpha: 0.28 });
    }
  }

  /** Exhaust washing over the ground right after liftoff. */
  groundWash(x: number, z: number, height: number, power: number): void {
    const k = 1 - height / 45;
    if (k <= 0 || Math.random() > this.density) return;
    const g = this.terrain.surfaceAt(x, z);
    for (let i = 0; i < 2; i++) {
      const a = rand(6.28);
      const v = rand(16, 34) * k * power;
      this.smoke.spawn({
        x: x + Math.cos(a) * 2, y: g + 1.3, z: z + Math.sin(a) * 2, vx: Math.cos(a) * v, vy: rand(0, 3), vz: Math.sin(a) * v,
        size: 3 * power, grow: 3.6, life: rand(1.8, 4), color: this.tmp.copy(this.dust).lerp(WHITE, 0.35), alpha: 0.6 * k, drag: 1.5, lift: 0.8,
      });
    }
  }

  plasma(p: THREE.Vector3, size: number, k: number): void {
    this.glow.spawn({ x: p.x, y: p.y, z: p.z, size, grow: 0.3, life: 0.22, color: this.tmp.setRGB(4.5 * k, 1.8 * k, 0.8 * k), alpha: 0.6 });
  }

  spot(p: THREE.Vector3, size: number, color: THREE.Color, life = 0.05, alpha = 0.8): void {
    this.glow.spawn({ x: p.x, y: p.y, z: p.z, size, life, color, alpha });
  }

  tracer(p: THREE.Vector3, v: THREE.Vector3, life: number): void {
    this.glow.spawn({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, size: 0.75, life, color: this.tmp.setRGB(6, 2.2, 0.5), alpha: 1.6, streak: 0.035 });
  }

  addFire(pos: THREE.Vector3, size: number, seconds: number): void {
    if (this.fires.length > 14) this.fires.shift();
    this.fires.push({ pos: pos.clone(), size, left: seconds, tick: 0 });
  }

  update(dt: number): void {
    for (const f of this.fires) {
      f.left -= dt;
      f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = 0.13 / this.density;
        const s = f.size * Math.min(1, f.left / 5);
        this.smoke.spawn({
          x: f.pos.x + rand(-s, s) * 0.5, y: f.pos.y + s * 0.3, z: f.pos.z + rand(-s, s) * 0.5, vx: rand(-0.6, 0.6), vy: rand(4, 8), vz: rand(-0.6, 0.6),
          size: s * rand(0.6, 1), grow: 3.6, life: rand(3, 6.5), color: this.tmp.copy(SOOT).lerp(ASH, rand(0.45)), alpha: 0.6, heat: rand(0.5, 0.95), drag: 0.16, lift: 0.4,
        });
      }
    }
    this.fires = this.fires.filter((f) => f.left > 0);

    for (const s of this.rings) {
      if (!s.mesh.visible) continue;
      s.t += dt;
      const t = s.t / s.life;
      if (t >= 1) s.mesh.visible = false;
      s.mesh.scale.setScalar(0.1 + s.size * (1 - (1 - t) ** 2.2));
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = s.strength * (1 - t) ** 1.5;
    }
    for (const s of this.shells) {
      if (!s.mesh.visible) continue;
      s.t += dt;
      const t = s.t / s.life;
      if (t >= 1) s.mesh.visible = false;
      s.mesh.scale.setScalar(0.1 + s.size * (1 - (1 - t) ** 1.8));
      (s.mesh.material as THREE.ShaderMaterial).uniforms.uA.value = s.strength * (1 - t) ** 2;
    }
    for (const l of this.lights) {
      l.t += dt;
      const t = Math.min(1, l.t / l.life);
      l.light.intensity = l.power * (1 - t) ** 2 * (0.85 + Math.random() * 0.3);
    }
    this.smoke.update(dt, this.wind);
    this.glow.update(dt, this.wind);
  }

  prepare(): void {
    const { camera, sunDir, sun, scene } = this.stage;
    camera.updateMatrixWorld();
    this.smoke.light(camera, sunDir, sun.color, sun.intensity, this.amb, scene.fog as THREE.FogExp2);
  }
}

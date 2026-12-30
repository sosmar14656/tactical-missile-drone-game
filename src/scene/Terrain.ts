import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PLAYER_ZONE, riverZ, type MapDef, type Placement, type Zone } from "@/data/maps";
import type { Quality } from "@/game/types";
import { clamp, fbm, hash2, lerp, noise2, ridged, smoothstep } from "./noise";
import { grainTexture } from "./textures";

export const MAP_HALF = 500;
export const WATER_Y = -4.5;
const PAD = 14;
const DECAL_GRID = 7;
const MAX_DECALS = 90;

/**
 * One continuous mesh: a uniform inner grid (the playable map, backed by an
 * editable heightfield) plus stretched outer rows that become the horizon.
 */
export class Terrain {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly n: number;
  private readonly m: number;
  private readonly cell: number;
  private readonly heights: Float32Array;
  private readonly zones: Zone[];
  private readonly water: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly waterBump: THREE.Texture;
  private readonly overlay: THREE.CanvasTexture;
  private readonly decals: THREE.BufferGeometry;
  private decalCursor = 0;
  private trees: { mesh: THREE.InstancedMesh; center: THREE.Vector3 }[] = [];

  constructor(readonly map: MapDef, layout: Placement[], quality: Quality) {
    this.n = quality === "high" ? 190 : 130;
    this.m = this.n + PAD * 2 + 1;
    this.cell = (MAP_HALF * 2) / this.n;
    const c = map.city;
    this.zones = [
      { x: c.x, z: c.z, rx: (c.cols * c.cell) / 2 + 6, rz: (c.rows * c.cell) / 2 + 6, y: 5, blend: 34 },
      ...map.bases.map((b) => ({ x: b.x, z: b.z, rx: b.size * 0.95, rz: b.size * 0.85, y: 7, blend: 40 })),
    ];

    const m = this.m;
    this.heights = new Float32Array(m * m);
    const pos = new Float32Array(m * m * 3);
    const col = new Float32Array(m * m * 3);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const x = this.coord(i);
        const z = this.coord(j);
        const k = j * m + i;
        const h = (this.heights[k] = this.raw(x, z));
        pos[k * 3] = x;
        pos[k * 3 + 1] = h;
        pos[k * 3 + 2] = z;
      }
    }
    const idx = new Uint32Array((m - 1) * (m - 1) * 6);
    let q = 0;
    for (let j = 0; j < m - 1; j++) {
      for (let i = 0; i < m - 1; i++) {
        const a = j * m + i;
        idx.set([a, a + m, a + 1, a + 1, a + m, a + m + 1], q);
        q += 6;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    this.paintVertices(geo);

    this.overlay = this.paintOverlay(layout, quality === "high" ? 2048 : 1024);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.9 });
    const grain = grainTexture();
    mat.onBeforeCompile = (s) => {
      s.uniforms.uGrain = { value: grain };
      s.uniforms.uOverlay = { value: this.overlay };
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWPos = position;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;\nuniform sampler2D uGrain;\nuniform sampler2D uOverlay;")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 g1 = texture2D(uGrain, vWPos.xz * 0.021).rgb;
          vec3 g2 = texture2D(uGrain, vWPos.xz * 0.0043 + 0.31).rgb;
          vec3 g3 = texture2D(uGrain, vWPos.xz * 0.11).rgb;
          float detail = (g1.r * 0.9 + g2.r * 0.9 + g3.g * 0.35 + g1.b * 0.25);
          diffuseColor.rgb *= mix(0.55, 1.32, clamp(detail - 0.55, 0.0, 1.0));
          vec4 ov = texture2D(uOverlay, vec2(vWPos.x, -vWPos.z) / ${(MAP_HALF * 2).toFixed(1)} + 0.5);
          if (abs(vWPos.x) < ${MAP_HALF.toFixed(1)} && abs(vWPos.z) < ${MAP_HALF.toFixed(1)})
            diffuseColor.rgb = mix(diffuseColor.rgb, ov.rgb * (0.82 + 0.3 * g3.g), ov.a);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          {
            vec2 e = vec2(0.004, 0.0);
            vec2 uvg = vWPos.xz * 0.045;
            float h0 = texture2D(uGrain, uvg).r;
            vec3 bump = vec3(h0 - texture2D(uGrain, uvg + e.xy).r, 0.0, h0 - texture2D(uGrain, uvg + e.yx).r);
            float fade = 1.0 - smoothstep(120.0, 480.0, length(vViewPosition));
            normal = normalize(normal + mat3(viewMatrix) * bump * 5.0 * fade);
          }`,
        );
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);

    this.waterBump = grain.clone();
    this.waterBump.repeat.set(46, 46);
    this.waterBump.needsUpdate = true;
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_HALF * 2.8, 260).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: map.theme.water, roughness: 0.62, metalness: 0, bumpMap: this.waterBump, bumpScale: 1.4, envMapIntensity: 0.9 }),
    );
    this.waterBump.repeat.set(40, 9);
    this.water.position.set(0, WATER_Y, map.river.z);
    this.water.receiveShadow = true;
    this.group.add(this.water);

    this.decals = this.makeDecals();
    this.makeTrees(quality, layout);
  }

  private coord(i: number): number {
    const j = i - PAD;
    if (j < 0) return -(MAP_HALF - j * this.cell + 9 * j * j);
    if (j > this.n) {
      const d = j - this.n;
      return MAP_HALF + d * this.cell + 9 * d * d;
    }
    return -MAP_HALF + j * this.cell;
  }

  private raw(x: number, z: number): number {
    const map = this.map;
    const s = map.seed;
    let h = 5 + fbm(x * 0.007, z * 0.007, s, 4) * 20 + fbm(x * 0.045, z * 0.045, s + 5, 2) * 2.2;
    const rz = map.ridgeZ + Math.sin(x * 0.011 + s) * 24;
    let ridge = Math.exp(-(((z - rz) / 46) ** 2));
    for (const p of map.passes) ridge *= 1 - 0.86 * Math.exp(-(((x - p) / 38) ** 2));
    h += ridge * map.ridgeH * (0.35 + 0.95 * ridged(x * 0.011, z * 0.011, s + 3));
    const edge = smoothstep(395, 720, Math.max(Math.abs(x), Math.abs(z)));
    h += edge * (30 + ridged(x * 0.0042, z * 0.0042, s + 9, 5) * 210);

    // Launch plateau stays rolling but buildable.
    const pz = PLAYER_ZONE;
    const pd = Math.max(Math.abs(x - pz.x) - pz.rx, Math.abs(z - pz.z) - pz.rz);
    h = lerp(h, 9 + fbm(x * 0.012, z * 0.012, s + 77, 2) * 6, (1 - smoothstep(-20, 60, pd)) * 0.92);

    for (const f of this.zones) {
      const d = Math.max(Math.abs(x - f.x) - f.rx, Math.abs(z - f.z) - f.rz);
      if (d < f.blend) h = lerp(h, f.y, 1 - smoothstep(0, f.blend, d));
    }
    const rd = Math.abs(z - riverZ(map, x)) + noise2(x * 0.05, z * 0.05, s) * 3;
    return lerp(-13, h, smoothstep(9, 34, rd));
  }

  heightAt(x: number, z: number): number {
    const fx = (x + MAP_HALF) / this.cell;
    const fz = (z + MAP_HALF) / this.cell;
    if (fx < 0 || fz < 0 || fx >= this.n || fz >= this.n) return this.raw(x, z);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const k = (j + PAD) * this.m + i + PAD;
    const h = this.heights;
    // Match the mesh triangulation (diagonal from +z to +x).
    if (u + v <= 1) return h[k] + (h[k + 1] - h[k]) * u + (h[k + this.m] - h[k]) * v;
    const d = h[k + this.m + 1];
    return d + (h[k + this.m] - d) * (1 - u) + (h[k + 1] - d) * (1 - v);
  }

  /** Height of whatever a falling object would rest on (ground or water). */
  surfaceAt(x: number, z: number): number {
    return Math.max(this.heightAt(x, z), WATER_Y);
  }

  slopeAt(x: number, z: number, r = 6): number {
    const dx = this.heightAt(x + r, z) - this.heightAt(x - r, z);
    const dz = this.heightAt(x, z + r) - this.heightAt(x, z - r);
    return Math.hypot(dx, dz) / (2 * r);
  }

  normalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const r = 3;
    return out
      .set(this.heightAt(x - r, z) - this.heightAt(x + r, z), 2 * r, this.heightAt(x, z - r) - this.heightAt(x, z + r))
      .normalize();
  }

  /** True when no terrain blocks the segment. */
  lineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 14);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.heightAt(lerp(a.x, b.x, t), lerp(a.z, b.z, t)) > lerp(a.y, b.y, t)) return false;
    }
    return true;
  }

  raycast(o: THREE.Vector3, d: THREE.Vector3, out: THREE.Vector3): boolean {
    let t = 0;
    let prev = 0;
    for (let i = 0; i < 260; i++) {
      const x = o.x + d.x * t;
      const y = o.y + d.y * t;
      const z = o.z + d.z * t;
      const gap = y - this.surfaceAt(x, z);
      if (gap <= 0) {
        let lo = prev;
        let hi = t;
        for (let k = 0; k < 10; k++) {
          const mid = (lo + hi) / 2;
          if (o.y + d.y * mid > this.surfaceAt(o.x + d.x * mid, o.z + d.z * mid)) lo = mid;
          else hi = mid;
        }
        out.copy(o).addScaledVector(d, hi);
        return true;
      }
      prev = t;
      t += Math.max(1.2, gap * 0.5);
      if (t > 3000) break;
    }
    return false;
  }

  private paintVertices(geo: THREE.BufferGeometry): void {
    const th = this.map.theme;
    const [low, mid, rock, peak, wet] = [th.low, th.mid, th.rock, th.peak, 0x5d5543].map((c) => new THREE.Color(c));
    const nor = geo.getAttribute("normal");
    const pos = geo.getAttribute("position");
    const col = geo.getAttribute("color") as THREE.BufferAttribute;
    const c = new THREE.Color();
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const y = pos.getY(k);
      const z = pos.getZ(k);
      const n = fbm(x * 0.02, z * 0.02, 5, 3);
      c.copy(low).lerp(mid, clamp(0.5 + n * 1.4));
      c.lerp(rock, smoothstep(0.93, 0.76, nor.getY(k) + n * 0.06));
      c.lerp(peak, smoothstep(78, 125, y + n * 40) * smoothstep(0.5, 0.8, nor.getY(k)));
      c.lerp(wet, smoothstep(2.5, -3, y) * 0.85);
      col.setXYZ(k, c.r, c.g, c.b);
    }
  }

  /** Roads, city lots, aprons and fields painted into one alpha overlay. */
  private paintOverlay(layout: Placement[], size: number): THREE.CanvasTexture {
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const g = cv.getContext("2d")!;
    const k = size / (MAP_HALF * 2);
    g.setTransform(k, 0, 0, k, size / 2, size / 2);
    const { map } = this;
    const c = map.city;
    const w = c.cols * c.cell;
    const h = c.rows * c.cell;
    const x0 = c.x - w / 2;
    const z0 = c.z - h / 2;
    const night = map.theme.night > 0.5;
    const asphalt = night ? "#30343a" : "#4b4a47";
    const line = night ? "rgba(190,190,170,.6)" : "rgba(235,228,205,.7)";

    // Farm fields around the city and behind the launch zone.
    const crops = ["rgba(120,118,58,.42)", "rgba(150,126,70,.4)", "rgba(88,104,50,.42)", "rgba(168,142,88,.36)"];
    for (let i = 0; i < (map.theme.fields === false ? 0 : 46); i++) {
      const fx = lerp(-460, 460, hash2(i, 1, map.seed));
      const fz = hash2(i, 2, map.seed) > 0.4 ? lerp(-340, -115, hash2(i, 3, map.seed)) : lerp(130, 340, hash2(i, 4, map.seed));
      if (this.slopeAt(fx, fz, 18) > 0.16) continue;
      g.save();
      g.translate(fx, fz);
      g.rotate((hash2(i, 5, map.seed) - 0.5) * 0.7);
      const fw = 24 + hash2(i, 6, map.seed) * 34;
      const fh = 18 + hash2(i, 7, map.seed) * 24;
      g.fillStyle = crops[i % 4];
      g.fillRect(-fw / 2, -fh / 2, fw, fh);
      g.fillStyle = "rgba(40,34,18,.16)";
      for (let s = -fh / 2; s < fh / 2; s += 3) g.fillRect(-fw / 2, s, fw, 1.1);
      g.restore();
    }

    const road = (pts: [number, number][], width: number, dashed = true) => {
      const path = () => {
        g.beginPath();
        pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z)));
        g.stroke();
      };
      g.lineJoin = g.lineCap = "round";
      g.setLineDash([]);
      g.strokeStyle = "rgba(70,58,42,.4)";
      g.lineWidth = width + 4;
      path();
      g.strokeStyle = asphalt;
      g.lineWidth = width;
      path();
      if (dashed) {
        g.lineCap = "butt";
        g.setLineDash([4, 5]);
        g.strokeStyle = line;
        g.lineWidth = 0.7;
        path();
      }
      g.setLineDash([]);
    };

    // Highways: launch zone -> pass -> bridge -> city, and city -> bases.
    const bx = map.passes[0];
    const rz = riverZ(map, bx);
    road([[bx, 330], [bx, z0 + h]], 9);
    road([[-320, 190], [320, 190]], 6);
    for (const b of map.bases) road([[clamp(b.x, x0 + 10, x0 + w - 10), clamp(b.z, z0, z0 + h)], [b.x, b.z]], 7);
    g.clearRect(bx - 7, rz - 24, 14, 48);

    // City blocks.
    g.fillStyle = night ? "rgba(58,60,64,.95)" : "rgba(133,126,112,.95)";
    g.fillRect(x0 - 5, z0 - 5, w + 10, h + 10);
    for (let i = 0; i < c.cols; i++) {
      for (let j = 0; j < c.rows; j++) {
        const lx = x0 + i * c.cell + 5;
        const lz = z0 + j * c.cell + 5;
        const built = layout.some((p) => Math.abs(p.x - lx - c.cell / 2 + 5) < 3 && Math.abs(p.z - lz - c.cell / 2 + 5) < 3);
        g.fillStyle = built ? (night ? "#4d4f50" : "#a39b8a") : night ? "#2e3b2a" : "#6d7a43";
        g.fillRect(lx, lz, c.cell - 10, c.cell - 10);
        g.strokeStyle = night ? "#6b6d6b" : "#c9c0ad";
        g.lineWidth = 0.8;
        g.strokeRect(lx, lz, c.cell - 10, c.cell - 10);
      }
    }
    for (let i = 0; i <= c.cols; i++) road([[x0 + i * c.cell, z0], [x0 + i * c.cell, z0 + h]], 7);
    for (let j = 0; j <= c.rows; j++) road([[x0, z0 + j * c.cell], [x0 + w, z0 + j * c.cell]], 7);

    // Military aprons.
    for (const b of map.bases) {
      const s = b.size;
      g.fillStyle = night ? "rgba(66,69,70,.94)" : "rgba(150,142,124,.94)";
      g.fillRect(b.x - s * 0.9, b.z - s * 0.8, s * 1.8, s * 1.7);
      g.strokeStyle = night ? "rgba(20,22,24,.5)" : "rgba(80,72,58,.4)";
      g.lineWidth = 0.5;
      for (let t = -0.9; t <= 0.9; t += 0.18) {
        g.strokeRect(b.x + t * s, b.z - s * 0.8, 0.01, s * 1.7);
        g.strokeRect(b.x - s * 0.9, b.z + t * s * 0.9, s * 1.8, 0.01);
      }
      g.strokeStyle = "rgba(214,170,64,.85)";
      g.lineWidth = 1.4;
      g.strokeRect(b.x - s * 0.84, b.z - s * 0.74, s * 1.68, s * 1.58);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  private makeTrees(quality: Quality, layout: Placement[]): void {
    const density = this.map.theme.treeDensity * (quality === "high" ? 1 : 0.5);
    // Two stacked cones on a stub: reads as a conifer for under 40 triangles.
    const trunk = mergeGeometries([
      new THREE.ConeGeometry(1.9, 3.6, 7, 1, true).translate(0, 2.9, 0),
      new THREE.ConeGeometry(1.35, 3.4, 7, 1, true).translate(0, 5, 0),
      new THREE.CylinderGeometry(0.22, 0.3, 1.6, 5, 1, true).translate(0, 0.6, 0),
    ]);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, envMapIntensity: 0.4 });
    const rockGeo = new THREE.DodecahedronGeometry(1.6, 0);
    const chunk = 200;
    const o = new THREE.Object3D();
    const tint = new THREE.Color();
    for (let cz = 0; cz < 5; cz++) {
      for (let cx = 0; cx < 5; cx++) {
        const trees: THREE.Matrix4[] = [];
        const rocks: THREE.Matrix4[] = [];
        for (let i = 0; i < 150 * density + 26; i++) {
          const isRock = i >= 150 * density;
          const x = -MAP_HALF + (cx + hash2(i, cx + cz * 7, this.map.seed)) * chunk;
          const z = -MAP_HALF + (cz + hash2(i, cx + cz * 7, this.map.seed + 1)) * chunk;
          const y = this.heightAt(x, z);
          if (y < 0 || y > 90 || (!isRock && noise2(x * 0.014, z * 0.014, 61) < -0.05)) continue;
          if (this.zones.some((f) => Math.abs(x - f.x) < f.rx + 6 && Math.abs(z - f.z) < f.rz + 6)) continue;
          if (Math.abs(x - this.map.passes[0]) < 11 || Math.abs(z - 190) < 8) continue;
          if (layout.some((p) => Math.hypot(p.x - x, p.z - z) < 14)) continue;
          o.position.set(x, y - 0.4, z);
          const s = 0.7 + hash2(i, 9, cx + cz) * 0.8;
          o.scale.set(s, s * (0.85 + hash2(i, 4, cx) * 0.5), s);
          o.rotation.set(isRock ? s * 3 : 0, i * 2.4, 0);
          o.updateMatrix();
          (isRock ? rocks : trees).push(o.matrix.clone());
        }
        for (const [list, geo, color] of [[trees, trunk, this.map.theme.tree], [rocks, rockGeo, this.map.theme.rock]] as const) {
          if (!list.length) continue;
          const im = new THREE.InstancedMesh(geo, mat, list.length);
          list.forEach((mx, i) => {
            im.setMatrixAt(i, mx);
            im.setColorAt(i, tint.setHex(color).multiplyScalar(0.7 + hash2(i, 3, 8) * 0.7));
          });
          im.castShadow = quality === "high" && geo === trunk;
          im.computeBoundingSphere();
          this.group.add(im);
          this.trees.push({ mesh: im, center: im.boundingSphere!.center.clone() });
        }
      }
    }
  }

  private makeDecals(): THREE.BufferGeometry {
    const v = DECAL_GRID * DECAL_GRID;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_DECALS * v * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const uv = new Float32Array(MAX_DECALS * v * 2);
    const idx: number[] = [];
    for (let d = 0; d < MAX_DECALS; d++) {
      for (let j = 0; j < DECAL_GRID; j++) {
        for (let i = 0; i < DECAL_GRID; i++) {
          const k = d * v + j * DECAL_GRID + i;
          uv[k * 2] = i / (DECAL_GRID - 1);
          uv[k * 2 + 1] = j / (DECAL_GRID - 1);
          if (i < DECAL_GRID - 1 && j < DECAL_GRID - 1) idx.push(k, k + DECAL_GRID, k + 1, k + 1, k + DECAL_GRID, k + DECAL_GRID + 1);
        }
      }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }

  attachDecals(texture: THREE.Texture): void {
    const mesh = new THREE.Mesh(
      this.decals,
      new THREE.MeshStandardMaterial({
        map: texture, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, envMapIntensity: 0.3,
        normalMap: null,
      }),
    );
    const n = new Float32Array(MAX_DECALS * DECAL_GRID * DECAL_GRID * 3);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    this.decals.setAttribute("normal", new THREE.BufferAttribute(n, 3));
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    this.group.add(mesh);
  }

  /** Dent the heightfield and drape a scorch decal over the result. */
  crater(x: number, z: number, radius: number, depth: number): void {
    const { m, cell } = this;
    const i0 = Math.max(0, Math.floor((x - radius + MAP_HALF) / cell));
    const i1 = Math.min(this.n, Math.ceil((x + radius + MAP_HALF) / cell));
    const j0 = Math.max(0, Math.floor((z - radius + MAP_HALF) / cell));
    const j1 = Math.min(this.n, Math.ceil((z + radius + MAP_HALF) / cell));
    const pos = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const nor = this.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    if (depth > 0) {
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(-MAP_HALF + i * cell - x, -MAP_HALF + j * cell - z) / radius;
          if (d >= 1) continue;
          const k = (j + PAD) * m + i + PAD;
          this.heights[k] -= depth * (d < 0.6 ? 1 - (d / 0.6) ** 2 : -0.22 * Math.sin(((d - 0.6) / 0.4) * Math.PI));
          pos.setY(k, this.heights[k]);
        }
      }
      const n = new THREE.Vector3();
      for (let j = j0 - 1; j <= j1 + 1; j++) {
        for (let i = i0 - 1; i <= i1 + 1; i++) {
          if (i < 0 || j < 0 || i > this.n || j > this.n) continue;
          this.normalAt(-MAP_HALF + i * cell, -MAP_HALF + j * cell, n);
          nor.setXYZ((j + PAD) * m + i + PAD, n.x, n.y, n.z);
        }
      }
      for (const a of [pos, nor]) {
        a.clearUpdateRanges();
        a.addUpdateRange((j0 + PAD - 1) * m * 3, (j1 - j0 + 3) * m * 3);
        a.needsUpdate = true;
      }
    }
    if (this.heightAt(x, z) < WATER_Y) return;
    const v = DECAL_GRID * DECAL_GRID;
    const slot = this.decalCursor++ % MAX_DECALS;
    const attr = this.decals.getAttribute("position") as THREE.BufferAttribute;
    const rot = Math.random() * 6.28;
    const size = radius * 1.9;
    for (let j = 0; j < DECAL_GRID; j++) {
      for (let i = 0; i < DECAL_GRID; i++) {
        const u = (i / (DECAL_GRID - 1) - 0.5) * size;
        const w = (j / (DECAL_GRID - 1) - 0.5) * size;
        const px = x + u * Math.cos(rot) - w * Math.sin(rot);
        const pz = z + u * Math.sin(rot) + w * Math.cos(rot);
        attr.setXYZ(slot * v + j * DECAL_GRID + i, px, this.heightAt(px, pz) + 0.25, pz);
      }
    }
    attr.needsUpdate = true;
  }

  update(time: number, camera: THREE.Vector3, treeDistance: number): void {
    this.waterBump.offset.set(time * 0.004, time * 0.0025);
    for (const t of this.trees) t.mesh.visible = t.center.distanceTo(camera) < treeDistance;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.overlay.dispose();
    this.waterBump.dispose();
  }
}

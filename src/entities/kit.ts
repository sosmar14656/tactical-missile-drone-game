import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type V3 = [number, number, number];

/** One shared material: every procedural model is a single vertex-colored mesh. */
export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.18 });
export const paintFlat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.08, flatShading: true });

/** Collects primitives and merges them into one draw call. Forward is +Z. */
export class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: number, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
    g.deleteAttribute("uv");
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const n = g.getAttribute("position").count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }

  box(w: number, h: number, d: number, color: number, p?: V3, r?: V3): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, p, r);
  }

  /** Cylinder along Z. */
  tube(r0: number, r1: number, len: number, color: number, p?: V3, seg = 16): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(Math.PI / 2), color, p);
  }

  /** Vertical cylinder. */
  post(r0: number, r1: number, h: number, color: number, p?: V3, seg = 14): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, seg), color, p);
  }

  /** Lathe around Z; points are [radius, z]. */
  lathe(pts: [number, number][], color: number, seg = 18): this {
    return this.add(new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(Math.max(r, 0.0001), z)), seg).rotateX(Math.PI / 2), color);
  }

  /** Flat plate in XZ from an outline, optionally rolled around Z. */
  plate(outline: [number, number][], thick: number, color: number, p: V3 = [0, 0, 0], roll = 0): this {
    const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, thick / 2, 0).rotateZ(roll);
    return this.add(g, color, p);
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error("Kit merge failed");
    this.parts.forEach((p) => p.dispose());
    g.computeBoundingSphere();
    return g;
  }

  mesh(material: THREE.Material = paint): THREE.Mesh {
    const m = new THREE.Mesh(this.build(), material);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
}

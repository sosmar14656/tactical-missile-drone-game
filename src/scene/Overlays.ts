import * as THREE from "three";
import { PLAYER_ZONE } from "@/data/maps";
import type { FlightPath } from "@/physics/trajectory";
import type { Terrain } from "./Terrain";

const SAND = 0xe8cf8a;
const SIGNAL = 0xff6a2b;

/** Planning graphics: reticle, range ring, arc preview, build zone. */
export class Overlays {
  readonly group = new THREE.Group();
  private readonly reticle = new THREE.Group();
  private readonly ring: THREE.LineLoop;
  private readonly zone: THREE.LineLoop;
  private readonly pick: THREE.Mesh;
  private path: THREE.Mesh | null = null;
  private readonly pathMat = new THREE.MeshBasicMaterial({ color: SAND, transparent: true, opacity: 0.6, depthWrite: false, fog: false });

  constructor(private readonly terrain: Terrain) {
    const mat = new THREE.MeshBasicMaterial({ color: SIGNAL, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthTest: false, fog: false });
    const flat = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g.rotateX(-Math.PI / 2), mat);
      m.renderOrder = 15;
      return m;
    };
    this.reticle.add(flat(new THREE.RingGeometry(0.93, 1, 48)), flat(new THREE.RingGeometry(0.1, 0.16, 20)));
    for (let i = 0; i < 4; i++) {
      const g = new THREE.PlaneGeometry(0.06, 0.42).translate(0, 0.93, 0).rotateZ((i * Math.PI) / 2);
      this.reticle.add(flat(g));
    }
    this.ring = this.line(SAND, 0.75);
    this.zone = this.line(SAND, 0.9);
    this.pick = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: SAND, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
    this.pick.renderOrder = 14;
    this.group.add(this.reticle, this.ring, this.zone, this.pick);
    const z = PLAYER_ZONE;
    const pts: THREE.Vector3[] = [];
    const n = 40;
    const edge = (x0: number, z0: number, x1: number, z1: number) => {
      for (let i = 0; i < n; i++) this.drape(pts, x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
    };
    const [l, r, t, b] = [z.x - z.rx, z.x + z.rx, z.z - z.rz, z.z + z.rz];
    edge(l, t, r, t);
    edge(r, t, r, b);
    edge(r, b, l, b);
    edge(l, b, l, t);
    this.zone.geometry.setFromPoints(pts);
    this.clear();
  }

  private line(color: number, opacity: number): THREE.LineLoop {
    const l = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, fog: false }));
    l.frustumCulled = false;
    l.renderOrder = 13;
    return l;
  }

  private drape(out: THREE.Vector3[], x: number, z: number): void {
    out.push(new THREE.Vector3(x, this.terrain.surfaceAt(x, z) + 1.4, z));
  }

  clear(): void {
    this.reticle.visible = this.ring.visible = this.zone.visible = this.pick.visible = false;
    this.setPath(null);
  }

  showZone(v: boolean): void {
    this.zone.visible = v;
  }

  setSelection(pos: THREE.Vector3 | null, radius = 10, range = 0): void {
    this.pick.visible = this.ring.visible = !!pos;
    if (!pos) return;
    this.pick.position.set(pos.x, pos.y + 0.8, pos.z);
    this.pick.scale.setScalar(radius);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2;
      this.drape(pts, pos.x + Math.cos(a) * range, pos.z + Math.sin(a) * range);
    }
    this.ring.geometry.dispose();
    this.ring.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  }

  setTarget(pos: THREE.Vector3 | null, radius = 12): void {
    this.reticle.visible = !!pos;
    if (!pos) return;
    this.reticle.position.set(pos.x, this.terrain.surfaceAt(pos.x, pos.z) + 1.5, pos.z);
    this.reticle.scale.setScalar(radius);
  }

  setPath(p: FlightPath | null, inRange = true): void {
    if (this.path) {
      this.path.geometry.dispose();
      this.path.removeFromParent();
      this.path = null;
    }
    if (!p) return;
    this.pathMat.color.setHex(inRange ? SAND : SIGNAL);
    this.path = new THREE.Mesh(new THREE.TubeGeometry(p.curve, 90, 0.55, 5, false), this.pathMat);
    this.path.frustumCulled = false;
    this.group.add(this.path);
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  update(t: number): void {
    this.reticle.rotation.y = t * 0.5;
    this.pathMat.opacity = 0.45 + Math.sin(t * 4) * 0.12;
  }

  dispose(): void {
    this.setPath(null);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Line) o.geometry.dispose();
    });
  }
}

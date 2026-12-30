import * as THREE from "three";
import type { WeaponSpec } from "@/data/arsenal";
import { lerp, smoothstep } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";

/**
 * Trajectories are authored curves traversed by arc length. That keeps every
 * flight smooth, guarantees it ends on target, and lets the UI preview it.
 */
export interface FlightPath {
  curve: THREE.Curve<THREE.Vector3>;
  length: number;
  /** Progress at which the first stage / booster separates. */
  staging: number;
  /** Progress at which the motor burns out (1 = powered all the way). */
  burnout: number;
  /** Progress at which the terminal phase starts. */
  terminal: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function finish(curve: THREE.Curve<THREE.Vector3>, staging: number, burnout: number, terminal: number): FlightPath {
  curve.arcLengthDivisions = 260;
  return { curve, length: curve.getLength(), staging, burnout, terminal };
}

export function buildPath(w: WeaponSpec, start: THREE.Vector3, dir: THREE.Vector3, target: THREE.Vector3, terrain: Terrain, lateral = 0): FlightPath {
  const flat = v(target.x - start.x, 0, target.z - start.z);
  const D = Math.max(20, flat.length());
  flat.normalize();
  const side = v(-flat.z, 0, flat.x);

  if (w.flight === "ballistic" || w.flight === "marv") {
    const H = 70 + D * w.altitude * 0.85;
    const curve = new THREE.CubicBezierCurve3(
      start.clone(),
      start.clone().addScaledVector(dir, H * 1.2).addScaledVector(side, lateral),
      target.clone().addScaledVector(UP, H * 1.15).addScaledVector(flat, -D * 0.2).addScaledVector(side, lateral),
      target.clone(),
    );
    return finish(curve, 0.27, 0.4, 0.74);
  }

  if (w.flight === "glide") {
    const H = 90 + D * w.altitude * 0.6;
    const at = (t: number, y: number, s: number) => {
      const p = start.clone().addScaledVector(flat, D * t).addScaledVector(side, s + lateral * 0.6);
      p.y = Math.max(y, terrain.heightAt(p.x, p.z) + 24);
      return p;
    };
    const glide = target.y + 62;
    const swing = Math.min(58, D * 0.1);
    const curve = new THREE.CatmullRomCurve3(
      [
        start.clone(), start.clone().addScaledVector(dir, 24), start.clone().addScaledVector(dir, 80), at(0.12, H * 0.86, 0), at(0.25, H, 0), at(0.38, H * 0.66, 0),
        at(0.5, glide + 14, swing * 0.4), at(0.61, glide, swing), at(0.73, glide + 6, -swing), at(0.84, glide - 6, swing * 0.5),
        target.clone().addScaledVector(flat, -D * 0.05).addScaledVector(UP, 36), target.clone(),
      ],
      false,
      "centripetal",
    );
    return finish(curve, 0.2, 0.34, 0.72);
  }

  // Low flyers: pick the lateral detour with the most terrain masking.
  const agl = w.altitude;
  const N = Math.max(12, Math.round(D / 22));
  const lane = (t: number, off: number) => {
    const s = off * Math.sin(Math.PI * t) + lateral * smoothstep(0, 0.2, t) * smoothstep(1, 0.8, t);
    return start.clone().addScaledVector(flat, D * t).addScaledVector(side, s);
  };
  let best = 0;
  let bestCost = Infinity;
  for (const off of [0, 45, -45, 90, -90]) {
    let cost = Math.abs(off) * 0.5;
    for (let i = 1; i < N; i++) {
      const p = lane(i / N, off);
      cost += Math.max(0, terrain.surfaceAt(p.x, p.z) - 14);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = off;
    }
  }
  const pts = [start.clone(), start.clone().addScaledVector(dir, 12), start.clone().addScaledVector(dir, 30)];
  const diveAt = 1 - Math.min(0.3, (w.flight === "cruise" ? 95 : 70) / D);
  const popup = w.flight === "cruise" ? 24 : 8;
  let prevY = pts[2].y;
  const from = Math.min(0.4, 46 / D);
  for (let i = 0; i <= N; i++) {
    const t = lerp(from, diveAt, i / N);
    const p = lane(t, best);
    let top = -99;
    for (let a = -1; a <= 2; a++) {
      const q = lane(Math.min(1, t + (a * 16) / D), best);
      top = Math.max(top, terrain.surfaceAt(q.x, q.z));
    }
    const near = smoothstep(diveAt - 60 / D, diveAt, t) * popup;
    prevY = p.y = Math.max(top + agl + near, lerp(prevY, top + agl, 0.6));
    pts.push(p);
  }
  pts.push(target.clone().addScaledVector(flat, -26).addScaledVector(UP, 22 + popup * 0.3), target.clone());
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  return finish(curve, w.flight === "cruise" ? 0.07 : 0.05, w.flight === "loiter" ? 0.04 : 1, diveAt);
}

/** Speed along the path in units/s. */
export function speedAt(w: WeaponSpec, path: FlightPath, progress: number, t: number): number {
  const vmax = w.speed;
  if (w.category === "drone") return vmax * Math.min(1, 0.35 + t * 0.7) * (progress > path.terminal ? 1.3 : 1);
  if (w.flight === "cruise") return vmax * Math.min(1, 0.12 + t * t * 0.45) * (progress > path.terminal ? 1.25 : 1);
  // Slow, heavy liftoff, then a long pull; slight sag near the apex.
  const ramp = Math.min(1, 0.05 + 0.1 * t + 0.13 * t * t);
  const sag = 1 - 0.24 * Math.exp(-(((progress - 0.5) / 0.16) ** 2));
  const dive = 1 + 0.3 * smoothstep(0.62, 0.95, progress);
  return vmax * ramp * sag * dive;
}

/** Terminal weave amplitude for maneuvering reentry vehicles. */
export function weave(w: WeaponSpec, progress: number, t: number, out: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  if (w.flight !== "marv") return out;
  const env = smoothstep(0.62, 0.75, progress) * smoothstep(0.99, 0.88, progress);
  if (env <= 0) return out;
  const a = env * 15 * w.maneuverability;
  const side = new THREE.Vector3().crossVectors(dir, UP);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  const lift = new THREE.Vector3().crossVectors(side, dir);
  return out.addScaledVector(side, Math.sin(t * 5.2) * a).addScaledVector(lift, Math.cos(t * 5.2) * a * 0.7);
}

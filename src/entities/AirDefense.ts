import * as THREE from "three";
import type { Effects } from "@/scene/Effects";
import { clamp, damp, rand } from "@/scene/noise";
import type { Terrain } from "@/scene/Terrain";
import { Kit, paint } from "./kit";
import type { Projectile } from "./Projectile";
import type { Structure, Structures } from "./Structures";

interface SiteStats {
  range: number;
  reload: number;
  speed: number;
  pk: number;
}

const SITE: Partial<Record<Structure["kind"], SiteStats>> = {
  sam: { range: 250, reload: 5.2, speed: 200, pk: 0.68 },
  shorad: { range: 140, reload: 2.8, speed: 165, pk: 0.6 },
  aaa: { range: 105, reload: 0.06, speed: 260, pk: 0 },
};

interface Site {
  s: Structure;
  st: SiteStats;
  cool: number;
  burst: number;
  yaw: number;
}

interface Interceptor {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  prev: THREE.Vector3;
  speed: number;
  target: Projectile;
  pk: number;
  life: number;
  t: number;
  rolled: boolean;
}

export interface DefenseEvents {
  samLaunch(p: THREE.Vector3): void;
  gun(p: THREE.Vector3): void;
  burst(p: THREE.Vector3): void;
  kill(p: Projectile): void;
}

let interceptorGeo: THREE.BufferGeometry | null = null;
const TRAIL = new THREE.Color(0xe8ecee);
const GLOW = new THREE.Color(4, 3.2, 2.2);

/**
 * Detection depends on radar signature, terrain line of sight and whether
 * radars still stand; hit chance depends on target speed and maneuvering.
 */
export class AirDefense {
  readonly group = new THREE.Group();
  private readonly sites: Site[] = [];
  private shots: Interceptor[] = [];
  private gunTick = 0;

  constructor(private readonly structures: Structures, private readonly terrain: Terrain, private readonly fx: Effects, private readonly ev: DefenseEvents, private readonly skill: number) {
    for (const s of structures.list) {
      const st = SITE[s.kind];
      if (st) this.sites.push({ s, st, cool: rand(0, 2), burst: 0, yaw: 0 });
    }
  }

  private sensor(): number {
    const radars = this.structures.list.filter((s) => s.kind === "radar");
    const up = radars.filter((s) => s.alive).length / Math.max(1, radars.length);
    const plant = this.structures.list.some((s) => s.kind === "powerplant" && s.alive);
    return (0.5 + 0.5 * up) * (plant ? 1 : 0.85);
  }

  private visible(site: Site, p: Projectile, sensor: number): boolean {
    const eff = site.st.range * sensor * (0.38 + 0.62 * Math.pow(p.spec.rcs, 0.25));
    const d = p.pos.distanceTo(site.s.pos);
    if (d > eff) return false;
    return this.terrain.lineOfSight(new THREE.Vector3(site.s.pos.x, site.s.pos.y + 9, site.s.pos.z), p.pos);
  }

  private fireSam(site: Site, p: Projectile): void {
    interceptorGeo ??= new Kit().tube(0.24, 0.24, 4, 0xe7e6e0).add(new THREE.ConeGeometry(0.24, 1.1, 8).rotateX(Math.PI / 2), 0x9d3a28, [0, 0, 2.5]).box(1.5, 0.06, 0.6, 0x8b9092, [0, 0, -1.6]).box(0.06, 1.5, 0.6, 0x8b9092, [0, 0, -1.6]).build();
    const mesh = new THREE.Mesh(interceptorGeo, paint);
    const pos = site.s.pos.clone().setY(site.s.pos.y + 6);
    const dir = p.pos.clone().sub(pos).normalize();
    dir.y = Math.max(dir.y, 0.6);
    dir.normalize();
    this.group.add(mesh);
    const speedPenalty = clamp(1.28 - p.speed / 290, 0.12, 1);
    const pk = site.st.pk * this.skill * speedPenalty * (1 - 0.72 * p.spec.maneuverability);
    this.shots.push({ mesh, pos, dir, prev: pos.clone(), speed: 40, target: p, pk, life: 7, t: 0, rolled: false });
    p.chasers++;
    this.fx.spot(pos, 12, GLOW, 0.2);
    this.fx.dustRing(pos.x, pos.z, 4, 10);
    this.ev.samLaunch(pos);
  }

  update(dt: number, targets: Projectile[]): void {
    const sensor = this.sensor();
    this.gunTick -= dt;
    const threats = targets.filter((p) => !p.hostile && !p.dead);
    for (const site of this.sites) {
      if (!site.s.alive) continue;
      site.cool -= dt;
      const gun = site.s.kind === "aaa";
      let best: Projectile | null = null;
      let bd = Infinity;
      if (gun || site.cool <= 0) {
        for (const p of threats) {
          if (!gun && p.chasers >= (p.spec.cost > 900 ? 2 : 1)) continue;
          if (gun && p.pos.y > 110) continue;
          const d = p.pos.distanceToSquared(site.s.pos);
          if (d < bd && this.visible(site, p, sensor)) {
            bd = d;
            best = p;
          }
        }
      }
      const spin = site.s.model?.spinner;
      if (best && spin) {
        const want = Math.atan2(best.pos.x - site.s.pos.x, best.pos.z - site.s.pos.z) - (site.s.model?.group.rotation.y ?? 0);
        site.yaw += Math.atan2(Math.sin(want - site.yaw), Math.cos(want - site.yaw)) * damp(5, dt);
        spin.rotation.y = site.yaw;
      }
      if (!best) continue;
      if (!gun) {
        site.cool = site.st.reload * rand(0.85, 1.2);
        this.fireSam(site, best);
        continue;
      }
      // Guns fire in bursts; accuracy falls with speed and distance.
      site.burst += dt;
      if (site.burst % 1.5 > 0.95) continue;
      if (this.gunTick <= 0) {
        const from = site.s.pos.clone().setY(site.s.pos.y + 4.5);
        const lead = best.pos.clone().addScaledVector(best.vel, Math.sqrt(bd) / site.st.speed);
        const v = lead.sub(from).normalize().multiplyScalar(site.st.speed);
        v.add(new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)));
        this.fx.tracer(from, v, 0.62);
        this.fx.spot(from, 3.2, GLOW, 0.05);
        if (Math.random() < 0.18) this.fx.explosion(best.pos.clone().add(new THREE.Vector3(rand(-14, 14), rand(-8, 12), rand(-14, 14))), 1.8, { air: true, hot: 0.4 });
        this.ev.gun(from);
      }
      const acc = clamp(1.1 - best.speed / 190, 0.05, 1) * (1 - best.spec.maneuverability * 0.5);
      best.hp -= 13 * this.skill * acc * dt;
      if (best.hp <= 0) this.ev.kill(best);
    }
    if (this.gunTick <= 0) this.gunTick = 0.07;

    const aim = new THREE.Vector3();
    for (const i of this.shots) {
      i.t += dt;
      i.life -= dt;
      i.speed = Math.min(205, i.speed + 210 * dt);
      const alive = !i.target.dead;
      const dist = i.pos.distanceTo(i.target.pos);
      if (alive && !i.rolled) {
        aim.copy(i.target.pos).addScaledVector(i.target.vel, Math.min(1.6, dist / i.speed)).sub(i.pos).normalize();
        i.dir.lerp(aim, damp(i.t < 0.35 ? 1.5 : 7, dt)).normalize();
        if (dist < 9) {
          i.rolled = true;
          if (Math.random() < i.pk) {
            i.life = 0;
            this.ev.kill(i.target);
          } else {
            i.life = 0.35;
          }
        }
      } else if (!alive) {
        i.life = Math.min(i.life, 0.5);
      }
      i.pos.addScaledVector(i.dir, i.speed * dt);
      if (i.pos.y < this.terrain.surfaceAt(i.pos.x, i.pos.z)) i.life = 0;
      i.mesh.position.copy(i.pos);
      i.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), i.dir);
      if (i.t < 2.4) {
        this.fx.exhaust(i.prev, i.pos, TRAIL, 1.05, true, 3.4);
        this.fx.spot(i.pos, 4.5, GLOW, 0.04);
      }
      i.prev.copy(i.pos);
      if (i.life <= 0) {
        i.target.chasers = Math.max(0, i.target.chasers - 1);
        i.mesh.removeFromParent();
        this.fx.explosion(i.pos, 5, { air: true, hot: 0.7 });
        this.ev.burst(i.pos);
      }
    }
    this.shots = this.shots.filter((i) => i.life > 0);
  }
}

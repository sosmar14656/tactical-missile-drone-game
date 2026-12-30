import * as THREE from "three";
import { glowTexture, smokeTexture } from "./textures";

export interface ParticleInit {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  size: number;
  /** Final size multiplier over the particle life. */
  grow?: number;
  life: number;
  color: THREE.Color;
  alpha?: number;
  /** 0..1 internal fire that cools into smoke. */
  heat?: number;
  drag?: number;
  lift?: number;
  /** Stretch along velocity (sparks, tracers). */
  streak?: number;
}

const VERT = /* glsl */ `
attribute vec4 aPos;   // xyz, size
attribute vec4 aCol;   // rgb, alpha
attribute vec4 aMisc;  // rotation, heat, streak, -
attribute vec3 aVel;
varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vRot; varying float vDepth;
void main(){
  vUv = uv; vCol = aCol; vHeat = aMisc.y; vRot = aMisc.x;
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  vec2 q = position.xy * aPos.w;
  if (aMisc.z > 0.0) {
    vec3 v = mat3(viewMatrix) * aVel;
    float l = length(v.xy);
    vec2 d = l > 0.001 ? v.xy / l : vec2(0.0, 1.0);
    q = d * position.y * (aPos.w + l * aMisc.z) + vec2(-d.y, d.x) * position.x * aPos.w;
  } else {
    float c = cos(vRot), s = sin(vRot);
    q = mat2(c, s, -s, c) * q;
  }
  mv.xy += q;
  vDepth = -mv.z;
  // Fade puffs that would fill the screen: looks better and saves fill rate.
  vCol.a *= smoothstep(aPos.w * 0.25, aPos.w * 0.95 + 1.0, vDepth);
  if (aCol.a <= 0.002) mv.z = 10.0;
  gl_Position = projectionMatrix * mv;
}`;

const SMOKE_FRAG = /* glsl */ `
uniform sampler2D map; uniform vec3 uSunView, uSunCol, uAmb, uFog; uniform float uFogD;
varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vRot; varying float vDepth;
void main(){
  vec4 t = texture2D(map, vUv);
  float a = t.a * vCol.a;
  if (a < 0.006) discard;
  float e = 0.018;
  vec2 g = vec2(texture2D(map, vUv + vec2(e, 0.0)).r - texture2D(map, vUv - vec2(e, 0.0)).r,
                texture2D(map, vUv + vec2(0.0, e)).r - texture2D(map, vUv - vec2(0.0, e)).r);
  float c = cos(vRot), s = sin(vRot);
  vec3 n = normalize(vec3(mat2(c, s, -s, c) * (-g) * 3.4, 0.75));
  float l = clamp(dot(n, uSunView) * 0.6 + 0.4, 0.0, 1.0);
  vec3 col = vCol.rgb * (uAmb * (0.55 + 0.45 * t.r) + uSunCol * l * l);
  float hot = clamp(vHeat * 1.7 - (1.0 - t.r) * 1.25, 0.0, 1.0);
  vec3 fire = mix(vec3(0.75, 0.07, 0.005), vec3(3.2, 0.95, 0.12), smoothstep(0.0, 0.55, hot));
  fire = mix(fire, vec3(6.0, 4.1, 1.9), smoothstep(0.6, 1.0, hot));
  col = mix(col, fire, smoothstep(0.02, 0.35, hot));
  float f = 1.0 - exp(-uFogD * uFogD * vDepth * vDepth);
  col = mix(col, uFog, f * (1.0 - hot * 0.7));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const GLOW_FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv; varying vec4 vCol; varying float vHeat; varying float vRot; varying float vDepth;
void main(){
  float a = texture2D(map, vUv).a * vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol.rgb * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Struct-of-arrays CPU particles rendered as one instanced draw call. */
export class ParticleBatch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private count = 0;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly misc: Float32Array;
  private readonly vel: Float32Array;
  /** life, maxLife, size0, grow, alpha0, heat0, drag, lift, spin */
  private readonly sim: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private static readonly S = 9;

  constructor(readonly max: number, readonly additive: boolean) {
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute("position", quad.getAttribute("position"));
    geo.setAttribute("uv", quad.getAttribute("uv"));
    this.pos = new Float32Array(max * 4);
    this.col = new Float32Array(max * 4);
    this.misc = new Float32Array(max * 4);
    this.vel = new Float32Array(max * 3);
    this.sim = new Float32Array(max * ParticleBatch.S);
    const mk = (name: string, a: Float32Array, n: number) => {
      const at = new THREE.InstancedBufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, at);
      return at;
    };
    this.attrs = [mk("aPos", this.pos, 4), mk("aCol", this.col, 4), mk("aMisc", this.misc, 4), mk("aVel", this.vel, 3)];
    geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: {
          map: { value: additive ? glowTexture() : smokeTexture() },
          uSunView: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() },
          uFog: { value: new THREE.Color() }, uFogD: { value: 0 },
        },
        vertexShader: VERT,
        fragmentShader: additive ? GLOW_FRAG : SMOKE_FRAG,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
  }

  get load(): number {
    return this.count / this.max;
  }

  spawn(p: ParticleInit): void {
    // When full, recycle a random slot so new events always show up.
    const i = this.count < this.max ? this.count++ : (Math.random() * this.max) | 0;
    const s = i * ParticleBatch.S;
    this.pos.set([p.x, p.y, p.z, p.size], i * 4);
    this.col.set([p.color.r, p.color.g, p.color.b, 0], i * 4);
    this.misc.set([Math.random() * 6.28, p.heat ?? 0, p.streak ?? 0, 0], i * 4);
    this.vel.set([p.vx ?? 0, p.vy ?? 0, p.vz ?? 0], i * 3);
    this.sim.set([p.life, p.life, p.size, p.grow ?? 1, p.alpha ?? 1, p.heat ?? 0, p.drag ?? 0, p.lift ?? 0, (Math.random() - 0.5) * 0.7], s);
  }

  clear(): void {
    this.count = 0;
    this.mesh.geometry.instanceCount = 0;
  }

  update(dt: number, wind: THREE.Vector3): void {
    const { pos, col, misc, vel, sim } = this;
    const S = ParticleBatch.S;
    for (let i = 0; i < this.count; ) {
      const s = i * S;
      sim[s] -= dt;
      if (sim[s] <= 0) {
        const last = --this.count;
        if (i !== last) {
          pos.copyWithin(i * 4, last * 4, last * 4 + 4);
          col.copyWithin(i * 4, last * 4, last * 4 + 4);
          misc.copyWithin(i * 4, last * 4, last * 4 + 4);
          vel.copyWithin(i * 3, last * 3, last * 3 + 3);
          sim.copyWithin(s, last * S, last * S + S);
        }
        continue;
      }
      const t = 1 - sim[s] / sim[s + 1];
      const v = i * 3;
      const p = i * 4;
      const drag = Math.exp(-sim[s + 6] * dt);
      vel[v] *= drag;
      vel[v + 1] = vel[v + 1] * drag + sim[s + 7] * dt;
      vel[v + 2] *= drag;
      const w = this.additive ? 0 : Math.min(1, t * 2);
      pos[p] += (vel[v] + wind.x * w) * dt;
      pos[p + 1] += vel[v + 1] * dt;
      pos[p + 2] += (vel[v + 2] + wind.z * w) * dt;
      const grow = sim[s + 3];
      pos[p + 3] = sim[s + 2] * (1 + (grow - 1) * (1 - (1 - t) * (1 - t)));
      misc[p] += sim[s + 8] * dt;
      misc[p + 1] = sim[s + 5] * Math.max(0, 1 - t * 1.9);
      const fadeIn = this.additive ? 1 : Math.min(1, t * 14 + 0.25);
      col[p + 3] = sim[s + 4] * fadeIn * (1 - t) * (this.additive ? 1 : 1 + t * 0.6);
      i++;
    }
    this.mesh.geometry.instanceCount = this.count;
    this.attrs.forEach((a, k) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * (k === 3 ? 3 : 4));
      a.needsUpdate = true;
    });
  }

  light(camera: THREE.Camera, sunDir: THREE.Vector3, sun: THREE.Color, sunPower: number, amb: THREE.Color, fog: THREE.FogExp2): void {
    const u = this.mesh.material.uniforms;
    u.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    u.uSunCol.value.copy(sun).multiplyScalar(sunPower * 0.3);
    u.uAmb.value.copy(amb);
    u.uFog.value.copy(fog.color);
    u.uFogD.value = fog.density;
  }
}

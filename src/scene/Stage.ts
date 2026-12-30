import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import type { MapTheme } from "@/data/maps";
import type { Quality } from "@/game/types";

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 uTop, uHorizon, uGround, uSun, uSunDir;
uniform float uNight, uTime, uDisc;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float s = 0.0, a = 0.5; for(int i=0;i<5;i++){ s += a*n2(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uTop, pow(y, 0.52));
  c = mix(c, uGround, smoothstep(0.0, -0.18, d.y));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSun * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.35) * (1.0 - uNight * 0.75);
  c += uSun * smoothstep(0.9992, 0.9997, s) * mix(14.0, 2.5, uNight) * uDisc;
  if (d.y > 0.01) {
    vec2 p = d.xz / (d.y + 0.16) * 1.15 + uTime * 0.004;
    float cl = smoothstep(0.5, 0.86, fb(p)) * smoothstep(0.02, 0.22, d.y);
    float lit = smoothstep(0.35, 0.8, fb(p + uSunDir.xz * 0.12));
    vec3 cc = mix(uHorizon * 1.12 + uSun * 0.16, mix(uTop, uHorizon, 0.45) * 0.85, lit);
    c = mix(c, cc, cl * 0.72);
    vec2 g = floor(d.xz / (d.y + 0.4) * 190.0);
    c += step(0.9975, h2(g)) * h2(g + 3.0) * smoothstep(0.6, 1.0, uNight) * (1.0 - cl) * 1.3;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Renderer, sun/shadows, sky, environment lighting, bloom and adaptive DPR. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.8, 5200);
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x445544, 0.6);
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private env: THREE.WebGLRenderTarget | null = null;
  private readonly maxDpr: number;
  private dpr: number;
  private frameAvg = 16;
  private frameTick = 0;
  private frame = 0;

  constructor(canvas: HTMLCanvasElement, readonly quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.maxDpr = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.75 : 1.5);
    this.dpr = this.maxDpr;

    this.sun.castShadow = true;
    const size = quality === "high" ? 2048 : 1024;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(4200, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
          uSun: { value: new THREE.Color() }, uSunDir: { value: this.sunDir }, uNight: { value: 0 }, uTime: { value: 0 }, uDisc: { value: 1 },
        },
        vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: SKY_FRAG,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    if (quality === "high") {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.55, 1.05);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
  }

  applyTheme(t: MapTheme): void {
    this.sunDir.set(...t.sunDir).normalize();
    this.sun.color.setHex(t.sunColor);
    this.sun.intensity = t.sunIntensity;
    this.hemi.color.setHex(t.skyTop).lerp(new THREE.Color(t.skyHorizon), 0.5);
    this.hemi.groundColor.setHex(t.ground);
    this.hemi.intensity = t.hemi;
    this.renderer.toneMappingExposure = t.exposure;
    this.scene.fog = new THREE.FogExp2(t.fog, t.fogDensity);
    const u = this.sky.material.uniforms;
    u.uTop.value.setHex(t.skyTop);
    u.uHorizon.value.setHex(t.skyHorizon);
    u.uGround.value.setHex(t.ground);
    u.uSun.value.setHex(t.sunColor);
    u.uNight.value = t.night;
    if (this.bloom) this.bloom.strength = 0.36 + t.night * 0.2;

    // Bake the sky into a PMREM so every PBR material picks up its colors.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const probe = new THREE.Scene();
    const clone = this.sky.clone();
    clone.scale.setScalar(0.02);
    probe.add(clone);
    // The directional light already supplies the sun highlight.
    u.uDisc.value = 0;
    this.env?.dispose();
    this.env = pmrem.fromScene(probe, 0.02, 1, 200);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();
    u.uDisc.value = 1;
  }

  /** Fit the shadow frustum around the point of interest. */
  focusShadows(center: THREE.Vector3, viewDistance: number): void {
    const half = Math.min(300, Math.max(70, viewDistance * 0.8));
    const s = this.sun.shadow.camera;
    // Snap to texels so shadows do not crawl while panning.
    const texel = (half * 2) / this.sun.shadow.mapSize.x;
    const x = Math.round(center.x / texel) * texel;
    const z = Math.round(center.z / texel) * texel;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.copy(this.sunDir).multiplyScalar(700).add(this.sun.target.position);
    if (Math.abs(s.right - half) > half * 0.06) {
      s.left = s.bottom = -half;
      s.right = s.top = half;
      s.near = 200;
      s.far = 1300;
      s.updateProjectionMatrix();
    }
  }

  resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.dpr);
    this.composer?.setSize(w, h);
  }

  /** Lower resolution when the frame budget is missed, raise it when idle. */
  private adapt(ms: number): void {
    this.frameAvg += (Math.min(ms, 100) - this.frameAvg) * 0.05;
    if (++this.frameTick < 90) return;
    this.frameTick = 0;
    const old = this.dpr;
    if (this.frameAvg > 21) this.dpr = Math.max(0.7, this.dpr - 0.2);
    else if (this.frameAvg < 17.2) this.dpr = Math.min(this.maxDpr, this.dpr + 0.1);
    if (this.dpr === 0.7 && this.frameAvg > 30 && this.composer) this.composer = null;
    if (old !== this.dpr) {
      const el = this.renderer.domElement;
      this.resize(el.clientWidth, el.clientHeight);
    }
  }

  render(time: number, ms: number): void {
    this.adapt(ms);
    this.sky.position.copy(this.camera.position);
    this.sky.material.uniforms.uTime.value = time;
    this.frame++;
    this.renderer.shadowMap.needsUpdate = this.quality === "high" || this.frame % 2 === 0;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.env?.dispose();
    this.composer?.dispose();
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.renderer.dispose();
  }
}

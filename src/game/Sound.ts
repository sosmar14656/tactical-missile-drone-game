import * as THREE from "three";
import type { WeaponSpec } from "@/data/arsenal";
import { clamp } from "@/scene/noise";

interface Voice {
  key: object;
  gain: GainNode;
  pan: StereoPannerNode;
  setRate: (r: number) => void;
  level: number;
  stop: () => void;
}

const SPEED_OF_SOUND = 340;

/** Fully procedural soundscape: no audio files. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private brown!: AudioBuffer;
  private voices = new Map<object, Voice>();
  private readonly ear = new THREE.Vector3();
  private readonly right = new THREE.Vector3(1, 0, 0);
  private lastGun = 0;
  private lastBoom = 0;
  muted = false;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const ctx = (this.ctx = new AudioContext());
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 7;
      comp.attack.value = 0.003;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(comp).connect(ctx.destination);
      const n = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, n, ctx.sampleRate);
      this.brown = ctx.createBuffer(1, n, ctx.sampleRate);
      const a = this.noise.getChannelData(0);
      const b = this.brown.getChannelData(0);
      let last = 0;
      for (let i = 0; i < n; i++) {
        a[i] = Math.random() * 2 - 1;
        last = (last + 0.02 * a[i]) / 1.02;
        b[i] = last * 3.5;
      }
      // Wind bed.
      const w = this.loop(this.brown, "lowpass", 320);
      w.gain.gain.value = 0.05;
      w.gain.connect(this.master);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  listen(camera: THREE.Camera): void {
    this.ear.copy(camera.position);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
  }

  private loop(buf: AudioBuffer, type: BiquadFilterType, freq: number, q = 0.7) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(f).connect(gain);
    src.start(0, Math.random() * 2);
    return { src, f, gain };
  }

  private place(p: THREE.Vector3 | null): { vol: number; pan: number; delay: number } {
    if (!p) return { vol: 1, pan: 0, delay: 0 };
    const d = p.distanceTo(this.ear);
    const pan = clamp(p.clone().sub(this.ear).normalize().dot(this.right), -1, 1) * 0.75;
    // Sound lags behind the flash a little, compressed for playability.
    return { vol: 1 / (1 + (d / 130) ** 1.5), pan, delay: Math.min(0.55, d / 900) };
  }

  private out(pan: number): StereoPannerNode {
    const p = this.ctx!.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.master);
    return p;
  }

  private hit(buf: AudioBuffer, type: BiquadFilterType, f0: number, f1: number, vol: number, attack: number, decay: number, dest: AudioNode, at: number): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + attack + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    s.connect(f).connect(g).connect(dest);
    s.start(at, Math.random());
    s.stop(at + attack + decay + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, vol: number, decay: number, dest: AudioNode, at: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), at + decay);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol), at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + decay + 0.05);
  }

  explosion(p: THREE.Vector3, size: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBoom < 0.05 && size < 20) return;
    this.lastBoom = now;
    const { vol, pan, delay } = this.place(p);
    const v = vol * clamp(size / 26, 0.15, 1.5);
    const o = this.out(pan);
    const at = now + delay;
    this.hit(this.noise, "highpass", 1800, 600, v * 0.5, 0.002, 0.09, o, at);
    this.tone("sine", 120, 24, v * 1.1, 0.9 + size * 0.025, o, at);
    this.hit(this.brown, "lowpass", 900, 60, v * 1.5, 0.008, 1.3 + size * 0.045, o, at);
    // Rolling echo and falling rubble.
    this.hit(this.brown, "lowpass", 260, 45, v * 0.65, 0.35, 2.4 + size * 0.03, o, at + 0.28);
    this.hit(this.noise, "bandpass", 1500, 500, v * 0.07, 0.4, 1.6, o, at + 0.3);
  }

  launch(p: THREE.Vector3, w: WeaponSpec): void {
    if (!this.ctx) return;
    const { vol, pan, delay } = this.place(p);
    const o = this.out(pan);
    const at = this.ctx.currentTime + delay;
    const k = w.sound.pitch;
    if (w.category === "drone") {
      this.hit(this.noise, "bandpass", 700 * k, 2400, vol * 0.5, 0.02, 0.7, o, at);
      this.tone("triangle", 160 * k, 60, vol * 0.3, 0.3, o, at);
      return;
    }
    const heavy = w.sound.profile === "heavy" ? 1.35 : 1;
    this.tone("sine", 75 * k, 26, vol * heavy, 1.5, o, at);
    this.hit(this.noise, "lowpass", 3400 * k, 300, vol * 0.75 * heavy, 0.03, 1.7 * heavy, o, at);
    this.hit(this.brown, "lowpass", 420, 70, vol * 1.6 * heavy, 0.12, 3.6 * heavy, o, at);
  }

  sam(p: THREE.Vector3): void {
    if (!this.ctx) return;
    const { vol, pan, delay } = this.place(p);
    const o = this.out(pan);
    this.hit(this.noise, "bandpass", 900, 3200, vol * 0.65, 0.02, 1.1, o, this.ctx.currentTime + delay);
  }

  gun(p: THREE.Vector3): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGun < 0.075) return;
    this.lastGun = now;
    const { vol, pan, delay } = this.place(p);
    const o = this.out(pan);
    this.hit(this.noise, "bandpass", 1100, 350, vol * 0.5, 0.001, 0.08, o, now + delay);
    this.tone("square", 130, 50, vol * 0.13, 0.06, o, now + delay);
  }

  ui(kind: "tap" | "ok" | "bad" | "alert"): void {
    if (!this.ctx) return;
    const at = this.ctx.currentTime;
    const o = this.out(0);
    if (kind === "tap") this.hit(this.noise, "bandpass", 2600, 1500, 0.09, 0.001, 0.035, o, at);
    if (kind === "ok") {
      this.tone("triangle", 330, 330, 0.11, 0.1, o, at);
      this.tone("triangle", 495, 495, 0.11, 0.2, o, at + 0.08);
    }
    if (kind === "bad") this.tone("square", 150, 105, 0.07, 0.16, o, at);
    if (kind === "alert") for (let i = 0; i < 3; i++) this.tone("sawtooth", 620, 440, 0.07, 0.22, o, at + i * 0.26);
  }

  /** Continuous engine sound with manual Doppler shift. */
  engine(key: object, w: WeaponSpec, pos: THREE.Vector3, vel: THREE.Vector3, powered: boolean, timeScale: number): void {
    if (!this.ctx) return;
    let v = this.voices.get(key);
    if (!v) {
      if (this.voices.size >= 9) return;
      v = this.makeVoice(key, w);
      this.voices.set(key, v);
    }
    const now = this.ctx.currentTime;
    const { vol, pan } = this.place(pos);
    const away = pos.clone().sub(this.ear).normalize().dot(vel);
    const doppler = clamp(SPEED_OF_SOUND / (SPEED_OF_SOUND + away), 0.55, 1.9);
    v.gain.gain.setTargetAtTime(vol * v.level * (powered ? 1 : 0.35), now, 0.06);
    v.pan.pan.setTargetAtTime(pan, now, 0.05);
    v.setRate(doppler * (0.45 + 0.55 * timeScale));
  }

  private makeVoice(key: object, w: WeaponSpec): Voice {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const pan = this.out(0);
    gain.connect(pan);
    const k = w.sound.pitch;
    const stops: (() => void)[] = [];
    const rates: ((r: number) => void)[] = [];
    const osc = (type: OscillatorType, f: number, g: number, dest: AudioNode) => {
      const o = ctx.createOscillator();
      o.type = type;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(dest);
      o.start();
      stops.push(() => o.stop());
      rates.push((r) => o.frequency.setTargetAtTime(f * r, ctx.currentTime, 0.04));
    };
    const wind = (buf: AudioBuffer, type: BiquadFilterType, f: number, g: number, q = 0.7) => {
      const l = this.loop(buf, type, f, q);
      l.gain.gain.value = g;
      l.gain.connect(gain);
      stops.push(() => l.src.stop());
      rates.push((r) => {
        l.src.playbackRate.setTargetAtTime(r, ctx.currentTime, 0.05);
        l.f.frequency.setTargetAtTime(f * r, ctx.currentTime, 0.05);
      });
    };
    let level = 0.5;
    switch (w.sound.profile) {
      case "prop": {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 900 * k;
        lp.connect(gain);
        osc("sawtooth", 88 * k, 0.4, lp);
        osc("sawtooth", 89.6 * k, 0.4, lp);
        osc("square", 44 * k, 0.25, lp);
        level = 0.3;
        break;
      }
      case "jet":
      case "cruise":
        wind(this.noise, "bandpass", 1100 * k, 0.55);
        osc("sine", 1750 * k, 0.05, gain);
        osc("triangle", 880 * k, 0.04, gain);
        level = 0.55;
        break;
      default:
        wind(this.brown, "lowpass", 480 * k, 1.5);
        wind(this.noise, "bandpass", 850 * k, 0.4);
        level = w.sound.profile === "heavy" ? 0.95 : 0.75;
    }
    return { key, gain, pan, level, setRate: (r) => rates.forEach((f) => f(r)), stop: () => stops.forEach((f) => f()) };
  }

  stopEngine(key: object): void {
    const v = this.voices.get(key);
    if (!v || !this.ctx) return;
    this.voices.delete(key);
    v.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    setTimeout(() => {
      v.stop();
      v.pan.disconnect();
    }, 350);
  }

  stopAll(): void {
    for (const k of [...this.voices.keys()]) this.stopEngine(k);
  }

  dispose(): void {
    this.stopAll();
    void this.ctx?.close();
    this.ctx = null;
  }
}

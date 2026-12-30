import * as THREE from "three";
import { clamp, fbm, hash2, smoothstep, worley } from "./noise";

/** All textures are generated once and shared for the lifetime of the page. */
const cache = new Map<string, THREE.Texture>();
function once<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) cache.set(key, (t = make()));
  return t;
}

function data(size: number, fill: (x: number, y: number) => [number, number, number, number]): THREE.DataTexture {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = fill(x, y);
      const o = (y * size + x) * 4;
      for (let k = 0; k < 4; k++) px[o + k] = clamp(c[k]) * 255;
    }
  }
  const t = new THREE.DataTexture(px, size, size);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** R = billow height (for fake lighting), A = density. */
export const smokeTexture = () =>
  once("smoke", () =>
    data(128, (x, y) => {
      const u = x / 128;
      const v = y / 128;
      const billow =
        (1 - worley(u * 4, v * 4, 3, 4)) * 0.6 + (1 - worley(u * 8, v * 8, 5, 8)) * 0.28 + (1 - worley(u * 16, v * 16, 9, 16)) * 0.12;
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const dome = Math.sqrt(Math.max(0, 1 - r * r));
      const h = dome * 0.62 + billow * 0.5;
      const alpha = smoothstep(0.18, 0.75, (1 - r) * 1.15 + (billow - 0.55) * 0.75) * smoothstep(1, 0.82, r);
      return [h, h, h, alpha];
    }),
  );

export const glowTexture = () =>
  once("glow", () =>
    data(64, (x, y) => {
      const r = Math.hypot(x - 31.5, y - 31.5) / 32;
      const a = Math.pow(clamp(1 - r), 2.4);
      return [1, 1, 1, a];
    }),
  );

export const ringTexture = () =>
  once("ring", () =>
    data(128, (x, y) => {
      const r = Math.hypot(x - 63.5, y - 63.5) / 64;
      const a = smoothstep(0.62, 0.93, r) * smoothstep(1, 0.95, r);
      return [1, 1, 1, a];
    }),
  );

export const scorchTexture = () =>
  once("scorch", () =>
    data(128, (x, y) => {
      const dx = (x - 63.5) / 64;
      const dy = (y - 63.5) / 64;
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const rays = fbm(Math.cos(ang) * 5 + 9, Math.sin(ang) * 5 + 9, 4, 4) * 0.55;
      const a = smoothstep(1, 0.25, r + rays * r) * 0.92 * smoothstep(1, 0.86, r);
      const core = smoothstep(0.32, 0.1, r + rays * 0.3);
      const c = 0.05 + core * 0.05 + smoothstep(0.3, 0.42, r) * smoothstep(0.55, 0.42, r) * 0.12;
      return [c * 1.05, c * 0.95, c * 0.85, a];
    }),
  );

/** Tileable grain used as terrain detail and bump. */
export const grainTexture = () =>
  once("grain", () => {
    const t = data(256, (x, y) => {
      const u = x / 256;
      const v = y / 256;
      const a = fbm(u * 8, v * 8, 21, 5, 8) * 0.5 + 0.5;
      const b = fbm(u * 32, v * 32, 33, 3, 32) * 0.5 + 0.5;
      const p = 1 - worley(u * 24, v * 24, 12, 24);
      return [a, b, p, 1];
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  });

export interface Facade {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
}

/**
 * Facade atlas: windows fill the lower 7/8 of the texture and a plain strip on
 * top is used for roofs and floors.
 */
export function facadeTexture(style: number): Facade {
  const make = (glow: boolean) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const walls = ["#8f9698", "#cbbfa8", "#b2a08a"];
    const wall = walls[style];
    g.fillStyle = glow ? "#000" : wall;
    g.fillRect(0, 0, 256, 256);
    if (!glow) {
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},${0.03 + hash2(i, 1, style) * 0.05})`;
        g.fillRect(hash2(i, 2, 3) * 256, hash2(i, 5, 3) * 256, 1 + hash2(i, 8, 1) * 6, 1 + hash2(i, 9, 1) * 14);
      }
      g.fillStyle = "#77736b";
      g.fillRect(0, 0, 256, 32);
    }
    const cols = style === 0 ? 5 : style === 1 ? 4 : 3;
    const rows = 3;
    const cw = 256 / cols;
    const rh = 224 / rows;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const x = k * cw;
        const y = 32 + r * rh;
        const id = hash2(k + 10, r + 20, style + 40);
        const w = style === 0 ? cw - 5 : cw * 0.56;
        const h = style === 0 ? rh - 14 : rh * 0.56;
        const wx = x + (cw - w) / 2;
        const wy = y + (rh - h) / 2;
        if (glow) {
          if (id > 0.45) {
            g.fillStyle = id > 0.85 ? "#cfe4ff" : id > 0.6 ? "#ffcf8a" : "#8a5f2e";
            g.fillRect(wx + 1, wy + 1, w - 2, h - 2);
          }
          continue;
        }
        g.fillStyle = "rgba(0,0,0,.35)";
        g.fillRect(wx - 2, wy - 2, w + 4, h + 4);
        const grad = g.createLinearGradient(wx, wy, wx + w * 0.4, wy + h);
        grad.addColorStop(0, style === 0 ? "#53707f" : "#3d4d57");
        grad.addColorStop(1, style === 0 ? "#22333d" : "#1b2329");
        g.fillStyle = grad;
        g.fillRect(wx, wy, w, h);
        g.fillStyle = "rgba(255,255,255,.35)";
        g.fillRect(wx, wy + h, w, 2);
        if (style === 1) {
          g.fillStyle = "#a99c86";
          g.fillRect(x + 4, wy + h + 4, cw - 8, 7);
          g.fillStyle = "rgba(0,0,0,.35)";
          g.fillRect(x + 4, wy + h + 11, cw - 8, 4);
        }
        if (style === 2 && id < 0.4) {
          g.fillStyle = "#d8d4ca";
          g.fillRect(wx + w * 0.6, wy + h * 0.6, w * 0.4, h * 0.34);
        }
      }
      if (!glow) {
        g.fillStyle = "rgba(0,0,0,.22)";
        g.fillRect(0, 32 + r * rh, 256, 3);
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: once(`facade${style}`, () => make(false)), emissive: once(`facadeE${style}`, () => make(true)) };
}

/** Map-marker glyphs drawn above military targets. */
export function markerTexture(glyph: string): THREE.Texture {
  return once(`marker-${glyph}`, () => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    g.translate(32, 32);
    g.rotate(Math.PI / 4);
    g.fillStyle = "rgba(20,22,20,.86)";
    g.strokeStyle = "#ff6a2b";
    g.lineWidth = 4;
    g.fillRect(-19, -19, 38, 38);
    g.strokeRect(-19, -19, 38, 38);
    g.rotate(-Math.PI / 4);
    g.strokeStyle = g.fillStyle = "#f3ecdc";
    g.lineWidth = 3.5;
    g.lineCap = "round";
    g.beginPath();
    if (glyph === "radar") {
      g.arc(0, -3, 10, 0.15 * Math.PI, 0.85 * Math.PI);
      g.moveTo(0, 7);
      g.lineTo(0, 13);
      g.moveTo(0, -3);
      g.lineTo(6, -10);
    } else if (glyph === "sam") {
      g.moveTo(0, 12);
      g.lineTo(0, -12);
      g.moveTo(-6, -5);
      g.lineTo(0, -12);
      g.lineTo(6, -5);
    } else if (glyph === "aaa") {
      g.moveTo(-10, 8);
      g.lineTo(9, -9);
      g.moveTo(-10, 0);
      g.lineTo(2, -11);
    } else if (glyph === "fuel") {
      g.ellipse(0, -7, 9, 3.5, 0, 0, Math.PI * 2);
      g.moveTo(-9, -7);
      g.lineTo(-9, 8);
      g.lineTo(9, 8);
      g.lineTo(9, -7);
    } else if (glyph === "ammo") {
      g.arc(0, 0, 4, 0, Math.PI * 2);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.moveTo(Math.cos(a) * 8, Math.sin(a) * 8);
        g.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
      }
    } else if (glyph === "power") {
      g.moveTo(3, -13);
      g.lineTo(-6, 2);
      g.lineTo(5, 0);
      g.lineTo(-3, 13);
    } else {
      g.rect(-9, -7, 18, 14);
      g.moveTo(-9, 0);
      g.lineTo(9, 0);
    }
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

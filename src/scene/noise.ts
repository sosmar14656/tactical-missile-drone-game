/** Small deterministic noise toolkit shared by terrain and textures. */
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
export const rand = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Value noise in [-1, 1]. `wrap` makes it tile with that period. */
export function noise2(x: number, y: number, seed: number, wrap = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const w = (n: number) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const a = hash2(w(xi), w(yi), seed);
  const b = hash2(w(xi + 1), w(yi), seed);
  const c = hash2(w(xi), w(yi + 1), seed);
  const d = hash2(w(xi + 1), w(yi + 1), seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x: number, y: number, seed: number, oct = 4, wrap = 0): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f, y * f, seed + i * 13, wrap * f);
    a *= 0.5;
    f *= 2;
  }
  return s;
}

/** Sharp-crested noise in [0, 1] for mountains. */
export function ridged(x: number, y: number, seed: number, oct = 4): number {
  let s = 0;
  let a = 0.55;
  let f = 1;
  let prev = 1;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x * f, y * f, seed + i * 29));
    s += n * n * a * prev;
    prev = n;
    a *= 0.5;
    f *= 2.05;
  }
  return Math.min(1, s);
}

/** Tileable cellular distance (0 at feature points), used for billowy smoke. */
export function worley(x: number, y: number, seed: number, wrap: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i;
      const cy = yi + j;
      const wx = ((cx % wrap) + wrap) % wrap;
      const wy = ((cy % wrap) + wrap) % wrap;
      const dx = cx + hash2(wx, wy, seed) - x;
      const dy = cy + hash2(wx, wy, seed + 7) - y;
      best = Math.min(best, dx * dx + dy * dy);
    }
  }
  return Math.sqrt(best);
}

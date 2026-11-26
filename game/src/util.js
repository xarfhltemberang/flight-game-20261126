// util.js — small math helpers and the seeded noise the whole world is built on.
// Every number the terrain, the clouds and the scatter use comes from here,
// so the same seed always rebuilds the same valley.

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

// Deterministic PRNG (mulberry32). One seed, one world.
export function makeRng(seed) {
  let s = seed >>> 0;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash of two integer lattice coordinates -> [0, 1). Stable across runs.
function latticeHash(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// Smooth value noise in 2D, one octave. Returns roughly [0, 1].
export function valueNoise2D(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const a = latticeHash(ix, iz, seed);
  const b = latticeHash(ix + 1, iz, seed);
  const c = latticeHash(ix, iz + 1, seed);
  const d = latticeHash(ix + 1, iz + 1, seed);
  const ux = smoothstep(fx);
  const uz = smoothstep(fz);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

// Fractal noise: a few octaves of value noise, normalised to [0, 1].
export function fbm2D(x, z, seed, octaves) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

// Pick a colour between two stops by t, with a per-vertex jitter for texture.
export function shadeColor(base, top, t, jitter) {
  const r = Math.round(lerp(base[0], top[0], t) + jitter);
  const g = Math.round(lerp(base[1], top[1], t) + jitter);
  const b = Math.round(lerp(base[2], top[2], t) + jitter);
  return `rgb(${clamp(r, 0, 255)},${clamp(g, 0, 255)},${clamp(b, 0, 255)})`;
}

// Mix two rgb() strings toward a fog colour.
export function fogMix(rgb, fog, t) {
  return `rgb(${Math.round(lerp(rgb[0], fog[0], t))},${Math.round(lerp(rgb[1], fog[1], t))},${Math.round(lerp(rgb[2], fog[2], t))})`;
}

export function parseRgb(css) {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(css);
  return m ? [+m[1], +m[2], +m[3]] : [128, 128, 128];
}

// Degrees <-> radians helpers used by the compass and the instruments.
export const degToRad = (d) => (d * Math.PI) / 180;
export const radToDeg = (r) => (r * 180) / Math.PI;

// Wrap an angle to [-PI, PI].
export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Format a heading in degrees as a 3-digit compass string, e.g. "042".
export function headingText(radians) {
  let deg = Math.round(radToDeg(radians)) % 360;
  if (deg < 0) deg += 360;
  return String(deg).padStart(3, '0');
}

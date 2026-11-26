// terrain.js — the valley the game flies over, built from seeded noise.
// One height function drives both the picture and the physics, so a hill you
// see is a hill you can hit. Ridgefield Airfield sits at the origin: its
// runway runs north-south, the bay opens to the west, and the ridges climb
// to the east.

import { clamp, fbm2D, lerp, makeRng, shadeColor, smoothstep, valueNoise2D } from './util.js';

export const SEA_LEVEL = 2;
export const RUNWAY = {
  x: 0, // centreline
  zMin: -260,
  zMax: 260,
  halfWidth: 18,
  elevation: 12,
};

// Raw rolling terrain before the airfield is flattened into it.
function baseHeight(x, z) {
  // East ridge: climbs steadily past x = 250, up to ~230 m.
  const east = smoothstep((x - 200) / 700) * 190;
  // West bay: the ground falls away past x = -320, below the water.
  const west = smoothstep((-x - 280) / 260) * -95;
  // North hills: gentle rise far to the north.
  const north = smoothstep((z - 900) / 900) * 70;
  // Rolling detail, two octaves of noise over ~350 m features.
  const hills = (fbm2D(x / 340 + 7.3, z / 340 + 2.1, 11, 3) - 0.5) * 95;
  const detail = (fbm2D(x / 90 + 1.7, z / 90 + 8.4, 23, 2) - 0.5) * 22;
  return 26 + east + west + north + hills + detail;
}

function runwayBlend(x, z) {
  const dx = Math.abs(x - RUNWAY.x) - RUNWAY.halfWidth;
  const dz = Math.max(RUNWAY.zMin - z, 0, z - RUNWAY.zMax);
  const d = Math.hypot(Math.max(dx, 0), dz);
  // 1 on the strip, fading to 0 over 90 m of apron and grass.
  return 1 - smoothstep(d / 90);
}

// The approach corridors: the ground stays flat for 440 m past each runway
// end, so the final approach is over level grass, not rising hills.
function approachBlend(x, z) {
  const dx = Math.abs(x - RUNWAY.x) - 45;
  const dz = Math.max(RUNWAY.zMin - 440 - z, 0, z - (RUNWAY.zMax + 440));
  const d = Math.hypot(Math.max(dx, 0), dz);
  return 1 - smoothstep(d / 70);
}

export function makeWorld(seed = 20261126) {
  const rng = makeRng(seed);

  function heightAt(x, z) {
    const h = baseHeight(x, z);
    const blend = Math.max(runwayBlend(x, z), approachBlend(x, z));
    return lerp(h, RUNWAY.elevation, blend);
  }

  // Scatter conifers where the ground is dry, low enough, and clear of the strip.
  const trees = [];
  for (let i = 0; i < 900; i++) {
    const x = (rng() - 0.5) * 2600;
    const z = (rng() - 0.5) * 2600 + 300;
    const h = heightAt(x, z);
    if (h < 6 || h > 150) continue;
    if (Math.abs(x) < 70 && z > RUNWAY.zMin - 120 && z < RUNWAY.zMax + 120) continue;
    trees.push({ x, z, h, s: 0.75 + rng() * 0.7, tint: rng() });
  }

  // A handful of farmhouses and hangars east of the airfield.
  const houses = [];
  for (let i = 0; i < 14; i++) {
    const x = 90 + rng() * 420;
    const z = -420 + rng() * 900;
    const h = heightAt(x, z);
    if (h < 4) continue;
    houses.push({ x, z, h, w: 14 + rng() * 14, rot: rng() * Math.PI, roof: rng() });
  }

  // Drifting cloud puffs, high above the valley.
  const clouds = [];
  for (let i = 0; i < 16; i++) {
    clouds.push({
      x: (rng() - 0.5) * 2400,
      z: (rng() - 0.5) * 2400 + 400,
      y: 300 + rng() * 130,
      s: 60 + rng() * 110,
      speed: 2 + rng() * 3,
    });
  }

  return { seed, heightAt, trees, houses, clouds };
}

// ---- colouring -------------------------------------------------------------

const GRASS_LOW = [86, 138, 62];
const GRASS_HIGH = [122, 158, 74];
const MEADOW = [150, 172, 88];
const ROCK = [122, 106, 88];
const SNOW = [232, 236, 240];
const WATER_DEEP = [38, 92, 138];
const WATER_SHALLOW = [74, 138, 172];
const SAND = [198, 178, 128];

function cellColor(h, slope, x, z, fogT) {
  let rgb;
  if (h < SEA_LEVEL + 0.6) {
    // Shoreline sand, then water.
    rgb = h < 0.5 ? WATER_DEEP : WATER_SHALLOW;
    if (h > 1.2) rgb = SAND;
  } else if (h > 185) {
    rgb = SNOW;
  } else if (h > 130 || slope > 0.55) {
    rgb = ROCK;
  } else if (h > 80) {
    rgb = MEADOW;
  } else {
    rgb = GRASS_LOW;
  }
  const jitter = (valueNoise2D(x * 0.11, z * 0.11, 5) - 0.5) * 9;
  const t = clamp((h - 10) / 120, 0, 1);
  const mixed = [
    lerp(rgb[0], GRASS_HIGH[0], h < 80 ? t * 0.5 : 0) + jitter,
    lerp(rgb[1], GRASS_HIGH[1], h < 80 ? t * 0.5 : 0) + jitter,
    lerp(rgb[2], GRASS_HIGH[2], h < 80 ? t * 0.5 : 0) + jitter,
  ];
  // Distance fog toward the horizon colour.
  const fog = [168, 196, 222];
  return `rgb(${Math.round(lerp(mixed[0], fog[0], fogT))},${Math.round(lerp(mixed[1], fog[1], fogT))},${Math.round(lerp(mixed[2], fog[2], fogT))})`;
}

// ---- drawing ----------------------------------------------------------------

const CELL = 44;
const HALF_X = 13; // cells to each side of the plane
const BACK = 5; // cells behind the plane
const AHEAD = 27; // cells ahead of the plane

export function drawTerrain(ctx, world, project, plane, viewW, viewH) {
  const px = plane.x;
  const pz = plane.z;
  // Snap the grid to cell boundaries so the ground never shimmers as we fly.
  const originX = Math.floor(px / CELL) * CELL - HALF_X * CELL;
  const originZ = Math.floor(pz / CELL) * CELL - BACK * CELL;

  const cols = HALF_X * 2 + 1;
  const rows = BACK + AHEAD + 1;
  // Project the grid vertices once, then paint the cells far-to-near.
  const verts = new Float32Array(cols * rows * 3); // sx, sy, depth
  const heights = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = originX + c * CELL;
      const wz = originZ + r * CELL;
      const h = world.heightAt(wx, wz);
      const i = (r * cols + c) * 3;
      const p = project(wx, h, wz);
      verts[i] = p.x;
      verts[i + 1] = p.y;
      verts[i + 2] = p.depth;
      heights[r * cols + c] = h;
    }
  }

  // Cell list sorted by depth (far first) for the painter's algorithm.
  const cells = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const i00 = (r * cols + c) * 3;
      const depth =
        verts[i00 + 2] + verts[i00 + 3 + 2] + verts[i00 + cols * 3 + 2] + verts[i00 + cols * 3 + 3 + 2];
      cells.push({ r, c, depth });
    }
  }
  cells.sort((a, b) => b.depth - a.depth);

  for (const cell of cells) {
    const { r, c } = cell;
    const i00 = (r * cols + c) * 3;
    const i10 = (r * cols + c + 1) * 3;
    const i01 = ((r + 1) * cols + c) * 3;
    const i11 = ((r + 1) * cols + c + 1) * 3;
    // Skip cells entirely behind the camera.
    if (verts[i00 + 2] <= 0.5 && verts[i10 + 2] <= 0.5 && verts[i01 + 2] <= 0.5 && verts[i11 + 2] <= 0.5) {
      continue;
    }
    const h00 = heights[r * cols + c];
    const h10 = heights[r * cols + c + 1];
    const h01 = heights[(r + 1) * cols + c];
    const h11 = heights[(r + 1) * cols + c + 1];
    const hAvg = (h00 + h10 + h01 + h11) / 4;
    const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / CELL;
    const wx = originX + c * CELL + CELL / 2;
    const wz = originZ + r * CELL + CELL / 2;
    const fogT = clamp(cell.depth / 4 / 1400, 0, 0.85);
    ctx.fillStyle = cellColor(hAvg, slope, wx, wz, fogT);
    ctx.beginPath();
    ctx.moveTo(verts[i00], verts[i00 + 1]);
    ctx.lineTo(verts[i10], verts[i10 + 1]);
    ctx.lineTo(verts[i11], verts[i11 + 1]);
    ctx.lineTo(verts[i01], verts[i01 + 1]);
    ctx.closePath();
    ctx.fill();
  }

  drawRunway(ctx, project, plane);
  drawTrees(ctx, world, project, plane);
  drawHouses(ctx, world, project, plane);
}

function drawRunway(ctx, project, plane) {
  const segLen = 40;
  const y = RUNWAY.elevation + 0.4;
  const half = RUNWAY.halfWidth;
  for (let z = RUNWAY.zMin; z < RUNWAY.zMax; z += segLen) {
    const z2 = Math.min(z + segLen, RUNWAY.zMax);
    const a = project(-half, y, z);
    const b = project(half, y, z);
    const c = project(half, y, z2);
    const d = project(-half, y, z2);
    if (a.depth <= 0.5 && b.depth <= 0.5 && c.depth <= 0.5 && d.depth <= 0.5) continue;
    const dist = (a.depth + b.depth + c.depth + d.depth) / 4;
    const fogT = clamp(dist / 1400, 0, 0.8);
    const shade = Math.round(lerp(74, 168, fogT));
    ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 8})`;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
    // Centreline dash on this segment.
    const dash = 14;
    const mid = (z + z2) / 2;
    const p1 = project(-1.1, y + 0.05, mid - dash / 2);
    const p2 = project(1.1, y + 0.05, mid - dash / 2);
    const p3 = project(1.1, y + 0.05, mid + dash / 2);
    const p4 = project(-1.1, y + 0.05, mid + dash / 2);
    if (p1.depth > 0.5) {
      ctx.fillStyle = `rgba(240,240,230,${1 - fogT})`;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Threshold bars at both ends.
  for (const zEnd of [RUNWAY.zMin + 8, RUNWAY.zMax - 8]) {
    const dir = zEnd < 0 ? 1 : -1;
    for (let k = -2; k <= 2; k++) {
      if (k === 0) continue;
      const cx = k * 6.5;
      const p1 = project(cx - 2.2, y + 0.05, zEnd);
      const p2 = project(cx + 2.2, y + 0.05, zEnd);
      const p3 = project(cx + 2.2, y + 0.05, zEnd + dir * 12);
      const p4 = project(cx - 2.2, y + 0.05, zEnd + dir * 12);
      if (p1.depth <= 0.5) continue;
      ctx.fillStyle = 'rgba(245,245,235,0.9)';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Runway number "27" painted near the south threshold (heads-up for the pilot).
  const num = project(0, y + 0.05, RUNWAY.zMin + 34);
  if (num.depth > 0.5 && num.depth < 700) {
    const s = clamp(900 / num.depth, 1, 26);
    ctx.fillStyle = 'rgba(245,245,235,0.85)';
    ctx.font = `bold ${Math.round(s * 2.2)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('27', num.x, num.y);
  }
}

function drawTrees(ctx, world, project, plane) {
  for (const t of world.trees) {
    const dx = t.x - plane.x;
    const dz = t.z - plane.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > 650 * 650) continue;
    const base = project(t.x, t.h, t.z);
    if (base.depth <= 1 || base.depth > 650) continue;
    const top = project(t.x, t.h + 16 * t.s, t.z);
    if (top.depth <= 1) continue;
    const hPx = base.y - top.y;
    if (hPx < 2) continue;
    const w = hPx * 0.42;
    const green = shadeColor([34, 96, 44], [58, 130, 62], t.tint, 0);
    ctx.fillStyle = green;
    ctx.beginPath();
    ctx.moveTo(base.x, top.y);
    ctx.lineTo(base.x - w, base.y - hPx * 0.25);
    ctx.lineTo(base.x + w, base.y - hPx * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(base.x, top.y + hPx * 0.32);
    ctx.lineTo(base.x - w * 0.85, base.y);
    ctx.lineTo(base.x + w * 0.85, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHouses(ctx, world, project, plane) {
  for (const hs of world.houses) {
    const dx = hs.x - plane.x;
    const dz = hs.z - plane.z;
    if (dx * dx + dz * dz > 700 * 700) continue;
    const base = project(hs.x, hs.h, hs.z);
    if (base.depth <= 1 || base.depth > 700) continue;
    const top = project(hs.x, hs.h + 7, hs.z);
    if (top.depth <= 1) continue;
    const hPx = base.y - top.y;
    if (hPx < 3) continue;
    const wPx = hPx * (hs.w / 7);
    const wall = hs.roof > 0.5 ? 'rgb(214,196,164)' : 'rgb(196,178,150)';
    ctx.fillStyle = wall;
    ctx.fillRect(base.x - wPx / 2, base.y - hPx * 0.62, wPx, hPx * 0.62);
    ctx.fillStyle = hs.roof > 0.66 ? 'rgb(164,64,52)' : 'rgb(96,96,104)';
    ctx.beginPath();
    ctx.moveTo(base.x - wPx / 2, base.y - hPx * 0.62);
    ctx.lineTo(base.x, top.y);
    ctx.lineTo(base.x + wPx / 2, base.y - hPx * 0.62);
    ctx.closePath();
    ctx.fill();
  }
}

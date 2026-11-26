// render.js — the camera, the sky and everything that hangs in it.
// A chase camera trails the plane; world points are projected through it
// onto the canvas. Rings are drawn as glowing hoops standing in the sky.

import { clamp, lerp } from './util.js';

export const FOV_DEG = 68;

// Build a camera that trails the plane: behind it, a little above it,
// looking ahead along its nose. The camera eases toward its target so it
// never snaps or fights the pilot.
export function makeCamera() {
  return {
    x: 0, y: 40, z: -40,
    fx: 0, fy: 0, fz: 1, // forward
    rx: 1, ry: 0, rz: 0, // right
    ux: 0, uy: 1, uz: 0, // up
    focal: 600,
  };
}

export function updateCamera(cam, plane, dt, viewW, viewH) {
  const heading = plane.heading;
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  // Chase position: 26 m behind the plane, 8 m above it, softened by roll.
  const targetX = plane.x - fx * 26 - Math.cos(heading) * plane.roll * 4;
  const targetY = plane.y + 8 + Math.sin(plane.pitch) * 10;
  const targetZ = plane.z - fz * 26 + Math.sin(heading) * plane.roll * 4;
  const k = 1 - Math.exp(-dt * 5.5);
  cam.x = lerp(cam.x, targetX, k);
  cam.y = lerp(cam.y, targetY, k);
  cam.z = lerp(cam.z, targetZ, k);

  // Look at a point ahead of the plane, so the nose stays in the frame.
  const lookX = plane.x + fx * 34;
  const lookY = plane.y + Math.sin(plane.pitch) * 26 - 2;
  const lookZ = plane.z + fz * 34;
  let fvx = lookX - cam.x;
  let fvy = lookY - cam.y;
  let fvz = lookZ - cam.z;
  const len = Math.hypot(fvx, fvy, fvz) || 1;
  fvx /= len; fvy /= len; fvz /= len;
  cam.fx = fvx; cam.fy = fvy; cam.fz = fvz;
  // Right = forward x world-up, normalised.
  let rx = -fvz;
  let ry = 0;
  let rz = fvx;
  const rlen = Math.hypot(rx, ry, rz) || 1;
  rx /= rlen; rz /= rlen;
  cam.rx = rx; cam.ry = ry; cam.rz = rz;
  // Up = right x forward.
  cam.ux = ry * fvz - rz * fvy;
  cam.uy = rz * fvx - rx * fvz;
  cam.uz = rx * fvy - ry * fvx;
  cam.focal = (viewH / 2) / Math.tan((FOV_DEG / 2) * (Math.PI / 180));
}

// Project a world point to screen space. Returns {x, y, depth} where depth
// is the distance along the camera forward axis (<= 0 means behind us).
export function makeProjector(cam, viewW, viewH) {
  return function project(wx, wy, wz) {
    const dx = wx - cam.x;
    const dy = wy - cam.y;
    const dz = wz - cam.z;
    const depth = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    const sx = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const sy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
    if (depth <= 0.5) return { x: viewW / 2, y: viewH / 2, depth };
    const scale = cam.focal / depth;
    return { x: viewW / 2 + sx * scale, y: viewH / 2 - sy * scale, depth };
  };
}

// ---- sky -------------------------------------------------------------------

export function drawSky(ctx, cam, plane, viewW, viewH, time) {
  // A warm late-afternoon gradient: deep blue overhead, pale gold at the
  // horizon. The horizon line tilts with the plane's bank, like a real
  // attitude reference.
  const horizonY = viewH * 0.52 - Math.sin(plane.pitch) * viewH * 0.35;
  const rollTilt = -plane.roll * 0.55;
  const grad = ctx.createLinearGradient(0, 0, 0, viewH);
  grad.addColorStop(0, '#2f5d9e');
  grad.addColorStop(0.42, '#7fb0d8');
  grad.addColorStop(0.58, '#e8d9a8');
  grad.addColorStop(0.72, '#d9b078');
  grad.addColorStop(1, '#8a6a4e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, viewW, viewH);

  // Sun: low in the west, with a soft halo.
  ctx.save();
  ctx.translate(viewW * 0.78, viewH * 0.3);
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 130);
  halo.addColorStop(0, 'rgba(255,236,180,0.95)');
  halo.addColorStop(0.25, 'rgba(255,214,130,0.55)');
  halo.addColorStop(1, 'rgba(255,214,130,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // A faint tilted horizon band to ground the view when the terrain is far.
  ctx.save();
  ctx.translate(viewW / 2, horizonY);
  ctx.rotate(rollTilt);
  ctx.fillStyle = 'rgba(232,217,168,0.35)';
  ctx.fillRect(-viewW, -2, viewW * 2, 4);
  ctx.restore();
}

// ---- clouds ------------------------------------------------------------------

export function drawClouds(ctx, world, project, plane, time) {
  for (const c of world.clouds) {
    const cx = c.x + ((time * c.speed) % 2400) - 1200;
    const p = project(cx, c.y, c.z);
    if (p.depth <= 1 || p.depth > 2400) continue;
    const s = (c.s * 900) / p.depth;
    if (s < 4) continue;
    const alpha = clamp(1.15 - p.depth / 2400, 0.15, 0.85);
    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    for (const [ox, oy, r] of [[-0.5, 0.1, 0.42], [0, -0.12, 0.55], [0.5, 0.08, 0.45], [0.15, 0.16, 0.38]]) {
      ctx.beginPath();
      ctx.ellipse(p.x + ox * s, p.y + oy * s, r * s, r * s * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- rings -------------------------------------------------------------------

// A ring is a glowing hoop standing upright in the sky, facing the course.
// Drawn as a projected circle of segments so it reads in 3D from any angle.
// `dim` draws the next ring on the course faintly, so the pilot can read
// ahead without it competing with the ring they are flying for.
export function drawRing(ctx, project, ring, time, passed, dim = false) {
  const segs = 28;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ox = Math.cos(a) * ring.radius;
    const oy = Math.sin(a) * ring.radius;
    // The hoop stands in the plane perpendicular to the course direction.
    const wx = ring.x + Math.cos(ring.face) * ox;
    const wy = ring.y + oy;
    const wz = ring.z - Math.sin(ring.face) * ox;
    pts.push(project(wx, wy, wz));
  }
  const anyAhead = pts.some((p) => p.depth > 0.5);
  if (!anyAhead) return;
  const cx = project(ring.x, ring.y, ring.z);
  const dist = cx.depth;
  const pulse = 0.75 + Math.sin(time * 3 + ring.x) * 0.25;
  const alpha = dim ? 0.38 : 1;
  const color = passed
    ? `rgba(120,220,130,${0.85 * pulse * alpha})`
    : `rgba(255,166,48,${0.9 * pulse * alpha})`;
  ctx.strokeStyle = color;
  ctx.lineWidth = clamp((ring.radius * 620) / Math.max(dist, 1) * 0.09, 2, 14) * (dim ? 0.6 : 1);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  for (const p of pts) {
    if (p.depth <= 0.5) {
      started = false;
      continue;
    }
    if (!started) {
      ctx.moveTo(p.x, p.y);
      started = true;
    } else {
      ctx.lineTo(p.x, p.y);
    }
  }
  ctx.closePath();
  ctx.stroke();
  // Inner glow wash, and a chevron pointing through the hoop (the next
  // ring gets the wash only — no glyph — so it stays a quiet preview).
  if (cx.depth > 0.5 && cx.depth < 900) {
    ctx.fillStyle = passed ? `rgba(120,220,130,${0.10 * alpha})` : `rgba(255,166,48,${0.08 * alpha})`;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) if (p.depth > 0.5) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.fill();
    if (!dim) {
      const r = clamp((ring.radius * 620) / cx.depth, 6, 90);
      ctx.fillStyle = passed ? 'rgba(120,220,130,0.9)' : 'rgba(255,166,48,0.95)';
      ctx.font = `bold ${Math.round(r * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(passed ? '✓' : '◎', cx.x, cx.y);
    }
  }
}

// ---- plane shadow ------------------------------------------------------------

// A soft ellipse on the ground under the plane: the single cheapest cue for
// how high you are.
export function drawPlaneShadow(ctx, world, project, plane) {
  const groundY = world.heightAt(plane.x, plane.z);
  if (plane.y - groundY > 260) return;
  const p = project(plane.x, groundY + 0.5, plane.z);
  if (p.depth <= 1) return;
  const r = clamp((34 * 620) / p.depth, 4, 90);
  const alpha = clamp(0.4 - (plane.y - groundY) / 700, 0.06, 0.35);
  ctx.fillStyle = `rgba(20,26,20,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, r, r * 0.32, -plane.roll * 0.4, 0, Math.PI * 2);
  ctx.fill();
}

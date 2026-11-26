// hud.js — the instruments and the screens around the flight.
// Everything the pilot needs is drawn on the canvas: altitude, speed and
// heading front and centre, an attitude ball, fuel, throttle, a compass
// tape, and the mission panel. The gauges are lit warm, like a real panel
// at dusk.

import { clamp, headingText, lerp } from './util.js';
import { missionProgressText, nextTarget } from './missions.js';

const PANEL = 'rgba(12,18,26,0.72)';
const PANEL_EDGE = 'rgba(140,170,200,0.55)';
const LIT = '#ffd27a';
const LIT_DIM = '#c9a45c';
const GOOD = '#7ddc8a';
const WARN = '#ffb347';
const BAD = '#ff5a4e';
const TEXT = '#eef2f5';
const TEXT_DIM = '#aebdc9';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function label(ctx, text, x, y, size, color, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function value(ctx, text, x, y, size, color, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

// ---- instruments -------------------------------------------------------------

// A round gauge with a needle and a lit face: airspeed on the left,
// altimeter on the right.
function drawDial(ctx, cx, cy, r, title, text, needleFrac, warn) {
  ctx.save();
  ctx.translate(cx, cy);
  panel(ctx, -r - 10, -r - 24, r * 2 + 20, r * 2 + 34);
  // Lit face.
  const face = ctx.createRadialGradient(0, 0, 4, 0, 0, r);
  face.addColorStop(0, '#2a2118');
  face.addColorStop(0.8, '#171c22');
  face.addColorStop(1, '#0c1015');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = LIT_DIM;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Tick marks.
  ctx.strokeStyle = 'rgba(238,242,245,0.75)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = (-210 + i * 24) * (Math.PI / 180);
    const x1 = Math.cos(a) * (r - 6);
    const y1 = Math.sin(a) * (r - 6);
    const x2 = Math.cos(a) * (r - 13);
    const y2 = Math.sin(a) * (r - 13);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  // Needle.
  const na = (-210 + clamp(needleFrac, 0, 1) * 240) * (Math.PI / 180);
  ctx.strokeStyle = warn ? BAD : LIT;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(na) * (r - 14), Math.sin(na) * (r - 14));
  ctx.stroke();
  ctx.fillStyle = '#e8e2d2';
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fill();
  label(ctx, title, 0, -r - 8, 11, TEXT_DIM, 'center');
  value(ctx, text, 0, r * 0.52, 17, warn ? BAD : TEXT, 'center');
  ctx.restore();
}

// The attitude ball: a horizon that rolls and pitches with the plane,
// with a fixed aircraft symbol over it.
function drawAttitude(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.translate(cx, cy);
  panel(ctx, -r - 10, -r - 24, r * 2 + 20, r * 2 + 34);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.save();
  ctx.clip();
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.5, 0.5) * r * 1.6;
  // Sky half and ground half, split at the pitched horizon.
  ctx.fillStyle = '#7fb0d8';
  ctx.fillRect(-r - 2, -r - 2 - pitchPx, r * 2 + 4, r + 2 + pitchPx);
  ctx.fillStyle = '#8a6a4e';
  ctx.fillRect(-r - 2, -pitchPx, r * 2 + 4, r + 2 + pitchPx);
  ctx.strokeStyle = '#f2f2ea';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, -pitchPx);
  ctx.lineTo(r, -pitchPx);
  ctx.stroke();
  ctx.restore();
  // Fixed wings symbol.
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, 0);
  ctx.lineTo(-r * 0.18, 0);
  ctx.moveTo(r * 0.18, 0);
  ctx.lineTo(r * 0.55, 0);
  ctx.stroke();
  ctx.fillStyle = LIT;
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = LIT_DIM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  label(ctx, 'ATTITUDE', 0, -r - 8, 11, TEXT_DIM, 'center');
  ctx.restore();
}

// ---- the flight HUD ------------------------------------------------------------

export function drawHUD(ctx, game, viewW, viewH) {
  const { plane, mission, now } = game;
  const knots = Math.round(plane.speed * 1.944);
  const feet = Math.max(0, Math.round((plane.y - 12) * 3.281));
  const ground = game.world.heightAt(plane.x, plane.z);
  const agl = Math.max(0, Math.round((plane.y - ground) * 3.281));

  // Top bar: mission progress, score, target bearing.
  panel(ctx, 14, 12, viewW - 28, 46);
  label(ctx, missionProgressText(mission), 30, 32, 15, TEXT);
  value(ctx, `HDG ${headingText(plane.heading)}`, viewW / 2 - 108, 33, 17, TEXT, 'right');
  value(ctx, `SCORE ${mission.score}`, viewW / 2, 33, 17, LIT, 'center');
  const target = nextTarget(mission, plane);
  if (target && !mission.landed && !mission.crashed) {
    const rel = ((target.bearing - plane.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const arrow = rel > 0.12 ? '▶' : rel < -0.12 ? '◀' : '▲';
    const distM = Math.round(target.distance);
    label(
      ctx,
      `${target.label}  ${arrow} ${distM} m`,
      viewW - 30,
      32,
      15,
      Math.abs(rel) < 0.3 ? GOOD : TEXT,
      'right',
    );
  }

  // Left dial: airspeed. Right dial: altitude.
  const dialR = 46;
  drawDial(ctx, 78, 132, dialR, 'AIRSPEED', `${knots} KT`, knots / 190, knots < 55 && plane.airborne);
  drawDial(ctx, viewW - 78, 132, dialR, 'ALTITUDE', `${feet} FT`, clamp(feet / 6000, 0, 1), false);
  label(ctx, `AGL ${agl} FT`, viewW - 78, 208, 13, TEXT, 'center');

  // Bottom centre: attitude ball flanked by fuel and throttle.
  const ay = viewH - 86;
  drawAttitude(ctx, viewW / 2, ay, 44, plane);

  // Fuel gauge (left of the ball).
  const fx = viewW / 2 - 190;
  panel(ctx, fx, ay - 58, 120, 96);
  label(ctx, 'FUEL', fx + 12, ay - 36, 11, TEXT_DIM);
  const fuelColor = plane.fuel > 30 ? GOOD : plane.fuel > 12 ? WARN : BAD;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, fx + 12, ay - 26, 96, 14, 5);
  ctx.fill();
  ctx.fillStyle = fuelColor;
  roundRect(ctx, fx + 12, ay - 26, 96 * clamp(plane.fuel / 100, 0, 1), 14, 5);
  ctx.fill();
  value(ctx, `${Math.round(plane.fuel)}%`, fx + 12, ay + 12, 15, fuelColor);
  // Damage bar under it.
  label(ctx, 'DAMAGE', fx + 12, ay + 30, 11, TEXT_DIM);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, fx + 12, ay + 36, 96, 8, 4);
  ctx.fill();
  ctx.fillStyle = plane.damage > 60 ? BAD : plane.damage > 25 ? WARN : GOOD;
  roundRect(ctx, fx + 12, ay + 36, 96 * clamp(plane.damage / 100, 0, 1), 8, 4);
  ctx.fill();

  // Throttle (right of the ball).
  const tx = viewW / 2 + 70;
  panel(ctx, tx, ay - 58, 120, 96);
  label(ctx, 'THROTTLE', tx + 12, ay - 36, 11, TEXT_DIM);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  roundRect(ctx, tx + 12, ay - 26, 96, 14, 5);
  ctx.fill();
  ctx.fillStyle = LIT;
  roundRect(ctx, tx + 12, ay - 26, 96 * plane.throttle, 14, 5);
  ctx.fill();
  value(ctx, `${Math.round(plane.throttle * 100)}%`, tx + 12, ay + 12, 15, TEXT);
  label(ctx, 'W/S or SHIFT/CTRL', tx + 12, ay + 30, 11, TEXT_DIM);

  // Compass tape across the bottom.
  const tapeY = viewH - 18;
  ctx.fillStyle = 'rgba(12,18,26,0.6)';
  ctx.fillRect(0, tapeY - 14, viewW, 28);
  ctx.strokeStyle = 'rgba(140,170,200,0.4)';
  ctx.beginPath();
  ctx.moveTo(0, tapeY - 14);
  ctx.lineTo(viewW, tapeY - 14);
  ctx.stroke();
  const headingDeg = ((Math.round((plane.heading * 180) / Math.PI) % 360) + 360) % 360;
  for (let d = -60; d <= 60; d += 15) {
    const deg = headingDeg + d;
    const x = viewW / 2 + d * 5.2;
    const norm = ((deg % 360) + 360) % 360;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
    label(ctx, cardinal || String(norm).padStart(3, '0'), x, tapeY + 9, 11, d === 0 ? LIT : TEXT_DIM, 'center');
    ctx.strokeStyle = d === 0 ? LIT : 'rgba(238,242,245,0.5)';
    ctx.beginPath();
    ctx.moveTo(x, tapeY - 12);
    ctx.lineTo(x, tapeY - 5);
    ctx.stroke();
  }
  // Centre marker: a lit caret over the current heading.
  ctx.fillStyle = LIT;
  ctx.beginPath();
  ctx.moveTo(viewW / 2 - 6, tapeY - 14);
  ctx.lineTo(viewW / 2 + 6, tapeY - 14);
  ctx.lineTo(viewW / 2, tapeY - 5);
  ctx.closePath();
  ctx.fill();

  // Warnings, flashing.
  const warnings = [];
  if (plane.airborne && plane.speed < 30) warnings.push(['STALL — NOSE DOWN, FULL THROTTLE', BAD]);
  if (plane.fuel > 0 && plane.fuel < 15) warnings.push([`LOW FUEL — ${Math.round(plane.fuel)}%`, WARN]);
  if (mission.outOfFuel && !mission.landed) warnings.push(['FUEL EMPTY — GLIDING', BAD]);
  if (plane.airborne && plane.y - ground < 25) warnings.push(['TERRAIN — PULL UP', BAD]);
  if (warnings.length > 0 && Math.floor(now * 2.4) % 2 === 0) {
    const [text, color] = warnings[0];
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(text, viewW / 2, 96);
  }

  // Mission flash message under the top bar.
  if (mission.message && now < mission.messageUntil) {
    ctx.font = '700 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(12,18,26,0.72)';
    const w = ctx.measureText(mission.message).width + 36;
    roundRect(ctx, viewW / 2 - w / 2, 66, w, 34, 9);
    ctx.fill();
    ctx.fillStyle = LIT;
    ctx.fillText(mission.message, viewW / 2, 89);
  }

  // Controls hint, bottom-left, clear of the compass tape.
  label(ctx, '← → bank   ↑ ↓ pitch   W/S throttle   P pause   M mute', 16, viewH - 42, 12, TEXT_DIM);
}

// ---- screens -------------------------------------------------------------------

function screenCard(ctx, viewW, viewH, lines) {
  ctx.fillStyle = 'rgba(8,12,18,0.55)';
  ctx.fillRect(0, 0, viewW, viewH);
  const w = 620;
  // Room for every line (size + 12 each, 8 for a blank) plus the button.
  const h = 150 + lines.length * 30;
  const x = viewW / 2 - w / 2;
  const y = viewH / 2 - h / 2;
  panel(ctx, x, y, w, h);
  return { x, y, w, h };
}

export function drawMenu(ctx, game, viewW, viewH) {
  const lines = [
    { text: 'SKY COURIER', size: 44, color: LIT, bold: true },
    { text: 'Ridge Runner — a sunset sortie over the valley', size: 17, color: TEXT },
    { text: '', size: 12, color: TEXT },
    { text: 'Fly the mail plane out of Ridgefield Airfield:', size: 15, color: TEXT },
    { text: 'Leg 1 — thread 6 sky rings up the valley', size: 15, color: TEXT },
    { text: 'Leg 2 — five low rings over the bay (stay under 90 m for +50)', size: 15, color: TEXT },
    { text: 'Leg 3 — land her on runway 27, slow and gentle', size: 15, color: TEXT },
    { text: '', size: 12, color: TEXT },
    { text: '← → or A/D bank · ↑ ↓ pitch · W/S throttle · drag the mouse to steer', size: 14, color: TEXT_DIM },
    { text: 'Watch your fuel — a dry tank means a glide, and the ridges are not forgiving.', size: 14, color: TEXT_DIM },
  ];
  const card = screenCard(ctx, viewW, viewH, lines);
  let y = card.y + 62;
  for (const line of lines) {
    if (!line.text) {
      y += 8;
      continue;
    }
    ctx.font = `${line.bold ? 800 : 600} ${line.size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, viewW / 2, y);
    y += line.size + 12;
  }
  // START button.
  const bw = 260;
  const bh = 52;
  const bx = viewW / 2 - bw / 2;
  const by = card.y + card.h - 74;
  ctx.fillStyle = '#e07f2e';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('START THE SORTIE  ⏎', viewW / 2, by + 34);
  return { x: bx, y: by, w: bw, h: bh };
}

export function drawPaused(ctx, viewW, viewH) {
  ctx.fillStyle = 'rgba(8,12,18,0.6)';
  ctx.fillRect(0, 0, viewW, viewH);
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT;
  ctx.fillText('PAUSED', viewW / 2, viewH / 2 - 10);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillStyle = TEXT_DIM;
  ctx.fillText('Press P to keep flying', viewW / 2, viewH / 2 + 26);
}

export function drawEndScreen(ctx, game, viewW, viewH) {
  const { mission, plane } = game;
  const landed = mission.landed;
  const lines = landed
    ? [
        { text: 'SORTIE COMPLETE', size: 40, color: GOOD, bold: true },
        { text: mission.landingQuality, size: 17, color: TEXT },
        { text: '', size: 12, color: TEXT },
        { text: `Rings flown: ${mission.ringsPassed}  ·  Low-pass bonus: +${mission.lowBonus}`, size: 16, color: TEXT },
        { text: `Fuel left: ${Math.round(plane.fuel)}%  ·  Damage: ${Math.round(plane.damage)}%`, size: 16, color: TEXT },
        { text: `FINAL SCORE: ${mission.finalScore}`, size: 24, color: LIT, bold: true },
      ]
    : [
        { text: 'SORTIE OVER', size: 40, color: BAD, bold: true },
        { text: mission.crashReason || 'The sortie ended.', size: 17, color: TEXT },
        { text: '', size: 12, color: TEXT },
        { text: `Rings flown: ${mission.ringsPassed}  ·  Score: ${mission.score}`, size: 16, color: TEXT },
        { text: `Altitude: ${Math.max(0, Math.round((plane.y - 12) * 3.281))} ft  ·  Speed: ${Math.round(plane.speed * 1.944)} kt`, size: 16, color: TEXT_DIM },
      ];
  const card = screenCard(ctx, viewW, viewH, lines);
  let y = card.y + 58;
  for (const line of lines) {
    if (!line.text) {
      y += 8;
      continue;
    }
    ctx.font = `${line.bold ? 800 : 600} ${line.size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, viewW / 2, y);
    y += line.size + 12;
  }
  const bw = 260;
  const bh = 52;
  const bx = viewW / 2 - bw / 2;
  const by = card.y + card.h - 74;
  ctx.fillStyle = '#e07f2e';
  roundRect(ctx, bx, by, bw, bh, 12);
  ctx.fill();
  ctx.strokeStyle = '#ffd27a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff7e6';
  ctx.fillText('FLY AGAIN  ⏎', viewW / 2, by + 34);
  return { x: bx, y: by, w: bw, h: bh };
}

// plane.js — the courier aircraft: its flight model and its picture.
// An arcade model with real bones: throttle sets the speed the plane wants,
// bank turns it, pitch trades speed for height, and below flying speed it
// sinks. The picture is a prop courier drawn from behind, banking with the
// roll, nav lights lit.

import { clamp, lerp, wrapAngle } from './util.js';
import { RUNWAY } from './terrain.js';

export const MAX_SPEED = 92; // m/s at full throttle, ~179 kt
export const MIN_FLY_SPEED = 26; // below this the wings stop working
export const CRUISE_CLIMB = 0.42; // max pitch up, radians
export const MAX_BANK = 1.05; // ~60 degrees

export function createPlane() {
  return {
    x: 0, y: RUNWAY.elevation + 1.2, z: -200,
    heading: 0, // 0 = north, along +Z
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    fuel: 100,
    damage: 0,
    airborne: false,
    verticalSpeed: 0,
    propAngle: 0,
    gearDown: true,
    // Set the moment the plane settles onto the ground from the air, so the
    // mission can judge the touchdown (landing, touch-and-go or crash).
    touchdown: null,
  };
}

// One physics step. Returns an event string when something notable happens:
// 'takeoff' | 'stall' | null.
export function updatePlane(plane, input, dt, world) {
  // --- throttle -----------------------------------------------------------
  if (input.down('w', 'Shift')) plane.throttle = clamp(plane.throttle + dt * 0.9, 0, 1);
  if (input.down('s', 'Control')) plane.throttle = clamp(plane.throttle - dt * 0.9, 0, 1);
  if (input.hit('0')) plane.throttle = 0;
  if (input.hit('9')) plane.throttle = 1;

  // --- stick: arrows or A/D bank, Up/Down pitch, mouse drag also steers ---
  let bankTarget = 0;
  let pitchTarget = 0;
  if (input.down('ArrowLeft', 'a')) bankTarget -= 1;
  if (input.down('ArrowRight', 'd')) bankTarget += 1;
  if (input.down('ArrowUp')) pitchTarget += 1;
  if (input.down('ArrowDown')) pitchTarget -= 1;
  if (input.mouseDown) {
    bankTarget += clamp(input.dragDX / 60, -1, 1);
    pitchTarget += clamp(-input.dragDY / 60, -1, 1);
  }
  // On the ground the stick does nothing until there is airflow.
  const controlAuthority = clamp(plane.speed / 30, 0.15, 1) * (plane.airborne ? 1 : 0.35);
  const rollRate = 2.6 * controlAuthority;
  const pitchRate = 1.1 * controlAuthority;
  plane.roll = clamp(
    plane.roll + clamp(bankTarget * MAX_BANK - plane.roll, -rollRate * dt, rollRate * dt),
    -MAX_BANK, MAX_BANK,
  );
  // Pitch is sticky: the stick sets a pitch and it stays there (trimmed),
  // so a gentle descent can be held without hammering the key. Hands-off,
  // the slow auto-trim in main.js eases the nose back toward level.
  if (pitchTarget !== 0) {
    plane.pitch = clamp(
      plane.pitch + clamp(pitchTarget * CRUISE_CLIMB - plane.pitch, -pitchRate * dt, pitchRate * dt),
      -0.5, CRUISE_CLIMB,
    );
  }
  // Level the wings gently when the stick is centred.
  if (bankTarget === 0) plane.roll = lerp(plane.roll, 0, 1 - Math.exp(-dt * 0.9));

  // --- speed: the engine pulls toward throttle speed, bank and climb drag --
  const targetSpeed = plane.throttle * MAX_SPEED;
  let accel = (targetSpeed - plane.speed) * 0.32;
  accel -= Math.abs(plane.roll) * 4.5; // a hard bank bleeds speed
  accel -= Math.max(0, plane.pitch) * 22; // climbing costs speed
  if (plane.speed < MIN_FLY_SPEED && plane.airborne) accel -= 3; // mush
  plane.speed = clamp(plane.speed + accel * dt, 0, MAX_SPEED + 6);

  // --- turning: banked flight turns, faster when there is speed ----------
  const turnRate = Math.sin(plane.roll) * clamp(plane.speed / 55, 0, 1) * 0.62;
  plane.heading = wrapAngle(plane.heading + turnRate * dt);

  // --- vertical: pitch converts speed into climb or descent ---------------
  const flying = plane.speed > MIN_FLY_SPEED;
  let vs = plane.speed * Math.sin(plane.pitch);
  if (!flying) vs -= (MIN_FLY_SPEED - plane.speed) * 0.55; // sinking
  if (!plane.airborne) vs = Math.max(vs, 0);
  plane.verticalSpeed = vs;
  plane.y += vs * dt;

  // --- horizontal motion ----------------------------------------------------
  const fx = Math.sin(plane.heading);
  const fz = Math.cos(plane.heading);
  plane.x += fx * plane.speed * Math.cos(plane.pitch) * dt;
  plane.z += fz * plane.speed * Math.cos(plane.pitch) * dt;

  // --- fuel -----------------------------------------------------------------
  // Burn grows with the square of the throttle, so cruising near 60% is
  // the range sweet spot: firewalling the whole sortie wastes the tank
  // (and the landing fuel bonus with it), while throttling back on the
  // descent banks fuel. The old linear burn (0.55 + 1.05t) made full
  // throttle the most range-efficient way to fly — the opposite of the
  // decision the sortie is supposed to ask for — and a normal cruise
  // flight burned 58% of the tank on leg 1 alone.
  if (plane.throttle > 0.02) {
    plane.fuel = Math.max(0, plane.fuel - (0.30 + plane.throttle * plane.throttle * 0.75) * dt);
    if (plane.fuel <= 0 && plane.throttle > 0) plane.throttle = 0; // flame-out
  }

  // --- takeoff ---------------------------------------------------------------
  let event = null;
  if (!plane.airborne && plane.speed > 30 && plane.pitch > 0.06) {
    plane.airborne = true;
    plane.y = Math.max(plane.y, world.heightAt(plane.x, plane.z) + 1.5);
    event = 'takeoff';
  }
  if (plane.airborne && plane.speed < 8 && plane.y <= world.heightAt(plane.x, plane.z) + 1.6) {
    plane.airborne = false;
    // Record the touchdown so the mission judges it once, instead of the
    // plane silently sitting in the rough with the game still running.
    plane.touchdown = {
      vs: plane.verticalSpeed,
      speed: plane.speed,
      roll: plane.roll,
      pitch: plane.pitch,
    };
  }

  // --- ground contact while rolling -----------------------------------------
  const ground = world.heightAt(plane.x, plane.z);
  if (!plane.airborne && plane.y < ground + 1.2) {
    plane.y = ground + 1.2;
    plane.pitch = Math.max(plane.pitch, -0.05);
  }

  plane.propAngle += (2 + plane.throttle * 38) * dt;
  return event;
}

// Where the plane is over the runway strip, for landing checks.
export function overRunway(plane) {
  return (
    Math.abs(plane.x - RUNWAY.x) < RUNWAY.halfWidth - 3 &&
    plane.z > RUNWAY.zMin + 6 &&
    plane.z < RUNWAY.zMax - 6
  );
}

// ---- drawing -----------------------------------------------------------------

// The courier, seen from behind and slightly above, centred low on screen.
// It banks with the roll and dips with the pitch, so the pilot feels it.
export function drawPlane(ctx, plane, viewW, viewH, time) {
  const cx = viewW / 2;
  const cy = viewH * 0.66;
  const scale = (viewH / 720) * 1.18;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.85);
  ctx.scale(scale, scale);

  // Soft shadow under the airframe for depth.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(4, 26, 118, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wings: broad, slightly tapered, with a warm cream top and red tips.
  ctx.fillStyle = '#e8ddc2';
  ctx.beginPath();
  ctx.moveTo(-14, 6);
  ctx.lineTo(-128, 26);
  ctx.lineTo(-132, 40);
  ctx.lineTo(-12, 30);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, 6);
  ctx.lineTo(128, 26);
  ctx.lineTo(132, 40);
  ctx.lineTo(12, 30);
  ctx.closePath();
  ctx.fill();
  // Red wingtip lights, lit.
  ctx.fillStyle = '#ff3b30';
  ctx.beginPath();
  ctx.arc(-130, 33, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#37d67a';
  ctx.beginPath();
  ctx.arc(130, 33, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,59,48,0.35)';
  ctx.beginPath();
  ctx.arc(-130, 33, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(55,214,122,0.35)';
  ctx.beginPath();
  ctx.arc(130, 33, 10, 0, Math.PI * 2);
  ctx.fill();

  // Fuselage: a rounded courier body, sunset-orange with a cream stripe.
  const body = ctx.createLinearGradient(0, -46, 0, 34);
  body.addColorStop(0, '#f2a541');
  body.addColorStop(0.55, '#e07f2e');
  body.addColorStop(1, '#b45a1d');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(20, -44, 26, -18, 24, 8);
  ctx.bezierCurveTo(22, 26, 12, 34, 0, 34);
  ctx.bezierCurveTo(-12, 34, -22, 26, -24, 8);
  ctx.bezierCurveTo(-26, -18, -20, -44, 0, -48);
  ctx.closePath();
  ctx.fill();
  // Cream cheatline.
  ctx.fillStyle = '#f7ecd2';
  ctx.beginPath();
  ctx.moveTo(-23, -6);
  ctx.quadraticCurveTo(0, 2, 23, -6);
  ctx.lineTo(22, 2);
  ctx.quadraticCurveTo(0, 10, -22, 2);
  ctx.closePath();
  ctx.fill();
  // Tail fin, lit edge.
  ctx.fillStyle = '#c96a1e';
  ctx.beginPath();
  ctx.moveTo(-4, -44);
  ctx.lineTo(0, -78);
  ctx.lineTo(5, -44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f7ecd2';
  ctx.beginPath();
  ctx.moveTo(0, -78);
  ctx.lineTo(2.5, -52);
  ctx.lineTo(-2.5, -52);
  ctx.closePath();
  ctx.fill();
  // Horizontal stabiliser.
  ctx.fillStyle = '#e8ddc2';
  ctx.beginPath();
  ctx.moveTo(-8, -30);
  ctx.lineTo(-52, -16);
  ctx.lineTo(-50, -8);
  ctx.lineTo(-8, -20);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, -30);
  ctx.lineTo(52, -16);
  ctx.lineTo(50, -8);
  ctx.lineTo(8, -20);
  ctx.closePath();
  ctx.fill();

  // Tail light, blinking.
  const blink = Math.sin(time * 4) > 0;
  if (blink) {
    ctx.fillStyle = '#ff5a4e';
    ctx.beginPath();
    ctx.arc(0, -76, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,90,78,0.35)';
    ctx.beginPath();
    ctx.arc(0, -76, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Spinning prop disc at the nose (seen edge-on from behind as a shimmer).
  const prop = 0.5 + 0.5 * Math.sin(plane.propAngle);
  ctx.fillStyle = `rgba(240,240,235,${0.10 + prop * 0.12})`;
  ctx.beginPath();
  ctx.ellipse(0, -50, 30, 5 + prop * 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Landing gear, down while on the ground or on final.
  if (plane.gearDown) {
    ctx.strokeStyle = '#3a3a3a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, 28);
    ctx.lineTo(-18, 44);
    ctx.moveTo(14, 28);
    ctx.lineTo(18, 44);
    ctx.stroke();
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(-18, 46, 6, 0, Math.PI * 2);
    ctx.arc(18, 46, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// main.js — Sky Courier: Ridge Runner. The game loop and the state machine.
// Modes: menu -> flying -> paused -> ended (landed or crashed).
// The world is one valley, one runway, three legs, and a sunset.

import { Input } from './input.js';
import { Sound } from './audio.js';
import { makeWorld, drawTerrain } from './terrain.js';
import { makeCamera, updateCamera, makeProjector, drawSky, drawClouds, drawRing, drawPlaneShadow } from './render.js';
import { createPlane, updatePlane, drawPlane } from './plane.js';
import { createMissionState, currentRing, nextRing, updateMissions, flashMessage } from './missions.js';
import { drawHUD, drawMenu, drawPaused, drawEndScreen } from './hud.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const game = {
  mode: 'menu',
  time: 0,
  world: makeWorld(20261126),
  plane: createPlane(),
  mission: createMissionState(),
  camera: makeCamera(),
  input: new Input(canvas),
  sound: new Sound(),
  viewW: 1280,
  viewH: 720,
  shotMode: null,
  startButton: null,
  frames: 0,
  fps: 60,
};

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  game.viewW = w;
  game.viewH = h;
}
window.addEventListener('resize', resize);
resize();

function startSortie() {
  game.plane = createPlane();
  game.mission = createMissionState();
  game.mode = 'flying';
  game.sound.ensure();
  flashMessage(game.mission, 'LEG 1 — RING RUN: full throttle, lift off, thread the rings!', game.time, 5);
  announce('Sortie started. Leg 1: ring run.');
}

function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

function clickInside(button, point) {
  return point && point.x >= button.x && point.x <= button.x + button.w && point.y >= button.y && point.y <= button.y + button.h;
}

function step(dt) {
  const { input, plane, mission, sound } = game;
  game.time += dt;

  if (input.hit('m')) {
    const muted = sound.toggleMute();
    announce(muted ? 'Sound muted.' : 'Sound on.');
  }

  if (game.mode === 'menu') {
    if (input.hit('Enter', ' ') || clickInside(game.startButton, input.clicked)) {
      startSortie();
    }
  } else if (game.mode === 'flying') {
    if (input.hit('p', 'Escape')) {
      game.mode = 'paused';
      announce('Paused.');
    } else {
      const event = updatePlane(plane, input, dt, game.world);
      if (event === 'takeoff') {
        flashMessage(mission, 'Airborne! Gear up — follow the rings.', game.time, 3.5);
        plane.gearDown = false;
        sound.legFanfare();
      }
      const outcome = updateMissions(mission, plane, game.time, dt, game.world, sound);
      if (outcome === 'ring') sound.ringChime();
      if (outcome === 'leg') sound.legFanfare();
      if (outcome === 'landed') {
        sound.thud();
        sound.legFanfare();
        game.mode = 'ended';
        announce(`Landed. Final score ${mission.finalScore}.`);
      }
      if (outcome === 'crashed') {
        sound.crash();
        game.mode = 'ended';
        announce(`Crashed. ${mission.crashReason}`);
      }
      if (outcome === 'fuelout') {
        announce('Fuel empty. Gliding.');
      }
      sound.setEngine(plane.throttle, plane.speed / 92, plane.airborne);
      // Gentle auto-trim: the plane settles toward level flight hands-off.
      if (!input.down('ArrowUp', 'ArrowDown') && !input.mouseDown) {
        plane.pitch += (0 - plane.pitch) * 0.2 * dt;
      }
    }
  } else if (game.mode === 'paused') {
    if (input.hit('p', 'Escape', 'Enter')) {
      game.mode = 'flying';
      announce('Flying.');
    }
  } else if (game.mode === 'ended') {
    if (input.hit('Enter', ' ') || clickInside(game.startButton, input.clicked)) {
      startSortie();
    }
  }

  input.endFrame();
}

function render() {
  const { viewW, viewH, plane, world, camera } = game;
  ctx.clearRect(0, 0, viewW, viewH);
  updateCamera(camera, plane, 1 / 60, viewW, viewH);
  const project = makeProjector(camera, viewW, viewH);

  drawSky(ctx, camera, plane, viewW, viewH, game.time);
  drawClouds(ctx, world, project, plane, game.time);
  drawTerrain(ctx, world, project, plane, viewW, viewH);

  // The next ring, and the one after it, faintly — so the course reads ahead.
  const ring = currentRing(game.mission);
  if (ring && game.mode !== 'menu') {
    drawRing(ctx, project, ring, game.time, false);
    const nxt = nextRing(game.mission);
    if (nxt) drawRing(ctx, project, nxt, game.time, false, true);
  }

  drawPlaneShadow(ctx, world, project, plane);
  if (game.mode !== 'menu') {
    drawPlane(ctx, plane, viewW, viewH, game.time);
  } else {
    // On the title screen the courier sits on the strip, waiting.
    drawPlane(ctx, plane, viewW, viewH, game.time);
  }

  if (game.mode === 'menu') {
    game.startButton = drawMenu(ctx, game, viewW, viewH);
  } else if (game.mode === 'paused') {
    drawHUD(ctx, game, viewW, viewH);
    drawPaused(ctx, viewW, viewH);
  } else if (game.mode === 'ended') {
    drawHUD(ctx, game, viewW, viewH);
    game.startButton = drawEndScreen(ctx, game, viewW, viewH);
  } else {
    drawHUD(ctx, game, viewW, viewH);
  }
}

let last = performance.now();
let fpsAccum = 0;
let fpsFrames = 0;
function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  fpsAccum += dt;
  fpsFrames += 1;
  if (fpsAccum >= 1) {
    game.fps = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0;
    fpsFrames = 0;
  }
  step(dt);
  render();
  game.frames += 1;
  requestAnimationFrame(loop);
}

// ---- deterministic screenshot scenes ----------------------------------------
// ?shot=title|flight|rings|landing&seed=7 renders a fixed moment. The live
// game never reads these parameters.
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  game.shotMode = shot;
  applyShot(game, shot, Number(params.get('seed') || 7));
  // Let the camera settle on the scene before the first painted frame.
  for (let i = 0; i < 40; i++) updateCamera(game.camera, game.plane, 1 / 60, game.viewW, game.viewH);
}

// A tiny read-only handle for the playtest driver: state, never control.
window.SKYCOURIER = {
  get state() {
    return {
      mode: game.mode,
      x: game.plane.x,
      y: game.plane.y,
      z: game.plane.z,
      heading: game.plane.heading,
      speed: game.plane.speed,
      throttle: game.plane.throttle,
      fuel: game.plane.fuel,
      damage: game.plane.damage,
      airborne: game.plane.airborne,
      score: game.mission.score,
      legIndex: game.mission.legIndex,
      ringIndex: game.mission.ringIndex,
      ringsPassed: game.mission.ringsPassed,
      landed: game.mission.landed,
      crashed: game.mission.crashed,
      crashReason: game.mission.crashReason,
      fps: game.fps,
      frames: game.frames,
    };
  },
};

requestAnimationFrame(loop);

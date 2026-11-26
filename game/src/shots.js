// shots.js — deterministic scenes for the entry's screenshots.
// ?shot=title|flight|rings|landing&seed=7 renders a fixed moment of the
// game's own code, so the screenshots are real renders, not composites.
// The plain game (no query string) is untouched by all of this.

import { createPlane } from './plane.js';
import { createMissionState, LEGS } from './missions.js';

export function applyShot(game, name, seed) {
  const { plane, mission, world } = game;
  // A fresh plane and mission, then a fixed state per scene.
  Object.assign(plane, createPlane());
  Object.assign(mission, createMissionState());
  game.mode = 'flying';
  game.time = 12.4; // late-afternoon light, clouds settled
  game.camera.x = plane.x;
  game.camera.y = plane.y + 8;
  game.camera.z = plane.z - 26;

  if (name === 'title') {
    game.mode = 'menu';
    plane.x = 0;
    plane.y = 12 + 1.2;
    plane.z = -200;
    plane.speed = 0;
    plane.throttle = 0;
    return;
  }

  if (name === 'flight') {
    // Mid-valley, climbing through the ring course, the next ring dead ahead.
    plane.x = -30;
    plane.z = 280;
    plane.y = 78;
    plane.heading = 0;
    plane.pitch = 0.08;
    plane.roll = 0.12;
    plane.speed = 62;
    plane.throttle = 0.72;
    plane.fuel = 78;
    plane.airborne = true;
    plane.gearDown = false;
    mission.ringIndex = 0;
    mission.score = 0;
    mission.ringsPassed = 0;
    return;
  }

  if (name === 'rings') {
    // Lined up on a low ring over the bay on leg 2.
    plane.x = -430;
    plane.z = 980;
    plane.y = 58;
    plane.heading = -2.3;
    plane.pitch = 0.02;
    plane.roll = -0.28;
    plane.speed = 58;
    plane.throttle = 0.66;
    plane.fuel = 61;
    plane.airborne = true;
    plane.gearDown = false;
    mission.legIndex = 1;
    mission.ringIndex = 2;
    mission.score = 650;
    mission.ringsPassed = 7;
    mission.lowBonus = 50;
    return;
  }

  if (name === 'landing') {
    // Final approach: gear down, on the glidepath to runway 27.
    plane.x = 6;
    plane.z = 480;
    plane.y = 42;
    plane.heading = Math.PI; // heading south, toward the strip
    plane.pitch = -0.06;
    plane.roll = 0.02;
    plane.speed = 44;
    plane.throttle = 0.3;
    plane.fuel = 34;
    plane.airborne = true;
    plane.gearDown = true;
    mission.legIndex = 2;
    mission.ringIndex = 0;
    mission.score = 1250;
    mission.ringsPassed = 11;
    mission.lowBonus = 100;
    return;
  }
}

export const SHOT_NAMES = ['title', 'flight', 'rings', 'landing'];
export const SHOT_LEGS = LEGS;

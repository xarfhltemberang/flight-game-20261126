// missions.js — the sortie: three legs, one flight.
// Leg 1, Ring Run: thread six sky rings up the valley.
// Leg 2, Coast Courier: five low rings out over the bay, then turn for home.
// Leg 3, Home Run: bring her down on runway 27 at Ridgefield.
// Fuel and damage are the decisions: throttle hard and you arrive dry,
// clip a ridge and you limp home hurt.

import { clamp, headingText } from './util.js';
import { RUNWAY } from './terrain.js';
import { overRunway } from './plane.js';

export const LEGS = [
  {
    id: 'rings',
    name: 'LEG 1 — RING RUN',
    brief: 'Thread all 6 sky rings up the valley. Each ring pays 100 pts.',
    rings: [
      { x: -30, z: 350, y: 78, radius: 22, face: 0 },
      { x: 90, z: 650, y: 92, radius: 22, face: 0.35 },
      { x: -70, z: 950, y: 100, radius: 22, face: -0.3 },
      { x: 120, z: 1250, y: 112, radius: 22, face: 0.4 },
      { x: -30, z: 1550, y: 104, radius: 22, face: -0.25 },
      { x: 60, z: 1850, y: 118, radius: 22, face: 0.2 },
    ],
  },
  {
    id: 'coast',
    name: 'LEG 2 — COAST COURIER',
    brief: 'Low rings over the bay — stay under 90 m for the bonus, then turn east.',
    rings: [
      // Ring 1 sits out over the bay shelf, not on the coastal ridge: the
      // old spot (-260, 1500, y 55) had ground at 75 m, so the hoop was
      // buried 20 m underground and leg 2 could never be completed.
      { x: -420, z: 1350, y: 75, radius: 20, face: -2.0 },
      { x: -480, z: 1180, y: 48, radius: 20, face: -1.5 },
      { x: -560, z: 820, y: 52, radius: 20, face: -1.8 },
      { x: -430, z: 480, y: 60, radius: 20, face: -2.2 },
      { x: -180, z: 260, y: 66, radius: 20, face: -2.6 },
    ],
  },
  {
    id: 'land',
    name: 'LEG 3 — HOME RUN',
    brief: 'Land on runway 27. Touch down on the strip, slow and gentle.',
    rings: [],
  },
];

export function createMissionState() {
  return {
    legIndex: 0,
    ringIndex: 0,
    score: 0,
    ringsPassed: 0,
    lowBonus: 0,
    landed: false,
    crashed: false,
    crashReason: '',
    outOfFuel: false,
    message: '',
    messageUntil: 0,
    legCompleteAt: 0,
    finalScore: null,
    landingQuality: '',
  };
}

export function currentLeg(mission) {
  return LEGS[mission.legIndex];
}

export function currentRing(mission) {
  const leg = currentLeg(mission);
  if (!leg || leg.rings.length === 0) return null;
  return leg.rings[mission.ringIndex] || null;
}

// The ring after the active one — the first ring of the next leg when the
// current leg's last ring is active — so the course reads ahead and the
// pilot can plan the turn (notably the leg 1 → leg 2 reversal for the bay).
export function nextRing(mission) {
  const leg = currentLeg(mission);
  if (!leg || leg.rings.length === 0) return null;
  if (mission.ringIndex + 1 < leg.rings.length) return leg.rings[mission.ringIndex + 1];
  const next = LEGS[mission.legIndex + 1];
  return next && next.rings.length > 0 ? next.rings[0] : null;
}

export function flashMessage(mission, text, now, seconds = 3.2) {
  mission.message = text;
  mission.messageUntil = now + seconds;
}

// Advance the mission each frame. Returns an event for sound:
// 'ring' | 'leg' | 'landed' | 'crashed' | 'fuelout' | null.
export function updateMissions(mission, plane, now, dt, world, sound) {
  const leg = currentLeg(mission);
  if (!leg || mission.landed || mission.crashed) return null;

  // --- touchdown: the plane just settled onto the ground from the air ------
  if (plane.touchdown) {
    const td = plane.touchdown;
    plane.touchdown = null;
    const gentle = td.vs > -6;
    const slow = td.speed < 58;
    const level = Math.abs(td.roll) < 0.35 && Math.abs(td.pitch) < 0.18;
    const onStrip = overRunway(plane);
    if (leg.id === 'land') {
      if (onStrip && gentle && slow && level) return landPlane(mission, plane, now);
      return crashPlane(
        mission,
        plane,
        onStrip
          ? !gentle
            ? 'Too hard on the runway — the gear folded.'
            : !slow
              ? 'Too fast on touchdown — you ran off the end.'
              : 'Not level on touchdown.'
          : 'You came down short of the runway.',
        now,
      );
    }
    // On the ring legs a gentle runway touchdown is a touch-and-go; the rough is not.
    if (onStrip && gentle && slow && level) {
      flashMessage(mission, 'Touch-and-go on runway 27', now, 2);
      return null;
    }
    return crashPlane(mission, plane, 'You came down in the rough.', now);
  }

  // --- rings ---------------------------------------------------------------
  const ring = currentRing(mission);
  if (ring) {
    const dx = plane.x - ring.x;
    const dy = plane.y - ring.y;
    const dz = plane.z - ring.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < ring.radius) {
      const low = leg.id === 'coast' && plane.y < 90;
      const pts = 100 + (low ? 50 : 0);
      mission.score += pts;
      mission.ringsPassed += 1;
      mission.ringIndex += 1;
      if (low) mission.lowBonus += 50;
      flashMessage(
        mission,
        low ? `RING ${mission.ringsPassed} — LOW PASS +${pts}!` : `RING ${mission.ringsPassed} +${pts}`,
        now,
        2.2,
      );
      if (mission.ringIndex >= leg.rings.length) {
        return completeLeg(mission, plane, now);
      }
      return 'ring';
    }
    // A ring missed by a wide margin is not a failure — the pilot can turn
    // back. But flying 400 m past one earns a nudge on the HUD.
  }

  // --- landing leg -----------------------------------------------------------
  if (leg.id === 'land') {
    const ground = world.heightAt(plane.x, plane.z);
    const onStrip = overRunway(plane);
    if (plane.airborne && plane.y <= ground + 1.6) {
      const gentle = plane.verticalSpeed > -6;
      const slow = plane.speed < 58;
      const level = Math.abs(plane.roll) < 0.35 && Math.abs(plane.pitch) < 0.18;
      if (onStrip && gentle && slow && level) {
        return landPlane(mission, plane, now);
      }
      return crashPlane(
        mission,
        plane,
        onStrip
          ? !gentle
            ? 'Too hard on the runway — the gear folded.'
            : !slow
              ? 'Too fast on touchdown — you ran off the end.'
              : 'Not level on touchdown.'
          : 'You came down short of the runway.',
        now,
      );
    }
  }

  // --- terrain collision ------------------------------------------------------
  const ground = world.heightAt(plane.x, plane.z);
  if (plane.airborne && plane.y <= ground + 1.0) {
    // A gentle, slow, level arrival on the strip settles onto it — the
    // touchdown handler judges it (touch-and-go, or the landing itself).
    const gentle = plane.verticalSpeed > -6;
    const slow = plane.speed < 58;
    const level = Math.abs(plane.roll) < 0.35 && Math.abs(plane.pitch) < 0.18;
    if (overRunway(plane) && gentle && slow && level) {
      plane.airborne = false;
      plane.touchdown = {
        vs: plane.verticalSpeed,
        speed: plane.speed,
        roll: plane.roll,
        pitch: plane.pitch,
      };
      return null;
    }
    return crashPlane(mission, plane, 'You flew into the ground.', now);
  }
  // A ridge graze while fast: light damage, but the plane survives once.
  if (plane.airborne && plane.y <= ground + 5 && plane.damage < 100) {
    plane.damage = clamp(plane.damage + 18 * dt, 0, 100);
    if (plane.damage >= 100) {
      return crashPlane(mission, plane, 'Too much damage — the airframe gave up.', now);
    }
    if (Math.random() < dt * 2) {
      flashMessage(mission, 'TERRAIN! PULL UP!', now, 1.2);
    }
  }

  // --- fuel ---------------------------------------------------------------------
  if (plane.fuel <= 0 && !mission.outOfFuel) {
    mission.outOfFuel = true;
    flashMessage(mission, 'FUEL EMPTY — gliding. Find the runway!', now, 4);
    return 'fuelout';
  }
  // Out of fuel and sinking onto rough ground ends the sortie.
  if (mission.outOfFuel && plane.fuel <= 0 && !plane.airborne && plane.speed < 6) {
    return crashPlane(mission, plane, 'Out of fuel — you put her down in the rough.', now);
  }

  return null;
}

function completeLeg(mission, plane, now) {
  const leg = currentLeg(mission);
  const bonus = leg.id === 'rings' ? 150 : 200;
  mission.score += bonus;
  mission.legIndex += 1;
  mission.ringIndex = 0;
  mission.legCompleteAt = now;
  const next = currentLeg(mission);
  if (next) {
    // The leg 1 → 2 reversal crosses a ridge that rises above ring 6, so
    // the pilot gets the plan with the fanfare instead of discovering it
    // in the hillside.
    const hint = leg.id === 'rings' ? ' — climb over the ridge, then down to the bay' : '';
    flashMessage(mission, `${leg.name} COMPLETE +${bonus} — ${next.name}${hint}`, now, 4.5);
  }
  return 'leg';
}

function landPlane(mission, plane, now) {
  mission.landed = true;
  plane.airborne = false;
  plane.speed = Math.max(plane.speed, 12);
  const fuelBonus = Math.round(plane.fuel * 2);
  const damagePenalty = Math.round(plane.damage * 1.5);
  const total = mission.score + 500 + fuelBonus - damagePenalty;
  mission.finalScore = total;
  mission.landingQuality =
    plane.verticalSpeed > -2.5 && plane.speed < 45
      ? 'A greaser — textbook touchdown.'
      : 'Down safe. The tower applauds politely.';
  flashMessage(mission, `LANDED! +500  Fuel bonus +${fuelBonus}`, now, 6);
  return 'landed';
}

function crashPlane(mission, plane, reason, now) {
  mission.crashed = true;
  mission.crashReason = reason;
  mission.finalScore = mission.score;
  flashMessage(mission, reason, now, 8);
  return 'crashed';
}

// Where should the pilot fly next? A compass bearing and distance to the
// active ring, or to the runway threshold on the landing leg.
export function nextTarget(mission, plane) {
  const ring = currentRing(mission);
  if (ring) {
    const dx = ring.x - plane.x;
    const dz = ring.z - plane.z;
    return {
      label: `RING ${mission.ringIndex + 1}/${currentLeg(mission).rings.length}`,
      bearing: Math.atan2(dx, dz),
      distance: Math.hypot(dx, dz),
    };
  }
  const leg = currentLeg(mission);
  if (leg && leg.id === 'land') {
    const dx = RUNWAY.x - plane.x;
    const dz = (RUNWAY.zMax + RUNWAY.zMin) / 2 - plane.z;
    return {
      label: 'RUNWAY 27',
      bearing: Math.atan2(dx, dz),
      distance: Math.hypot(dx, dz),
    };
  }
  return null;
}

export function missionProgressText(mission) {
  const leg = currentLeg(mission);
  if (!leg) return '';
  if (leg.rings.length > 0) {
    return `${leg.name}  ·  Ring ${Math.min(mission.ringIndex + 1, leg.rings.length)}/${leg.rings.length}`;
  }
  return `${leg.name}  ·  Land on runway 27`;
}

export { headingText };

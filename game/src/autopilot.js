// A simple PD pilot that flies a leg through the same normalized frame a
// human produces. Tests use it to prove the model is flyable end-to-end:
// takeoff, climb, rings, a graded landing. It never touches internals —
// throttle, pitch and bank only, exactly like a player.

import { clamp } from './rng.js';

export function pilotFrame(f, leg) {
  if (f.landed || f.ditched) return { pitch: 0, bank: 0, throttleDelta: 0, throttleSet: 0 };
  // Next target: the first unscored ring, else the strip centreline.
  let tx = 0, tz = leg.distance, targetAlt = 58;
  for (const ring of leg.rings) {
    if (ring.scored === null && ring.z > f.z - 10) {
      tx = ring.x; tz = ring.z; targetAlt = ring.alt;
      break;
    }
  }
  const distLeft = leg.distance - f.z;
  const onFinal = distLeft < 620 && !leg.rings.some((r) => r.scored === null && r.z > f.z);
  if (onFinal) {
    tx = 0; tz = leg.distance;
    // Commit on short final: aim below the water so the descent is decisive.
    targetAlt = distLeft < 170 ? -8 : clamp(distLeft * 0.085, 0, 52);
  }

  let throttleSet = 0.92;
  if (onFinal) throttleSet = f.speed > 30 ? 0.35 : 0.62;
  if (f.speed < 23) throttleSet = 1;

  let pitch = 0;
  if (f.onWater) {
    pitch = f.speed >= 20.4 ? 0.85 : 0;
  } else {
    // Vertical-speed controller: pick a sink/climb rate for the altitude
    // error, then pitch to hold it — a gentle, damped final approach.
    const desiredVs = clamp((targetAlt - f.alt) * 0.22, onFinal ? -2.3 : -6, 5);
    pitch = clamp((desiredVs - f.vspeed) * 0.25, -0.85, 1);
    if (f.stall) pitch = -0.7;
  }

  // On final, aim just through the strip and correct hard: a crosswind
  // shoves the plane off the centreline the whole way down.
  const desired = Math.atan2(tx - f.x, (onFinal ? leg.distance + 80 : tz) - f.z);
  let err = desired - f.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  const bank = clamp(err * (onFinal ? 2.9 : 1.7), -1, 1);

  return { pitch, bank, throttleDelta: 0, throttleSet };
}

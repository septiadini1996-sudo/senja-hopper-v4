// The flight model: a fixed-step, fully deterministic simulation. The plane
// lives in the leg's local frame (+Z toward the destination strip, X lateral,
// alt in metres). Throttle, pitch and bank come in as one normalized frame;
// weather pushes back. Nothing here touches the DOM, so tests drive it raw.

import { TUNE } from './config.js';
import { clamp } from './rng.js';
import { weatherAt } from './world.js';

export function flightOptions(save) {
  return {
    maxSpeed: TUNE.baseMaxSpeed + save.upgrades.engine * TUNE.enginePerLevel,
    fuelCapacity: TUNE.fuelBase + save.upgrades.tank * TUNE.tankPerLevel,
    maxHull: TUNE.hullBase + save.upgrades.hull * TUNE.hullPerLevel,
  };
}

export function newFlight(leg, opts) {
  return {
    x: 0, z: 0, alt: 0,
    speed: 0, heading: 0, throttle: 0,
    vspeed: 0, climb: 0,
    onWater: true, airborne: false, landed: false, ditched: false,
    stall: false, time: 0,
    fuel: opts.fuelCapacity, hull: opts.maxHull,
    ringScore: 0, ringsHit: 0, nearMisses: 0,
    bankVis: 0, pitchVis: 0,
    events: [],
  };
}

/**
 * Advance the flight one step. `frame` is the normalized input
 * { pitch, bank, throttleDelta, throttleSet }. Mutates and returns `f`,
 * pushing event strings ('ring-centre', 'ring-thread', 'near-miss',
 * 'takeoff', 'stall-start', 'hull-hit', 'squawk', 'low-fuel') for audio.
 */
export function stepFlight(f, leg, opts, frame, dt) {
  if (f.landed || f.ditched) return f;
  f.time += dt;
  const prev = { x: f.x, z: f.z, alt: f.alt, speed: f.speed };

  // Throttle: an absolute set (joystick slider) wins over a delta (keys).
  if (frame.throttleSet !== null && frame.throttleSet !== undefined) {
    f.throttle = clamp(frame.throttleSet, 0, 1);
  } else {
    f.throttle = clamp(f.throttle + (frame.throttleDelta || 0) * dt * 0.55, 0, 1);
  }

  // Speed chases the throttle with spool lag; pitch trades speed for height.
  const targetSpeed = 4 + f.throttle * (opts.maxSpeed - 4);
  const spool = f.onWater ? 0.55 : 0.38;
  f.speed += (targetSpeed - f.speed) * Math.min(1, spool * dt);
  f.speed -= (frame.pitch || 0) * 2.4 * dt * (f.airborne ? 1 : 0);
  f.speed = clamp(f.speed, 0, opts.maxSpeed + 6);

  const lift = clamp(f.speed / TUNE.stallSpeed, 0, 1.25);
  const wx = weatherAt(leg, f.x, f.z, f.alt, f.time);

  // Bank turns the nose; pitch climbs or descends, scaled by lift.
  f.heading += (frame.bank || 0) * TUNE.turnRate * lift * dt;
  f.bankVis += ((frame.bank || 0) - f.bankVis) * Math.min(1, dt * 7);
  f.pitchVis += ((frame.pitch || 0) - f.pitchVis) * Math.min(1, dt * 6);

  const wasStall = f.stall;
  f.stall = f.airborne && f.speed < TUNE.stallSpeed;
  if (f.stall && !wasStall) f.events.push('stall-start');

  let climbTarget = (frame.pitch || 0) * TUNE.climbRate * lift;
  if (f.stall) climbTarget = -TUNE.sinkRate - 2.5;
  if (wx.stormDepth > 0) {
    climbTarget += Math.sin(f.time * 7.3) * 4.5 * wx.stormDepth;
    f.heading += Math.sin(f.time * 5.1) * 0.14 * wx.stormDepth * dt;
    if (f.hull > 0) {
      f.hull = Math.max(0, f.hull - TUNE.stormDamage * wx.stormDepth * dt);
      const beat = Math.floor(f.time * 2.4);
      if (beat !== Math.floor((f.time - dt) * 2.4) && wx.stormDepth > 0.3) f.events.push('hull-hit');
    }
  }
  // Pitch inertia: the climb rate eases toward its target instead of
  // snapping — the plane feels weighty, and no controller (human or bot)
  // can excite a step-to-step oscillation.
  f.climb += (climbTarget - f.climb) * Math.min(1, dt * 3.2);
  const climb = f.climb;

  // Takeoff: enough speed on the water plus a pull, and she lifts.
  if (f.onWater) {
    f.alt = 0; f.vspeed = 0;
    if (f.speed >= TUNE.rotateSpeed && (frame.pitch || 0) > 0.25) {
      f.onWater = false; f.airborne = true;
      f.alt = 0.6; f.events.push('takeoff');
    }
  } else {
    f.vspeed = climb;
    f.alt += climb * dt;
  }

  // Forward motion along the heading, plus crosswind drift and gusts.
  const vx = Math.sin(f.heading) * f.speed + wx.cross + wx.gust * 0.4;
  const vz = Math.cos(f.heading) * f.speed;
  f.x += vx * dt;
  f.z += vz * dt;

  // Fuel burns with throttle; an empty tank means a glide and a ditching.
  const wasLow = f.fuel < opts.fuelCapacity * 0.2;
  f.fuel = Math.max(0, f.fuel - TUNE.fuelBurn * (0.35 + f.throttle) * dt * (f.airborne ? 1 : 0.4));
  if (!wasLow && f.fuel < opts.fuelCapacity * 0.2 && f.fuel > 0) f.events.push('low-fuel');

  // Rings: crossing the ring's Z plane inside its circle scores.
  for (const ring of leg.rings) {
    if (ring.scored !== null) continue;
    if (prev.z < ring.z && f.z >= ring.z && f.airborne) {
      const t = (ring.z - prev.z) / Math.max(0.001, f.z - prev.z);
      const cx = prev.x + (f.x - prev.x) * t;
      const ca = prev.alt + (f.alt - prev.alt) * t;
      const d = Math.hypot(cx - ring.x, ca - ring.alt);
      if (d < ring.r * 0.34) { ring.scored = 'centre'; f.ringScore += TUNE.ringCentre; f.ringsHit++; f.events.push('ring-centre'); }
      else if (d < ring.r) { ring.scored = 'thread'; f.ringScore += TUNE.ringThread; f.ringsHit++; f.events.push('ring-thread'); }
      else if (d < ring.r * 1.8) { ring.scored = 'near'; f.ringScore += TUNE.ringNear; f.nearMisses++; f.events.push('near-miss'); }
      else ring.scored = 'missed';
    }
  }

  // Bird flocks: a close pass startles them (and the pilot).
  for (const flock of leg.flocks) {
    if (flock.squawked) continue;
    if (Math.abs(f.z - flock.z) < 26 && Math.abs(f.x - flock.x) < 42 && Math.abs(f.alt - flock.alt) < 16 && f.airborne) {
      flock.squawked = true; f.events.push('squawk');
    }
  }

  // Touchdown or ditching. Contact is alt <= 0.35 while descending: a
  // flare settles the last fraction of a metre instead of hovering
  // asymptotically above the water forever.
  if (f.airborne && f.alt <= 0.35 && f.vspeed <= 0.1) {
    f.alt = 0;
    const distLeft = leg.distance - f.z;
    const onStrip = Math.abs(f.x) <= 16 && distLeft > -140 && distLeft < 190;
    if (onStrip) {
      f.landed = true; f.airborne = false;
      f.events.push('touchdown');
    } else {
      f.ditched = true; f.airborne = false;
      f.events.push('ditched');
    }
  }
  if (f.fuel <= 0 && f.airborne && f.alt <= 12 && f.speed < TUNE.stallSpeed) {
    f.ditched = true; f.airborne = false; f.events.push('ditched');
  }
  return f;
}

/** Grade a landing from the state captured at the touchdown step. */
export function gradeLanding(f, leg) {
  const sink = Math.abs(f.vspeed);
  const centre = Math.abs(f.x);
  const soft = sink <= 2.6 ? 4 : sink <= 4.2 ? 3 : sink <= 6.2 ? 2 : sink <= 8.5 ? 1 : 0;
  const line = centre <= 3.5 ? 4 : centre <= 7 ? 3 : centre <= 11 ? 2 : centre <= 16 ? 1 : 0;
  const appr = f.speed >= 21 && f.speed <= 31 ? 4 : f.speed <= 36 ? 3 : f.speed <= 42 ? 2 : 1;
  const total = soft + line + appr;
  const grade = total >= 11 ? 'S' : total >= 9 ? 'A' : total >= 7 ? 'B' : total >= 5 ? 'C' : 'D';
  return {
    grade, sink, centre, approach: f.speed,
    soft, line, appr,
    mult: { S: 1.5, A: 1.25, B: 1.0, C: 0.8, D: 0.6 }[grade],
  };
}

/** Settle a finished flight into pay, stamp and stat changes. */
export function settleFlight(save, leg, f, grading) {
  const ticket = leg.ticket;
  if (f.ditched || !grading) {
    return { pay: 0, stamp: null, late: false, repair: 0, grade: null };
  }
  const lateBy = Math.max(0, f.time - ticket.deadline);
  const decay = lateBy > 0 ? Math.max(0.5, 1 - lateBy * 0.002) : 1;
  const opts = flightOptions(save);
  const damage = 1 - f.hull / opts.maxHull;
  const repair = Math.round(damage * 60);
  const pay = Math.max(10, Math.round((ticket.pay * grading.mult + f.ringScore) * decay) - repair);
  const isNewStamp = !save.stamps.includes(ticket.to);
  return { pay, stamp: isNewStamp ? ticket.to : null, late: lateBy > 0, repair, grade: grading.grade };
}

export function applySettlement(save, leg, f, result) {
  save.cash += result.pay;
  save.stats.flights += 1;
  save.stats.distanceKm += leg.distance / 1000;
  save.stats.rings += f.ringsHit;
  if (f.ditched) save.stats.ditched += 1;
  if (result.grade) {
    save.stats.delivered += 1;
    save.stats.earned += result.pay;
    const order = ['D', 'C', 'B', 'A', 'S'];
    if (save.stats.bestGrade === '-' || order.indexOf(result.grade) > order.indexOf(save.stats.bestGrade)) {
      save.stats.bestGrade = result.grade;
    }
  }
  if (result.stamp) save.stamps.push(result.stamp);
  save.day += 1;
  return save;
}

export const CHALLENGES = [
  { id: 'first-stamp', name: 'FIRST STAMP', desc: 'Collect your first island stamp.', test: (s) => s.stamps.length >= 1 },
  { id: 'ring-master', name: 'RING MASTER', desc: 'Thread 12 rings across your career.', test: (s) => s.stats.rings >= 12 },
  { id: 'soft-touch', name: 'SILK LANDING', desc: 'Earn an S-grade delivery.', test: (s) => s.stats.bestGrade === 'S' },
  { id: 'half-chain', name: 'HALFWAY EAST', desc: 'Hold stamps from four islands.', test: (s) => s.stamps.length >= 4 },
  { id: 'earner', name: 'POS UDARA PRO', desc: 'Earn Rp 2,500 across your career.', test: (s) => s.stats.earned >= 2500 },
  { id: 'full-chain', name: 'THE WHOLE CHAIN', desc: 'Stamp every island to Papua.', test: (s) => s.stamps.length >= 7 },
];

export function checkChallenges(save) {
  const newly = [];
  for (const ch of CHALLENGES) {
    if (!save.challengesDone.includes(ch.id) && ch.test(save)) {
      save.challengesDone.push(ch.id);
      newly.push(ch);
    }
  }
  return newly;
}

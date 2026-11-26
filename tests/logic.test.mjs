// Logic suite (node): flight model, scheme mappings, settlement, saves,
// audio safety and the audio wiring check. Run: node tests/logic.test.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, 'game/src', p), 'utf8');

const { defaultSave, loadSave, persistSave, memoryStorage } = await import('../game/src/save.js');
const { buildLeg, morningBoard, unlockedIslands } = await import('../game/src/world.js');
const { newFlight, stepFlight, gradeLanding, settleFlight, applySettlement, flightOptions, checkChallenges } = await import('../game/src/physics.js');
const { mapKeyboard, mapTouch, mapJoystick, mapGyro } = await import('../game/src/controls.js');
const { pilotFrame } = await import('../game/src/autopilot.js');
const { createAudio } = await import('../game/src/audio.js');
const { hudKnots, hudFeet } = await import('../game/src/render.js');
const { auditStrings } = await import('../game/src/i18n.js');

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  ok ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
}
const DT = 1 / 60;

function flyAutopilot(save, ticket, season = 1, maxSeconds = 400) {
  const leg = buildLeg(save, ticket, season);
  const opts = flightOptions(save);
  const f = newFlight(leg, opts);
  let steps = 0;
  while (!f.landed && !f.ditched && steps < maxSeconds * 60) {
    stepFlight(f, leg, opts, pilotFrame(f, leg), DT);
    steps++;
  }
  return { f, leg };
}

/* ------------------------- flight model ------------------------- */
{
  const save = defaultSave(false);
  const board = morningBoard(save);
  const ticket = board.reduce((a, b) => (a.distance < b.distance ? a : b));
  const { f, leg } = flyAutopilot(save, ticket);
  check('autopilot day-1 flight lands (not ditched)', f.landed && !f.ditched, `z=${f.z.toFixed(0)}/${leg.distance} alt=${f.alt}`);
  const g = gradeLanding(f, leg);
  check('autopilot day-1 grade is S or A', g.grade === 'S' || g.grade === 'A', `grade ${g.grade} sink ${g.sink.toFixed(1)} centre ${g.centre.toFixed(1)}`);
  const result = settleFlight(save, leg, f, g);
  check('settlement pays and stamps', result.pay > 0 && result.stamp === ticket.to, JSON.stringify(result));
  applySettlement(save, leg, f, result);
  check('applySettlement advances day + stats', save.day === 2 && save.stats.delivered === 1 && save.stamps.includes(ticket.to), '');
  check('stamp unlocks next island', unlockedIslands(save).length === 2, '');
}
{
  // Storm leg: forced stormy ticket still grades a landing under autopilot.
  const save = defaultSave(false);
  save.season = 3;
  const ticket = { id: 'storm', from: 'bali', to: 'lombok', distance: 4900, cargo: 'X', cargoId: 'X', customer: 'Y', note: '', noteId: '', pay: 300, deadline: 400, seed: 777, stormy: true };
  const { f } = flyAutopilot(save, ticket, 3);
  check('storm leg ends in a landing or a ditching (never hangs)', f.landed || f.ditched, `landed=${f.landed} ditched=${f.ditched} hull=${f.hull.toFixed(0)}`);
  if (f.landed) {
    const g = gradeLanding(f, buildLeg(save, ticket, 3));
    check('storm leg landing is graded', ['S', 'A', 'B', 'C', 'D'].includes(g.grade), g.grade);
  }
}
{
  // Stall: climb hard at low speed once airborne -> stall event + sink.
  const save = defaultSave(false);
  const ticket = { id: 'stall', from: 'bali', to: 'penida', distance: 3750, cargo: 'X', cargoId: 'X', customer: 'Y', note: '', noteId: '', pay: 200, deadline: 300, seed: 5, stormy: false };
  const leg = buildLeg(save, ticket, 1);
  const opts = flightOptions(save);
  const f = newFlight(leg, opts);
  f.airborne = true; f.onWater = false; f.alt = 60; f.speed = 26; f.throttle = 0;
  let sawStall = false;
  for (let i = 0; i < 60 * 12; i++) {
    stepFlight(f, leg, opts, { pitch: 1, bank: 0, throttleDelta: 0, throttleSet: 0 }, DT);
    if (f.events.includes('stall-start')) sawStall = true;
    f.events.length = 0;
    if (f.ditched) break;
  }
  check('power-off climb stalls', sawStall, '');
  check('stalled plane comes down (ditched)', f.ditched === true, `alt=${f.alt} speed=${f.speed.toFixed(1)}`);
}
{
  // Ditching away from the strip.
  const save = defaultSave(false);
  const ticket = { id: 'ditch', from: 'bali', to: 'penida', distance: 3750, cargo: 'X', cargoId: 'X', customer: 'Y', note: '', noteId: '', pay: 200, deadline: 300, seed: 9, stormy: false };
  const leg = buildLeg(save, ticket, 1);
  const opts = flightOptions(save);
  const f = newFlight(leg, opts);
  f.airborne = true; f.onWater = false; f.alt = 4; f.speed = 24; f.x = 300; f.z = leg.distance - 40;
  for (let i = 0; i < 90 && !f.ditched; i++) {
    stepFlight(f, leg, opts, { pitch: -0.6, bank: 0, throttleDelta: 0, throttleSet: 0.3 }, DT);
  }
  check('landing off-strip ditches', f.ditched === true, `alt=${f.alt}`);
  const result = settleFlight(save, leg, f, null);
  check('ditching pays nothing, no stamp', result.pay === 0 && result.stamp === null, '');
}
{
  // Determinism: same seed, same inputs -> identical end state.
  const run = () => {
    const save = defaultSave(false);
    const ticket = { id: 'det', from: 'bali', to: 'penida', distance: 3750, cargo: 'X', cargoId: 'X', customer: 'Y', note: '', noteId: '', pay: 200, deadline: 300, seed: 314, stormy: true };
    const { f } = flyAutopilot(save, ticket);
    return JSON.stringify({ x: f.x, z: f.z, alt: f.alt, hull: f.hull, fuel: f.fuel, score: f.ringScore, landed: f.landed });
  };
  check('determinism: identical seeded runs', run() === run(), '');
}
{
  // Upgrades change the machine.
  const base = flightOptions(defaultSave(false));
  const up = defaultSave(false);
  up.upgrades = { engine: 3, tank: 3, hull: 3 };
  const o = flightOptions(up);
  check('upgrades raise speed/fuel/hull', o.maxSpeed > base.maxSpeed && o.fuelCapacity > base.fuelCapacity && o.maxHull > base.maxHull, '');
  const save = defaultSave(false);
  save.stats.rings = 12;
  const newly = checkChallenges(save);
  check('challenges complete from stats', newly.some((c) => c.id === 'ring-master'), newly.map((c) => c.id).join(','));
}

/* ------------------------- scheme mappings ------------------------- */
{
  const kb = mapKeyboard(new Set(['ArrowUp', 'ArrowRight', 'KeyE']));
  const tc = mapTouch({ pitchUp: true, bankRight: true, thrUp: true });
  check('keyboard == touch frame for equivalent input',
    kb.pitch === tc.pitch && kb.bank === tc.bank && kb.throttleDelta === tc.throttleDelta,
    JSON.stringify({ kb, tc }));
  const joy = mapJoystick(88, -88);
  check('joystick full deflection = full pitch/bank', joy.pitch === 1 && joy.bank === 1, JSON.stringify(joy));
  const gyro = mapGyro(40, 0, { beta: 40, gamma: 0 }, 1, false);
  check('gyro neutral reads zero', gyro.pitch === 0 && gyro.bank === 0, JSON.stringify(gyro));
  const gyroTilt = mapGyro(40, 26, { beta: 40, gamma: 0 }, 1, false);
  check('gyro 26 deg = full bank', gyroTilt.bank === 1, JSON.stringify(gyroTilt));
}

/* ------------------------------ saves ------------------------------ */
{
  const store = memoryStorage();
  const a = defaultSave(true);
  check('touch device defaults to TOUCH scheme', a.scheme === 'touch', a.scheme);
  const b = defaultSave(false);
  check('desktop defaults to KEYBOARD scheme', b.scheme === 'keyboard', b.scheme);
  a.lang = 'id';
  a.scheme = 'gyro';
  persistSave(store, a);
  const back = loadSave(store, false);
  check('save round-trip keeps scheme + lang', back.scheme === 'gyro' && back.lang === 'id', `${back.scheme}/${back.lang}`);
  store.setItem('senja-hopper-save-v4', '{corrupt');
  const recovered = loadSave(store, false);
  check('corrupt save falls back to fresh', recovered.day === 1 && recovered.scheme === 'keyboard', '');
}

/* --------------------------- HUD formatting --------------------------- */
{
  check('gate6 hudKnots(24.7) === 48', hudKnots(24.7) === 48, hudKnots(24.7));
  let allSane = true;
  for (let s = 0; s <= 46; s += 0.5) {
    const kt = hudKnots(s);
    if (!Number.isInteger(kt) || kt < 0 || kt > 99) allSane = false;
  }
  check('gate6 hudKnots sane across the envelope', allSane, '');
  check('hudFeet(58 m) === 190', hudFeet(58) === 190, hudFeet(58));
}

/* ------------------------------- i18n ------------------------------- */
{
  const problems = auditStrings();
  check('i18n table complete in EN and ID', problems.length === 0, problems.join(','));
}

/* ------------------------------- audio ------------------------------- */
{
  const audio = createAudio();
  let ok = true;
  try {
    audio.unlock();
    audio.setSettings({ sound: false, musicVol: 0.5, sfxVol: 0.5 });
    audio.engineStart(); audio.engineUpdate(1, 1); audio.engineStop();
    audio.musicStart('menu'); audio.setMusicMode('flight'); audio.musicStop();
    for (const fn of ['click', 'swish', 'ringThread', 'ringCentre', 'nearMiss', 'touchdown', 'delivered',
      'stampJingle', 'upgrade', 'hullClang', 'lowFuel', 'stallWarn', 'ditched', 'challengeFanfare', 'squawk']) {
      if (typeof audio.sfx[fn] !== 'function') throw new Error(`missing sfx ${fn}`);
      audio.sfx[fn]();
    }
    audio.sfx.gradeStinger('S'); audio.sfx.gradeStinger('A'); audio.sfx.gradeStinger('D');
    audio.sfx.stormRumble(0.9);
  } catch (err) {
    ok = false;
    console.log('  audio error:', err.message);
  }
  check('audio no-ops safely with no AudioContext', ok && audio.hasContext() === false, '');
}
{
  // Static wiring: every named effect is actually called from an event site.
  const main = src('main.js');
  const sites = {
    click: 'sfx.click()', swish: 'sfx.swish()', ringThread: 'sfx.ringThread()', ringCentre: 'sfx.ringCentre()',
    nearMiss: 'sfx.nearMiss()', touchdown: 'sfx.touchdown()', delivered: 'sfx.delivered()',
    stampJingle: 'sfx.stampJingle()', upgrade: 'sfx.upgrade()', hullClang: 'sfx.hullClang()',
    lowFuel: 'sfx.lowFuel()', stallWarn: 'sfx.stallWarn()', ditched: 'sfx.ditched()',
    gradeStinger: 'sfx.gradeStinger(', challengeFanfare: 'sfx.challengeFanfare()', squawk: 'sfx.squawk()',
    stormRumble: 'sfx.stormRumble(', engineStart: 'engineStart()', engineUpdate: 'engineUpdate(',
    engineStop: 'engineStop()', musicStart: 'musicStart(',
  };
  const missing = Object.entries(sites).filter(([, needle]) => !main.includes(needle)).map(([k]) => k);
  check('audio wiring: every effect has a call site in main.js', missing.length === 0, missing.join(','));
}

console.log(`\nlogic suite: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

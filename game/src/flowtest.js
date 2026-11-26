// REAL EVENT-FLOW TESTS — run only under ?autotest=1 in a real browser.
// Every test drives the actual page with real PointerEvents through the
// canvas handlers: no simulated shortcuts. This suite exists because the
// owner's iPad playtest (and a desktop QA pass) found bugs that pure logic
// tests could not: dead touch steering, a swallowed first click, a stale
// pause menu, a scheme tap lost at speed, a silent gyro. Each is a named
// gate here. Results land in a <pre id="flowresults"> + document.title.

import { hudKnots, hudFeet } from './render.js';
import { auditStrings, t } from './i18n.js';
import { STICK, THROTTLE_SLIDER } from './controls.js';
import { pilotFrame } from './autopilot.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runFlowTests(env) {
  const { canvas, controls } = env;
  const S = () => window.__senja;
  const results = [];
  const statusEl = document.getElementById('status');
  function check(name, cond, detail = '') {
    results.push({ name, pass: !!cond, detail: String(detail) });
    if (statusEl) statusEl.textContent = `${name}: ${cond ? 'PASS' : 'FAIL'} ${detail}`;
  }
  async function waitFor(fn, timeout, label) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (fn()) return true;
      await sleep(90);
    }
    throw new Error(`timeout waiting for ${label}`);
  }
  function clientFor(vx, vy) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.left + (vx / 1280) * rect.width,
      y: rect.top + (vy / 720) * rect.height,
    };
  }
  function fire(type, vx, vy, pointerId = 1, pointerType = 'mouse') {
    const c = clientFor(vx, vy);
    canvas.dispatchEvent(new PointerEvent(type, {
      clientX: c.x, clientY: c.y, pointerId, pointerType, bubbles: true, cancelable: true,
    }));
  }
  const tap = (vx, vy, pointerType = 'mouse') => { fire('pointerdown', vx, vy, 1, pointerType); fire('pointerup', vx, vy, 1, pointerType); };
  const down = (vx, vy, id, type = 'touch') => fire('pointerdown', vx, vy, id, type);
  const move = (vx, vy, id, type = 'touch') => fire('pointermove', vx, vy, id, type);
  const up = (id, type = 'touch', cancel = false) => fire(cancel ? 'pointercancel' : 'pointerup', 0, 0, id, type);

  const ZONE = {
    thrUp: [1190, 390], thrDown: [1190, 612], pitchUp: [206, 390],
    pitchDown: [206, 612], bankLeft: [90, 506], bankRight: [322, 506],
  };

  try {
    /* ---------- formatting gate (QA #6): airspeed can never glitch ------ */
    check('gate6 hudKnots(24.7)=48', hudKnots(24.7) === 48, hudKnots(24.7));
    check('gate6 hudKnots max speed < 100', hudKnots(46) < 100 && hudKnots(46) === 89, hudKnots(46));
    check('gate6 hudFeet integer', hudFeet(10) === 33, hudFeet(10));

    /* ---------- language gate: table complete, switch + round-trip ------ */
    const audit = auditStrings();
    check('lang string table complete both languages', audit.length === 0, audit.join(','));
    check('lang EN title string', t('newGame') === 'NEW GAME', t('newGame'));

    /* ---------- gate 3: first click after a transition registers -------- */
    tap(474, 339); // CONTINUE
    check('gate3 first click CONTINUE opens board', S().getScreen() === 'board', S().getScreen());
    tap(115, 667); // BACK
    check('gate3 back to title', S().getScreen() === 'title', S().getScreen());

    /* ---------- gates 1/4: CONTROLS → TOUCH → BACK, then rapid ---------- */
    tap(806, 277); // CONTROLS
    check('nav controls opens', S().getScreen() === 'controls', S().getScreen());
    tap(783, 462, 'touch'); // TOUCH card USE THIS, as a touch tap
    check('gate4 scheme commits synchronously (touch)', S().getSave().scheme === 'touch', S().getSave().scheme);
    tap(115, 667, 'touch'); // BACK
    check('gate1 controls->touch->back reaches title', S().getScreen() === 'title', S().getScreen());
    // Rapid sequence: two pointerdowns in the same task, no settle time.
    tap(806, 277);
    fire('pointerdown', 497, 462, 1, 'touch'); // JOYSTICK card
    fire('pointerdown', 115, 667, 1, 'touch'); // BACK immediately
    check('gate4 rapid USE THIS -> BACK keeps joystick', S().getSave().scheme === 'joystick' && S().getScreen() === 'title',
      `${S().getSave().scheme}/${S().getScreen()}`);

    /* ---------- gate 7: gyro outcomes are never silent ------------------ */
    const origDOE = window.DeviceOrientationEvent;
    window.DeviceOrientationEvent = undefined;
    const okAbsent = await controls.enableGyro();
    check('gate7 gyro API absent -> unavailable text', okAbsent === false && controls.gyroState === 'unavailable'
      && controls.gyroStatusText().length > 4, controls.gyroStatusText());
    window.DeviceOrientationEvent = origDOE;
    window.DeviceOrientationEvent.requestPermission = () => Promise.resolve('denied');
    tap(806, 277); // controls again
    tap(1069, 462, 'touch'); // GYRO card TAP TO ENABLE
    await sleep(350);
    check('gate7 gyro denied -> status shown, scheme unchanged', controls.gyroState === 'denied'
      && S().getSave().scheme === 'joystick' && controls.gyroStatusText().includes('DENIED'),
      `${controls.gyroState}/${controls.gyroStatusText()}`);
    window.DeviceOrientationEvent.requestPermission = () => Promise.resolve('granted');
    tap(1069, 462, 'touch');
    await sleep(120);
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 12, gamma: -4, alpha: 0 }));
    await waitFor(() => S().getSave().scheme === 'gyro', 4000, 'gyro scheme after grant');
    check('gate7 gyro granted + data -> scheme gyro, ACTIVE', controls.gyroState === 'active', controls.gyroState);
    tap(783, 462, 'touch'); // back to TOUCH for the flight tests
    check('nav scheme back to touch', S().getSave().scheme === 'touch', S().getSave().scheme);
    tap(115, 667, 'touch');
    check('nav title after gyro tests', S().getScreen() === 'title', S().getScreen());

    /* ---------- language via SETTINGS UI + save round-trip -------------- */
    tap(806, 463); // SETTINGS
    tap(1046, 234); // BAHASA INDONESIA
    check('lang switch applies immediately', S().getSave().lang === 'id' && t('newGame') === 'MAIN BARU', t('newGame'));
    const stored = JSON.parse(window.localStorage.getItem('senja-hopper-save-v4') || '{}');
    check('lang survives save round-trip', stored.lang === 'id', stored.lang);
    tap(845, 234); // ENGLISH again (judge language for the rest of the run)
    check('lang switch back to EN', S().getSave().lang === 'en' && t('newGame') === 'NEW GAME', t('newGame'));
    tap(115, 667);

    /* ---------- iPad gate 2: letterboxed 4:3 transform hits BACK -------- */
    tap(806, 277); // CONTROLS
    canvas.style.width = '1024px';
    canvas.style.height = '768px';
    await sleep(60);
    tap(115, 667, 'touch'); // BACK centre, transformed through the 4:3 rect
    check('ipad2 letterbox 4:3 tap hits BACK', S().getScreen() === 'title', S().getScreen());
    canvas.style.width = '';
    canvas.style.height = '';
    window.dispatchEvent(new Event('resize'));
    await sleep(60);

    /* ------------------------- flight helpers --------------------------- */
    async function startFlight() {
      tap(474, 339); // CONTINUE -> board
      const board = S().getBoard();
      let best = 0;
      board.forEach((tk, i) => { if (tk.distance < board[best].distance) best = i; });
      tap(266 + best * 376, 300, 'touch'); // shortest ticket
      await sleep(80);
      tap(1035, 532, 'touch'); // FLY
      await waitFor(() => S().getScreen() === 'flight', 4000, 'flight start');
    }

    /* ---------- gate 1: TOUCH steering under touch pointer events ------- */
    await startFlight();
    down(...ZONE.thrUp, 21);
    await waitFor(() => S().getFlight().throttle > 0.6, 4000, 'throttle rise on THR+');
    check('gate1 THR+ hold raises throttle (touch)', S().getFlight().throttle > 0.6, S().getFlight().throttle.toFixed(2));
    down(...ZONE.pitchUp, 22);
    await waitFor(() => S().getFlight().airborne, 12000, 'takeoff on held pitch-up');
    check('gate5 takeoff on held inputs only', S().getFlight().airborne === true, `alt ${S().getFlight().alt.toFixed(1)}`);
    await waitFor(() => S().getFlight().alt > 10, 6000, 'climb above 10 m');
    check('gate5 climb feels real: alt > 10 m and rising', S().getFlight().alt > 10, S().getFlight().alt.toFixed(1));
    up(22);
    const h0 = S().getFlight().heading;
    down(...ZONE.bankLeft, 23);
    await sleep(1500);
    const dhLeft = Math.abs(S().getFlight().heading - h0);
    up(23);
    check('gate1 hold LEFT zone turns >= 10 deg (touch)', dhLeft > 0.17, `${(dhLeft * 57.3).toFixed(0)} deg`);
    const h1 = S().getFlight().heading;
    down(...ZONE.bankRight, 24);
    await sleep(1500);
    const dhRight = Math.abs(S().getFlight().heading - h1);
    up(24); up(21);
    check('gate1 hold RIGHT zone turns >= 10 deg (touch)', dhRight > 0.17, `${(dhRight * 57.3).toFixed(0)} deg`);

    /* ---------- iPad gate 1: multi-touch + pointercancel ---------------- */
    down(...ZONE.thrUp, 31);
    down(...ZONE.pitchUp, 32);
    await sleep(120);
    const both = controls.touchState();
    check('ipad1 two touch zones live simultaneously', both.thrUp === true && both.pitchUp === true, JSON.stringify(both));
    up(32, 'touch', true); // pointercancel must release pitch, keep throttle
    await sleep(60);
    const afterCancel = controls.touchState();
    check('ipad1 pointercancel releases only its own zone', afterCancel.pitchUp === false && afterCancel.thrUp === true,
      JSON.stringify(afterCancel));
    up(31);

    /* ---------- gate 5: full TOUCH flight, held inputs only ------------- */
    const deliveredBefore = S().getSave().stats.delivered;
    await flyWithPointerAutopilot('touch');
    check('gate5 TOUCH held-input flight lands graded', S().getScreen() === 'receipt'
      && S().getSave().stats.delivered === deliveredBefore + 1,
      `screen ${S().getScreen()} delivered ${S().getSave().stats.delivered}`);

    /* ---------- gate 2: receipt -> hangar -> BACK is title, not pause --- */
    tap(806, 620, 'touch'); // HANGAR
    check('gate2 receipt -> hangar', S().getScreen() === 'hangar', S().getScreen());
    tap(115, 667, 'touch'); // BACK
    check('gate2 hangar BACK lands on title (never dead pause)', S().getScreen() === 'title', S().getScreen());

    /* ---------- pause chain: pause -> controls -> back -> pause --------- */
    await startFlight();
    tap(1229, 46, 'touch'); // on-screen PAUSE button
    check('pause on-screen button opens pause', S().getScreen() === 'pause', S().getScreen());
    tap(640, 325); // CONTROLS from pause
    check('pause -> controls', S().getScreen() === 'controls', S().getScreen());
    tap(115, 667); // BACK
    check('pause-controls BACK returns to pause', S().getScreen() === 'pause', S().getScreen());
    tap(640, 249); // RESUME — first click must work (gate 3 again, in flight)
    check('gate3 RESUME first click resumes', S().getScreen() === 'flight', S().getScreen());
    tap(1229, 46, 'touch');
    tap(640, 401); // QUIT TO TITLE
    check('pause quit clears flight', S().getScreen() === 'title' && S().getFlight() === null, S().getScreen());

    /* ---------- gate 5: full JOYSTICK flight (stick + slider drags) ----- */
    tap(806, 277); // CONTROLS
    tap(497, 462, 'touch'); // JOYSTICK
    tap(115, 667, 'touch'); // BACK
    const deliveredBeforeJoy = S().getSave().stats.delivered;
    await startFlight();
    await flyWithPointerAutopilot('joystick');
    check('gate5 JOYSTICK drag flight lands graded', S().getScreen() === 'receipt'
      && S().getSave().stats.delivered === deliveredBeforeJoy + 1,
      `screen ${S().getScreen()} delivered ${S().getSave().stats.delivered}`);
    tap(806, 620, 'touch'); // hangar
    tap(115, 667, 'touch'); // back to title

    /* ---------- audio: every effect safe to call ------------------------ */
    let audioOk = true;
    try {
      const a = env.audio;
      a.unlock();
      a.engineStart(); a.engineUpdate(0.8, 0.7); a.engineStop();
      a.musicStart('menu'); a.setMusicMode('flight'); a.musicStop();
      for (const fn of ['click', 'swish', 'ringThread', 'ringCentre', 'nearMiss', 'touchdown', 'delivered',
        'stampJingle', 'upgrade', 'hullClang', 'lowFuel', 'stallWarn', 'ditched', 'challengeFanfare', 'squawk']) {
        a.sfx[fn]();
      }
      a.sfx.gradeStinger('S'); a.sfx.gradeStinger('D'); a.sfx.stormRumble(0.8);
    } catch (err) {
      audioOk = false;
    }
    check('audio all effects callable without throwing', audioOk, '');

    /* ---------- every screen draws in both languages -------------------- */
    let screensOk = true;
    let screenErr = '';
    for (const lang of ['en', 'id']) {
      S().dispatch(`lang:${lang}`);
      for (const scr of ['title', 'board', 'hangar', 'controls', 'howto', 'challenges', 'stats', 'settings']) {
        try {
          S().dispatch(scr === 'title' ? 'back' : scr);
          env.drawNow();
        } catch (err) {
          screensOk = false; screenErr = `${lang}/${scr}: ${err.message}`;
        }
      }
      S().dispatch('back');
    }
    S().dispatch('lang:en');
    check('lang every screen renders in EN and ID without errors', screensOk, screenErr);
  } catch (err) {
    check(`SUITE ABORTED: ${err.message}`, false, err.stack ? err.stack.split('\n')[1] : '');
  }

  const passed = results.filter((r) => r.pass).length;
  const pre = document.createElement('pre');
  pre.id = 'flowresults';
  pre.textContent = JSON.stringify({ passed, total: results.length, results }, null, 1);
  document.body.appendChild(pre);
  document.title = `FLOWTEST-COMPLETE pass=${passed} fail=${results.length - passed}`;
  if (statusEl) statusEl.textContent = document.title;

  /** Fly the current flight to its end using ONLY held pointer inputs. */
  async function flyWithPointerAutopilot(kind) {
    const held = new Map(); // zoneId -> pointerId
    let nextId = 50;
    const setZone = (zone, want) => {
      const has = held.has(zone);
      if (want && !has) { down(...ZONE[zone], nextId); held.set(zone, nextId); nextId += 1; }
      if (!want && has) { up(held.get(zone)); held.delete(zone); }
    };
    let stickId = null;
    let sliderId = null;
    const t0 = Date.now();
    while (S().getScreen() === 'flight' && Date.now() - t0 < 260000) {
      const f = S().getFlight();
      const lg = S().getLeg();
      if (!f || !lg) break;
      const frame = pilotFrame(f, lg);
      if (kind === 'touch') {
        setZone('pitchUp', frame.pitch > 0.25);
        setZone('pitchDown', frame.pitch < -0.25);
        setZone('bankRight', frame.bank > 0.25);
        setZone('bankLeft', frame.bank < -0.25);
        setZone('thrUp', frame.throttleSet > f.throttle + 0.04);
        setZone('thrDown', frame.throttleSet < f.throttle - 0.04);
      } else {
        if (!stickId) { stickId = 90; down(STICK.x, STICK.y, stickId); }
        move(STICK.x + frame.bank * 68, STICK.y - frame.pitch * 68, stickId);
        const sy = THROTTLE_SLIDER.y + (1 - frame.throttleSet) * THROTTLE_SLIDER.h;
        if (!sliderId) { sliderId = 91; down(1147, sy, sliderId); } else move(1147, sy, sliderId);
      }
      await sleep(110);
    }
    for (const id of held.values()) up(id);
    if (stickId) up(stickId);
    if (sliderId) up(sliderId);
    await waitFor(() => S().getScreen() === 'receipt', 6000, 'receipt after flight');
  }
}

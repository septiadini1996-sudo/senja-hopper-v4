// Senja Hopper — game bootstrap and state machine.
//
// The owner's v3 playtest bugs are designed out here, in the event layer:
//  * Pointer routing is screen-first: menu screens hit-test a hit list that
//    is REBUILT SYNCHRONOUSLY the moment a screen changes, so the first
//    click after any transition lands (no swallowed first click).
//  * Scheme selection commits synchronously inside dispatch — a rapid
//    USE THIS → BACK sequence cannot lose the tap.
//  * The gyro card is special-cased at the very top of pointerdown:
//    controls.enableGyro() runs before audio unlock or any other work, so
//    DeviceOrientationEvent.requestPermission() is called inside the tap's
//    own synchronous gesture chain.
//  * Ending a flight clears flight/pause state, so BACK from the hangar can
//    never land on a dead flight's pause menu.
//  * In flight, a big on-screen PAUSE button is checked before scheme input,
//    and pointercancel is treated exactly like pointerup.

import { VIEW } from './config.js';
import { clamp } from './rng.js';
import { loadSave, persistSave, wipeSave, memoryStorage, isTouchDevice } from './save.js';
import { morningBoard, buildLeg, islandById, nextGoal, ISLANDS } from './world.js';
import { newFlight, stepFlight, gradeLanding, settleFlight, applySettlement, checkChallenges, flightOptions } from './physics.js';
import { createControls, PAUSE_BUTTON } from './controls.js';
import { createAudio } from './audio.js';
import { createCamera, updateCamera, drawFlight, drawSchemeControls } from './render.js';
import { makeHitList, hitTest, screenDraw, UPGRADE_DEFS } from './screens.js';
import { setLang, detectDefaultLang, getLang, t } from './i18n.js';
import { stagedState } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

/**
 * Letterbox fit: the canvas keeps the 1280×720 aspect and centres itself in
 * whatever window it gets — a squarer iPad screen included. Because the CSS
 * box then matches the drawn image exactly, toView()'s rect-based transform
 * is exact on every aspect ratio: a tap lands where the finger is.
 */
function fit() {
  const scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
  canvas.style.width = `${Math.floor(VIEW.width * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.height * scale)}px`;
}
window.addEventListener('resize', fit);
fit();

let storage;
try {
  storage = window.localStorage;
  storage.setItem('__senja_probe', '1');
  storage.removeItem('__senja_probe');
} catch (err) {
  storage = memoryStorage();
}

const touchDevice = isTouchDevice();
let save = loadSave(storage, touchDevice);
if (!save.lang) {
  save.lang = detectDefaultLang();
  persistSave(storage, save);
}
setLang(save.lang);

const controls = createControls();
controls.setScheme(save.scheme);
controls.setSensitivity(save.gyroSensitivity || 1);
controls.attach();

const audio = createAudio();
audio.setSettings({ sound: save.sound, musicVol: save.musicVol, sfxVol: save.sfxVol });

let screen = 'title';
let backTarget = 'title';
let board = morningBoard(save);
let selectedTicket = null;
let preflight = 'fuel';
let flight = null;
let leg = null;
let receipt = null;
let popups = [];
let hits = makeHitList();
let visTime = 0;
let lastFrame = 0;
let backdropSeed = 1234;

// A calm scenic backdrop flight behind the menus.
let backdropLeg = null;
let backdropFlight = null;
let backdropCam = createCamera();
function resetBackdrop() {
  const fakeSave = { ...save, islandIndex: 0, stamps: [] };
  const ticket = { id: 'backdrop', from: 'bali', to: 'penida', distance: 5200, cargo: 'LETTERS HOME', cargoId: 'SURAT UNTUK KELUARGA', customer: 'Sailor Bram', note: '', noteId: '', pay: 0, deadline: 9999, seed: backdropSeed, stormy: false };
  backdropLeg = buildLeg(fakeSave, ticket, 1);
  backdropFlight = newFlight(backdropLeg, flightOptions(save));
  backdropFlight.throttle = 0.8;
  backdropFlight.speed = 30;
  backdropFlight.alt = 52;
  backdropFlight.airborne = true;
  backdropFlight.onWater = false;
  backdropCam = createCamera();
}
resetBackdrop();

const cam = createCamera();
let flightCam = createCamera();

function persist() { persistSave(storage, save); }

function islandName(id) { return islandById(id).name; }

function screenState() {
  return {
    save, board, selectedTicket, preflight, controls,
    receipt, goalText: nextGoal(save), islandName,
  };
}

/** Draw the current screen once — also refreshes the hit list. */
function drawNow() {
  hits = makeHitList();
  const inFlight = screen === 'flight' || screen === 'pause';
  const viewFlight = inFlight && flight ? flight : backdropFlight;
  const viewLeg = inFlight && leg ? leg : backdropLeg;
  const viewCam = inFlight ? flightCam : backdropCam;
  const opts = flightOptions(save);
  drawFlight(ctx, {
    flight: viewFlight, leg: viewLeg, cam: viewCam, time: visTime,
    bare: screen !== 'flight',
    cash: save.cash, day: save.day, opts,
    scheme: save.scheme, controls, screen, popups,
    ticketNow: viewLeg.ticket,
  });
  if (screen === 'flight') drawSchemeControls(ctx, { controls, scheme: save.scheme, screen, flight });
  const draw = screenDraw(screen);
  if (draw && screen !== 'flight') draw(ctx, hits, screenState());
}

/** Change screen and immediately rebuild hits — first click always lands. */
function setScreen(next) {
  screen = next;
  drawNow();
}

function openBoard() {
  board = morningBoard(save);
  selectedTicket = null;
  preflight = 'fuel';
  backTarget = 'title';
  setScreen('board');
}

function openControls(from) {
  backTarget = from;
  setScreen('controls');
}

function goBack() {
  // 'pause' is a valid back target ONLY while its flight is still alive;
  // flight end clears it (see finishFlight), so this can never resurrect
  // a dead flight's pause menu.
  if (backTarget === 'pause' && !flight) backTarget = 'title';
  setScreen(backTarget);
  backTarget = 'title';
}

function chooseScheme(id) {
  if (id === 'gyro') {
    // enableGyro() was already invoked at the top of pointerdown (the
    // permission call must lead the gesture chain). Here we only await
    // its outcome; the scheme commits when the outcome is known, and the
    // card keeps showing live status either way — never silence.
    const pending = controls.enableGyro();
    pending.then((ok) => {
      if (ok) {
        save.scheme = 'gyro';
        controls.setScheme('gyro');
        persist();
        audio.sfx.click();
      }
      drawNow();
    });
    return;
  }
  // Every other scheme commits synchronously, in the tap itself.
  save.scheme = id;
  controls.setScheme(id);
  persist();
  audio.sfx.click();
  drawNow();
}

function flyTicket(ticket, choice) {
  leg = buildLeg(save, ticket, save.season);
  flight = newFlight(leg, flightOptions(save));
  if (choice === 'fuel') flight.fuel = Math.round(flight.fuel * 1.25);
  if (choice === 'crate') leg.ticket = { ...ticket, pay: ticket.pay + 60 };
  flightCam = createCamera();
  popups = [];
  audio.engineStart();
  audio.musicStart('flight');
  setScreen('flight');
}

function finishFlight() {
  const opts = flightOptions(save);
  const grading = flight.landed ? gradeLanding(flight, leg) : null;
  const result = settleFlight(save, leg, flight, grading);
  receipt = { leg, flight, grading, result, ditched: flight.ditched };
  audio.engineStop();
  audio.musicStart('menu');
  if (flight.ditched) audio.sfx.ditched();
  else {
    audio.sfx.touchdown();
    audio.sfx.delivered();
    audio.sfx.gradeStinger(grading.grade);
    if (result.stamp) audio.sfx.stampJingle();
  }
  applySettlement(save, leg, flight, result);
  const newChallenges = checkChallenges(save);
  if (newChallenges.length) audio.sfx.challengeFanfare();
  persist();
  // Flight state is cleared NOW: no dead pause, no zombie flight behind
  // the hangar. The receipt keeps its own references for display.
  flight = null;
  leg = null;
  backTarget = 'title';
  setScreen('receipt');
}

function dispatch(id) {
  if (!id) return;
  const [head, arg] = id.split(':');
  if (head === 'ticket') { selectedTicket = Number(arg); audio.sfx.click(); drawNow(); return; }
  if (head === 'preflight') { preflight = arg; audio.sfx.click(); drawNow(); return; }
  if (head === 'scheme') { chooseScheme(arg); return; }
  if (head === 'season') { save.season = Number(arg); persist(); audio.sfx.click(); drawNow(); return; }
  if (head === 'gyrosens') { save.gyroSensitivity = Number(arg); controls.setSensitivity(Number(arg)); persist(); audio.sfx.click(); drawNow(); return; }
  if (head === 'lang') {
    save.lang = arg;
    setLang(arg);
    persist();
    audio.sfx.click();
    drawNow();
    return;
  }
  if (head === 'musicvol') { save.musicVol = Number(arg) / 4; audio.setSettings({ musicVol: save.musicVol }); persist(); drawNow(); return; }
  if (head === 'sfxvol') { save.sfxVol = Number(arg) / 4; audio.setSettings({ sfxVol: save.sfxVol }); persist(); drawNow(); return; }
  if (head === 'buy') {
    const def = UPGRADE_DEFS.find((d) => d.id === arg);
    const lvl = save.upgrades[arg];
    if (def && lvl < 3 && save.cash >= def.price(lvl)) {
      save.cash -= def.price(lvl);
      save.upgrades[arg] = lvl + 1;
      persist();
      audio.sfx.upgrade();
    }
    drawNow();
    return;
  }
  switch (id) {
    case 'newgame':
      wipeSave(storage);
      save = loadSave(storage, touchDevice);
      save.lang = getLang();
      save.started = true;
      controls.setScheme(save.scheme);
      persist();
      openBoard();
      break;
    case 'continue': openBoard(); break;
    case 'board': openBoard(); break;
    case 'hangar': backTarget = 'title'; setScreen('hangar'); break;
    case 'howto': backTarget = 'title'; setScreen('howto'); break;
    case 'controls': openControls(screen === 'pause' ? 'pause' : 'title'); break;
    case 'challenges': backTarget = 'title'; setScreen('challenges'); break;
    case 'stats': backTarget = 'title'; setScreen('stats'); break;
    case 'settings': backTarget = 'title'; setScreen('settings'); break;
    case 'fly': if (selectedTicket !== null) { audio.sfx.swish(); flyTicket(board[selectedTicket], preflight); } break;
    case 'sound':
      save.sound = !save.sound;
      audio.setSettings({ sound: save.sound });
      persist();
      drawNow();
      break;
    case 'reset':
      wipeSave(storage);
      save = loadSave(storage, touchDevice);
      save.lang = getLang();
      controls.setScheme(save.scheme);
      persist();
      backTarget = 'title';
      setScreen('title');
      break;
    case 'gyrocal': controls.calibrateGyro(); audio.sfx.click(); drawNow(); break;
    case 'resume': setScreen('flight'); break;
    case 'quit':
      flight = null; leg = null;
      audio.engineStop();
      audio.musicStart('menu');
      backTarget = 'title';
      setScreen('title');
      break;
    case 'back': goBack(); break;
    default: break;
  }
}

/* ------------------------------ pointer ------------------------------ */

export function toView(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * VIEW.width,
    y: ((clientY - rect.top) / rect.height) * VIEW.height,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  event.preventDefault();
  const p = toView(event.clientX, event.clientY);
  if (screen === 'flight') {
    if (p.x >= PAUSE_BUTTON.x && p.x <= PAUSE_BUTTON.x + PAUSE_BUTTON.w
      && p.y >= PAUSE_BUTTON.y && p.y <= PAUSE_BUTTON.y + PAUSE_BUTTON.h) {
      audio.unlock();
      setScreen('pause');
      return;
    }
    audio.unlock();
    try { canvas.setPointerCapture(event.pointerId); } catch (err) { /* not vital */ }
    controls.pointer('down', p.x, p.y, event.pointerId);
    return;
  }
  // Menu screens: the GYRO card leads the gesture chain — its permission
  // request fires before audio unlock or anything else in this handler.
  const id = hitTest(hits, p.x, p.y);
  if (id === 'scheme:gyro') controls.enableGyro();
  audio.unlock();
  if (!audio.hasContext()) { /* headless: fine */ }
  dispatch(id);
  audio.sfx.swish();
});
canvas.addEventListener('pointermove', (event) => {
  if (screen !== 'flight') return;
  const p = toView(event.clientX, event.clientY);
  controls.pointer('move', p.x, p.y, event.pointerId);
});
function pointerEnd(event) {
  if (screen !== 'flight') return;
  const p = toView(event.clientX, event.clientY);
  controls.pointer('up', p.x, p.y, event.pointerId);
}
canvas.addEventListener('pointerup', pointerEnd);
canvas.addEventListener('pointercancel', pointerEnd);
window.addEventListener('keydown', (event) => {
  if (event.code === 'Escape' || event.code === 'KeyP') {
    if (screen === 'flight') setScreen('pause');
    else if (screen === 'pause') setScreen('flight');
    else if (!['title', 'board', 'receipt'].includes(screen)) goBack();
  }
});

/* -------------------------------- loop -------------------------------- */

const STEP = 1 / 60;
let accumulator = 0;

function handleFlightEvents() {
  const events = flight.events.splice(0, flight.events.length);
  for (const ev of events) {
    switch (ev) {
      case 'ring-centre': audio.sfx.ringCentre(); popups.push({ text: `${t('popCentre')} +250`, ttl: 1.6, color: '#ffb703' }); break;
      case 'ring-thread': audio.sfx.ringThread(); popups.push({ text: `${t('popThread')} +100`, ttl: 1.6, color: '#fef6e4' }); break;
      case 'near-miss': audio.sfx.nearMiss(); popups.push({ text: `${t('popNear')} +40`, ttl: 1.4, color: '#cdb894' }); break;
      case 'hull-hit': audio.sfx.hullClang(); break;
      case 'squawk': audio.sfx.squawk(); break;
      case 'low-fuel': audio.sfx.lowFuel(); break;
      case 'stall-start': audio.sfx.stallWarn(); break;
      default: break;
    }
  }
}

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  let dt = Math.min(0.1, now - (lastFrame || now));
  lastFrame = now;
  visTime += dt;

  if (screen === 'flight' && flight) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard < 8) {
      const input = controls.sample();
      if (input.pause) { setScreen('pause'); accumulator = 0; break; }
      stepFlight(flight, leg, flightOptions(save), input, STEP);
      handleFlightEvents();
      accumulator -= STEP;
      guard++;
      if (flight.landed || flight.ditched) { finishFlight(); break; }
    }
    if (flight) {
      updateCamera(flightCam, flight, dt);
      audio.engineUpdate(flight.throttle, flight.speed / flightOptions(save).maxSpeed);
      const stormNow = leg.storms.some((c) => Math.hypot(flight.x - c.x, flight.z - c.z) < c.r * 1.3);
      if (stormNow && Math.random() < dt * 0.8) audio.sfx.stormRumble(0.7);
    }
  } else {
    // Backdrop: a gentle endless scenic flight.
    const input = { pitch: 0.02, bank: Math.sin(visTime * 0.11) * 0.24, throttleDelta: 0, throttleSet: 0.8 };
    stepFlight(backdropFlight, backdropLeg, flightOptions(save), input, Math.min(dt, 0.05));
    backdropFlight.events.length = 0;
    if (backdropFlight.z > backdropLeg.distance - 300 || backdropFlight.ditched) resetBackdrop();
    updateCamera(backdropCam, backdropFlight, dt);
  }

  for (const pop of popups) pop.ttl -= dt;
  popups = popups.filter((p) => p.ttl > 0);
  drawNow();
}

/* --------------------------- staged screenshots --------------------------- */

const params = new URLSearchParams(window.location.search);
if (params.has('shot')) {
  const staged = stagedState(Number(params.get('shot')), { save, controls });
  if (staged) {
    if (staged.flight) { flight = staged.flight; leg = staged.leg; flightCam = staged.cam || flightCam; }
    if (staged.receipt) receipt = staged.receipt;
    if (staged.board) { board = staged.board; selectedTicket = staged.selectedTicket; }
    screen = staged.screen;
    visTime = staged.time || 6;
    drawNow();
  }
} else if (params.has('autotest')) {
  requestAnimationFrame(frame);
  import('./flowtest.js').then((m) => m.runFlowTests({
    canvas, controls, audio,
    getScreen: () => screen,
    getSave: () => save,
    setLang,
    drawNow,
    toView,
  }));
} else {
  audio.musicStart('menu');
  requestAnimationFrame(frame);
}

// Hooks for the in-browser flow tests (and nothing else).
window.__senja = {
  getScreen: () => screen,
  getSave: () => save,
  getFlight: () => flight,
  getLeg: () => leg,
  getBoard: () => board,
  controls,
  dispatch,
  setScreen,
  version: 4,
};

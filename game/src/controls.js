// The controller system: four schemes — KEYBOARD, JOYSTICK, TOUCH, GYRO —
// feeding ONE normalized frame { pitch, bank, throttleDelta, throttleSet,
// confirm, pause }. The flight model never knows which scheme produced it.
// Every mapping is a pure function so tests can drive all four synthetically,
// and the live controller owns the real listeners plus the gyro permission
// state machine the owner asked to be unbreakable.

import { clamp } from './rng.js';

export const SCHEMES = [
  { id: 'keyboard', name: 'KEYBOARD', nameId: 'PAPAN KETIK', blurb: 'Arrows / WASD steer · Q/E throttle' },
  { id: 'joystick', name: 'JOYSTICK', nameId: 'TUAS VIRTUAL', blurb: 'Drag the stick · slide throttle' },
  { id: 'touch', name: 'TOUCH', nameId: 'TOMBOL SENTUH', blurb: 'Big thumb buttons on screen' },
  { id: 'gyro', name: 'GYRO', nameId: 'SENSOR MIRING', blurb: 'Tilt the device to pitch & bank' },
];

export function schemeById(id) {
  return SCHEMES.find((s) => s.id === id) || SCHEMES[0];
}

/** On-screen geometry (view coordinates) for the pointer-driven schemes. */
export const STICK = { x: 170, y: 540, r: 88, knob: 34 };
export const THROTTLE_SLIDER = { x: 1126, y: 396, w: 42, h: 200 };
export const TOUCH_ZONES = [
  { id: 'bankLeft', x: 36, y: 452, w: 108, h: 108, label: 'L' },
  { id: 'bankRight', x: 268, y: 452, w: 108, h: 108, label: 'R' },
  { id: 'pitchDown', x: 152, y: 566, w: 108, h: 92, label: 'DN' },
  { id: 'pitchUp', x: 152, y: 344, w: 108, h: 92, label: 'UP' },
  { id: 'thrUp', x: 1136, y: 344, w: 108, h: 92, label: 'THR +' },
  { id: 'thrDown', x: 1136, y: 566, w: 108, h: 92, label: 'THR -' },
];
/** Gyro mode keeps tilt for pitch/bank and borrows the touch throttle pair. */
export const GYRO_THR_ZONES = TOUCH_ZONES.filter((z) => z.id === 'thrUp' || z.id === 'thrDown');
/** The on-screen pause button, live in every scheme during flight. */
export const PAUSE_BUTTON = { x: 1196, y: 18, w: 66, h: 56 };

const DEADZONE = 0.08;
function dead(v) { return Math.abs(v) < DEADZONE ? 0 : v; }

/** Keyboard state (a Set of KeyboardEvent codes) -> normalized frame. */
export function mapKeyboard(codes) {
  const has = (c) => codes.has(c);
  let pitch = 0, bank = 0, throttleDelta = 0;
  if (has('ArrowUp') || has('KeyW')) pitch += 1;
  if (has('ArrowDown') || has('KeyS')) pitch -= 1;
  if (has('ArrowLeft') || has('KeyA')) bank -= 1;
  if (has('ArrowRight') || has('KeyD')) bank += 1;
  if (has('KeyE') || has('PageUp')) throttleDelta += 1;
  if (has('KeyQ') || has('PageDown')) throttleDelta -= 1;
  return { pitch, bank, throttleDelta, throttleSet: null };
}

/** Joystick drag offset from the stick centre -> normalized frame. */
export function mapJoystick(dx, dy) {
  const nx = clamp(dx / STICK.r, -1, 1);
  const ny = clamp(dy / STICK.r, -1, 1);
  return { pitch: dead(-ny), bank: dead(nx) };
}

/** Touch zones currently held (booleans by zone id) -> normalized frame. */
export function mapTouch(zones) {
  let pitch = 0, bank = 0, throttleDelta = 0;
  if (zones.pitchUp) pitch += 1;
  if (zones.pitchDown) pitch -= 1;
  if (zones.bankLeft) bank -= 1;
  if (zones.bankRight) bank += 1;
  if (zones.thrUp) throttleDelta += 1;
  if (zones.thrDown) throttleDelta -= 1;
  return { pitch, bank, throttleDelta, throttleSet: null };
}

/**
 * Device orientation -> frame. `neutral` is the tilt captured at calibration;
 * full deflection is 26 degrees divided by sensitivity. In landscape the
 * device's axes swap: pitch reads gamma, bank reads beta.
 */
export function mapGyro(beta, gamma, neutral, sensitivity, landscape) {
  if (beta === null || gamma === null || !neutral) return { pitch: 0, bank: 0 };
  const full = 26 / Math.max(0.4, sensitivity || 1);
  let pitchDeg, bankDeg;
  if (landscape) {
    pitchDeg = -(gamma - neutral.gamma);
    bankDeg = beta - neutral.beta;
  } else {
    pitchDeg = -(beta - neutral.beta);
    bankDeg = gamma - neutral.gamma;
  }
  return {
    pitch: dead(clamp(pitchDeg / full, -1, 1)),
    bank: dead(clamp(bankDeg / full, -1, 1)),
  };
}

export function gyroSupported() {
  // typeof, not `in`: an undefined-valued property must read as absent,
  // and reading .requestPermission off it must never throw.
  return typeof window !== 'undefined' && typeof window.DeviceOrientationEvent === 'function';
}

export function gyroNeedsPermission() {
  try {
    return gyroSupported() && typeof window.DeviceOrientationEvent.requestPermission === 'function';
  } catch (err) {
    return false;
  }
}

/** Live controller: listeners, per-scheme state, gyro permission machine. */
export function createControls() {
  const keys = new Set();
  const stick = { active: false, pointerId: null, dx: 0, dy: 0 };
  const slider = { active: false, pointerId: null, value: null };
  const touchZones = {};
  const touchPointers = new Map();
  let gyroReading = { beta: null, gamma: null };
  let gyroNeutral = null;
  let gyroListening = false;
  let gyroDataSeen = false;
  let gyroWaiter = null;
  let gyroState = gyroSupported() ? 'idle' : 'unavailable'; // idle|asking|active|denied|unavailable|nodata
  let scheme = 'keyboard';
  let confirmEdge = false;
  let pauseEdge = false;
  let sensitivity = 1;

  function onKeyDown(event) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
    if (event.code === 'Space' || event.code === 'Enter') confirmEdge = true;
    if (event.code === 'Escape' || event.code === 'KeyP') pauseEdge = true;
    keys.add(event.code);
  }
  function onKeyUp(event) { keys.delete(event.code); }
  function onOrientation(event) {
    gyroReading = { beta: event.beta, gamma: event.gamma };
    if (event.beta !== null && event.beta !== undefined) {
      gyroDataSeen = true;
      if (gyroWaiter) { const w = gyroWaiter; gyroWaiter = null; w(true); }
    }
  }

  /** Resolve true once a real (non-null) orientation reading has arrived. */
  function awaitGyroData(ms) {
    if (gyroDataSeen) return Promise.resolve(true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => { gyroWaiter = null; resolve(false); }, ms);
      gyroWaiter = (ok) => { clearTimeout(timer); resolve(ok); };
    });
  }

  /** Effective gyro state: 'unavailable' is re-checked live, so a browser
   *  that gains the API (or a test that restores it) revives the card. */
  function effGyroState() {
    if (gyroState === 'unavailable' && gyroSupported()) gyroState = 'idle';
    return gyroState;
  }

  const api = {
    attach() {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
    },
    get scheme() { return scheme; },
    setScheme(id) { scheme = id; },
    setSensitivity(v) { sensitivity = v || 1; },
    get gyroState() { return effGyroState(); },
    /** The exact label the GYRO card shows — a failure is never silent. */
    gyroStatusText() {
      switch (effGyroState()) {
        case 'asking': return 'ASKING PERMISSION…';
        case 'active': return '● ACTIVE';
        case 'denied': return 'PERMISSION DENIED — TAP TO RETRY';
        case 'nodata': return 'NO GYRO SENSOR ON THIS DEVICE';
        case 'unavailable': return 'NOT AVAILABLE ON THIS DEVICE';
        default: return 'TAP TO ENABLE';
      }
    },
    gyroHintText() {
      const s = effGyroState();
      if (s === 'denied') return 'Allow Motion & Orientation in your browser settings, then tap again.';
      if (s === 'nodata') return 'The browser reports no motion sensor — pick another scheme.';
      if (s === 'active') return 'Tilt to fly · on-screen THR buttons set the gas.';
      return 'Your browser will ask once — tap Allow.';
    },
    /**
     * Ask iOS for motion permission. HARD RULE (owner fix #3): when a
     * permission request is needed, DeviceOrientationEvent.requestPermission()
     * is invoked as the first synchronous statement of this call — callers
     * invoke enableGyro() first inside the tap handler, before any await,
     * audio unlock or other work, so the user-gesture chain is intact.
     */
    enableGyro() {
      if (!gyroSupported()) { gyroState = 'unavailable'; return Promise.resolve(false); }
      const arm = () => {
        api.startGyro();
        return awaitGyroData(1600).then((hasData) => {
          if (hasData) {
            gyroState = 'active';
            api.calibrateGyro();
            return true;
          }
          gyroState = 'nodata';
          return false;
        });
      };
      if (!gyroNeedsPermission()) return arm();
      gyroState = 'asking';
      let request;
      try {
        request = window.DeviceOrientationEvent.requestPermission();
      } catch (err) {
        gyroState = 'denied';
        return Promise.resolve(false);
      }
      return Promise.resolve(request).then((reply) => {
        if (reply === 'granted') return arm();
        gyroState = 'denied';
        return false;
      }, () => { gyroState = 'denied'; return false; });
    },
    startGyro() {
      if (!gyroListening && gyroSupported()) {
        window.addEventListener('deviceorientation', onOrientation);
        gyroListening = true;
      }
    },
    calibrateGyro() {
      if (gyroReading.beta !== null && gyroReading.gamma !== null) {
        gyroNeutral = { beta: gyroReading.beta, gamma: gyroReading.gamma };
      } else if (!gyroNeutral) {
        gyroNeutral = { beta: 0, gamma: 0 };
      }
      return gyroNeutral !== null;
    },
    gyroCalibrated() { return gyroNeutral !== null; },
    /** Screenshot staging only: present the gyro as live and calibrated. */
    debugSetGyroActive() {
      gyroState = 'active';
      gyroListening = true;
      gyroDataSeen = true;
      gyroNeutral = { beta: 0, gamma: 0 };
    },
    feedGyroForTest(beta, gamma) { gyroReading = { beta, gamma }; },
    /** Pointer input in view coordinates, routed by the active scheme. */
    pointer(type, x, y, pointerId) {
      if (scheme === 'joystick') {
        if (type === 'down') {
          if (Math.hypot(x - STICK.x, y - STICK.y) < STICK.r + 30) {
            stick.active = true; stick.pointerId = pointerId; stick.dx = x - STICK.x; stick.dy = y - STICK.y;
          } else if (x >= THROTTLE_SLIDER.x - 20 && x <= THROTTLE_SLIDER.x + THROTTLE_SLIDER.w + 20
            && y >= THROTTLE_SLIDER.y - 16 && y <= THROTTLE_SLIDER.y + THROTTLE_SLIDER.h + 16) {
            slider.active = true; slider.pointerId = pointerId;
            slider.value = clamp(1 - (y - THROTTLE_SLIDER.y) / THROTTLE_SLIDER.h, 0, 1);
          }
        } else if (type === 'move') {
          if (stick.active && pointerId === stick.pointerId) { stick.dx = x - STICK.x; stick.dy = y - STICK.y; }
          if (slider.active && pointerId === slider.pointerId) slider.value = clamp(1 - (y - THROTTLE_SLIDER.y) / THROTTLE_SLIDER.h, 0, 1);
        } else if (type === 'up') {
          if (pointerId === stick.pointerId) { stick.active = false; stick.dx = 0; stick.dy = 0; }
          if (pointerId === slider.pointerId) slider.active = false;
        }
      } else if (scheme === 'touch' || scheme === 'gyro') {
        const zones = scheme === 'touch' ? TOUCH_ZONES : GYRO_THR_ZONES;
        if (type === 'down' || type === 'move') {
          const zone = zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
          touchPointers.set(pointerId, zone ? zone.id : null);
        } else if (type === 'up') {
          touchPointers.delete(pointerId);
        }
        for (const z of TOUCH_ZONES) touchZones[z.id] = false;
        for (const id of touchPointers.values()) if (id) touchZones[id] = true;
      }
    },
    stickState() { return stick; },
    sliderState() { return slider; },
    touchState() { return touchZones; },
    /** The one normalized frame for this tick. */
    sample() {
      let frame;
      if (scheme === 'joystick') {
        const j = mapJoystick(stick.dx, stick.dy);
        frame = { pitch: j.pitch, bank: j.bank, throttleDelta: 0, throttleSet: slider.value };
      } else if (scheme === 'touch') {
        frame = mapTouch(touchZones);
      } else if (scheme === 'gyro') {
        const landscape = typeof window !== 'undefined' && window.innerWidth >= window.innerHeight;
        const g = mapGyro(gyroReading.beta, gyroReading.gamma, gyroNeutral, sensitivity, landscape);
        const t = mapTouch(touchZones);
        frame = { pitch: g.pitch, bank: g.bank, throttleDelta: t.throttleDelta, throttleSet: null };
      } else {
        frame = mapKeyboard(keys);
      }
      frame.confirm = confirmEdge;
      frame.pause = pauseEdge;
      confirmEdge = false;
      pauseEdge = false;
      return frame;
    },
  };
  return api;
}

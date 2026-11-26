// Pilot save: guarded localStorage persistence. Every read is wrapped so a
// corrupt or blocked store falls back to a fresh save instead of crashing.
// The default control scheme is touch-first: a coarse-pointer device starts
// on TOUCH, a desktop starts on KEYBOARD.

const KEY = 'senja-hopper-save-v4';

export function isTouchDevice() {
  try {
    if (typeof window === 'undefined') return false;
    if ('ontouchstart' in window) return true;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(pointer: coarse)').matches;
    }
  } catch (err) { /* fall through */ }
  return false;
}

export function defaultSave(touchDevice) {
  return {
    started: false,
    day: 1,
    cash: 250,
    season: 1,
    islandIndex: 0,
    stamps: [],
    upgrades: { engine: 0, tank: 0, hull: 0 },
    scheme: touchDevice ? 'touch' : 'keyboard',
    lang: null,
    gyroSensitivity: 1,
    sound: true,
    musicVol: 0.8,
    sfxVol: 0.9,
    stats: {
      flights: 0, delivered: 0, ditched: 0, rings: 0, deadCentres: 0,
      bestGrade: '-', earned: 0, distanceKm: 0,
    },
    challengesDone: [],
  };
}

export function loadSave(storage, touchDevice) {
  const fresh = defaultSave(touchDevice);
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fresh;
    const merged = { ...fresh, ...parsed };
    merged.upgrades = { ...fresh.upgrades, ...(parsed.upgrades || {}) };
    merged.stats = { ...fresh.stats, ...(parsed.stats || {}) };
    if (!Array.isArray(merged.stamps)) merged.stamps = [];
    if (!Array.isArray(merged.challengesDone)) merged.challengesDone = [];
    return merged;
  } catch (err) {
    return fresh;
  }
}

export function persistSave(storage, save) {
  try {
    storage.setItem(KEY, JSON.stringify(save));
    return true;
  } catch (err) {
    return false;
  }
}

export function wipeSave(storage) {
  try { storage.removeItem(KEY); } catch (err) { /* nothing to wipe */ }
}

export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

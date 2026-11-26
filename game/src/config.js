// Senja Hopper — shared constants: view size, the golden-hour palette and
// tuning numbers every other module reads. One disciplined palette: deep
// indigo sky-shadow, apricot horizon, gold sun, teal-gold sea, cream paper.

export const VIEW = { width: 1280, height: 720, cx: 640, cy: 360 };

export const PALETTE = {
  ink: '#1d1430',
  deepSky: '#2c2150',
  skyHigh: '#4a3a7d',
  skyMid: '#b65c7a',
  horizon: '#f59e5c',
  sunCore: '#fff3c4',
  sunGlow: '#ffb347',
  gold: '#ffb703',
  goldDeep: '#e07b2a',
  coral: '#ff6b4a',
  coralDeep: '#d94f30',
  cream: '#fef6e4',
  paper: '#f7e8c9',
  muted: '#cdb894',
  seaDeep: '#0d4d5c',
  seaMid: '#12707c',
  seaLite: '#2a9d8f',
  foam: '#e8f6ef',
  leaf: '#2e7d4f',
  leafLite: '#57a773',
  sand: '#f2d492',
  wood: '#8a5a33',
  roof: '#b3402e',
  panel: 'rgba(23, 16, 43, 0.82)',
  panelSoft: 'rgba(23, 16, 43, 0.62)',
  good: '#7bd88a',
  bad: '#ff7a66',
};

export const TUNE = {
  stallSpeed: 17,
  rotateSpeed: 21,
  baseMaxSpeed: 40,
  enginePerLevel: 5,
  turnRate: 0.62,
  climbRate: 10.5,
  sinkRate: 8.5,
  fuelBase: 100,
  tankPerLevel: 30,
  hullBase: 100,
  hullPerLevel: 35,
  fuelBurn: 0.55,
  stormDamage: 7.5,
  ringCentre: 250,
  ringThread: 100,
  ringNear: 40,
};

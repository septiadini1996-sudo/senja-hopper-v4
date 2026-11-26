// Every menu screen: drawn on canvas over the live backdrop, each button
// registered into a hit list that main.js hit-tests on pointerdown. All
// player-facing text comes from i18n.js. One shared backButton() so BACK is
// the same size, place and behaviour on every screen — the owner's v3 bug
// was a BACK that died after picking TOUCH; here the hit list is rebuilt
// synchronously on every screen change (see main.js) and BACK is a plain
// hit-tested button like any other.

import { VIEW, PALETTE as P } from './config.js';
import { clamp } from './rng.js';
import { SCHEMES, gyroSupported, schemeById } from './controls.js';
import { drawControlIcon, drawGauge } from './render.js';
import { ISLANDS } from './world.js';
import { CHALLENGES } from './physics.js';
import { t, getLang } from './i18n.js';

const CX = VIEW.cx;

export function makeHitList() { return { hits: [] }; }

export function hitTest(list, x, y) {
  for (let i = list.hits.length - 1; i >= 0; i--) {
    const h = list.hits[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.id;
  }
  return null;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}

function T(ctx, text, x, y, font, color, align) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.fillText(text, x, y);
}

function tracked(ctx, text, x, y, font, color, spacing) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  try { ctx.letterSpacing = `${spacing}px`; } catch (err) { /* older canvas */ }
  ctx.fillText(text, x, y);
  try { ctx.letterSpacing = '0px'; } catch (err) { /* noop */ }
}

export function button(ctx, list, id, x, y, w, h, label, opts = {}) {
  ctx.fillStyle = opts.primary ? P.gold : 'rgba(254, 246, 228, 0.10)';
  rr(ctx, x, y, w, h, 12);
  ctx.fill();
  if (!opts.primary) {
    ctx.strokeStyle = 'rgba(254, 246, 228, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
  T(ctx, label, x + w / 2, y + h / 2 + (opts.size || 17) * 0.36, `900 ${opts.size || 17}px Verdana, sans-serif`, opts.primary ? P.ink : P.cream, 'center');
  list.hits.push({ id, x, y, w, h });
}

function backButton(ctx, list) {
  button(ctx, list, 'back', 30, 640, 170, 54, t('back'));
}

function header(ctx, title, sub) {
  tracked(ctx, title, CX, 84, '900 39px Verdana, sans-serif', P.cream, 3);
  if (sub) T(ctx, sub, CX, 116, '700 14.5px Verdana, sans-serif', P.muted, 'center');
}

export function dimScene(ctx, alpha) {
  ctx.fillStyle = `rgba(8, 13, 26, ${alpha})`;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

/** A drawn postmark: double ring, island name, wavy cancel lines. */
export function drawPostmark(ctx, x, y, r, islandName, sub) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.16);
  ctx.strokeStyle = P.coral;
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.stroke();
  T(ctx, 'TERKIRIM', 0, -r * 0.18, `900 ${Math.round(r * 0.34)}px Verdana, sans-serif`, P.coral, 'center');
  T(ctx, islandName, 0, r * 0.16, `900 ${Math.round(r * 0.22)}px Verdana, sans-serif`, P.coral, 'center');
  T(ctx, sub || 'POS UDARA', 0, r * 0.44, `700 ${Math.round(r * 0.17)}px Verdana, sans-serif`, P.coral, 'center');
  ctx.strokeStyle = 'rgba(255, 107, 74, 0.6)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    for (let px = -r * 1.5; px <= -r * 0.9; px += 6) {
      const py = -r * 0.4 + i * r * 0.3 + Math.sin(px * 0.3) * 2.4;
      if (px === -r * 1.5) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawPadlock(ctx, x, y, s, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = s * 0.14;
  ctx.beginPath(); ctx.arc(x, y - s * 0.2, s * 0.42, Math.PI, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x - s * 0.62, y - s * 0.2, s * 1.24, s * 0.95, s * 0.16); ctx.fill();
  ctx.fillStyle = P.ink;
  ctx.beginPath(); ctx.arc(x, y + s * 0.22, s * 0.14, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* -------------------------------- TITLE --------------------------------- */

export function drawTitle(ctx, list, S) {
  // Poster masthead over the live scene.
  const grad = ctx.createLinearGradient(0, 30, 0, 250);
  grad.addColorStop(0, 'rgba(16, 11, 32, 0.55)');
  grad.addColorStop(1, 'rgba(16, 11, 32, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, 250);
  T(ctx, 'POS UDARA · ARCHIPELAGO AIR MAIL', CX, 66, '700 14px Verdana, sans-serif', P.sunCore, 'center');
  tracked(ctx, 'SENJA HOPPER', CX, 138, '900 64px Verdana, sans-serif', P.cream, 6);
  T(ctx, t('tagline'), CX, 172, '700 15px Verdana, sans-serif', P.gold, 'center');
  const bw = 300, bx = CX - bw / 2;
  let by = 252;
  const items = [
    ['newgame', t('newGame'), true],
    ['continue', t('continue'), false],
    ['board', 'MORNING BOARD', false],
    ['hangar', t('hangar'), false],
    ['howto', t('howto'), false],
    ['controls', t('controls'), false],
    ['challenges', t('challenges'), false],
    ['stats', t('stats'), false],
    ['settings', t('settings'), false],
  ];
  // Two columns of four + one: keep the poster breathable.
  items.forEach(([id, label, primary], i) => {
    const col = i < 5 ? 0 : 1;
    const row = i < 5 ? i : i - 5;
    const x = CX - 316 + col * 332;
    const y = 252 + row * 62;
    button(ctx, list, id, x, y, 300, 50, label, { primary, size: 16 });
  });
  by = 252 + 5 * 62;
  // Scheme chip on the title: shows the active scheme at a glance.
  const scheme = schemeById(S.save.scheme);
  ctx.fillStyle = P.panel;
  rr(ctx, CX - 130, 584, 260, 40, 10); ctx.fill();
  drawControlIcon(ctx, scheme.id, CX - 104, 604, 12, P.gold);
  T(ctx, scheme.name, CX - 84, 609, '900 14px Verdana, sans-serif', P.cream, 'left');
  T(ctx, `${t('nextGoal')}: ${S.goalText}`, CX, 656, '700 14px Verdana, sans-serif', P.cream, 'center');
  T(ctx, `Rp ${S.save.cash} · ${t('day')} ${S.save.day}`, CX, 682, '700 13px Verdana, sans-serif', P.muted, 'center');
}

/* -------------------------------- BOARD --------------------------------- */

export function drawBoard(ctx, list, S) {
  dimScene(ctx, 0.6);
  header(ctx, t('boardTitle'), t('boardSub'));
  const board = S.board;
  board.forEach((ticket, i) => {
    const x = 90 + i * 376;
    const y = 150;
    const selected = S.selectedTicket === i;
    ctx.fillStyle = selected ? 'rgba(255, 183, 3, 0.16)' : P.panel;
    rr(ctx, x, y, 352, 300, 16); ctx.fill();
    ctx.strokeStyle = selected ? P.gold : 'rgba(254,246,228,0.3)';
    ctx.lineWidth = selected ? 3 : 1.6; ctx.stroke();
    list.hits.push({ id: `ticket:${i}`, x, y, w: 352, h: 300 });
    const lang = getLang();
    T(ctx, lang === 'id' ? ticket.cargoId : ticket.cargo, x + 176, y + 44, '900 17px Verdana, sans-serif', P.cream, 'center');
    T(ctx, `${t('customer')} ${ticket.customer}`, x + 176, y + 72, '700 13.5px Verdana, sans-serif', P.gold, 'center');
    T(ctx, `${S.islandName(ticket.from)} → ${S.islandName(ticket.to)}`, x + 176, y + 112, '900 15px Verdana, sans-serif', P.cream, 'center');
    T(ctx, `${(ticket.distance / 1000).toFixed(1)} km · ${Math.floor(ticket.deadline / 60)}:${String(ticket.deadline % 60).padStart(2, '0')}`, x + 176, y + 138, '700 13px Verdana, sans-serif', P.muted, 'center');
    // The customer's own words, wrapped.
    const note = lang === 'id' ? ticket.noteId : ticket.note;
    ctx.font = 'italic 400 13.5px Verdana, sans-serif';
    ctx.fillStyle = P.paper;
    ctx.textAlign = 'center';
    const words = note.split(' ');
    let line = '', ly = y + 176;
    for (const w of words) {
      if (ctx.measureText(line + w).width > 300 && line) { ctx.fillText(line, x + 176, ly); ly += 19; line = ''; }
      line += w + ' ';
    }
    if (line) ctx.fillText(line, x + 176, ly);
    T(ctx, `Rp ${ticket.pay}`, x + 176, y + 268, '900 21px Verdana, sans-serif', P.gold, 'center');
    if (ticket.stormy) T(ctx, 'STORM', x + 176, y + 292, '900 11px Verdana, sans-serif', P.bad, 'center');
  });
  // Pre-flight choice.
  T(ctx, t('preflight'), 90, 496, '900 14px Verdana, sans-serif', P.muted, 'left');
  button(ctx, list, 'preflight:fuel', 90, 512, 250, 48, t('fuelOption'), { primary: S.preflight === 'fuel', size: 14 });
  button(ctx, list, 'preflight:crate', 356, 512, 250, 48, t('crateOption'), { primary: S.preflight === 'crate', size: 14 });
  if (S.selectedTicket !== null) {
    button(ctx, list, 'fly', 880, 500, 310, 64, t('fly'), { primary: true, size: 20 });
  }
  backButton(ctx, list);
}

/* -------------------------------- HANGAR -------------------------------- */

export const UPGRADE_DEFS = [
  { id: 'engine', price: (lvl) => 180 + lvl * 140 },
  { id: 'tank', price: (lvl) => 150 + lvl * 120 },
  { id: 'hull', price: (lvl) => 160 + lvl * 130 },
];

export function drawHangar(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('hangarTitle'), t('hangarSub'));
  // The chain: eight islands on a dotted route.
  const y = 218;
  ISLANDS.forEach((isl, i) => {
    const x = 130 + i * 146;
    const stamped = S.save.stamps.includes(isl.id);
    const open = i <= S.save.stamps.length;
    const home = i === S.save.islandIndex;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(254,246,228,0.4)';
      ctx.setLineDash([4, 7]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x - 146 + 34, y); ctx.lineTo(x - 34, y); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = open ? P.seaLite : 'rgba(120, 110, 140, 0.5)';
    ctx.beginPath(); ctx.arc(x, y, 32, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = home ? P.gold : 'rgba(254,246,228,0.5)';
    ctx.lineWidth = home ? 3.4 : 1.6; ctx.stroke();
    if (stamped) {
      ctx.strokeStyle = P.gold; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x - 12, y); ctx.lineTo(x - 3, y + 10); ctx.lineTo(x + 14, y - 11); ctx.stroke();
    } else if (!open) {
      drawPadlock(ctx, x, y + 2, 22, P.cream);
    }
    T(ctx, isl.name, x, y + 56, '900 11.5px Verdana, sans-serif', open ? P.cream : P.muted, 'center');
  });
  T(ctx, ISLANDS[S.save.islandIndex].feature, CX, 330, 'italic 400 14px Verdana, sans-serif', P.muted, 'center');
  // Upgrade cards.
  const defs = [
    { id: 'engine', name: t('engine'), desc: t('engineDesc') },
    { id: 'tank', name: t('tank'), desc: t('tankDesc') },
    { id: 'hull', name: t('hull'), desc: t('hullDesc') },
  ];
  defs.forEach((def, i) => {
    const x = 90 + i * 376;
    const y = 372;
    const lvl = S.save.upgrades[def.id];
    ctx.fillStyle = P.panel;
    rr(ctx, x, y, 352, 196, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(254,246,228,0.3)'; ctx.lineWidth = 1.6; ctx.stroke();
    T(ctx, def.name, x + 176, y + 40, '900 18px Verdana, sans-serif', P.cream, 'center');
    T(ctx, def.desc, x + 176, y + 66, '400 12.5px Verdana, sans-serif', P.muted, 'center');
    for (let p = 0; p < 3; p++) {
      ctx.fillStyle = p < lvl ? P.gold : 'rgba(254,246,228,0.18)';
      ctx.beginPath(); ctx.arc(x + 146 + p * 30, y + 100, 9, 0, Math.PI * 2); ctx.fill();
    }
    if (lvl >= 3) {
      T(ctx, t('maxed'), x + 176, y + 158, '900 16px Verdana, sans-serif', P.gold, 'center');
    } else {
      const price = UPGRADE_DEFS[i].price(lvl);
      button(ctx, list, `buy:${def.id}`, x + 76, y + 128, 200, 46, `${t('upgrade')} · Rp ${price}`, { primary: S.save.cash >= price, size: 14 });
    }
  });
  backButton(ctx, list);
}

/* ------------------------------- CONTROLS ------------------------------- */

const GYRO_STATUS_ID = {
  asking: 'MEMINTA IZIN…', active: '● AKTIF', denied: 'IZIN DITOLAK — KETUK UNTUK COBA LAGI',
  nodata: 'TIDAK ADA SENSOR GYRO DI PERANGKAT INI', unavailable: 'TIDAK TERSEDIA DI PERANGKAT INI', idle: 'KETUK UNTUK AKTIFKAN',
};
const GYRO_HINT_ID = {
  denied: 'Izinkan Motion & Orientation di pengaturan browser, lalu ketuk lagi.',
  nodata: 'Browser tidak melaporkan sensor gerak — pilih skema lain.',
  active: 'Miringkan untuk terbang · tombol THR di layar mengatur gas.',
};

export function drawControls(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('controlsTitle'), t('controlsSub'));
  const cardW = 268, gap = 18;
  const x0 = (VIEW.width - (cardW * 4 + gap * 3)) / 2;
  const y0 = 146;
  SCHEMES.forEach((scheme, i) => {
    const x = x0 + i * (cardW + gap);
    const active = S.save.scheme === scheme.id;
    const isGyro = scheme.id === 'gyro';
    const gyroState = S.controls.gyroState;
    const unavailable = isGyro && gyroState === 'unavailable';
    ctx.fillStyle = active ? 'rgba(255, 183, 3, 0.16)' : P.panel;
    rr(ctx, x, y0, cardW, 356, 16); ctx.fill();
    ctx.strokeStyle = active ? P.gold : 'rgba(254,246,228,0.35)';
    ctx.lineWidth = active ? 3 : 1.6; ctx.stroke();
    drawControlIcon(ctx, scheme.id, x + cardW / 2, y0 + 80, 44, active ? P.gold : P.cream);
    T(ctx, scheme.name, x + cardW / 2, y0 + 156, '900 23px Verdana, sans-serif', P.cream, 'center');
    T(ctx, scheme.nameId, x + cardW / 2, y0 + 180, '700 12.5px Verdana, sans-serif', P.muted, 'center');
    if (isGyro) {
      const status = getLang() === 'id' ? (GYRO_STATUS_ID[gyroState] || GYRO_STATUS_ID.idle) : S.controls.gyroStatusText();
      ctx.font = '900 12.5px Verdana, sans-serif';
      ctx.fillStyle = gyroState === 'active' ? P.good : gyroState === 'denied' || gyroState === 'nodata' ? P.bad : P.gold;
      ctx.textAlign = 'center';
      const words = status.split(' ');
      let line = '', ly = y0 + 216;
      for (const w of words) {
        if (ctx.measureText(line + w).width > cardW - 30 && line) { ctx.fillText(line, x + cardW / 2, ly); ly += 17; line = ''; }
        line += w + ' ';
      }
      if (line) ctx.fillText(line, x + cardW / 2, ly);
      const hint = getLang() === 'id' ? GYRO_HINT_ID[gyroState] : null;
      const hintText = hint || (gyroState === 'denied' ? 'Allow Motion & Orientation in browser settings, then tap again.' : gyroState === 'active' ? S.controls.gyroHintText() : '');
      if (hintText) T(ctx, hintText, x + cardW / 2, y0 + 262, '400 10.5px Verdana, sans-serif', P.muted, 'center');
    } else {
      const words = scheme.blurb.split('·');
      words.forEach((w, wi) => T(ctx, w.trim(), x + cardW / 2, y0 + 214 + wi * 21, '400 13px Verdana, sans-serif', P.muted, 'center'));
      if (scheme.id === 'keyboard') {
        T(ctx, t('kbNote'), x + cardW / 2, y0 + 262, '700 10.5px Verdana, sans-serif', P.gold, 'center');
      }
    }
    if (unavailable) {
      T(ctx, getLang() === 'id' ? 'TIDAK TERSEDIA' : 'NOT AVAILABLE', x + cardW / 2, y0 + 322, '900 14px Verdana, sans-serif', P.bad, 'center');
    } else if (active && !isGyro) {
      ctx.fillStyle = P.gold;
      rr(ctx, x + 44, y0 + 296, cardW - 88, 40, 10); ctx.fill();
      T(ctx, t('active'), x + cardW / 2, y0 + 322, '900 14px Verdana, sans-serif', P.ink, 'center');
    } else if (active && isGyro) {
      ctx.fillStyle = P.gold;
      rr(ctx, x + 44, y0 + 296, cardW - 88, 40, 10); ctx.fill();
      T(ctx, t('active'), x + cardW / 2, y0 + 322, '900 14px Verdana, sans-serif', P.ink, 'center');
    } else {
      button(ctx, list, `scheme:${scheme.id}`, x + 44, y0 + 296, cardW - 88, 40, isGyro ? (getLang() === 'id' ? 'KETUK UNTUK AKTIFKAN' : 'TAP TO ENABLE') : t('useThis'), { size: 13.5 });
    }
  });
  // Gyro extras when gyro is the live scheme.
  if (S.save.scheme === 'gyro') {
    T(ctx, t('gyroSens'), 316, 540, '900 12px Verdana, sans-serif', P.muted, 'left');
    const labels = [t('sensCalm'), t('sensStd'), t('sensHot')];
    [0.7, 1, 1.45].forEach((val, i) => {
      const sel = Math.abs((S.save.gyroSensitivity || 1) - val) < 0.01;
      button(ctx, list, `gyrosens:${val}`, 316 + i * 118, 552, 106, 32, labels[i], { size: 12, primary: sel });
    });
    button(ctx, list, 'gyrocal', 700, 548, 264, 40, t('gyroCalibrate'), { size: 13 });
  }
  backButton(ctx, list);
}

/* -------------------------------- HOW TO -------------------------------- */

export function drawHowTo(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('howtoTitle'), S.save.scheme ? schemeById(S.save.scheme).name : '');
  const lines = t('howtoLines');
  ctx.textAlign = 'left';
  lines.forEach((line, i) => {
    const y = 190 + i * 52;
    ctx.fillStyle = P.gold;
    ctx.font = '900 20px Verdana, sans-serif';
    ctx.fillText(`${i + 1}`, 240, y);
    ctx.fillStyle = P.cream;
    ctx.font = '400 17px Verdana, sans-serif';
    ctx.fillText(line, 286, y);
  });
  const helpKey = { keyboard: 'schemeHelpKeyboard', joystick: 'schemeHelpJoystick', touch: 'schemeHelpTouch', gyro: 'schemeHelpGyro' }[S.save.scheme];
  const help = t(helpKey) || [];
  T(ctx, schemeById(S.save.scheme).name, 240, 500, '900 15px Verdana, sans-serif', P.gold, 'left');
  help.forEach((line, i) => T(ctx, line, 240, 532 + i * 26, '400 14.5px Verdana, sans-serif', P.paper, 'left'));
  backButton(ctx, list);
}

/* ------------------------------ CHALLENGES ------------------------------ */

export function drawChallenges(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('challengesTitle'), t('challengesSub'));
  CHALLENGES.forEach((ch, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 110 + col * 550, y = 160 + row * 130;
    const doneIt = S.save.challengesDone.includes(ch.id);
    ctx.fillStyle = doneIt ? 'rgba(255, 183, 3, 0.14)' : P.panel;
    rr(ctx, x, y, 520, 108, 14); ctx.fill();
    ctx.strokeStyle = doneIt ? P.gold : 'rgba(254,246,228,0.3)';
    ctx.lineWidth = 1.6; ctx.stroke();
    T(ctx, ch.name, x + 26, y + 42, '900 17px Verdana, sans-serif', P.cream, 'left');
    T(ctx, ch.desc, x + 26, y + 70, '400 13.5px Verdana, sans-serif', P.muted, 'left');
    if (doneIt) T(ctx, t('done'), x + 494, y + 42, '900 13px Verdana, sans-serif', P.gold, 'right');
  });
  backButton(ctx, list);
}

/* --------------------------------- STATS -------------------------------- */

export function drawStats(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('statsTitle'), `Rp ${S.save.cash} · ${t('day')} ${S.save.day}`);
  const st = S.save.stats;
  const rows = [
    [t('statFlights'), st.flights], [t('statDelivered'), st.delivered], [t('statDitched'), st.ditched],
    [t('statRings'), st.rings], [t('statBest'), st.bestGrade],
    [t('statEarned'), `Rp ${st.earned}`], [t('statDistance'), `${st.distanceKm.toFixed(1)} km`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 190 + i * 56;
    T(ctx, label, 380, y, '700 17px Verdana, sans-serif', P.muted, 'left');
    T(ctx, String(value), 900, y, '900 19px Verdana, sans-serif', P.cream, 'right');
    ctx.strokeStyle = 'rgba(254,246,228,0.14)';
    ctx.beginPath(); ctx.moveTo(380, y + 14); ctx.lineTo(900, y + 14); ctx.stroke();
  });
  backButton(ctx, list);
}

/* ------------------------------- SETTINGS ------------------------------- */

export function drawSettings(ctx, list, S) {
  dimScene(ctx, 0.62);
  header(ctx, t('settingsTitle'), '');
  const save = S.save;
  // Season segmented control.
  T(ctx, t('season'), 300, 196, '900 15px Verdana, sans-serif', P.muted, 'left');
  t('seasonNames').forEach((name, i) => {
    button(ctx, list, `season:${i + 1}`, 300 + i * 170, 212, 156, 44, name, { primary: save.season === i + 1, size: 14 });
  });
  // Sound master toggle.
  T(ctx, t('sound'), 300, 306, '900 15px Verdana, sans-serif', P.muted, 'left');
  button(ctx, list, 'sound', 300, 322, 156, 44, save.sound ? t('on') : t('off'), { primary: save.sound, size: 14 });
  // Music + SFX level pips.
  const pipRow = (label, action, value, y) => {
    T(ctx, label, 300, y, '900 15px Verdana, sans-serif', P.muted, 'left');
    for (let i = 0; i < 5; i++) {
      const onPip = value * 4 >= i;
      button(ctx, list, `${action}:${i}`, 300 + i * 74, y + 14, 62, 38, `${i * 25}%`, { primary: onPip && value > 0, size: 12 });
    }
  };
  pipRow(t('music'), 'musicvol', save.musicVol, 402);
  pipRow(t('sfx'), 'sfxvol', save.sfxVol, 486);
  // Language.
  T(ctx, t('language'), 760, 196, '900 15px Verdana, sans-serif', P.muted, 'left');
  button(ctx, list, 'lang:en', 760, 212, 170, 44, 'ENGLISH', { primary: save.lang === 'en', size: 14 });
  button(ctx, list, 'lang:id', 946, 212, 200, 44, 'BAHASA INDONESIA', { primary: save.lang === 'id', size: 12.5 });
  // Reset.
  T(ctx, t('resetLine'), 760, 306, '400 13px Verdana, sans-serif', P.muted, 'left');
  button(ctx, list, 'reset', 760, 322, 220, 44, t('reset'), { size: 13.5 });
  backButton(ctx, list);
}

/* --------------------------------- PAUSE -------------------------------- */

export function drawPause(ctx, list, S) {
  dimScene(ctx, 0.55);
  header(ctx, t('pauseTitle'), t('pauseSub'));
  button(ctx, list, 'resume', CX - 160, 220, 320, 58, t('resume'), { primary: true, size: 18 });
  button(ctx, list, 'controls', CX - 160, 296, 320, 58, t('controls'), { size: 17 });
  button(ctx, list, 'quit', CX - 160, 372, 320, 58, t('quitTitle'), { size: 17 });
}

/* -------------------------------- RECEIPT ------------------------------- */

export function drawReceipt(ctx, list, S) {
  dimScene(ctx, 0.5);
  const R = S.receipt;
  const cx = CX;
  ctx.fillStyle = 'rgba(247, 232, 201, 0.97)';
  rr(ctx, cx - 300, 92, 600, 470, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(29, 20, 48, 0.35)'; ctx.lineWidth = 1.6; ctx.stroke();
  const ink = '#2a1e3f';
  T(ctx, R.ditched ? t('receiptDitched') : t('receiptDelivered'), cx, 152, '900 30px Verdana, sans-serif', ink, 'center');
  const lang = getLang();
  T(ctx, `${lang === 'id' ? R.leg.ticket.cargoId : R.leg.ticket.cargo} — ${R.leg.ticket.customer}`, cx, 184, '700 14px Verdana, sans-serif', ink, 'center');
  T(ctx, `${R.leg.origin.name} → ${R.leg.dest.name}`, cx, 208, '700 13px Verdana, sans-serif', 'rgba(42,30,63,0.7)', 'center');
  if (R.ditched) {
    T(ctx, t('ditchedLine'), cx, 300, 'italic 400 15px Verdana, sans-serif', ink, 'center');
  } else {
    const G = R.grading;
    T(ctx, G.grade, cx - 190, 292, '900 64px Verdana, sans-serif', P.coralDeep, 'center');
    const bars = [
      [t('gradeSoftness'), G.soft, `${G.sink.toFixed(1)} m/s`],
      [t('gradeCentre'), G.line, `${G.centre.toFixed(1)} m`],
      [t('gradeApproach'), G.appr, `${hudKt(G.approach)} KT`],
    ];
    bars.forEach(([label, score, val], i) => {
      const y = 248 + i * 34;
      T(ctx, label, cx - 110, y, '700 12.5px Verdana, sans-serif', ink, 'left');
      ctx.fillStyle = 'rgba(42,30,63,0.15)';
      ctx.fillRect(cx + 30, y - 11, 130, 11);
      ctx.fillStyle = P.seaLite;
      ctx.fillRect(cx + 30, y - 11, 130 * (score / 4), 11);
      T(ctx, val, cx + 172, y, '700 12px Verdana, sans-serif', ink, 'left');
    });
    const lines = [
      [t('payBase'), `Rp ${R.leg.ticket.pay}`],
      [t('payRings'), `Rp ${R.flight.ringScore}`],
      [t('payGrade'), `× ${G.mult.toFixed(2)}`],
    ];
    if (R.result.repair > 0) lines.push([t('payRepair'), `- Rp ${R.result.repair}`]);
    lines.forEach(([label, val], i) => {
      const y = 372 + i * 26;
      T(ctx, label, cx - 190, y, '700 14px Verdana, sans-serif', ink, 'left');
      T(ctx, val, cx + 190, y, '700 14px Verdana, sans-serif', ink, 'right');
    });
    if (R.result.late) T(ctx, t('late'), cx, 462, '900 12.5px Verdana, sans-serif', P.coralDeep, 'center');
    T(ctx, `${t('payTotal')}  Rp ${R.result.pay}`, cx, 500, '900 22px Verdana, sans-serif', ink, 'center');
    drawPostmark(ctx, cx + 218, 168, 62, R.leg.dest.name, `DAY ${S.save.day - 1}`);
    if (R.result.stamp) {
      T(ctx, `${t('stampEarned')}: ${R.leg.dest.name} — ${t('routeOpened')}`, cx, 536, '900 13.5px Verdana, sans-serif', P.goldDeep, 'center');
    }
  }
  button(ctx, list, 'board', cx - 316, 592, 300, 56, t('toBoard'), { primary: true, size: 16 });
  button(ctx, list, 'hangar', cx + 16, 592, 300, 56, t('toHangar'), { size: 16 });
}

function hudKt(ms) { return Math.max(0, Math.round(ms * 1.944)); }

// Re-exported for main.js convenience.
export { drawGauge };
export function screenDraw(screen) {
  return {
    title: drawTitle, board: drawBoard, hangar: drawHangar, controls: drawControls,
    howto: drawHowTo, challenges: drawChallenges, stats: drawStats,
    settings: drawSettings, pause: drawPause, receipt: drawReceipt,
  }[screen] || null;
}

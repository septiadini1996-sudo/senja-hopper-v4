// Rendering: a pseudo-3D chase view over a golden-hour archipelago. The NEW
// camera (owner order) floats above and behind the plane, which sits in the
// lower-centre third at about a quarter of the frame width — the world is
// the star: wide FOV, layered parallax sea streaks, living islands, lit-rim
// clouds, sun glitter, storm cells with rain shafts. Every icon is drawn,
// nothing is an emoji. HUD numbers are formatted in exactly one place
// (hudKnots / hudFeet) so a readout can never glitch into nonsense.

import { VIEW, PALETTE as P } from './config.js';
import { clamp, lerp } from './rng.js';
import { STICK, THROTTLE_SLIDER, TOUCH_ZONES, GYRO_THR_ZONES, PAUSE_BUTTON, schemeById } from './controls.js';
import { stormCentreAt } from './world.js';
import { t, getLang } from './i18n.js';

export const FOCAL = 640;
export const HORIZON = 318;
export const PLANE_X = VIEW.cx;
export const PLANE_Y = 496;

/** Airspeed readout: metres/second -> knots, always a plain integer. */
export function hudKnots(speedMs) {
  return Math.max(0, Math.round(speedMs * 1.944));
}
/** Altitude readout: metres -> feet, always a plain integer. */
export function hudFeet(altM) {
  return Math.max(0, Math.round(altM * 3.281));
}

export function createCamera() {
  return { x: 0, z: -40, alt: 14, heading: 0 };
}

/** Spring the camera after the plane: lag, lean into banks, look ahead. */
export function updateCamera(cam, f, dt) {
  const k = Math.min(1, dt * 3.2);
  const backX = f.x - Math.sin(f.heading) * 40;
  const backZ = f.z - Math.cos(f.heading) * 40;
  cam.x = lerp(cam.x, backX, k);
  cam.z = lerp(cam.z, backZ, k);
  cam.alt = lerp(cam.alt, f.alt + 12.5, Math.min(1, dt * 2.6));
  let dh = f.heading + f.bankVis * 0.16 - cam.heading;
  while (dh > Math.PI) dh -= Math.PI * 2;
  while (dh < -Math.PI) dh += Math.PI * 2;
  cam.heading += dh * Math.min(1, dt * 2.8);
  return cam;
}

/** Project a world point through the camera; null when behind. */
export function project(cam, x, y, z) {
  const dx = x - cam.x, dz = z - cam.z;
  const sin = Math.sin(cam.heading), cos = Math.cos(cam.heading);
  const rx = dx * cos - dz * sin;
  const rz = dx * sin + dz * cos;
  if (rz < 4) return null;
  const s = FOCAL / rz;
  return { x: VIEW.cx + rx * s, y: HORIZON + (cam.alt - y) * s, s, z: rz };
}

function hash2(a, b) {
  let h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/* ------------------------------- sky & sea ------------------------------ */

function drawSky(ctx, time) {
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 90);
  g.addColorStop(0, P.deepSky);
  g.addColorStop(0.45, P.skyHigh);
  g.addColorStop(0.75, P.skyMid);
  g.addColorStop(1, P.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, HORIZON + 90);
  // Sun, low at the right, with a layered glow.
  const sx = 1010, sy = 208;
  const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 240);
  glow.addColorStop(0, 'rgba(255, 220, 140, 0.85)');
  glow.addColorStop(0.25, 'rgba(255, 179, 71, 0.38)');
  glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 260, sy - 260, 520, 520);
  ctx.fillStyle = P.sunCore;
  ctx.beginPath(); ctx.arc(sx, sy, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 243, 196, 0.5)';
  ctx.beginPath(); ctx.arc(sx, sy, 46, 0, Math.PI * 2); ctx.fill();
}

function drawSea(ctx, cam, f, time) {
  const g = ctx.createLinearGradient(0, HORIZON, 0, VIEW.height);
  g.addColorStop(0, P.seaLite);
  g.addColorStop(0.25, P.seaMid);
  g.addColorStop(1, P.seaDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, HORIZON, VIEW.width, VIEW.height - HORIZON);
  // Sun glitter path: a shimmering column under the sun.
  ctx.save();
  for (let row = 0; row < 15; row++) {
    const y = HORIZON + 8 + row * row * 1.55;
    if (y > VIEW.height) break;
    const wdt = 26 + row * 15;
    const shimmer = Math.sin(time * 2.4 + row * 1.7) * 8;
    ctx.fillStyle = `rgba(255, 205, 110, ${0.34 - row * 0.016})`;
    const segs = 3 + Math.floor(row / 3);
    for (let sgm = 0; sgm < segs; sgm++) {
      const off = (hash2(row, sgm + Math.floor(time * 2)) - 0.5) * wdt;
      ctx.fillRect(1010 - wdt / 2 + off + shimmer, y, wdt / segs * 0.62, 2.4);
    }
  }
  ctx.restore();
  // Speed streaks: world-anchored foam dashes scrolling with the flight.
  ctx.strokeStyle = 'rgba(232, 246, 239, 0.35)';
  ctx.lineWidth = 2;
  const speedBoost = clamp(f.speed / 40, 0, 1.4);
  for (let gz = 0; gz < 16; gz++) {
    const wz = Math.floor(cam.z / 55) * 55 + gz * 55 + 30;
    for (let gx = -6; gx <= 6; gx++) {
      const wx = gx * 95 + (hash2(gx, wz) - 0.5) * 60;
      const p1 = project(cam, wx, 0, wz);
      if (!p1 || p1.y < HORIZON + 4 || p1.y > VIEW.height) continue;
      const len = (6 + hash2(wz, gx) * 16) * p1.s * (0.5 + speedBoost);
      ctx.globalAlpha = clamp(p1.s * 0.10, 0.05, 0.4);
      ctx.beginPath(); ctx.moveTo(p1.x - len / 2, p1.y); ctx.lineTo(p1.x + len / 2, p1.y); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/* -------------------------------- clouds -------------------------------- */

function cloudPuff(ctx, x, y, s, tone, rim) {
  ctx.fillStyle = tone;
  const blobs = [[0, 0, 1], [-0.8, 0.16, 0.66], [0.8, 0.14, 0.72], [-0.35, -0.3, 0.6], [0.4, -0.26, 0.62]];
  for (const [bx, by, br] of blobs) {
    ctx.beginPath(); ctx.arc(x + bx * s, y + by * s * 0.55, br * s * 0.5, 0, Math.PI * 2); ctx.fill();
  }
  if (rim) {
    ctx.strokeStyle = rim;
    ctx.lineWidth = Math.max(1, s * 0.028);
    ctx.beginPath(); ctx.arc(x, y - s * 0.18, s * 0.52, Math.PI * 1.08, Math.PI * 1.72); ctx.stroke();
  }
}

function drawClouds(ctx, cam, time, back) {
  for (let i = 0; i < 14; i++) {
    const band = Math.floor(cam.z / 2600);
    const wz = (band + Math.floor(i / 5)) * 2600 + hash2(i, 3) * 2400 + 500;
    const wx = (hash2(i, 7) - 0.5) * 3600;
    const alt = 130 + hash2(i, 11) * 90;
    const p = project(cam, wx, alt, wz);
    if (!p || p.x < -260 || p.x > VIEW.width + 260) continue;
    const s = clamp(p.s * 60, 6, back ? 88 : 84);
    cloudPuff(ctx, p.x, p.y, s, back ? 'rgba(146, 116, 182, 0.42)' : 'rgba(255, 214, 170, 0.92)', 'rgba(255, 240, 200, 0.65)');
  }
}

/* -------------------------------- islands ------------------------------- */

function drawIsland(ctx, cam, wx, wz, island, opts) {
  const p = project(cam, wx, 0, wz);
  if (!p) return;
  const s = p.s;
  // Too close to the camera an island becomes a frame-swallowing blob —
  // it is beside/behind us by then, so it simply leaves the painting.
  if (s > 1.02) return;
  const w = (opts.width || 560) * s;
  const h = w * 0.30;
  if (p.x + w < 0 || p.x - w > VIEW.width || p.y < HORIZON - 40) return;
  // Beach: a warm sand crescent low on the near shore, then the green body.
  ctx.fillStyle = P.sand;
  ctx.beginPath(); ctx.ellipse(p.x, p.y + h * 0.22, w, h * 0.92, 0, 0, Math.PI * 2); ctx.fill();
  const gg = ctx.createLinearGradient(p.x, p.y - h, p.x, p.y + h * 0.4);
  gg.addColorStop(0, P.leafLite); gg.addColorStop(1, P.leaf);
  ctx.fillStyle = gg;
  ctx.beginPath(); ctx.ellipse(p.x, p.y - h * 0.14, w * 0.86, h * 0.78, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(46, 125, 79, 0.9)';
  ctx.beginPath(); ctx.ellipse(p.x - w * 0.2, p.y - h * (0.5 + island.hill * 0.5), w * 0.4, h * 0.5, -0.2, 0, Math.PI * 2); ctx.fill();
  // Palms: trunk + fronds, only when the island is big enough to read.
  if (s > 0.14) {
    const n = Math.min(island.palms, 14);
    ctx.strokeStyle = P.wood; ctx.lineWidth = Math.max(1, 3.4 * s);
    for (let i = 0; i < n; i++) {
      const px = p.x + (hash2(i, wx) - 0.5) * w * 1.3;
      const py = p.y - h * 0.2 - hash2(i, wz) * h * 0.5;
      const ph = 26 * s * (0.7 + hash2(i, 5) * 0.6);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.quadraticCurveTo(px + 3 * s, py - ph * 0.6, px + 6 * s, py - ph); ctx.stroke();
      ctx.strokeStyle = P.leaf;
      ctx.lineWidth = Math.max(1, 2.2 * s);
      for (let fr = 0; fr < 5; fr++) {
        const a = -0.4 - fr * 0.5;
        ctx.beginPath(); ctx.moveTo(px + 6 * s, py - ph);
        ctx.quadraticCurveTo(px + 6 * s + Math.cos(a) * ph * 0.5, py - ph + Math.sin(a) * ph * 0.4, px + 6 * s + Math.cos(a) * ph * 0.8, py - ph + ph * 0.35);
        ctx.stroke();
      }
      ctx.strokeStyle = P.wood; ctx.lineWidth = Math.max(1, 3.4 * s);
    }
  }
  // Village: tiny huts with terracotta roofs along the beach.
  if (s > 0.2) {
    const n = Math.min(island.village, 7);
    for (let i = 0; i < n; i++) {
      const hx = p.x + (hash2(i, 21) - 0.5) * w * 1.15;
      const hy = p.y + h * 0.18 + hash2(i, 22) * h * 0.2;
      const hw = 15 * s, hh = 9 * s;
      ctx.fillStyle = P.paper; ctx.fillRect(hx - hw / 2, hy - hh, hw, hh);
      ctx.fillStyle = P.roof;
      ctx.beginPath(); ctx.moveTo(hx - hw * 0.7, hy - hh); ctx.lineTo(hx, hy - hh * 1.9); ctx.lineTo(hx + hw * 0.7, hy - hh); ctx.closePath(); ctx.fill();
    }
  }
}

/** The destination water strip: edge lights + a centreline, runway ahead. */
function drawStrip(ctx, cam, leg) {
  const z0 = leg.distance - 190, z1 = leg.distance + 150;
  const corners = [
    project(cam, -17, 0, z0), project(cam, 17, 0, z0),
    project(cam, 17, 0, z1), project(cam, -17, 0, z1),
  ];
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = 'rgba(18, 64, 84, 0.85)';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y); ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y); ctx.lineTo(corners[3].x, corners[3].y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(254, 246, 228, 0.75)';
  ctx.setLineDash([14, 12]);
  ctx.lineWidth = 2.4;
  const a = project(cam, 0, 0, z0), b = project(cam, 0, 0, z1);
  if (a && b) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
  for (let i = 0; i <= 6; i++) {
    const z = z0 + (z1 - z0) * (i / 6);
    for (const x of [-19, 19]) {
      const p = project(cam, x, 0, z);
      if (!p) continue;
      ctx.fillStyle = P.gold;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 2.4, 1, 4.4), 0, Math.PI * 2); ctx.fill();
    }
  }
}

/* ------------------------------ storms/rings ---------------------------- */

function drawStorm(ctx, cam, cell, time) {
  const c = stormCentreAt(cell, time);
  const base = project(cam, c.x, 0, c.z);
  if (!base) return;
  const top = project(cam, c.x, cell.top, c.z);
  const w = cell.r * base.s * 1.12;
  // Rain shaft first, so the cloud sits on it.
  ctx.save();
  ctx.strokeStyle = 'rgba(190, 200, 235, 0.38)';
  ctx.lineWidth = Math.max(1, base.s * 1.6);
  for (let i = 0; i < 16; i++) {
    const rx = base.x + (hash2(i, cell.z) - 0.5) * w * 1.25;
    const sway = Math.sin(time * 3 + i) * 4;
    ctx.beginPath(); ctx.moveTo(rx, base.y - w * 0.42); ctx.lineTo(rx + sway - 6, base.y + 4); ctx.stroke();
  }
  ctx.restore();
  const cy = (top ? top.y : base.y - w) - w * 0.10;
  for (let layer = 0; layer < 3; layer++) {
    cloudPuff(ctx, base.x + (layer - 1) * w * 0.16, cy + layer * w * 0.16, w * (0.85 - layer * 0.14),
      layer === 0 ? 'rgba(58, 50, 96, 0.92)' : 'rgba(84, 72, 124, 0.88)', null);
  }
  // No rim arc on the storm: in flat illustration a floating arc reads as
  // a rainbow. The lit rims belong to the friendly clouds only.
  if (hash2(Math.floor(time * 1.4), cell.z) > 0.93) {
    ctx.strokeStyle = 'rgba(255, 244, 180, 0.9)';
    ctx.lineWidth = 2.4;
    const lx = base.x + (hash2(cell.z, 9) - 0.5) * w;
    ctx.beginPath(); ctx.moveTo(lx, cy + w * 0.3); ctx.lineTo(lx - 8, base.y - w * 0.4); ctx.lineTo(lx + 3, base.y - w * 0.38); ctx.lineTo(lx - 10, base.y); ctx.stroke();
  }
}

function drawRing(ctx, cam, ring, time) {
  const p = project(cam, ring.x, ring.alt, ring.z);
  if (!p) return;
  const r = ring.r * p.s;
  if (r < 3 || p.x + r < 0 || p.x - r > VIEW.width) return;
  const scored = ring.scored === 'centre' || ring.scored === 'thread';
  const pulse = 1 + Math.sin(time * 3.2) * 0.02;
  ctx.save();
  ctx.globalAlpha = ring.scored === 'missed' ? 0.25 : scored ? 0.45 : 0.96;
  ctx.strokeStyle = scored ? P.seaLite : P.gold;
  ctx.lineWidth = clamp(r * 0.13, 1.6, 9);
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 243, 196, 0.85)';
  ctx.lineWidth = clamp(r * 0.045, 1, 3.4);
  ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawBirds(ctx, cam, flock, time) {
  const p = project(cam, flock.x + Math.sin(time * 0.4) * 20, flock.alt, flock.z);
  if (!p) return;
  ctx.strokeStyle = 'rgba(29, 20, 48, 0.8)';
  ctx.lineWidth = clamp(p.s * 1.8, 0.8, 2.2);
  for (let i = 0; i < 5; i++) {
    const bx = p.x + (i - 2) * p.s * 15;
    const by = p.y + Math.abs(i - 2) * p.s * 6 + Math.sin(time * 9 + i) * 2;
    const w = p.s * 8 * (1 + Math.sin(time * 9 + i) * 0.25);
    ctx.beginPath();
    ctx.moveTo(bx - w, by - w * 0.4); ctx.quadraticCurveTo(bx - w * 0.3, by + w * 0.3, bx, by);
    ctx.quadraticCurveTo(bx + w * 0.3, by + w * 0.3, bx + w, by - w * 0.4);
    ctx.stroke();
  }
}

/* --------------------------------- plane -------------------------------- */

function drawPlaneShadow(ctx, cam, f) {
  // The water point that reads as "below the plane" on screen lies a little
  // ahead of it — the point directly underneath is behind the frame's foot.
  const ground = project(cam, f.x, 0, f.z + 118);
  if (!ground) return;
  const shrink = clamp(1 - f.alt / 150, 0.3, 1);
  ctx.fillStyle = `rgba(6, 30, 40, ${0.32 * shrink})`;
  ctx.beginPath();
  ctx.ellipse(ground.x, ground.y, 130 * shrink + 16, 17 * shrink + 3, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** The hero: a dimensionally shaded seaplane, rear three-quarter view. */
export function drawPlane(ctx, f, time) {
  const bob = f.airborne ? Math.sin(time * 2.1) * 2.2 : 0;
  const x = PLANE_X - f.bankVis * 26;
  const y = PLANE_Y - f.pitchVis * 16 + bob;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(f.bankVis * 0.40);
  const W = 308; // about a quarter of the frame — the world stays the star
  const u = W / 300;

  // Water spray while planing on the step.
  if (f.onWater && f.speed > 5) {
    ctx.strokeStyle = 'rgba(232, 246, 239, 0.7)';
    ctx.lineWidth = 3 * u;
    for (let i = 0; i < 6; i++) {
      const sx = (i - 2.5) * 22 * u;
      const len = (30 + hash2(i, Math.floor(time * 14)) * 46) * u * clamp(f.speed / 24, 0.3, 1.3);
      ctx.beginPath(); ctx.moveTo(sx, 96 * u); ctx.lineTo(sx * 1.7, 96 * u + len * 0.42); ctx.stroke();
    }
  }

  // Floats with highlights.
  for (const side of [-1, 1]) {
    const fx = side * 62 * u;
    const fg = ctx.createLinearGradient(fx, 70 * u, fx, 102 * u);
    fg.addColorStop(0, '#ffe9b8'); fg.addColorStop(0.5, P.goldDeep); fg.addColorStop(1, '#9c4f1d');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(fx - 34 * u, 84 * u); ctx.lineTo(fx + 30 * u, 84 * u);
    ctx.lineTo(fx + 22 * u, 100 * u); ctx.lineTo(fx - 24 * u, 100 * u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(fx - 30 * u, 86 * u, 54 * u, 3.4 * u);
    ctx.strokeStyle = 'rgba(29, 20, 48, 0.65)'; ctx.lineWidth = 3 * u;
    ctx.beginPath(); ctx.moveTo(fx - 8 * u, 84 * u); ctx.lineTo(fx - 16 * u, 40 * u); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx + 10 * u, 84 * u); ctx.lineTo(fx + 14 * u, 40 * u); ctx.stroke();
  }

  // Tailplane + fin.
  ctx.fillStyle = P.coralDeep;
  ctx.beginPath();
  ctx.moveTo(-96 * u, -52 * u); ctx.lineTo(96 * u, -52 * u); ctx.lineTo(78 * u, -34 * u); ctx.lineTo(-78 * u, -34 * u);
  ctx.closePath(); ctx.fill();
  const fin = ctx.createLinearGradient(0, -128 * u, 0, -50 * u);
  fin.addColorStop(0, P.coral); fin.addColorStop(1, P.coralDeep);
  ctx.fillStyle = fin;
  ctx.beginPath();
  ctx.moveTo(-9 * u, -52 * u); ctx.lineTo(0, -126 * u); ctx.lineTo(13 * u, -118 * u); ctx.lineTo(11 * u, -52 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = P.cream;
  ctx.fillRect(-2 * u, -116 * u, 8 * u, 30 * u);

  // Prop blur from behind: a slim translucent ellipse wider than the body,
  // peeking out at both sides of the nacelle line.
  const blur = 0.10 + Math.abs(Math.sin(time * 41)) * 0.05;
  ctx.fillStyle = `rgba(40, 30, 20, ${blur * clamp(f.throttle + 0.2, 0, 1)})`;
  ctx.beginPath(); ctx.ellipse(0, -40 * u, 63 * u, 6.5 * u, 0, 0, Math.PI * 2); ctx.fill();

  // Fuselage: gradient body, panel lines, belly shading.
  const body = ctx.createLinearGradient(0, -70 * u, 0, 92 * u);
  body.addColorStop(0, '#fff6dd'); body.addColorStop(0.45, '#ffd98f');
  body.addColorStop(0.78, P.goldDeep); body.addColorStop(1, '#a34d1c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, 92 * u);
  ctx.bezierCurveTo(-58 * u, 78 * u, -64 * u, 6 * u, -46 * u, -38 * u);
  ctx.bezierCurveTo(-34 * u, -66 * u, 34 * u, -66 * u, 46 * u, -38 * u);
  ctx.bezierCurveTo(64 * u, 6 * u, 58 * u, 78 * u, 0, 92 * u);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120, 62, 20, 0.4)'; ctx.lineWidth = 1.6 * u;
  for (const py of [-18, 8, 36]) {
    ctx.beginPath(); ctx.moveTo(-52 * u, py * u); ctx.quadraticCurveTo(0, (py + 10) * u, 52 * u, py * u); ctx.stroke();
  }
  ctx.fillStyle = P.coral;
  ctx.fillRect(-57 * u, -30 * u, 114 * u, 9 * u);

  // Wing across the top with struts and nav lights.
  const wing = ctx.createLinearGradient(-150 * u, 0, 150 * u, 0);
  wing.addColorStop(0, P.coralDeep); wing.addColorStop(0.5, P.coral); wing.addColorStop(1, P.coralDeep);
  ctx.fillStyle = wing;
  ctx.beginPath();
  ctx.moveTo(-152 * u, -64 * u); ctx.lineTo(152 * u, -64 * u); ctx.lineTo(138 * u, -44 * u); ctx.lineTo(-138 * u, -44 * u);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-150 * u, -64 * u, 300 * u, 4 * u);
  ctx.strokeStyle = 'rgba(29, 20, 48, 0.55)'; ctx.lineWidth = 3.4 * u;
  ctx.beginPath(); ctx.moveTo(-40 * u, -46 * u); ctx.lineTo(-26 * u, -6 * u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(40 * u, -46 * u); ctx.lineTo(26 * u, -6 * u); ctx.stroke();
  ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.arc(-148 * u, -52 * u, 4.4 * u, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5aff8a'; ctx.beginPath(); ctx.arc(148 * u, -52 * u, 4.4 * u, 0, Math.PI * 2); ctx.fill();

  // Canopy glass with a sky reflection streak.
  const glass = ctx.createLinearGradient(0, -64 * u, 0, -18 * u);
  glass.addColorStop(0, '#bfe8ff'); glass.addColorStop(0.4, '#3d6f9e'); glass.addColorStop(1, '#1d3550');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-23 * u, -24 * u); ctx.quadraticCurveTo(-21 * u, -60 * u, 0, -64 * u);
  ctx.quadraticCurveTo(21 * u, -60 * u, 23 * u, -24 * u); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.beginPath();
  ctx.moveTo(-13 * u, -24 * u); ctx.quadraticCurveTo(-10 * u, -50 * u, -3 * u, -55 * u);
  ctx.lineTo(2 * u, -55 * u); ctx.quadraticCurveTo(-4 * u, -48 * u, -6 * u, -24 * u); ctx.closePath(); ctx.fill();

  // (No nacelle drawn: from dead astern the engine is on the far side of
  // the airframe; the prop blur behind the body already tells that story.)
  ctx.restore();
}

/* ---------------------------------- HUD --------------------------------- */

export function drawGauge(ctx, x, y, r, label, valueText, frac, needleFrac, warn) {
  ctx.save();
  ctx.fillStyle = 'rgba(16, 11, 32, 0.78)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = warn ? P.bad : 'rgba(254, 246, 228, 0.55)';
  ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(254, 246, 228, 0.6)';
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
    ctx.lineTo(x + Math.cos(a) * (r - 2.5), y + Math.sin(a) * (r - 2.5));
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(needleFrac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * (r - 9), y + Math.sin(na) * (r - 9)); ctx.stroke();
  ctx.fillStyle = P.cream; ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = P.cream;
  ctx.font = `900 ${Math.round(r * 0.42)}px Verdana, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(valueText, x, y + r * 0.62);
  ctx.fillStyle = P.muted;
  ctx.font = `700 ${Math.round(r * 0.26)}px Verdana, sans-serif`;
  ctx.fillText(label, x, y + r * 0.88);
  ctx.restore();
}

export function drawControlIcon(ctx, id, x, y, s, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.6, s * 0.07);
  if (id === 'keyboard') {
    ctx.strokeRect(x - s, y - s * 0.55, s * 2, s * 1.1);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) ctx.fillRect(x - s * 0.8 + c * s * 0.42, y - s * 0.34 + r * s * 0.4, s * 0.26, s * 0.2);
  } else if (id === 'joystick') {
    ctx.beginPath(); ctx.moveTo(x, y + s * 0.7); ctx.lineTo(x, y - s * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - s * 0.45, s * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, y + s * 0.78, s * 0.8, s * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (id === 'touch') {
    ctx.beginPath(); ctx.arc(x - s * 0.4, y, s * 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + s * 0.45, y, s * 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - s * 0.4, y); ctx.lineTo(x - s * 0.4, y - s * 0.2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + s * 0.45, y); ctx.lineTo(x + s * 0.45, y + s * 0.2); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(x, y, s * 0.72, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.72, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, s * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - s * 0.95, y - s * 0.5); ctx.lineTo(x - s * 0.7, y - s * 0.85); ctx.lineTo(x - s * 0.45, y - s * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + s * 0.95, y - s * 0.5); ctx.lineTo(x + s * 0.7, y - s * 0.85); ctx.lineTo(x + s * 0.45, y - s * 0.5); ctx.stroke();
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h, r) {
  ctx.fillStyle = P.panel;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.strokeStyle = 'rgba(254, 246, 228, 0.28)';
  ctx.lineWidth = 1.4; ctx.stroke();
}

function bar(ctx, x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(254,246,228,0.16)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) { ctx.beginPath(); ctx.roundRect(x, y, w * clamp(frac, 0, 1), h, h / 2); ctx.fill(); }
  ctx.fillStyle = P.cream;
  ctx.font = '700 11px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 4);
}

/** Guidance cue: tells a human pilot exactly what to do next. */
export function guidanceCue(f, opts) {
  if (f.landed || f.ditched) return null;
  if (f.stall) return { text: t('cueStall'), color: P.bad };
  if (f.onWater && f.throttle < 0.85) return { text: t('cueThrottle'), color: P.gold };
  if (f.onWater && f.speed >= 17) return { text: t('cuePullUp'), color: P.good };
  if (f.onWater) return { text: t('cueSpeed'), color: P.cream };
  if (f.alt < 26 && f.climb <= 0.5) return { text: t('cueClimb'), color: P.gold };
  if (f.fuel < opts.fuelCapacity * 0.2) return { text: t('cueLowFuel'), color: P.bad };
  return null;
}

export function drawFlight(ctx, view) {
  const { flight: f, leg, cam, time, bare } = view;
  drawSky(ctx, time);
  drawSea(ctx, cam, f, time);
  drawClouds(ctx, cam, time, true);
  // Islands live BESIDE the route, never on it: a home islet to port, the
  // destination ahead, and small islets alternating along the way.
  drawIsland(ctx, cam, -700, 520, leg.origin, { width: 520 });
  drawIsland(ctx, cam, 340, leg.distance + 720, leg.dest, { width: 660 });
  for (let i = 0; i < 5; i++) {
    const wz = 1100 + i * Math.max(760, leg.distance / 4.4);
    drawIsland(ctx, cam, i % 2 ? 760 : -820, wz, leg.origin, { width: 360 });
  }
  drawStrip(ctx, cam, leg);
  for (const cell of leg.storms) drawStorm(ctx, cam, cell, time);
  for (const ring of leg.rings) drawRing(ctx, cam, ring, time);
  for (const flock of leg.flocks) drawBirds(ctx, cam, flock, time);
  drawClouds(ctx, cam, time, false);
  drawPlaneShadow(ctx, cam, f);
  drawPlane(ctx, f, time);
  if (bare) return;
  drawHUD(ctx, view);
}

function drawHUD(ctx, view) {
  const { flight: f, leg, opts, time } = view;
  const ticket = leg.ticket;
  // Ticket banner, top centre.
  panel(ctx, 330, 14, 620, 56, 12);
  ctx.fillStyle = P.cream;
  ctx.font = '900 17px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${getLang() === 'id' ? ticket.cargoId : ticket.cargo} — ${ticket.customer}`, VIEW.cx, 40);
  ctx.fillStyle = P.muted;
  ctx.font = '700 12.5px Verdana, sans-serif';
  ctx.fillText(`${leg.origin.name} → ${leg.dest.name} · Rp ${ticket.pay}`, VIEW.cx, 60);
  // Countdown pill.
  const left = Math.max(0, Math.ceil(ticket.deadline - f.time));
  const urgent = left < 20 && !f.landed;
  ctx.fillStyle = urgent ? 'rgba(217, 79, 48, 0.9)' : P.panel;
  ctx.beginPath(); ctx.roundRect(972, 14, 96, 56, 12); ctx.fill();
  ctx.fillStyle = P.cream;
  ctx.font = '900 21px Verdana, sans-serif';
  ctx.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 1020, 50);
  // Pause button (hit-tested in main before any scheme routing).
  ctx.fillStyle = P.panel;
  ctx.beginPath(); ctx.roundRect(PAUSE_BUTTON.x, PAUSE_BUTTON.y, PAUSE_BUTTON.w, PAUSE_BUTTON.h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(254,246,228,0.4)'; ctx.stroke();
  ctx.fillStyle = P.cream;
  ctx.fillRect(PAUSE_BUTTON.x + 22, PAUSE_BUTTON.y + 15, 7, 26);
  ctx.fillRect(PAUSE_BUTTON.x + 37, PAUSE_BUTTON.y + 15, 7, 26);
  // Cash + day, top-left.
  ctx.textAlign = 'left';
  ctx.fillStyle = P.cream;
  ctx.font = '900 17px Verdana, sans-serif';
  ctx.fillText(`Rp ${view.cash}`, 24, 40);
  ctx.fillStyle = P.muted;
  ctx.font = '700 12px Verdana, sans-serif';
  ctx.fillText(`${t('day')} ${view.day} · ${leg.origin.name}`, 24, 60);
  // Dial cluster, bottom-left.
  const hdg = ((f.heading * 180 / Math.PI) % 360 + 360) % 360;
  drawGauge(ctx, 66, 596, 44, 'KT', String(hudKnots(f.speed)), 0, f.speed / opts.maxSpeed, false);
  drawGauge(ctx, 168, 596, 44, 'FT', String(hudFeet(f.alt)), 0, f.alt / 130, f.stall);
  drawGauge(ctx, 270, 596, 44, 'HDG', String(Math.round(hdg)).padStart(3, '0'), 0, hdg / 360, false);
  // Fuel / hull / throttle, bottom-right.
  bar(ctx, 1052, 640, 200, 13, f.fuel / opts.fuelCapacity, f.fuel < opts.fuelCapacity * 0.2 ? P.bad : P.seaLite, t('hudFuel'));
  bar(ctx, 1052, 676, 200, 13, f.hull / opts.maxHull, f.hull < 40 ? P.bad : P.good, t('hudHull'));
  bar(ctx, 836, 676, 200, 13, f.throttle, P.gold, t('hudThrottle'));
  ctx.fillStyle = P.cream;
  ctx.font = '900 14px Verdana, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${t('hudRings')} Rp ${f.ringScore}`, 1252, 622);
  // Scheme chip.
  const scheme = schemeById(view.scheme);
  ctx.fillStyle = P.panel;
  ctx.beginPath(); ctx.roundRect(836, 596, 200, 34, 9); ctx.fill();
  drawControlIcon(ctx, scheme.id, 858, 613, 11, P.gold);
  ctx.fillStyle = P.cream;
  ctx.font = '900 13px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(scheme.name, 878, 618);
  // Altitude ribbon: a moving tape at the right edge.
  ctx.save();
  ctx.fillStyle = 'rgba(16, 11, 32, 0.55)';
  ctx.fillRect(1270 - 44, 150, 40, 300);
  ctx.fillStyle = P.cream;
  ctx.font = '700 10px Verdana, sans-serif';
  ctx.textAlign = 'right';
  for (let m = 0; m <= 130; m += 10) {
    const y = 300 - (m - f.alt) * 2.2;
    if (y < 155 || y > 445) continue;
    ctx.fillText(String(hudFeet(m)), 1262, y + 3);
    ctx.fillRect(1266, y, 6, 1.4);
  }
  ctx.fillStyle = P.gold;
  ctx.beginPath(); ctx.moveTo(1226, 300); ctx.lineTo(1240, 292); ctx.lineTo(1240, 308); ctx.closePath(); ctx.fill();
  ctx.restore();
  // Guidance cue + popups.
  const cue = guidanceCue(f, opts);
  if (cue) {
    ctx.font = '900 24px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(16,11,32,0.65)';
    const wdt = ctx.measureText(cue.text).width + 44;
    ctx.beginPath(); ctx.roundRect(VIEW.cx - wdt / 2, 96, wdt, 44, 12); ctx.fill();
    ctx.fillStyle = cue.color;
    ctx.fillText(cue.text, VIEW.cx, 126);
  }
  ctx.font = '900 22px Verdana, sans-serif';
  ctx.textAlign = 'center';
  for (const pop of view.popups) {
    ctx.globalAlpha = clamp(pop.ttl, 0, 1);
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.text, VIEW.cx, 210 - (1.6 - pop.ttl) * 46);
  }
  ctx.globalAlpha = 1;
  if (time % 1.4 < 0.7 && f.stall) {
    ctx.fillStyle = P.bad;
    ctx.font = '900 19px Verdana, sans-serif';
    ctx.fillText(t('stall'), VIEW.cx, 168);
  }
}

/** On-screen controls for the pointer schemes, drawn over the flight. */
export function drawSchemeControls(ctx, view) {
  const controls = view.controls;
  if (!controls || view.screen !== 'flight') return;
  const scheme = view.scheme;
  if (scheme === 'joystick') {
    const st = controls.stickState();
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = 'rgba(13, 24, 43, 0.55)';
    ctx.beginPath(); ctx.arc(STICK.x, STICK.y, STICK.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = P.cream; ctx.lineWidth = 2; ctx.stroke();
    const kx = STICK.x + clamp(st.dx, -STICK.r, STICK.r) * 0.72;
    const ky = STICK.y + clamp(st.dy, -STICK.r, STICK.r) * 0.72;
    const kg = ctx.createRadialGradient(kx - 8, ky - 8, 4, kx, ky, STICK.knob);
    kg.addColorStop(0, '#ffd9a0'); kg.addColorStop(1, P.coralDeep);
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(kx, ky, STICK.knob, 0, Math.PI * 2); ctx.fill();
    const sl = THROTTLE_SLIDER;
    ctx.fillStyle = 'rgba(13, 24, 43, 0.55)';
    ctx.beginPath(); ctx.roundRect(sl.x - 16, sl.y - 26, sl.w + 32, sl.h + 58, 14); ctx.fill();
    ctx.fillStyle = P.muted;
    ctx.font = '900 11px Verdana, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('THR', sl.x + sl.w / 2, sl.y - 10);
    ctx.fillStyle = 'rgba(254,246,228,0.25)';
    ctx.beginPath(); ctx.roundRect(sl.x + sl.w / 2 - 4, sl.y, 8, sl.h, 4); ctx.fill();
    const val = controls.sliderState().value !== null && controls.sliderState().value !== undefined
      ? controls.sliderState().value : view.flight.throttle;
    const hy = sl.y + (1 - val) * sl.h;
    ctx.fillStyle = P.gold;
    ctx.beginPath(); ctx.roundRect(sl.x - 4, hy - 11, sl.w + 8, 22, 8); ctx.fill();
    ctx.restore();
  } else if (scheme === 'touch' || scheme === 'gyro') {
    const zones = controls.touchState();
    const list = scheme === 'touch' ? TOUCH_ZONES : GYRO_THR_ZONES;
    ctx.save();
    for (const z of list) {
      ctx.fillStyle = zones[z.id] ? 'rgba(255, 183, 3, 0.5)' : 'rgba(13, 24, 43, 0.5)';
      ctx.beginPath(); ctx.roundRect(z.x, z.y, z.w, z.h, 16); ctx.fill();
      ctx.strokeStyle = 'rgba(254,246,228,0.6)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = P.cream;
      ctx.font = z.label.length > 2 ? '900 16px Verdana, sans-serif' : '900 24px Verdana, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(z.label === 'L' ? '◀' : z.label === 'R' ? '▶' : z.label === 'UP' ? '▲' : z.label === 'DN' ? '▼' : z.label, z.x + z.w / 2, z.y + z.h / 2 + 8);
    }
    ctx.restore();
    if (scheme === 'gyro') {
      ctx.fillStyle = P.panelSoft;
      ctx.beginPath(); ctx.roundRect(VIEW.cx - 150, 556, 300, 36, 10); ctx.fill();
      drawControlIcon(ctx, 'gyro', VIEW.cx - 126, 574, 13, P.gold);
      ctx.fillStyle = P.cream;
      ctx.font = '900 12px Verdana, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(controls.gyroCalibrated() ? t('gyroLive') : t('gyroCal'), VIEW.cx - 106, 579);
    }
  }
}

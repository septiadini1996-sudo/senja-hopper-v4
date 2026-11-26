// The archipelago: eight islands on a Bali → Papua chain, the morning ticket
// board, weather (crosswind, gusts, drifting storm cells) and ring courses.
// Everything here is generated from a seed so a leg is reproducible.

import { makeRng, randRange, randPick, clamp } from './rng.js';

export const ISLANDS = [
  { id: 'bali', name: 'BALI', feature: 'Ngurah Rai lagoon strip', palms: 26, village: 7, hill: 0.5 },
  { id: 'penida', name: 'NUSA PENIDA', feature: 'Kelingking cliff strip', palms: 16, village: 4, hill: 0.9 },
  { id: 'lombok', name: 'LOMBOK', feature: 'Senggigi bay strip', palms: 22, village: 6, hill: 0.7 },
  { id: 'sumbawa', name: 'SUMBAWA', feature: 'Tambora shoulder strip', palms: 12, village: 5, hill: 1.0 },
  { id: 'flores', name: 'FLORES', feature: 'Labuan Bajo harbour strip', palms: 18, village: 6, hill: 0.8 },
  { id: 'sulawesi', name: 'SULAWESI', feature: 'Makassar roadstead strip', palms: 20, village: 8, hill: 0.6 },
  { id: 'maluku', name: 'MALUKU', feature: 'Ambon bay strip', palms: 24, village: 5, hill: 0.75 },
  { id: 'papua', name: 'PAPUA', feature: 'Jayapura Sentani strip', palms: 28, village: 6, hill: 0.85 },
];

const CARGO = [
  { cargo: 'CLINIC MEDICINE VIALS', cargoId: 'BOTOL OBAT KLINIK', customer: 'Ibu Ratna', note: 'Keep them level, pilot — the clinic opens at dawn.', noteId: 'Jaga tetap datar, pilot — klinik buka saat fajar.' },
  { cargo: 'A WEDDING DRESS', cargoId: 'GAUN PENGANTIN', customer: 'Made Wirawan', note: 'The ceremony is at sunset. Not a wrinkle, please.', noteId: 'Akadnya saat matahari terbenam. Jangan sampai kusut, ya.' },
  { cargo: 'EXAM PAPERS, SEALED', cargoId: 'SOAL UJIAN, TERSEGEL', customer: 'Pak Guru Danu', note: 'Forty children take their finals tomorrow morning.', noteId: 'Empat puluh anak ujian akhir besok pagi.' },
  { cargo: 'A SICK SEA TURTLE', cargoId: 'PENYU LAUT YANG SAKIT', customer: 'Dr. Sari', note: 'He rides in a tub of seawater. Gentle turns only.', noteId: 'Dia berbaring di bak air laut. Belok pelan-pelan saja.' },
  { cargo: 'BABY SUPPLIES', cargoId: 'PERLENGKAPAN BAYI', customer: 'Bidan Ayu', note: 'Powder, cloth and one very small hat.', noteId: 'Bedak, kain, dan satu topi yang sangat kecil.' },
  { cargo: 'SPICE CRATES — NUTMEG', cargoId: 'PETI REMPAH — PALA', customer: 'Oma Femke', note: 'Worth more than the plane, some days.', noteId: 'Kadang lebih mahal dari pesawatnya.' },
  { cargo: 'SOLAR LAMPS', cargoId: 'LAMPU TENAGA SURYA', customer: 'Kepala Desa Rudi', note: 'The village lights its first street tonight.', noteId: 'Malam ini jalan pertama desa menyala.' },
  { cargo: 'LETTERS HOME', cargoId: 'SURAT UNTUK KELUARGA', customer: 'Sailor Bram', note: 'Three years of post in one canvas sack.', noteId: 'Surat tiga tahun dalam satu karung kanvas.' },
  { cargo: 'A VIOLIN, IN ITS CASE', cargoId: 'BIOLA, DI DALAM KOTAKNYA', customer: 'Nona Laras', note: 'She plays at the harbour festival on Friday.', noteId: 'Dia tampil di festival pelabuhan hari Jumat.' },
  { cargo: 'FRESH ORCHIDS', cargoId: 'ANGGREK SEGAR', customer: 'Ibu Ratna', note: 'For the temple gate — they wilt by noon.', noteId: 'Untuk gerbang pura — layu lewat tengah hari.' },
];

export function islandById(id) {
  return ISLANDS.find((i) => i.id === id) || ISLANDS[0];
}

/** Unlocked islands: the home island plus one per stamp collected. */
export function unlockedIslands(save) {
  return ISLANDS.slice(0, Math.min(ISLANDS.length, 1 + save.stamps.length));
}

export function nextGoal(save) {
  if (save.stamps.length >= ISLANDS.length - 1) return 'Every island stamped — free-fly the chain, legend.';
  const next = ISLANDS[save.stamps.length + 1];
  return `Earn the ${next.name} stamp to open the route east.`;
}

/**
 * Build one flight leg: route geometry in a local frame where the origin
 * strip sits at (0,0) heading 0 (+Z forward) and the destination strip lies
 * straight ahead at `distance`, so the flight model stays simple and the
 * camera math stays honest. Weather and rings are seeded per leg.
 */
export function buildLeg(save, ticket, season) {
  const rng = makeRng(ticket.seed);
  const distance = ticket.distance;
  const stormy = ticket.stormy || season === 3;
  const cellCount = stormy ? 3 : (rng() < 0.55 ? 2 : 1);
  const storms = [];
  for (let i = 0; i < cellCount; i++) {
    storms.push({
      x: randRange(rng, -420, 420),
      z: randRange(rng, distance * 0.2, distance * 0.9),
      r: randRange(rng, 150, 230),
      top: randRange(rng, 130, 190),
      drift: randRange(rng, -3.2, 3.2),
      phase: randRange(rng, 0, Math.PI * 2),
    });
  }
  const rings = [];
  const ringCount = 5;
  for (let i = 0; i < ringCount; i++) {
    rings.push({
      x: randRange(rng, -160, 160),
      z: (distance * (i + 1)) / (ringCount + 1) + randRange(rng, -60, 60),
      alt: randRange(rng, 42, 88),
      r: 26,
      scored: null,
    });
  }
  const flocks = [];
  for (let i = 0; i < 3; i++) {
    flocks.push({
      x: randRange(rng, -300, 300),
      z: randRange(rng, distance * 0.15, distance * 0.95),
      alt: randRange(rng, 30, 80),
      drift: randRange(rng, 2, 5),
      squawked: false,
    });
  }
  return {
    ticket,
    distance,
    wind: {
      cross: randRange(rng, -3.5, 3.5) * (season === 2 ? 1.5 : 1),
      gustAmp: stormy ? 3.4 : 1.6,
      gustPhase: randRange(rng, 0, 9),
    },
    storms,
    rings,
    flocks,
    origin: islandById(ticket.from),
    dest: islandById(ticket.to),
  };
}

/** The morning board: three tickets out of the unlocked chain. */
export function morningBoard(save) {
  const rng = makeRng(9000 + save.day * 131 + save.stamps.length * 17);
  const open = unlockedIslands(save);
  const home = open[Math.min(save.islandIndex, open.length - 1)];
  const tickets = [];
  const day5 = save.day >= 5;
  for (let i = 0; i < 3; i++) {
    let destPool = ISLANDS.filter((isl) => isl.id !== home.id);
    // Favour the next unstamped island so the campaign always has a way east.
    const nextIdx = Math.min(ISLANDS.length - 1, save.stamps.length + 1);
    let dest = ISLANDS[nextIdx];
    if (i > 0 || rng() < 0.3) dest = randPick(rng, destPool);
    if (tickets.some((t) => t.to === dest.id)) dest = randPick(rng, destPool);
    const hops = Math.abs(ISLANDS.indexOf(dest) - ISLANDS.indexOf(home));
    const distance = Math.round(2600 + hops * 1150 + randRange(rng, -150, 350));
    const pack = { ...randPick(rng, CARGO) };
    if (day5 && i === 0) {
      pack.cargo = 'CLINIC MEDICINE VIALS'; pack.cargoId = 'BOTOL OBAT KLINIK'; pack.customer = 'Ibu Ratna';
      pack.note = 'The storm took the ferry again. You are the only way, pilot.';
      pack.noteId = 'Badai menenggelamkan feri lagi. Kamulah satu-satunya jalan, pilot.';
    }
    tickets.push({
      id: `d${save.day}-${i}`,
      from: home.id,
      to: dest.id,
      distance,
      cargo: pack.cargo,
      cargoId: pack.cargoId,
      customer: pack.customer,
      note: pack.note,
      noteId: pack.noteId,
      pay: Math.round(120 + hops * 65 + distance / 55),
      deadline: Math.round(distance / 16) + 55,
      seed: Math.floor(randRange(rng, 1, 999999)),
      stormy: day5 && i === 0 ? true : rng() < 0.22,
    });
  }
  return tickets;
}

/** Weather at a point in the leg: gust factor and storm proximity. */
export function weatherAt(leg, x, z, alt, time) {
  const gust = Math.sin(time * 0.7 + leg.wind.gustPhase) * 0.5
    + Math.sin(time * 1.9 + leg.wind.gustPhase * 2) * 0.3;
  let storm = null;
  let stormDepth = 0;
  for (const cell of leg.storms) {
    const cx = cell.x + Math.sin(time * 0.05 + cell.phase) * 30 + cell.drift * (time % 120);
    const d = Math.hypot(x - cx, z - cell.z);
    if (d < cell.r && alt < cell.top) {
      const depth = 1 - d / cell.r;
      if (depth > stormDepth) { stormDepth = depth; storm = cell; }
    }
  }
  return { gust: gust * leg.wind.gustAmp, storm, stormDepth, cross: leg.wind.cross };
}

export function stormCentreAt(cell, time) {
  return {
    x: cell.x + Math.sin(time * 0.05 + cell.phase) * 30 + cell.drift * (time % 120),
    z: cell.z,
  };
}

export function clamp01(v) { return clamp(v, 0, 1); }

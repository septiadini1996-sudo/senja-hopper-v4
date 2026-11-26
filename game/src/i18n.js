// Language: ENGLISH / BAHASA INDONESIA, switched live from SETTINGS and
// persisted in the save. Every player-facing string goes through t() and
// this table — a missing key renders as an empty string in tests so the
// harness can catch it, never as a placeholder in the game. First run picks
// Bahasa Indonesia when the browser locale starts with "id". The staged
// judge screenshots force English inside shots.js, whatever the save says.

let current = 'en';

export function setLang(lang) {
  current = lang === 'id' ? 'id' : 'en';
  return current;
}
export function getLang() { return current; }

export function detectDefaultLang() {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const locale = (nav && (nav.language || (nav.languages && nav.languages[0]))) || 'en';
    return String(locale).toLowerCase().startsWith('id') ? 'id' : 'en';
  } catch (err) {
    return 'en';
  }
}

const STRINGS = {
  en: {
    tagline: 'POS UDARA · GOLDEN-HOUR AIR MAIL',
    newGame: 'NEW GAME', continue: 'CONTINUE', howto: 'HOW TO PLAY', controls: 'CONTROLS',
    challenges: 'CHALLENGES', stats: 'PILOT STATS', settings: 'SETTINGS', hangar: 'HANGAR',
    back: '◀ BACK', day: 'DAY', nextGoal: 'NEXT',
    boardTitle: 'MORNING BOARD', boardSub: 'Pick a ticket — the strip is wet and the sun is low.',
    preflight: 'PRE-FLIGHT', fuelOption: 'EXTRA FUEL', crateOption: 'BONUS CRATE +Rp 60',
    fly: 'FLY ▸', customer: 'for',
    hangarTitle: 'HANGAR — THE CHAIN EAST', hangarSub: 'Stamps open islands. Upgrades make the hard legs kind.',
    upgrade: 'UPGRADE', maxed: 'MAX', engine: 'ENGINE', tank: 'FUEL TANK', hull: 'HULL',
    engineDesc: 'Top speed for the long legs', tankDesc: 'More fuel, fewer worries', hullDesc: 'Storm plating',
    stampEarned: 'STAMP EARNED', routeOpened: 'route opened',
    receiptDelivered: 'DELIVERED', receiptDitched: 'DITCHED',
    gradeSoftness: 'SOFTNESS', gradeCentre: 'CENTRELINE', gradeApproach: 'APPROACH',
    payBase: 'Ticket', payRings: 'Rings', payGrade: 'Grade bonus', payRepair: 'Repairs', payTotal: 'TOTAL PAY',
    ditchedLine: 'The cargo got wet. The customer was kind. The sea was not.',
    toBoard: 'NEXT MORNING ▸', toHangar: 'HANGAR ▸',
    late: 'LATE — pay decayed',
    pauseTitle: 'PAUSED', resume: 'RESUME', quitTitle: 'QUIT TO TITLE',
    pauseSub: 'The engine ticks as it cools.',
    controlsTitle: 'CONTROLS', controlsSub: 'Pick how you fly. Change anytime, even mid-flight from pause.',
    gyroCalibrate: '◎ CALIBRATE NEUTRAL', gyroSens: 'SENSITIVITY',
    kbNote: 'BEST WITH A PHYSICAL KEYBOARD',
    howtoTitle: 'HOW TO PLAY',
    howtoLines: [
      'Take off from the water: full throttle, then pull up at speed.',
      'Thread the golden rings — dead centre pays 250, a thread 100.',
      'Storm cells chew the hull. Steer around them, or climb above.',
      'Land on the lit strip at the far island: slow, centred, gentle.',
      'Stamps open the chain east. Ibu Ratna is counting on you.',
    ],
    schemeHelpKeyboard: ['Arrows / WASD — pitch & bank', 'Q / E — throttle down / up', 'Space — confirm · Esc — pause'],
    schemeHelpJoystick: ['Drag the stick — pitch & bank', 'Slide THR — throttle', 'Mouse or touch both work'],
    schemeHelpTouch: ['Left thumb — pitch & bank buttons', 'Right thumb — THR + / THR −', 'Hold two zones at once freely'],
    schemeHelpGyro: ['Tilt forward / back — pitch', 'Tilt left / right — bank', 'On-screen THR buttons — throttle'],
    challengesTitle: 'CHALLENGES', challengesSub: 'Small honours for a careful pilot.',
    done: 'DONE', statsTitle: 'PILOT STATS',
    statFlights: 'Flights', statDelivered: 'Delivered', statDitched: 'Ditched', statRings: 'Rings threaded',
    statBest: 'Best grade', statEarned: 'Career earnings', statDistance: 'Distance flown',
    settingsTitle: 'SETTINGS', season: 'SEASON (WIND)', seasonNames: ['Calm', 'Breezy', 'Stormy'],
    sound: 'SOUND', music: 'MUSIC', sfx: 'SOUND EFFECTS', language: 'LANGUAGE',
    on: 'ON', off: 'OFF', reset: 'RESET SAVE', resetLine: 'Wipe the pilot, the stamps and the cash.',
    hudFuel: 'FUEL', hudHull: 'HULL', hudThrottle: 'THROTTLE', hudRings: 'RINGS',
    cueThrottle: 'FULL THROTTLE — GAS!', cuePullUp: 'PULL UP!', cueSpeed: 'GAINING SPEED…',
    cueClimb: 'CLIMB!', cueStall: 'STALL — NOSE DOWN', cueLowFuel: 'LOW FUEL',
    stall: 'STALL', gyroLive: 'GYRO LIVE — TILT TO FLY', gyroCal: 'GYRO — NOT CALIBRATED',
    popCentre: 'DEAD CENTRE!', popThread: 'THREADED', popNear: 'NEAR MISS',
    challengeDone: 'CHALLENGE COMPLETE',
    sensCalm: 'CALM', sensStd: 'STD', sensHot: 'HOT',
    useThis: 'USE THIS', active: '● ACTIVE',
    coverBannerFrom: 'BALI → NUSA PENIDA',
  },
  id: {
    tagline: 'POS UDARA · SURAT UDARA JAM EMAS',
    newGame: 'MAIN BARU', continue: 'LANJUTKAN', howto: 'CARA MAIN', controls: 'KONTROL',
    challenges: 'TANTANGAN', stats: 'STATISTIK PILOT', settings: 'PENGATURAN', hangar: 'HANGAR',
    back: '◀ KEMBALI', day: 'HARI', nextGoal: 'TARGET',
    boardTitle: 'PAPAN PAGI', boardSub: 'Pilih tiket — landasan basah dan matahari rendah.',
    preflight: 'PRA-TERBANG', fuelOption: 'BENSIN EKSTRA', crateOption: 'PETI BONUS +Rp 60',
    fly: 'TERBANG ▸', customer: 'untuk',
    hangarTitle: 'HANGAR — RANTAI KE TIMUR', hangarSub: 'Stempel membuka pulau. Upgrade membuat rute jauh lebih ramah.',
    upgrade: 'UPGRADE', maxed: 'MAKS', engine: 'MESIN', tank: 'TANGKI BENSIN', hull: 'BADAN PESAWAT',
    engineDesc: 'Kecepatan puncak untuk rute jauh', tankDesc: 'Bensin lebih banyak, hati lebih tenang', hullDesc: 'Pelapis badai',
    stampEarned: 'STEMPEL DIDAPAT', routeOpened: 'rute terbuka',
    receiptDelivered: 'TERKIRIM', receiptDitched: 'MENDARAT DI AIR',
    gradeSoftness: 'KELEMBUTAN', gradeCentre: 'GARIS TENGAH', gradeApproach: 'PENDEKATAN',
    payBase: 'Tiket', payRings: 'Ring', payGrade: 'Bonus nilai', payRepair: 'Perbaikan', payTotal: 'TOTAL BAYARAN',
    ditchedLine: 'Kargo basah. Pelanggan baik hati. Laut tidak.',
    toBoard: 'PAGI BERIKUTNYA ▸', toHangar: 'HANGAR ▸',
    late: 'TERLAMBAT — bayaran menyusut',
    pauseTitle: 'JEDA', resume: 'LANJUT TERBANG', quitTitle: 'KE MENU UTAMA',
    pauseSub: 'Mesin berdetak sambil mendingin.',
    controlsTitle: 'KONTROL', controlsSub: 'Pilih caramu terbang. Ganti kapan saja, bahkan dari jeda di tengah penerbangan.',
    gyroCalibrate: '◎ KALIBRASI NETRAL', gyroSens: 'SENSITIVITAS',
    kbNote: 'PALING ENAK DENGAN KEYBOARD FISIK',
    howtoTitle: 'CARA MAIN',
    howtoLines: [
      'Lepas landas dari air: gas penuh, lalu tarik ke atas saat laju cukup.',
      'Lewati ring emas — tepat tengah bernilai 250, menembus ring 100.',
      'Sel badai menggerogoti badan pesawat. Hindari, atau naik di atasnya.',
      'Mendaratlah di landasan bercahaya di pulau tujuan: pelan, di tengah, lembut.',
      'Stempel membuka rantai ke timur. Ibu Ratna mengandalkanmu.',
    ],
    schemeHelpKeyboard: ['Panah / WASD — naik-turun & belok', 'Q / E — gas turun / naik', 'Spasi — konfirmasi · Esc — jeda'],
    schemeHelpJoystick: ['Seret tuas — naik-turun & belok', 'Geser THR — gas', 'Mouse atau sentuhan, dua-duanya bisa'],
    schemeHelpTouch: ['Jempol kiri — tombol naik-turun & belok', 'Jempol kanan — THR + / THR −', 'Tahan dua zona sekaligus, bebas'],
    schemeHelpGyro: ['Miringkan ke depan / belakang — naik-turun', 'Miringkan ke kiri / kanan — belok', 'Tombol THR di layar — gas'],
    challengesTitle: 'TANTANGAN', challengesSub: 'Penghargaan kecil untuk pilot yang hati-hati.',
    done: 'SELESAI', statsTitle: 'STATISTIK PILOT',
    statFlights: 'Penerbangan', statDelivered: 'Terkirim', statDitched: 'Mendarat di air', statRings: 'Ring ditembus',
    statBest: 'Nilai terbaik', statEarned: 'Penghasilan karier', statDistance: 'Jarak terbang',
    settingsTitle: 'PENGATURAN', season: 'MUSIM (ANGIN)', seasonNames: ['Tenang', 'Sejuk', 'Badai'],
    sound: 'SUARA', music: 'MUSIK', sfx: 'EFEK SUARA', language: 'BAHASA',
    on: 'NYALA', off: 'MATI', reset: 'HAPUS SIMPANAN', resetLine: 'Hapus pilot, stempel, dan uang.',
    hudFuel: 'BENSIN', hudHull: 'BADAN', hudThrottle: 'GAS', hudRings: 'RING',
    cueThrottle: 'GAS PENUH!', cuePullUp: 'TARIK KE ATAS!', cueSpeed: 'LAJU BERTAMBAH…',
    cueClimb: 'NAIK!', cueStall: 'STALL — HIDUNG TURUN', cueLowFuel: 'BENSIN TIPIS',
    stall: 'STALL', gyroLive: 'GYRO AKTIF — MIRINGKAN UNTUK TERBANG', gyroCal: 'GYRO — BELUM DIKALIBRASI',
    popCentre: 'TEPAT TENGAH!', popThread: 'MENEMBUS', popNear: 'HAMPIR KENA',
    challengeDone: 'TANTANGAN SELESAI',
    sensCalm: 'TENANG', sensStd: 'STANDAR', sensHot: 'PEKA',
    useThis: 'PAKAI INI', active: '● AKTIF',
    coverBannerFrom: 'BALI → NUSA PENIDA',
  },
};

export function t(key) {
  const table = STRINGS[current];
  const value = table[key];
  if (value === undefined) return '';
  return value;
}

export function stringsFor(lang) {
  return STRINGS[lang] || STRINGS.en;
}

/** Test helper: every key must exist and be non-empty in both languages. */
export function auditStrings() {
  const problems = [];
  for (const key of Object.keys(STRINGS.en)) {
    for (const lang of ['en', 'id']) {
      const v = STRINGS[lang][key];
      if (v === undefined || v === '' || (Array.isArray(v) && v.some((s) => !s))) problems.push(`${lang}:${key}`);
    }
  }
  return problems;
}

// All sound is synthesized live with WebAudio — no audio files, nothing to
// load, nothing to leak. Three buses (engine, music, sfx) hang off one
// master gain so SETTINGS can ride them independently. Every entry point is
// guarded: with no AudioContext (headless tests, blocked autoplay) the whole
// module is a safe no-op, and the context is only ever created/resumed from
// a real user gesture.

export function createAudio() {
  let ctx = null;
  let master = null, engineBus = null, musicBus = null, sfxBus = null;
  let noiseBuffer = null;
  const settings = { sound: true, musicVol: 0.8, sfxVol: 0.9 };

  // Engine voice state.
  let engine = null;
  // Music sequencer state.
  let music = null;

  function ensureCtx() {
    if (ctx) return ctx;
    try {
      const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = settings.sound ? 1 : 0;
      master.connect(ctx.destination);
      engineBus = ctx.createGain(); engineBus.gain.value = 0; engineBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = settings.musicVol * 0.5; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = settings.sfxVol; sfxBus.connect(master);
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function applySettings() {
    if (!ctx) return;
    master.gain.setTargetAtTime(settings.sound ? 1 : 0, ctx.currentTime, 0.03);
    musicBus.gain.setTargetAtTime(settings.musicVol * 0.5, ctx.currentTime, 0.03);
    sfxBus.gain.setTargetAtTime(settings.sfxVol, ctx.currentTime, 0.03);
  }

  /** Tiny synth helpers — every effect is built from these. */
  function tone({ freq = 440, freqEnd = null, type = 'sine', at = 0, dur = 0.2, vol = 0.3, bus = null }) {
    if (!ensureCtx()) return;
    const t0 = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain); gain.connect(bus || sfxBus);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noise({ at = 0, dur = 0.3, vol = 0.3, filterType = 'bandpass', freq = 900, freqEnd = null, q = 0.8, bus = null }) {
    if (!ensureCtx()) return;
    const t0 = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.setValueAtTime(freq, t0); filter.Q.value = q;
    if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(bus || sfxBus);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  /** Marimba-ish pluck: bright attack, woody fast decay. */
  function pluck(freq, at, dur, vol, bus) {
    tone({ freq, type: 'triangle', at, dur, vol, bus });
    tone({ freq: freq * 2.76, type: 'sine', at, dur: dur * 0.4, vol: vol * 0.35, bus });
  }

  /* ------------------------------ engine ------------------------------ */

  function engineStart() {
    if (!ensureCtx() || engine) return;
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth'; oscA.frequency.value = 55;
    const oscB = ctx.createOscillator(); oscB.type = 'square'; oscB.frequency.value = 27.5;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 320; filter.Q.value = 2;
    const gainA = ctx.createGain(); gainA.gain.value = 0.5;
    const gainB = ctx.createGain(); gainB.gain.value = 0.3;
    const propNoise = ctx.createBufferSource(); propNoise.buffer = noiseBuffer; propNoise.loop = true;
    const propFilter = ctx.createBiquadFilter(); propFilter.type = 'bandpass'; propFilter.frequency.value = 480; propFilter.Q.value = 1.1;
    const propGain = ctx.createGain(); propGain.gain.value = 0.16;
    oscA.connect(filter); oscB.connect(filter); filter.connect(gainA); gainA.connect(engineBus);
    oscB.connect(gainB); gainB.connect(engineBus);
    propNoise.connect(propFilter); propFilter.connect(propGain); propGain.connect(engineBus);
    oscA.start(); oscB.start(); propNoise.start();
    engineBus.gain.setTargetAtTime(0.34, ctx.currentTime, 0.2);
    engine = { oscA, oscB, filter, propFilter };
  }

  function engineUpdate(throttle, speedNorm) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const rpm = 52 + throttle * 88 + speedNorm * 12;
    engine.oscA.frequency.setTargetAtTime(rpm, t, 0.09);
    engine.oscB.frequency.setTargetAtTime(rpm / 2, t, 0.09);
    engine.filter.frequency.setTargetAtTime(300 + throttle * 950, t, 0.12);
    engine.propFilter.frequency.setTargetAtTime(420 + throttle * 900, t, 0.12);
  }

  function engineStop() {
    if (!ctx || !engine) return;
    engineBus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    const dead = engine; engine = null;
    window.setTimeout(() => {
      try { dead.oscA.stop(); dead.oscB.stop(); } catch (err) { /* already gone */ }
    }, 600);
  }

  /* ------------------------------ music ------------------------------- */
  // A sunny island loop in G major: I–V–vi–IV, marimba melody over a
  // ukulele strum, warm bass and a shaker. Flight mode adds a driving
  // percussion line and a counter-arp. 112 BPM, 8 bars, endlessly cheerful.

  const CHORDS = [
    { bass: 98.0, tones: [196.0, 246.9, 293.7] },   // G
    { bass: 73.4, tones: [146.8, 220.0, 293.7] },   // D
    { bass: 82.4, tones: [164.8, 196.0, 246.9] },   // Em
    { bass: 65.4, tones: [130.8, 196.0, 261.6] },   // C
  ];
  const MELODY = [392, 494, 587, 494, 440, 587, 659, 587, 494, 440, 392, 440, 494, 392, 330, 392];

  function scheduleBar(barIndex, t0, mode) {
    const chord = CHORDS[barIndex % CHORDS.length];
    const spb = 60 / 112 / 2; // eighth notes
    // Bass on the beat.
    tone({ freq: chord.bass, type: 'sine', at: t0 - ctx.currentTime, dur: 0.5, vol: 0.5, bus: musicBus });
    tone({ freq: chord.bass, type: 'sine', at: t0 - ctx.currentTime + spb * 4, dur: 0.4, vol: 0.35, bus: musicBus });
    // Ukulele strum: chord tones in a quick roll, twice a bar.
    for (let s = 0; s < 2; s++) {
      chord.tones.forEach((f, i) => {
        pluck(f * 2, t0 - ctx.currentTime + s * spb * 4 + i * 0.03, 0.22, 0.10, musicBus);
      });
    }
    // Marimba melody: two eighth notes per bar from the sunny scale.
    const m1 = MELODY[(barIndex * 2) % MELODY.length];
    const m2 = MELODY[(barIndex * 2 + 1) % MELODY.length];
    pluck(m1, t0 - ctx.currentTime, 0.34, 0.20, musicBus);
    pluck(m2, t0 - ctx.currentTime + spb * 3, 0.3, 0.16, musicBus);
    // Shaker on every eighth.
    for (let e = 0; e < 8; e++) {
      noise({ at: t0 - ctx.currentTime + e * spb, dur: 0.06, vol: e % 2 ? 0.05 : 0.085, filterType: 'highpass', freq: 6000, bus: musicBus });
    }
    if (mode === 'flight') {
      // Driving line: soft kick pulse + counter-arp sparkle.
      for (let b = 0; b < 4; b++) {
        tone({ freq: 120, freqEnd: 48, type: 'sine', at: t0 - ctx.currentTime + b * spb * 2, dur: 0.16, vol: 0.30, bus: musicBus });
      }
      chord.tones.forEach((f, i) => {
        pluck(f * 4, t0 - ctx.currentTime + spb * (2 + i * 2), 0.16, 0.05, musicBus);
      });
    }
  }

  function musicStart(mode) {
    if (!ensureCtx()) return;
    if (music) { music.mode = mode; return; }
    music = { mode, bar: 0, nextTime: ctx.currentTime + 0.06, timer: null };
    const spbBar = (60 / 112) * 4;
    music.timer = window.setInterval(() => {
      if (!music || !ctx) return;
      while (music.nextTime < ctx.currentTime + 0.3) {
        scheduleBar(music.bar, music.nextTime, music.mode);
        music.bar += 1;
        music.nextTime += spbBar;
      }
    }, 110);
  }

  function musicStop() {
    if (music && music.timer) window.clearInterval(music.timer);
    music = null;
  }

  /* ------------------------------- sfx -------------------------------- */

  const sfx = {
    click() { tone({ freq: 660, freqEnd: 520, type: 'triangle', dur: 0.07, vol: 0.25 }); },
    swish() { noise({ dur: 0.22, vol: 0.16, freq: 700, freqEnd: 2400, q: 1.4 }); },
    ringThread() { tone({ freq: 880, type: 'sine', dur: 0.16, vol: 0.3 }); tone({ freq: 1318, type: 'sine', at: 0.07, dur: 0.22, vol: 0.3 }); },
    ringCentre() { [660, 880, 1108, 1479].forEach((f, i) => tone({ freq: f, type: 'sine', at: i * 0.06, dur: 0.24, vol: 0.26 })); },
    nearMiss() { noise({ dur: 0.3, vol: 0.3, freq: 500, freqEnd: 2600, q: 1.2 }); },
    touchdown() {
      tone({ freq: 120, freqEnd: 45, type: 'sine', dur: 0.28, vol: 0.6 });
      noise({ dur: 0.4, vol: 0.34, freq: 1800, freqEnd: 500, q: 0.6 });
    },
    delivered() {
      tone({ freq: 196, freqEnd: 90, type: 'square', dur: 0.14, vol: 0.22 }); // stamp slam
      noise({ dur: 0.1, vol: 0.2, freq: 300, freqEnd: 120 });
      [1046, 1318, 1568].forEach((f, i) => tone({ freq: f, type: 'sine', at: 0.1 + i * 0.07, dur: 0.3, vol: 0.24 })); // cha-ching
    },
    stampJingle() { [784, 988, 1175, 1568].forEach((f, i) => pluck(f, i * 0.08, 0.3, 0.22, sfxBus)); },
    upgrade() {
      tone({ freq: 1568, type: 'square', dur: 0.06, vol: 0.14 });
      [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, type: 'triangle', at: 0.08 + i * 0.07, dur: 0.22, vol: 0.24 }));
    },
    hullClang() {
      tone({ freq: 212, freqEnd: 140, type: 'square', dur: 0.2, vol: 0.3 });
      tone({ freq: 1244, type: 'sine', dur: 0.12, vol: 0.12 });
      noise({ dur: 0.16, vol: 0.18, freq: 2600, q: 2 });
    },
    stormRumble(level) {
      if (level > 0.15) noise({ dur: 0.7, vol: 0.10 + level * 0.14, filterType: 'lowpass', freq: 140, q: 0.4 });
    },
    lowFuel() { tone({ freq: 740, type: 'square', dur: 0.1, vol: 0.14 }); tone({ freq: 740, type: 'square', at: 0.16, dur: 0.1, vol: 0.14 }); },
    stallWarn() { tone({ freq: 988, freqEnd: 880, type: 'square', dur: 0.14, vol: 0.13 }); },
    ditched() {
      noise({ dur: 0.8, vol: 0.5, freq: 1200, freqEnd: 240, q: 0.5 });
      [392, 330, 262, 196].forEach((f, i) => tone({ freq: f, type: 'triangle', at: 0.15 + i * 0.18, dur: 0.3, vol: 0.22 }));
    },
    gradeStinger(grade) {
      if (grade === 'S') [523, 659, 784, 1046, 1318].forEach((f, i) => tone({ freq: f, type: 'triangle', at: i * 0.08, dur: 0.34, vol: 0.26 }));
      else if (grade === 'A' || grade === 'B') [523, 659, 784].forEach((f, i) => tone({ freq: f, type: 'triangle', at: i * 0.09, dur: 0.28, vol: 0.22 }));
      else tone({ freq: 330, freqEnd: 262, type: 'triangle', dur: 0.4, vol: 0.2 });
    },
    challengeFanfare() { [392, 523, 659, 784, 659, 784, 1046].forEach((f, i) => pluck(f, i * 0.09, 0.36, 0.24, sfxBus)); },
    squawk() {
      tone({ freq: 1450, freqEnd: 900, type: 'sawtooth', dur: 0.09, vol: 0.06 });
      tone({ freq: 1350, freqEnd: 850, type: 'sawtooth', at: 0.12, dur: 0.08, vol: 0.05 });
    },
  };

  return {
    unlock() {
      if (!ensureCtx()) return false;
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    },
    setSettings(next) {
      Object.assign(settings, next || {});
      applySettings();
    },
    get settings() { return { ...settings }; },
    engineStart, engineUpdate, engineStop,
    musicStart, musicStop,
    setMusicMode(mode) { if (music) music.mode = mode; },
    sfx,
    /** Test hook: true when a real context exists (false headless). */
    hasContext() { return !!ctx; },
  };
}

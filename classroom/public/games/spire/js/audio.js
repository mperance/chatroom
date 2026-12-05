/* ============================================================================
   深渊尖塔 — Adaptive Dark-Fantasy Gothic BGM & Layered Impact SFX Engine
   Zero external audio files: Cathedral Reverb + Multi-Track Sequencer + Foley
   ============================================================================ */
window.Spire = window.Spire || {};

window.Spire.Audio = (function () {
  let ctx = null;
  let masterGain = null;
  let sfxBus = null;
  let bgmBus = null;
  let echoIn = null;
  let noiseBuf = null;
  let distCurve = null;

  let sfxMuted = false;
  let bgmMuted = false;

  // BGM sequencer state
  let currentTrack = null;
  let stepIndex = 0;
  let nextNoteTime = 0;
  let schedTimer = null;

  function makeDistortionCurve(amount) {
    const n = 128;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(16, ctx.currentTime);
      comp.ratio.setValueAtTime(4, ctx.currentTime);
      comp.attack.setValueAtTime(0.004, ctx.currentTime);
      comp.release.setValueAtTime(0.18, ctx.currentTime);

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.92, ctx.currentTime);

      sfxBus = ctx.createGain();
      sfxBus.gain.setValueAtTime(sfxMuted ? 0 : 0.95, ctx.currentTime);

      bgmBus = ctx.createGain();
      bgmBus.gain.setValueAtTime(bgmMuted ? 0 : 0.46, ctx.currentTime);

      // Ultra-lightweight Gothic Hall Echo Bus (50x lighter CPU than 2.2s stereo ConvolverNode!)
      echoIn = ctx.createGain();
      echoIn.gain.setValueAtTime(0.28, ctx.currentTime);
      const delay = ctx.createDelay(0.5);
      delay.delayTime.setValueAtTime(0.19, ctx.currentTime);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1350, ctx.currentTime);
      const fb = ctx.createGain();
      fb.gain.setValueAtTime(0.32, ctx.currentTime);

      echoIn.connect(delay);
      delay.connect(lp);
      lp.connect(comp);
      lp.connect(fb);
      fb.connect(delay);

      sfxBus.connect(comp);
      bgmBus.connect(comp);
      bgmBus.connect(echoIn);

      comp.connect(masterGain);
      masterGain.connect(ctx.destination);

      const nLen = Math.floor(ctx.sampleRate * 1.5);
      noiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) nd[i] = Math.random() * 2 - 1;
      distCurve = makeDistortionCurve(28);

      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) ctx.suspend().catch(() => {});
        else if (!bgmMuted || !sfxMuted) ctx.resume().catch(() => {});
      });
    }
    if (ctx.state === 'suspended' && !document.hidden) {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function jitter(base, pct) {
    return base * (1 + (Math.random() * 2 - 1) * (pct || 0.05));
  }

  // ==================== LOW-LEVEL SYNTH PRIMITIVES ====================
  function playTone(opts) {
    const ac = ensureCtx();
    if (!ac) return;
    const bus = opts.bus || sfxBus;
    const now = opts.time !== undefined ? opts.time : ac.currentTime + (opts.delay || 0);
    const dur = opts.dur || 0.2;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = opts.type || 'triangle';
    osc.frequency.setValueAtTime(Math.max(20, opts.freq), now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), now + dur);
    }
    if (opts.detune) osc.detune.setValueAtTime(opts.detune, now);

    const atk = opts.attack || 0.008;
    const vol = opts.vol || 0.18;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    let last = osc;
    if (opts.filterFreq) {
      const f = ac.createBiquadFilter();
      f.type = opts.filterType || 'lowpass';
      f.frequency.setValueAtTime(opts.filterFreq, now);
      if (opts.filterEnd) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterEnd), now + dur);
      if (opts.Q) f.Q.setValueAtTime(opts.Q, now);
      last.connect(f);
      last = f;
    }
    if (opts.drive) {
      const ws = ac.createWaveShaper();
      ws.curve = distCurve;
      last.connect(ws);
      last = ws;
    }
    last.connect(g);
    g.connect(bus);
    if (opts.reverb && echoIn) g.connect(echoIn);

    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function playNoise(opts) {
    const ac = ensureCtx();
    if (!ac || !noiseBuf) return;
    const bus = opts.bus || sfxBus;
    const now = opts.time !== undefined ? opts.time : ac.currentTime + (opts.delay || 0);
    const dur = opts.dur || 0.16;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const offset = Math.random() * Math.max(0.1, 1.3 - dur);

    const filt = ac.createBiquadFilter();
    filt.type = opts.filterType || 'bandpass';
    filt.frequency.setValueAtTime(opts.freq || 1200, now);
    if (opts.endFreq) filt.frequency.exponentialRampToValueAtTime(Math.max(60, opts.endFreq), now + dur);
    filt.Q.setValueAtTime(opts.Q || 1.2, now);

    const g = ac.createGain();
    const atk = opts.attack || 0.004;
    const vol = opts.vol || 0.22;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol, now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filt);
    filt.connect(g);
    g.connect(bus);
    if (opts.reverb && echoIn) g.connect(echoIn);

    src.start(now, offset, dur + 0.02);
  }

  // ==================== CHUNKY LAYERED COMBAT & UI SFX ====================
  const SFX = {
    hover: () => {
      playNoise({ dur: 0.04, freq: jitter(2800, 0.08), filterType: 'highpass', vol: 0.045 });
      playTone({ freq: jitter(540, 0.05), endFreq: 680, dur: 0.038, type: 'sine', vol: 0.03 });
    },
    click: () => {
      playTone({ freq: 380, endFreq: 165, dur: 0.06, type: 'triangle', vol: 0.14 });
      playNoise({ dur: 0.035, freq: 1800, filterType: 'bandpass', vol: 0.07 });
    },
    card_draw: () => {
      playNoise({ dur: 0.095, freq: 1400, endFreq: 3200, filterType: 'bandpass', Q: 1.5, vol: 0.11 });
      playTone({ freq: jitter(360, 0.06), endFreq: 590, dur: 0.065, type: 'sine', vol: 0.05 });
    },
    // Razor steel sword slash + flesh crunch + sub punch
    slash: () => {
      // 1) Fast blade air-cut whoosh
      playNoise({ dur: 0.14, freq: jitter(3200, 0.08), endFreq: 680, filterType: 'bandpass', Q: 1.3, vol: 0.28 });
      // 2) Crisp steel ring overtone
      playTone({ freq: jitter(1960, 0.06), endFreq: 1320, dur: 0.11, type: 'triangle', vol: 0.09, delay: 0.01 });
      playTone({ freq: jitter(2880, 0.06), endFreq: 2100, dur: 0.08, type: 'sine', vol: 0.06, delay: 0.01 });
      // 3) Visceral body impact thud + gritty tear
      playTone({ freq: jitter(175, 0.06), endFreq: 48, dur: 0.16, type: 'sine', vol: 0.34, drive: true, delay: 0.025 });
      playTone({ freq: jitter(240, 0.06), endFreq: 72, dur: 0.14, type: 'sawtooth', filterFreq: 900, vol: 0.18, delay: 0.025 });
      playNoise({ dur: 0.09, freq: 950, filterType: 'lowpass', vol: 0.24, delay: 0.025 });
    },
    // Dagger / Shiv / Piercing Shot sharp critical slice!
    crit_hit: () => {
      playNoise({ dur: 0.12, freq: jitter(4200, 0.07), endFreq: 1100, filterType: 'bandpass', Q: 1.8, vol: 0.26 });
      playTone({ freq: jitter(2450, 0.05), endFreq: 1750, dur: 0.14, type: 'triangle', vol: 0.11, reverb: true });
      playTone({ freq: jitter(3400, 0.05), endFreq: 2500, dur: 0.10, type: 'sine', vol: 0.08 });
      playTone({ freq: jitter(210, 0.06), endFreq: 55, dur: 0.14, type: 'sine', vol: 0.32, drive: true, delay: 0.018 });
      playNoise({ dur: 0.07, freq: 1400, filterType: 'bandpass', vol: 0.20, delay: 0.018 });
    },
    // Earth-shattering hammer smash / Execute / Boss slam!
    heavy_hit: () => {
      // Wind-up swoosh
      playNoise({ dur: 0.10, freq: 850, endFreq: 320, filterType: 'bandpass', vol: 0.18 });
      // Massive sub-bass shockwave
      playTone({ freq: jitter(135, 0.05), endFreq: 28, dur: 0.34, type: 'sine', vol: 0.48, drive: true, delay: 0.03 });
      playTone({ freq: jitter(96, 0.05), endFreq: 30, dur: 0.38, type: 'triangle', vol: 0.34, delay: 0.03, reverb: true });
      // Stone/armor crunch + metallic shock
      playNoise({ dur: 0.26, freq: 1100, endFreq: 240, filterType: 'lowpass', vol: 0.36, delay: 0.03, reverb: true });
      playTone({ freq: jitter(420, 0.07), endFreq: 90, dur: 0.18, type: 'sawtooth', filterFreq: 1200, vol: 0.22, drive: true, delay: 0.035 });
      playTone({ freq: 890, endFreq: 420, dur: 0.15, type: 'square', filterFreq: 1600, vol: 0.09, delay: 0.035 });
    },
    // Meaty direct impact punch (layered on damage landing)
    impact_light: () => {
      playTone({ freq: jitter(160, 0.08), endFreq: 46, dur: 0.12, type: 'sine', vol: 0.28, drive: true });
      playNoise({ dur: 0.065, freq: jitter(1300, 0.1), filterType: 'bandpass', vol: 0.18 });
    },
    impact_heavy: () => {
      playTone({ freq: jitter(125, 0.06), endFreq: 30, dur: 0.26, type: 'sine', vol: 0.42, drive: true, reverb: true });
      playNoise({ dur: 0.18, freq: 820, endFreq: 220, filterType: 'lowpass', vol: 0.30, reverb: true });
      playTone({ freq: jitter(310, 0.08), endFreq: 75, dur: 0.16, type: 'sawtooth', filterFreq: 950, vol: 0.18, drive: true });
    },
    // Fire cleave / flame explosion
    fire: () => {
      playTone({ freq: 115, endFreq: 32, dur: 0.30, type: 'sine', vol: 0.38, drive: true });
      playNoise({ dur: 0.42, freq: 380, endFreq: 1550, filterType: 'bandpass', Q: 0.9, vol: 0.32, reverb: true });
      playNoise({ dur: 0.35, freq: 1200, endFreq: 260, filterType: 'lowpass', vol: 0.24, delay: 0.06 });
      // Crackle sparks
      playNoise({ dur: 0.04, freq: 3800, filterType: 'highpass', vol: 0.14, delay: 0.09 });
      playNoise({ dur: 0.04, freq: 4400, filterType: 'highpass', vol: 0.12, delay: 0.17 });
    },
    // Acid splash + toxic bubbling
    poison: () => {
      playNoise({ dur: 0.26, freq: 3200, endFreq: 1400, filterType: 'bandpass', Q: 2.2, vol: 0.20, reverb: true });
      [0, 0.055, 0.11, 0.165].forEach((d, idx) => {
        const f = jitter(420 + idx * 140, 0.12);
        playTone({ freq: f, endFreq: f * 1.65, dur: 0.085, type: 'sine', vol: 0.12, delay: d });
      });
    },
    // Shadow magic burst / dark void
    shadow: () => {
      playNoise({ dur: 0.34, freq: 420, endFreq: 1400, filterType: 'bandpass', Q: 1.6, vol: 0.22, reverb: true });
      playTone({ freq: 140, endFreq: 42, dur: 0.34, type: 'sine', vol: 0.30, reverb: true });
      playTone({ freq: 311, endFreq: 220, dur: 0.30, type: 'triangle', filterFreq: 1100, vol: 0.14, delay: 0.02, reverb: true });
      playTone({ freq: 440, endFreq: 293, dur: 0.28, type: 'sine', vol: 0.09, delay: 0.04, reverb: true });
    },
    // Iron buckler raise + arcane guard chime
    shield: () => {
      playTone({ freq: 520, endFreq: 560, dur: 0.18, type: 'triangle', vol: 0.16, reverb: true });
      playTone({ freq: 880, endFreq: 1046, dur: 0.24, type: 'sine', vol: 0.14, delay: 0.02, reverb: true });
      playTone({ freq: 1480, endFreq: 1380, dur: 0.14, type: 'triangle', vol: 0.09, delay: 0.01 });
      playNoise({ dur: 0.09, freq: 3400, filterType: 'highpass', vol: 0.12 });
    },
    // Crisp metallic steel clang when Block absorbs a hit!
    block_hit: () => {
      playTone({ freq: jitter(780, 0.05), endFreq: 690, dur: 0.20, type: 'triangle', vol: 0.22, reverb: true });
      playTone({ freq: jitter(1290, 0.05), endFreq: 1140, dur: 0.18, type: 'square', filterFreq: 2200, vol: 0.12, reverb: true });
      playTone({ freq: jitter(2040, 0.05), endFreq: 1850, dur: 0.14, type: 'sine', vol: 0.11 });
      playNoise({ dur: 0.08, freq: 2800, filterType: 'bandpass', Q: 2.0, vol: 0.20 });
    },
    // Player taking unblocked HP damage!
    hurt: () => {
      playTone({ freq: 130, endFreq: 34, dur: 0.28, type: 'sine', vol: 0.44, drive: true });
      playTone({ freq: 195, endFreq: 58, dur: 0.24, type: 'sawtooth', filterFreq: 760, vol: 0.24, drive: true });
      playNoise({ dur: 0.20, freq: 950, endFreq: 240, filterType: 'lowpass', vol: 0.30 });
    },
    // Enemy killed dissipation boom!
    enemy_death: () => {
      playTone({ freq: 165, endFreq: 28, dur: 0.48, type: 'sawtooth', filterFreq: 650, filterEnd: 110, vol: 0.26, drive: true, reverb: true });
      playNoise({ dur: 0.44, freq: 1800, endFreq: 260, filterType: 'bandpass', vol: 0.24, reverb: true });
      playTone({ freq: 587, endFreq: 293, dur: 0.32, type: 'triangle', vol: 0.10, delay: 0.06, reverb: true });
    },
    buff: () => {
      [330, 440, 659].forEach((f, i) => {
        playTone({ freq: f, endFreq: f * 1.02, dur: 0.24, type: 'triangle', vol: 0.13, delay: i * 0.06, reverb: true });
      });
    },
    power: () => {
      [196, 293.66, 440, 587.33].forEach((f, i) => {
        playTone({ freq: f, endFreq: f * 1.01, dur: 0.42, type: i === 0 ? 'sawtooth' : 'triangle', filterFreq: 1800, vol: 0.14, delay: i * 0.075, reverb: true });
      });
    },
    debuff: () => {
      playTone({ freq: 370, endFreq: 155, dur: 0.26, type: 'sawtooth', filterFreq: 950, vol: 0.15, reverb: true });
      playTone({ freq: 255, endFreq: 108, dur: 0.30, type: 'triangle', vol: 0.14, delay: 0.06, reverb: true });
    },
    heal: () => {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        playTone({ freq: f, dur: 0.30, type: 'sine', vol: 0.12, delay: i * 0.07, reverb: true });
      });
    },
    coin: () => {
      playTone({ freq: 1318, endFreq: 1568, dur: 0.11, type: 'sine', vol: 0.14, reverb: true });
      playTone({ freq: 1760, endFreq: 2093, dur: 0.18, type: 'sine', vol: 0.13, delay: 0.065, reverb: true });
    },
    turn_start: () => {
      playTone({ freq: 293.66, endFreq: 440, dur: 0.22, type: 'triangle', filterFreq: 1400, vol: 0.11, reverb: true });
    },
    turn_end: () => {
      playTone({ freq: 246.94, endFreq: 164.81, dur: 0.20, type: 'triangle', filterFreq: 900, vol: 0.13, reverb: true });
      playNoise({ dur: 0.11, freq: 850, filterType: 'lowpass', vol: 0.10 });
    },
    victory: () => {
      const notes = [293.66, 369.99, 440, 587.33, 739.99];
      notes.forEach((f, i) => {
        playTone({ freq: f, dur: 0.55, type: 'triangle', filterFreq: 2200, vol: 0.16, delay: i * 0.10, reverb: true });
      });
    },
    defeat: () => {
      const notes = [293.66, 261.63, 220, 146.83];
      notes.forEach((f, i) => {
        playTone({ freq: f, endFreq: f * 0.95, dur: 0.62, type: 'sawtooth', filterFreq: 800, vol: 0.14, delay: i * 0.20, reverb: true });
      });
    }
  };

  function play(name) {
    if (sfxMuted) return;
    if (SFX[name]) {
      try { SFX[name](); } catch (e) {}
    }
  }

  // ==================== ADAPTIVE GOTHIC BGM SEQUENCER ====================
  function midiToHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // Bowed dark cello / cathedral organ pad
  function bgmPad(midi, time, dur, vol) {
    const hz = midiToHz(midi);
    playTone({ bus: bgmBus, time, freq: hz, dur, type: 'sawtooth', filterFreq: 520, filterEnd: 340, attack: 0.16, vol: vol * 0.55, detune: -6 });
    playTone({ bus: bgmBus, time, freq: hz, dur, type: 'triangle', filterFreq: 680, attack: 0.18, vol: vol * 0.65, detune: 6 });
  }

  // Gothic plucked harp / lute note
  function bgmPluck(midi, time, dur, vol) {
    const hz = midiToHz(midi);
    playTone({ bus: bgmBus, time, freq: hz, dur, type: 'triangle', filterFreq: 1950, filterEnd: 460, attack: 0.008, vol });
    playTone({ bus: bgmBus, time, freq: hz * 2, dur: dur * 0.45, type: 'sine', attack: 0.005, vol: vol * 0.25 });
  }

  // Dark war drum (Taiko kick / rim / anvil)
  function bgmDrum(kind, time, vol) {
    if (kind === 'kick') {
      playTone({ bus: bgmBus, time, freq: 98, endFreq: 34, dur: 0.24, type: 'sine', attack: 0.004, vol: vol * 1.15 });
      playNoise({ bus: bgmBus, time, dur: 0.07, freq: 240, filterType: 'lowpass', vol: vol * 0.45 });
    } else if (kind === 'tom') {
      playTone({ bus: bgmBus, time, freq: 145, endFreq: 68, dur: 0.16, type: 'triangle', attack: 0.004, vol: vol * 0.72 });
      playNoise({ bus: bgmBus, time, dur: 0.06, freq: 520, filterType: 'bandpass', vol: vol * 0.30 });
    } else if (kind === 'rim') {
      playNoise({ bus: bgmBus, time, dur: 0.055, freq: 1650, filterType: 'bandpass', Q: 1.8, vol: vol * 0.42 });
    } else if (kind === 'anvil') {
      playTone({ bus: bgmBus, time, freq: 622, dur: 0.45, type: 'triangle', vol: vol * 0.35 });
      playTone({ bus: bgmBus, time, freq: 988, dur: 0.35, type: 'sine', vol: vol * 0.22 });
      playNoise({ bus: bgmBus, time, dur: 0.09, freq: 2800, filterType: 'highpass', vol: vol * 0.28 });
    } else if (kind === 'crackle') {
      playNoise({ bus: bgmBus, time, dur: 0.025, freq: jitter(3600, 0.2), filterType: 'highpass', vol: vol * 0.18 });
    }
  }

  // Musical patterns (16th / 8th note grids!)
  const TRACKS = {
    // Crypt Cartography (Title & Map) — haunting D minor harp + cathedral bass
    explore: {
      bpm: 76,
      len: 32,
      step: (i, t) => {
        // Bass drone changes every 8 steps (Dm -> Bb -> C -> A)
        const chords = [
          { bass: 38, fifth: 45, arp: [62, 65, 69, 70, 69, 65, 62, 57] }, // Dm
          { bass: 34, fifth: 41, arp: [58, 62, 65, 69, 65, 62, 58, 53] }, // Bb
          { bass: 36, fifth: 43, arp: [60, 64, 67, 72, 67, 64, 60, 55] }, // C
          { bass: 33, fifth: 40, arp: [57, 61, 64, 69, 64, 61, 57, 52] }  // A7 gothic
        ];
        const bar = Math.floor(i / 8) % 4;
        const beat = i % 8;
        const ch = chords[bar];
        if (beat === 0) {
          bgmPad(ch.bass, t, 2.9, 0.24);
          bgmPad(ch.fifth, t, 2.8, 0.14);
        }
        // Flowing harp arpeggio
        if (beat % 2 === 0 || beat === 5) {
          bgmPluck(ch.arp[beat], t, 0.85, 0.13);
        }
        // Subtle distant heartbeat drum
        if (beat === 0) bgmDrum('kick', t, 0.16);
        if (beat === 6) bgmDrum('tom', t, 0.09);
      }
    },

    // Spire Skirmish (Normal & Elite Combat) — tense driving gothic battle!
    combat: {
      bpm: 114,
      len: 32,
      step: (i, t) => {
        const bar = Math.floor(i / 8) % 4;
        const beat = i % 8;
        const bassSeq = [
          [38, 38, 41, 38, 43, 38, 45, 43], // Dm drive
          [38, 38, 41, 38, 46, 45, 43, 41], // Dm tension
          [34, 34, 38, 34, 41, 38, 41, 43], // Bb surge
          [33, 33, 37, 40, 45, 40, 37, 33]  // A Phrygian turnaround
        ];
        const leadSeq = [
          [62, 0, 65, 0, 69, 67, 65, 0],
          [69, 0, 70, 0, 69, 65, 62, 0],
          [65, 0, 69, 0, 70, 69, 67, 65],
          [64, 0, 61, 0, 57, 0, 64, 0]
        ];
        // Driving war drums
        if (beat === 0 || beat === 3 || beat === 6) bgmDrum('kick', t, 0.28);
        if (beat === 2 || beat === 5) bgmDrum('tom', t, 0.17);
        if (beat === 4 || beat === 7) bgmDrum('rim', t, 0.16);
        // Urgent low cello ostinato
        const bNote = bassSeq[bar][beat];
        playTone({ bus: bgmBus, time: t, freq: midiToHz(bNote), dur: 0.24, type: 'sawtooth', filterFreq: 560, filterEnd: 240, attack: 0.01, vol: 0.17 });
        // Sustained dark pad on bar start
        if (beat === 0) bgmPad(bNote + 12, t, 1.9, 0.14);
        // Melodic gothic lead
        const lNote = leadSeq[bar][beat];
        if (lNote) bgmPluck(lNote, t, 0.55, 0.15);
      }
    },

    // Apex of the Abyss (Boss Battle!) — fierce 128 BPM organ + war drums + anvil!
    boss: {
      bpm: 128,
      len: 32,
      step: (i, t) => {
        const bar = Math.floor(i / 8) % 4;
        const beat = i % 8;
        const roots = [37, 33, 35, 32]; // C#m -> A -> B -> G# (epic gothic minor!)
        const root = roots[bar];
        const ostinato = [0, 0, 7, 0, 3, 0, 7, 10];
        const lead = [
          [61, 64, 68, 73, 71, 68, 64, 61],
          [64, 68, 69, 73, 69, 68, 64, 61],
          [63, 66, 71, 75, 71, 66, 63, 59],
          [60, 63, 68, 72, 68, 63, 60, 56]
        ];
        // Relentless double-time war drums + iron anvil on bar 1 & 3!
        if (beat === 0 || beat === 2 || beat === 5 || beat === 6) bgmDrum('kick', t, 0.34);
        if (beat === 3 || beat === 7) bgmDrum('tom', t, 0.22);
        if (beat === 4) bgmDrum('rim', t, 0.20);
        if (beat === 0 && (bar === 0 || bar === 2)) bgmDrum('anvil', t, 0.20);
        // Massive cathedral organ power chord on downbeat
        if (beat === 0) {
          bgmPad(root, t, 1.75, 0.26);
          bgmPad(root + 7, t, 1.75, 0.18);
          bgmPad(root + 15, t, 1.65, 0.11);
        }
        // Galloping bass ostinato
        playTone({ bus: bgmBus, time: t, freq: midiToHz(root + ostinato[beat]), dur: 0.20, type: 'sawtooth', filterFreq: 740, filterEnd: 260, attack: 0.008, vol: 0.19 });
        // Soaring gothic boss arpeggio
        bgmPluck(lead[bar][beat], t, 0.42, 0.14);
      }
    },

    // Hearth & Shadow (Rest Site / Shop / Events / Rewards) — warm gentle harp + fire crackle
    camp: {
      bpm: 64,
      len: 24,
      step: (i, t) => {
        const chords = [
          [50, 57, 62, 65, 69, 65], // Dm9 warm
          [48, 55, 60, 64, 67, 64], // C
          [46, 53, 58, 62, 65, 62], // Bbmaj7
          [45, 52, 57, 60, 64, 60]  // Am
        ];
        const bar = Math.floor(i / 6) % 4;
        const beat = i % 6;
        if (beat === 0) bgmPad(chords[bar][0] - 12, t, 2.7, 0.18);
        bgmPluck(chords[bar][beat], t, 1.15, 0.12);
        if (Math.random() < 0.45) bgmDrum('crackle', t + Math.random() * 0.25, 0.18);
      }
    }
  };

  function schedulerTick() {
    if (!ctx || !currentTrack || bgmMuted) return;
    const tr = TRACKS[currentTrack];
    if (!tr) return;
    const stepDur = (60 / tr.bpm) / 2; // 8th note duration
    while (nextNoteTime < ctx.currentTime + 0.18) {
      try { tr.step(stepIndex, nextNoteTime); } catch (e) {}
      nextNoteTime += stepDur;
      stepIndex = (stepIndex + 1) % tr.len;
    }
  }

  function setTrack(trackName) {
    if (currentTrack === trackName && schedTimer) return;
    currentTrack = trackName;
    stepIndex = 0;
    if (!trackName) {
      if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
      return;
    }
    const ac = ensureCtx();
    if (!ac) return;
    nextNoteTime = ac.currentTime + 0.08;
    if (!schedTimer) {
      schedTimer = setInterval(schedulerTick, 60);
    }
  }

  function startAmbient() {
    ensureCtx();
    if (!currentTrack) setTrack('explore');
  }

  function toggleMute() {
    sfxMuted = !sfxMuted;
    bgmMuted = sfxMuted;
    syncGains();
    return sfxMuted;
  }

  function toggleBgm() {
    ensureCtx();
    bgmMuted = !bgmMuted;
    syncGains();
    if (!bgmMuted && currentTrack && ctx) {
      nextNoteTime = ctx.currentTime + 0.08;
      if (!schedTimer) schedTimer = setInterval(schedulerTick, 60);
    }
    return bgmMuted;
  }

  function toggleSfx() {
    ensureCtx();
    sfxMuted = !sfxMuted;
    syncGains();
    return sfxMuted;
  }

  function destroy() {
    currentTrack = null;
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  }

  function syncGains() {
    if (!ctx) return;
    if (sfxBus) sfxBus.gain.setTargetAtTime(sfxMuted ? 0 : 0.95, ctx.currentTime, 0.06);
    if (bgmBus) bgmBus.gain.setTargetAtTime(bgmMuted ? 0 : 0.46, ctx.currentTime, 0.18);
    if (sfxMuted && bgmMuted) {
      setTimeout(() => { if (sfxMuted && bgmMuted && ctx) ctx.suspend().catch(() => {}); }, 260);
    } else if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function isMuted() { return sfxMuted && bgmMuted; }
  function isBgmMuted() { return bgmMuted; }
  function isSfxMuted() { return sfxMuted; }
  function getTrack() { return currentTrack; }

  return {
    play, setTrack, startAmbient, destroy,
    toggleMute, toggleBgm, toggleSfx,
    isMuted, isBgmMuted, isSfxMuted, getTrack
  };
})();

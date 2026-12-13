/**
 * Local Offline Weapon & Utility Audio Bank.
 * Prefers external .wav/.mp3 files placed in /assets/audio/<name>.wav (e.g. CC0 open-source packs),
 * and automatically generates layered 22.05kHz PCM AudioBuffers locally when offline files are absent.
 */
(function (root) {
  "use strict";

  const SR = 22050;

  function buildGunBuffer(ctx, cfg) {
    const len = Math.floor(SR * cfg.durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let hp = 0;
    let prev = 0;
    let phase = 0;

    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const raw = Math.random() * 2 - 1;
      lp += cfg.lowpassAlpha * (raw - lp);
      hp = 0.85 * (hp + raw - prev);
      prev = raw;

      const transient = t < 0.014 ? Math.sin((t / 0.014) * Math.PI) * cfg.crackGain : 0;
      const freq = cfg.thumpEnd + (cfg.thumpFreq - cfg.thumpEnd) * Math.exp(-t * 36);
      phase += (2 * Math.PI * freq) / SR;
      const body = Math.sin(phase) * Math.exp(-t * 28) * 0.65;
      const tail = lp * Math.exp(-t * cfg.tailDecay) * 0.78 + hp * Math.exp(-t * cfg.tailDecay * 2.1) * 0.35;

      let mech = 0;
      if (cfg.mechDelaySec && t > cfg.mechDelaySec && t < cfg.mechDelaySec + 0.07) {
        const mt = t - cfg.mechDelaySec;
        mech = (Math.sin(2 * Math.PI * 1250 * mt) * 0.14 + raw * 0.12) * Math.exp(-mt * 55);
      }

      out[i] = Math.tanh((transient + body + tail + mech) * 1.45) * 0.85;
    }
    return buffer;
  }

  function buildExplosionBuffer(ctx) {
    const len = Math.floor(SR * 0.95);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.12 * (n - lp);
      const freq = 32 + 120 * Math.exp(-t * 14);
      phase += (2 * Math.PI * freq) / SR;
      const boom = Math.sin(phase) * Math.exp(-t * 4.5) * 0.9;
      const debris = lp * Math.exp(-t * 3.8) * 1.1;
      out[i] = Math.tanh((boom + debris) * 1.35) * 0.9;
    }
    return buffer;
  }

  function buildFlashBuffer(ctx) {
    const len = Math.floor(SR * 0.55);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const pop = (Math.random() * 2 - 1) * Math.exp(-t * 26) * 1.15;
      const ring = Math.sin(2 * Math.PI * 3350 * t) * Math.exp(-t * 5.2) * 0.22;
      out[i] = Math.tanh(pop + ring) * 0.85;
    }
    return buffer;
  }

  function buildSmokeBuffer(ctx) {
    const len = Math.floor(SR * 0.85);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let hp = 0;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      hp = 0.82 * (hp + n - prev);
      prev = n;
      const env = Math.min(1, t / 0.08) * Math.exp(-Math.max(0, t - 0.15) * 2.6);
      out[i] = Math.tanh(hp * env * 1.2) * 0.65;
    }
    return buffer;
  }

  function buildMechClickBuffer(ctx, fStart, fEnd, durSec, gain = 0.5) {
    const len = Math.floor(SR * durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const freq = fStart + (fEnd - fStart) * (t / durSec);
      phase += (2 * Math.PI * freq) / SR;
      const metallic = Math.sin(phase) * 0.45 + Math.sin(phase * 2.3) * 0.25;
      const noise = (Math.random() * 2 - 1) * 0.35;
      const env = Math.exp(-t * (18 / durSec));
      out[i] = Math.tanh((metallic + noise) * env * gain * 2.0) * 0.7;
    }
    return buffer;
  }

  const PRESETS = {
    ak47: { durSec: 0.24, thumpFreq: 210, thumpEnd: 52, crackGain: 1.25, tailDecay: 16, lowpassAlpha: 0.42 },
    m4a1: { durSec: 0.18, thumpFreq: 260, thumpEnd: 75, crackGain: 0.65, tailDecay: 24, lowpassAlpha: 0.26 },
    awp: { durSec: 0.55, thumpFreq: 165, thumpEnd: 34, crackGain: 1.55, tailDecay: 8.5, lowpassAlpha: 0.52, mechDelaySec: 0.36 },
    mp9: { durSec: 0.15, thumpFreq: 310, thumpEnd: 95, crackGain: 0.85, tailDecay: 28, lowpassAlpha: 0.48 },
    nova: { durSec: 0.42, thumpFreq: 155, thumpEnd: 38, crackGain: 1.5, tailDecay: 11, lowpassAlpha: 0.45, mechDelaySec: 0.28 },
    deagle: { durSec: 0.32, thumpFreq: 195, thumpEnd: 48, crackGain: 1.4, tailDecay: 13, lowpassAlpha: 0.5 },
    usp: { durSec: 0.16, thumpFreq: 280, thumpEnd: 82, crackGain: 0.55, tailDecay: 28, lowpassAlpha: 0.22 },
    // PvE firearms crisp mechanical + kinetic audio profiles
    m249_pve: { durSec: 0.22, thumpFreq: 195, thumpEnd: 46, crackGain: 1.38, tailDecay: 15, lowpassAlpha: 0.46, mechDelaySec: 0.045 },
    aa12_pve: { durSec: 0.34, thumpFreq: 140, thumpEnd: 36, crackGain: 1.45, tailDecay: 12, lowpassAlpha: 0.52, mechDelaySec: 0.09 },
    turret_gatling: { durSec: 0.18, thumpFreq: 170, thumpEnd: 42, crackGain: 1.35, tailDecay: 20, lowpassAlpha: 0.48, mechDelaySec: 0.03 }
  };

  function buildMglBuffer(ctx) {
    // Hollow 40mm "THUMP" + revolving drum mechanical index click
    const len = Math.floor(SR * 0.38);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.18 * (n - lp);
      const f = 58 + 135 * Math.exp(-t * 24);
      phase += (2 * Math.PI * f) / SR;
      const thump = Math.sin(phase) * Math.exp(-t * 14) * 1.15;
      const tubeAir = lp * Math.exp(-t * 18) * 0.72;
      const indexClack = (t > 0.11 && t < 0.17) ? Math.sin(2 * Math.PI * 980 * (t - 0.11)) * Math.exp(-(t - 0.11) * 75) * 0.35 : 0;
      out[i] = Math.tanh((thump + tubeAir + indexClack) * 1.4) * 0.88;
    }
    return buffer;
  }

  function buildArcRifleBuffer(ctx) {
    // Sci-fi coil discharge chirp + high-voltage electric crackle
    const len = Math.floor(SR * 0.24);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const f = 320 + 1650 * Math.exp(-t * 32);
      p += (2 * Math.PI * f) / SR;
      const zap = (Math.sin(p) * 0.65 + Math.sin(p * 2.02) * 0.35) * Math.exp(-t * 20);
      const arcNoise = (Math.random() * 2 - 1) * (Math.sin(t * 220) > 0 ? 0.45 : 0.12) * Math.exp(-t * 17);
      out[i] = Math.tanh((zap + arcNoise) * 1.35) * 0.76;
    }
    return buffer;
  }

  function buildMedgunBuffer(ctx) {
    // Clean futuristic bio-beam chime pulse
    const len = Math.floor(SR * 0.18);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const f = 740 + 480 * Math.sin(t * 40);
      p += (2 * Math.PI * f) / SR;
      const beam = (Math.sin(p) * 0.55 + Math.sin(p * 1.5) * 0.25) * Math.exp(-t * 19);
      const hiss = (Math.random() * 2 - 1) * 0.10 * Math.exp(-t * 28);
      out[i] = Math.tanh((beam + hiss) * 1.2) * 0.65;
    }
    return buffer;
  }

  function buildRailgunBuffer(ctx) {
    // Massive electromagnetic sonic boom + capacitor whine down
    const len = Math.floor(SR * 0.78);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.22 * (n - lp);
      const fSub = 44 + 280 * Math.exp(-t * 22);
      const fWhine = 680 + 1800 * Math.exp(-t * 12);
      p1 += (2 * Math.PI * fSub) / SR;
      p2 += (2 * Math.PI * fWhine) / SR;
      const boom = Math.sin(p1) * Math.exp(-t * 6.5) * 0.95;
      const zap = Math.sin(p2) * Math.exp(-t * 9.5) * 0.42;
      const crack = lp * Math.exp(-t * 7.0) * 0.9;
      out[i] = Math.tanh((boom + zap + crack) * 1.4) * 0.9;
    }
    return buffer;
  }

  function buildBossRoarBuffer(ctx, isDeath = false) {
    const dur = isDeath ? 2.5 : 1.5;
    const len = Math.floor(SR * dur);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.08 * (n - lp);
      const baseF = isDeath ? (110 * Math.exp(-t * 1.1) + 28) : (78 + 42 * Math.sin(t * 9));
      p += (2 * Math.PI * baseF) / SR;
      const growl = (Math.sin(p) * 0.7 + Math.sin(p * 1.52) * 0.4) * Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.25) * (isDeath ? 1.15 : 2.2));
      const grit = lp * 1.2 * Math.exp(-t * (isDeath ? 1.1 : 2.6));
      let subBurst = 0;
      if (isDeath && (t < 0.25 || (t > 0.72 && t < 1.05) || (t > 1.52 && t < 1.95))) {
        subBurst = Math.sin(2 * Math.PI * 46 * t) * 0.65 + lp * 0.8;
      }
      out[i] = Math.tanh((growl + grit + subBurst) * 1.4) * 0.9;
    }
    return buffer;
  }

  function buildBossSpawnBuffer(ctx) {
    // Low heavy industrial horn + metallic elevator gate rumble (~2.2s)
    const len = Math.floor(SR * 2.2);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let pHorn = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.06 * (n - lp);
      const hornF = t < 0.9 ? 62 : 55;
      pHorn += (2 * Math.PI * hornF) / SR;
      const hornEnv = Math.min(1, t / 0.22) * Math.exp(-Math.max(0, t - 1.1) * 1.8);
      const horn = (Math.sin(pHorn) * 0.75 + Math.sin(pHorn * 1.5) * 0.35 + Math.sin(pHorn * 2.0) * 0.22) * hornEnv;
      const clank = (t > 0.18 && t < 0.55) ? lp * Math.exp(-(t - 0.18) * 5.0) * 1.1 : 0;
      const rumble = lp * 0.55 * Math.exp(-t * 0.9);
      out[i] = Math.tanh((horn + clank + rumble) * 1.35) * 0.88;
    }
    return buffer;
  }

  function buildBossChargePrepBuffer(ctx) {
    // Rapid hydraulic pressurization + mechanical bull snort (1.5s)
    const len = Math.floor(SR * 1.5);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.14 * (n - lp);
      const f = 82 + 260 * (t / 1.5);
      p += (2 * Math.PI * f) / SR;
      const pumpPulse = 0.6 + 0.4 * Math.sin(t * 28);
      const hydro = (Math.sin(p) * 0.6 + Math.sin(p * 2.02) * 0.3) * pumpPulse * Math.min(1, t / 0.1);
      const roar = t > 0.85 ? Math.sin(2 * Math.PI * 96 * t) * Math.exp(-(t - 0.85) * 2.5) * 0.8 : 0;
      const env = Math.exp(-Math.max(0, t - 1.2) * 4.5);
      out[i] = Math.tanh((hydro + lp * 0.45 + roar) * env * 1.35) * 0.86;
    }
    return buffer;
  }

  function buildBossLaserPrepBuffer(ctx) {
    // Rising high-frequency electromagnetic whine (2.2s)
    const len = Math.floor(SR * 2.2);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const progress = t / 2.2;
      const f1 = 260 + 1950 * (progress * progress);
      const f2 = f1 * 1.505;
      p1 += (2 * Math.PI * f1) / SR;
      p2 += (2 * Math.PI * f2) / SR;
      const env = Math.min(1, t / 0.15) * (t > 2.0 ? Math.max(0, (2.2 - t) / 0.2) : 1);
      const whine = Math.sin(p1) * 0.55 + Math.sin(p2) * 0.28;
      const hum = Math.sin(2 * Math.PI * 110 * t) * 0.22;
      out[i] = Math.tanh((whine + hum) * env * 1.25) * 0.78;
    }
    return buffer;
  }

  function buildBossLeapPrepBuffer(ctx) {
    // Heavy spring compression + jet thruster ignition whoosh (0.8s)
    const len = Math.floor(SR * 0.8);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let hp = 0;
    let prev = 0;
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      hp = 0.78 * (hp + n - prev);
      prev = n;
      const f = t < 0.35 ? 160 - 70 * (t / 0.35) : 110 + 480 * ((t - 0.35) / 0.45);
      p += (2 * Math.PI * f) / SR;
      const spring = t < 0.35 ? Math.sin(p) * 0.65 : 0;
      const jet = t >= 0.30 ? (hp * 0.95 + Math.sin(p) * 0.45) * Math.exp(-(t - 0.30) * 3.2) : 0;
      out[i] = Math.tanh((spring + jet) * 1.4) * 0.85;
    }
    return buffer;
  }

  function buildBossOverloadBuffer(ctx) {
    // Triple urgent nuclear alarm klaxon siren (~1.8s)
    const len = Math.floor(SR * 1.8);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const slot = t % 0.58;
      const gate = slot < 0.36 ? 1 : 0;
      const f = slot < 0.18 ? 880 : 660;
      p += (2 * Math.PI * f) / SR;
      const siren = (Math.sin(p) * 0.65 + Math.sin(p * 2) * 0.25) * gate;
      out[i] = Math.tanh(siren * 1.25) * 0.82;
    }
    return buffer;
  }

  function buildBossStunnedBuffer(ctx) {
    // Heavy metallic slam + electrical short-circuit crackle (1.2s)
    const len = Math.floor(SR * 1.2);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.18 * (n - lp);
      const clang = Math.sin(2 * Math.PI * (145 * Math.exp(-t * 6) + 42) * t) * Math.exp(-t * 5.2) * 1.1;
      const zapGate = Math.sin(t * 75) > 0.25 ? 1 : 0.15;
      const spark = t > 0.12 ? (n * zapGate * 0.55 + Math.sin(2 * Math.PI * 1950 * t) * zapGate * 0.2) * Math.exp(-t * 2.4) : 0;
      out[i] = Math.tanh((clang + lp * Math.exp(-t * 4.5) * 0.8 + spark) * 1.35) * 0.88;
    }
    return buffer;
  }

  function buildStimUseBuffer(ctx) {
    // Crisp pneumatic syringe hiss + clean bio-boost chime (0.45s)
    const len = Math.floor(SR * 0.45);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let hp = 0;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      hp = 0.86 * (hp + n - prev);
      prev = n;
      const hiss = hp * Math.min(1, t / 0.04) * Math.exp(-t * 7.5) * 1.1;
      const chime = t > 0.08 ? Math.sin(2 * Math.PI * (880 + 440 * Math.min(1, (t - 0.08) * 6)) * t) * Math.exp(-(t - 0.08) * 8.0) * 0.35 : 0;
      out[i] = Math.tanh(hiss + chime) * 0.72;
    }
    return buffer;
  }

  const BOSS_CUE_MANIFEST = {
    boss_spawn: "boss_spawn.ogg",
    boss_charge_prep: "boss_charge.ogg",
    boss_laser_prep: "boss_laser_charge.ogg",
    boss_leap_prep: "boss_leap.ogg",
    boss_overload: "boss_overload_alarm.ogg",
    boss_stunned: "boss_stunned.ogg",
    boss_death: "boss_death.ogg"
  };

  const SYNTH_ONLY_BUILDERS = {
    mgl_pve: buildMglBuffer,
    arc_rifle_pve: buildArcRifleBuffer,
    medgun_pve: buildMedgunBuffer,
    turret_railgun: buildRailgunBuffer,
    stim_use: buildStimUseBuffer,
    boss_roar: (ctx) => buildBossRoarBuffer(ctx, false),
    boss_spawn: buildBossSpawnBuffer,
    boss_charge_prep: buildBossChargePrepBuffer,
    boss_laser_prep: buildBossLaserPrepBuffer,
    boss_leap_prep: buildBossLeapPrepBuffer,
    boss_overload: buildBossOverloadBuffer,
    boss_stunned: buildBossStunnedBuffer,
    boss_death: (ctx) => buildBossRoarBuffer(ctx, true)
  };

  const KNOWN_EXTS = {
    ak47: "ogg",
    m4a1: "ogg",
    awp: "ogg",
    mp9: "ogg",
    nova: "wav",
    deagle: "ogg",
    usp: "ogg",
    explosion: "ogg",
    flashbang: "ogg",
    smoke: "ogg",
    reload_out: "ogg",
    reload_in: "ogg",
    reload_rack: "wav",
    shell_in: "wav",
    draw: "ogg",
    knife_slash: "ogg",
    knife_heavy: "wav",
    knife_flip: "ogg",
    valorant_kill_1: "wav",
    valorant_kill_2: "wav",
    valorant_kill_3: "wav",
    valorant_kill_4: "wav",
    valorant_kill_5: "wav"
  };

  class Fps3dAudioBank {
    constructor() {
      this.buffers = new Map();
      this.loading = new Map();
      this.externalProbed = new Set();
      this.BOSS_CUE_MANIFEST = { ...BOSS_CUE_MANIFEST };
      this.SYNTH_KEYS = Object.freeze(Object.keys(SYNTH_ONLY_BUILDERS));
    }

    getBuffer(ctx, key) {
      if (!ctx) return null;
      if (this.buffers.has(key)) return this.buffers.get(key);

      // Build immediate PCM buffer so first shot never lags, while asynchronously loading local CC0 files
      let buf = null;
      if (SYNTH_ONLY_BUILDERS[key]) buf = SYNTH_ONLY_BUILDERS[key](ctx);
      else if (PRESETS[key]) buf = buildGunBuffer(ctx, PRESETS[key]);
      else if (key === "explosion") buf = buildExplosionBuffer(ctx);
      else if (key === "flashbang") buf = buildFlashBuffer(ctx);
      else if (key === "smoke") buf = buildSmokeBuffer(ctx);
      else if (key === "reload_out") buf = buildMechClickBuffer(ctx, 420, 190, 0.09, 0.45);
      else if (key === "reload_in") buf = buildMechClickBuffer(ctx, 260, 560, 0.08, 0.5);
      else if (key === "reload_rack") buf = buildMechClickBuffer(ctx, 640, 920, 0.11, 0.55);
      else if (key === "shell_in") buf = buildMechClickBuffer(ctx, 520, 740, 0.065, 0.48);
      else if (key === "draw") buf = buildMechClickBuffer(ctx, 460, 310, 0.09, 0.35);
      else if (key === "knife_slash") buf = buildSmokeBuffer(ctx);
      else if (key === "knife_heavy") buf = buildSmokeBuffer(ctx);
      else if (key === "knife_flip") buf = buildMechClickBuffer(ctx, 950, 1420, 0.06, 0.35);

      if (buf) this.buffers.set(key, buf);
      if (KNOWN_EXTS[key]) {
        this.tryLoadExternal(ctx, key);
      }
      return buf;
    }

    tryLoadExternal(ctx, key) {
      if (!KNOWN_EXTS[key] || this.externalProbed.has(key) || typeof fetch !== "function") return;
      this.externalProbed.add(key);
      const preferred = KNOWN_EXTS[key];
      const exts = preferred
        ? [preferred]
        : ["ogg", "wav", "mp3", "flac"];
      const probeNext = (idx) => {
        if (idx >= exts.length) return;
        fetch(`assets/audio/${key}.${exts[idx]}`)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
          .then((decoded) => {
            if (decoded) {
              this.buffers.set(key, decoded);
            } else {
              probeNext(idx + 1);
            }
          })
          .catch(() => probeNext(idx + 1));
      };
      probeNext(0);
    }

    preload(ctx, keys) {
      if (!ctx) return;
      const list = Array.isArray(keys) && keys.length > 0 ? keys : Object.keys(KNOWN_EXTS);
      for (let i = 0; i < list.length; i++) {
        this.tryLoadExternal(ctx, list[i]);
      }
    }

    play(ctx, key, volume = 0.42, pitchJitter = 0.04) {
      if (!ctx) return false;
      const buf = this.getBuffer(ctx, key);
      if (!buf) return false;
      try {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        if (pitchJitter > 0) {
          src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
        }
        const gain = ctx.createGain();
        gain.gain.value = volume;
        src.connect(gain);
        gain.connect(ctx.destination);
        src.start(ctx.currentTime);
        return true;
      } catch (_) {
        return false;
      }
    }
  }

  root.FPS3D_AUDIO_BANK = new Fps3dAudioBank();
})(typeof window !== "undefined" ? window : globalThis);

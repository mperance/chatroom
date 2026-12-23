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

  function buildWhooshBuffer(ctx, fStart, fEnd, durSec, gain = 0.6, seed = 0) {
    const len = Math.floor(SR * durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let bp1 = 0;
    let bp2 = 0;
    let phase = seed * 1.37;
    const fRatio = 1 + ((seed % 3) - 1) * 0.04;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const p = t / durSec;
      const n = Math.random() * 2 - 1;
      const fc = (fStart + (fEnd - fStart) * p) * fRatio;
      const a = Math.min(0.85, (2 * Math.PI * fc) / SR);
      bp1 += a * (n - bp1);
      bp2 += (a * 0.45) * (bp1 - bp2);
      const band = bp1 - bp2;
      phase += (2 * Math.PI * fc * 0.48) / SR;
      const env = Math.sin(Math.min(1, p / 0.25) * (Math.PI / 2)) * Math.pow(Math.max(0, 1 - p), 0.72);
      out[i] = Math.tanh((band * 2.2 + Math.sin(phase) * 0.14) * env * gain * 1.8) * 0.85;
    }
    return buffer;
  }

  function buildKarambitSpinLoopBuffer(ctx) {
    const durSec = 0.66;
    const len = Math.floor(SR * durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let bp = 0;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      const sweep = 980 + 520 * Math.sin((t / durSec) * Math.PI * 2);
      const a = Math.min(0.8, (2 * Math.PI * sweep) / SR);
      bp += a * (n - bp);
      lp += (a * 0.4) * (bp - lp);
      const tick = (t < 0.025 || (t > 0.33 && t < 0.355)) ? Math.sin(2 * Math.PI * 2200 * t) * 0.22 : 0;
      const wrapFade = Math.min(1, Math.min(t / 0.04, (durSec - t) / 0.04));
      out[i] = Math.tanh(((bp - lp) * 1.8 + tick) * wrapFade) * 0.56;
    }
    return buffer;
  }

  function buildDoubleClickBuffer(ctx, f1, f2, delaySec = 0.026, durSec = 0.11, gain = 0.65) {
    const len = Math.floor(SR * durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      const c1 = (Math.sin(2 * Math.PI * f1 * t) * 0.55 + Math.sin(2 * Math.PI * f1 * 2.18 * t) * 0.28 + n * 0.3) * Math.exp(-t * 95);
      const t2 = Math.max(0, t - delaySec);
      const c2 = t >= delaySec
        ? (Math.sin(2 * Math.PI * f2 * t2) * 0.6 + Math.sin(2 * Math.PI * f2 * 2.4 * t2) * 0.32 + n * 0.35) * Math.exp(-t2 * 78)
        : 0;
      out[i] = Math.tanh((c1 * 0.72 + c2) * gain * 1.8) * 0.84;
    }
    return buffer;
  }

  function buildMeleeImpactBuffer(ctx, kind) {
    const isBackstab = kind === "backstab";
    const durSec = isBackstab ? 0.25 : (kind === "armor" ? 0.15 : 0.12);
    const len = Math.floor(SR * durSec);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let p = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.22 * (n - lp);
      if (kind === "armor") {
        const f = 1480 - 780 * (t / durSec);
        p += (2 * Math.PI * f) / SR;
        const clang = (Math.sin(p) * 0.55 + Math.sin(p * 2.35) * 0.35 + n * 0.4) * Math.exp(-t * 28);
        out[i] = Math.tanh(clang * 1.5) * 0.82;
      } else if (kind === "wall") {
        const f = 2050 - 1150 * (t / durSec);
        p += (2 * Math.PI * f) / SR;
        const ping = (Math.sin(p) * 0.48 + n * 0.45) * Math.exp(-t * 42);
        out[i] = Math.tanh(ping * 1.45) * 0.72;
      } else {
        const f = isBackstab ? (175 * Math.exp(-t * 14) + 38) : (220 * Math.exp(-t * 22) + 56);
        p += (2 * Math.PI * f) / SR;
        const body = Math.sin(p) * Math.exp(-t * (isBackstab ? 11 : 19)) * (isBackstab ? 1.25 : 0.9);
        const tear = lp * Math.exp(-t * (isBackstab ? 14 : 26)) * (isBackstab ? 0.95 : 0.65);
        out[i] = Math.tanh((body + tear) * 1.45) * (isBackstab ? 0.9 : 0.8);
      }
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

  function buildC4BeepBuffer(ctx) {
    const len = Math.floor(SR * 0.11);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 28);
      const tone = Math.sin(2 * Math.PI * 2760 * t) * 0.78 + Math.sin(2 * Math.PI * 5520 * t) * 0.22;
      out[i] = tone * env * 0.75;
    }
    return buffer;
  }

  function buildC4PlantedBuffer(ctx) {
    const len = Math.floor(SR * 0.42);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const b1 = t < 0.16 ? Math.sin(2 * Math.PI * 1950 * t) * Math.exp(-t * 18) : 0;
      const b2 = t >= 0.18 ? Math.sin(2 * Math.PI * 2550 * (t - 0.18)) * Math.exp(-(t - 0.18) * 14) : 0;
      out[i] = Math.tanh((b1 + b2) * 1.2) * 0.72;
    }
    return buffer;
  }

  function buildC4ExplodeBuffer(ctx) {
    const len = Math.floor(SR * 1.65);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    let lp = 0;
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const n = Math.random() * 2 - 1;
      lp += 0.09 * (n - lp);
      const freq = 24 + 140 * Math.exp(-t * 7.5);
      phase += (2 * Math.PI * freq) / SR;
      const sub = Math.sin(phase) * Math.exp(-t * 2.1) * 1.05;
      const blast = lp * Math.exp(-t * 2.4) * 1.15;
      out[i] = Math.tanh((sub + blast) * 1.45) * 0.92;
    }
    return buffer;
  }

  function buildDemoChimeBuffer(ctx, kind) {
    const len = Math.floor(SR * 0.56);
    const buffer = ctx.createBuffer(1, len, SR);
    const out = buffer.getChannelData(0);
    const notes = kind === "win"
      ? [523.25, 783.99]
      : (kind === "loss" ? [392.0, 293.66] : [440.0, 587.33]);
    for (let i = 0; i < len; i++) {
      const t = i / SR;
      const second = t >= 0.16;
      const f = second ? notes[1] : notes[0];
      const dt = second ? t - 0.16 : t;
      const env = Math.min(1, dt / 0.015) * Math.exp(-dt * 6.8);
      out[i] = (Math.sin(2 * Math.PI * f * dt) * 0.72 + Math.sin(2 * Math.PI * f * 2 * dt) * 0.18) * env * 0.65;
    }
    return buffer;
  }

  const MELEE_EVENT_BUILDERS = {
    m9_draw_out: (ctx, s) => buildDoubleClickBuffer(ctx, 460 + s * 22, 820, 0.03, 0.14, 0.48),
    m9_roll_whoosh: (ctx, s) => buildWhooshBuffer(ctx, 520, 190, 0.26, 0.58, s),
    m9_grip_snap: (ctx, s) => buildDoubleClickBuffer(ctx, 185, 920 + s * 35, 0.014, 0.13, 0.68),
    m9_inspect_lift: (ctx, s) => buildWhooshBuffer(ctx, 320, 210, 0.15, 0.28, s),
    m9_inspect_turn: (ctx, s) => buildWhooshBuffer(ctx, 640, 340, 0.14, 0.34, s),
    m9_light_whoosh: (ctx, s) => buildWhooshBuffer(ctx, 760, 240, 0.17, 0.68, s),
    m9_heavy_windup: (ctx, s) => buildWhooshBuffer(ctx, 290, 440, 0.10, 0.36, s),
    m9_heavy_thrust: (ctx, s) => buildWhooshBuffer(ctx, 940, 215, 0.24, 0.82, s),
    karambit_draw_ring: (ctx, s) => buildMechClickBuffer(ctx, 1950 + s * 40, 1420, 0.09, 0.52),
    karambit_whip_whoosh: (ctx, s) => buildWhooshBuffer(ctx, 1680, 580, 0.20, 0.66, s),
    karambit_palm_catch: (ctx) => buildMechClickBuffer(ctx, 560, 150, 0.09, 0.68),
    karambit_spin_start: (ctx, s) => buildWhooshBuffer(ctx, 920, 1650, 0.18, 0.45, s),
    karambit_spin_loop: (ctx) => buildKarambitSpinLoopBuffer(ctx),
    karambit_light_whoosh: (ctx, s) => buildWhooshBuffer(ctx, 1440, 520, 0.14, 0.64, s),
    karambit_heavy_windup: (ctx, s) => buildWhooshBuffer(ctx, 460, 780, 0.09, 0.36, s),
    karambit_heavy_slash: (ctx, s) => buildWhooshBuffer(ctx, 1840, 360, 0.24, 0.80, s),
    bfly_draw_start: (ctx, s) => buildMechClickBuffer(ctx, 1320 + s * 30, 1580, 0.06, 0.35),
    bfly_open_clack: (ctx, s) => buildDoubleClickBuffer(ctx, 1620 + s * 40, 2260, 0.018, 0.09, 0.58),
    bfly_close_snap: (ctx, s) => buildDoubleClickBuffer(ctx, 1940 + s * 45, 1180, 0.022, 0.11, 0.76),
    bfly_inspect_rub: (ctx, s) => buildWhooshBuffer(ctx, 420, 290, 0.12, 0.24, s),
    bfly_palm_spin: (ctx, s) => buildWhooshBuffer(ctx, 1480, 960, 0.26, 0.42, s),
    bfly_toss_rattle: (ctx, s) => buildDoubleClickBuffer(ctx, 860 + s * 30, 1560, 0.045, 0.20, 0.52),
    bfly_light_whoosh: (ctx, s) => buildWhooshBuffer(ctx, 1560, 620, 0.13, 0.62, s),
    bfly_heavy_windup: (ctx, s) => buildWhooshBuffer(ctx, 380, 520, 0.08, 0.30, s),
    bfly_heavy_stab: (ctx, s) => buildWhooshBuffer(ctx, 1780, 520, 0.19, 0.76, s),
    melee_hit_flesh: (ctx) => buildMeleeImpactBuffer(ctx, "flesh"),
    melee_hit_armor: (ctx) => buildMeleeImpactBuffer(ctx, "armor"),
    melee_hit_wall: (ctx) => buildMeleeImpactBuffer(ctx, "wall"),
    melee_hit_backstab: (ctx) => buildMeleeImpactBuffer(ctx, "backstab")
  };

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
    boss_death: (ctx) => buildBossRoarBuffer(ctx, true),
    c4_beep: buildC4BeepBuffer,
    c4_plant_tick: (ctx) => buildMechClickBuffer(ctx, 1380, 1740, 0.055, 0.48),
    c4_planted: buildC4PlantedBuffer,
    c4_defuse_start: (ctx) => buildDoubleClickBuffer(ctx, 920, 1480, 0.03, 0.12, 0.52),
    c4_defused: (ctx) => buildDemoChimeBuffer(ctx, "win"),
    c4_explode: buildC4ExplodeBuffer,
    demo_round_start: (ctx) => buildDemoChimeBuffer(ctx, "start"),
    demo_round_win: (ctx) => buildDemoChimeBuffer(ctx, "win"),
    demo_round_loss: (ctx) => buildDemoChimeBuffer(ctx, "loss")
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
      this.activeTaggedSources = new Map();
      this.BOSS_CUE_MANIFEST = { ...BOSS_CUE_MANIFEST };
      this.SYNTH_KEYS = Object.freeze(Object.keys(SYNTH_ONLY_BUILDERS));
      this.MELEE_EVENT_KEYS = Object.freeze(Object.keys(MELEE_EVENT_BUILDERS));
    }

    getBuffer(ctx, key, variant = 0) {
      if (!ctx) return null;
      const cacheKey = variant > 0 ? `${key}#v${variant}` : key;
      if (this.buffers.has(cacheKey)) return this.buffers.get(cacheKey);

      // Build immediate PCM buffer so first shot never lags, while asynchronously loading local CC0 files
      let buf = null;
      if (MELEE_EVENT_BUILDERS[key]) buf = MELEE_EVENT_BUILDERS[key](ctx, variant);
      else if (SYNTH_ONLY_BUILDERS[key]) buf = SYNTH_ONLY_BUILDERS[key](ctx);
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

      if (buf) this.buffers.set(cacheKey, buf);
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

    fadeOutTag(ctx, tag, fadeSec = 0.05) {
      if (!ctx || !tag) return;
      const list = this.activeTaggedSources.get(tag);
      if (!list || !list.length) return;
      const now = ctx.currentTime;
      const dur = Math.max(0.01, Number(fadeSec) || 0.05);
      for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        try {
          const curVal = entry.gain.gain.value;
          entry.gain.gain.cancelScheduledValues(now);
          entry.gain.gain.setValueAtTime(curVal, now);
          entry.gain.gain.linearRampToValueAtTime(0.0001, now + dur);
          entry.src.stop(now + dur + 0.008);
        } catch (_) {}
      }
      this.activeTaggedSources.delete(tag);
    }

    play(ctx, key, volume = 0.42, pitchJitter = 0.04, opts = {}) {
      if (!ctx) return false;
      const variant = opts.variants > 1 ? Math.floor(Math.random() * opts.variants) : 0;
      const buf = this.getBuffer(ctx, key, variant);
      if (!buf) return false;
      try {
        if (opts.tag && opts.replaceTag) {
          this.fadeOutTag(ctx, opts.tag, 0.05);
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        if (opts.loop) src.loop = true;
        if (pitchJitter > 0) {
          src.playbackRate.value = 1 + (Math.random() * 2 - 1) * pitchJitter;
        }
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(volume, ctx.currentTime);
        src.connect(gain);
        gain.connect(ctx.destination);
        if (opts.tag) {
          if (!this.activeTaggedSources.has(opts.tag)) this.activeTaggedSources.set(opts.tag, []);
          const arr = this.activeTaggedSources.get(opts.tag);
          const entry = { src, gain };
          arr.push(entry);
          src.onended = () => {
            const idx = arr.indexOf(entry);
            if (idx >= 0) arr.splice(idx, 1);
          };
        }
        src.start(ctx.currentTime);
        return true;
      } catch (_) {
        return false;
      }
    }
  }

  root.FPS3D_AUDIO_BANK = new Fps3dAudioBank();
})(typeof window !== "undefined" ? window : globalThis);

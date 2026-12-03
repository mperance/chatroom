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
    usp: { durSec: 0.16, thumpFreq: 280, thumpEnd: 82, crackGain: 0.55, tailDecay: 28, lowpassAlpha: 0.22 }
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
    }

    getBuffer(ctx, key) {
      if (!ctx) return null;
      if (this.buffers.has(key)) return this.buffers.get(key);

      // Build immediate PCM buffer so first shot never lags, while asynchronously loading local CC0 files
      let buf = null;
      if (PRESETS[key]) buf = buildGunBuffer(ctx, PRESETS[key]);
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
      this.tryLoadExternal(ctx, key);
      return buf;
    }

    tryLoadExternal(ctx, key) {
      if (this.externalProbed.has(key) || typeof fetch !== "function") return;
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

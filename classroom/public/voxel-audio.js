/**
 * ============================================================================
 * 🔊 方块世界 · WebAudio 程序化 MC 音效引擎 (voxel-audio.js)
 * 零外部音频文件依赖，支持挖矿、破块、放置、拾取、挥剑、弓箭、盾牌、升级、附魔、Boss 吼叫
 * ============================================================================
 */
(function () {
  "use strict";

  let ctx = null;
  let muted = false;

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      try { ctx.resume(); } catch (_) {}
    }
    return ctx;
  }

  function playTone(freqStart, freqEnd, duration, type = "square", volume = 0.08, delay = 0) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playNoise(duration, filterFreq = 800, volume = 0.09) {
    const c = ensureCtx();
    if (!c) return;
    const bufSize = Math.max(256, Math.floor(c.sampleRate * duration));
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = filterFreq;
    const gain = c.createGain();
    const now = c.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start(now);
  }

  function play(sound) {
    try {
      switch (sound) {
        case "mine_tick":
          playNoise(0.045, 700 + Math.random() * 300, 0.055);
          break;
        case "break":
          playNoise(0.11, 1200, 0.10);
          playTone(170, 75, 0.09, "triangle", 0.08);
          break;
        case "place":
          playTone(190, 260, 0.06, "triangle", 0.09);
          break;
        case "pickup":
          playTone(540, 920, 0.075, "sine", 0.08);
          break;
        case "hit":
          playNoise(0.08, 1500, 0.09);
          playTone(220, 95, 0.08, "sawtooth", 0.07);
          break;
        case "hurt":
          playTone(180, 70, 0.14, "sawtooth", 0.10);
          break;
        case "bow":
          playTone(620, 220, 0.14, "triangle", 0.08);
          playNoise(0.06, 2200, 0.04);
          break;
        case "shield":
          playTone(320, 140, 0.12, "square", 0.09);
          break;
        case "eat":
          playNoise(0.06, 1000, 0.06);
          playTone(300, 420, 0.07, "sine", 0.05, 0.06);
          break;
        case "craft":
          playTone(440, 660, 0.08, "triangle", 0.07);
          playTone(660, 880, 0.10, "triangle", 0.07, 0.07);
          break;
        case "levelup":
          playTone(523, 523, 0.10, "triangle", 0.08, 0);
          playTone(659, 659, 0.10, "triangle", 0.08, 0.09);
          playTone(784, 1046, 0.18, "triangle", 0.09, 0.18);
          break;
        case "enchant":
          playTone(400, 900, 0.18, "sine", 0.08, 0);
          playTone(600, 1280, 0.22, "sine", 0.07, 0.12);
          break;
        case "explode":
          playNoise(0.45, 360, 0.18);
          playTone(95, 30, 0.42, "sawtooth", 0.12);
          break;
        case "fuse":
          playNoise(0.35, 3200, 0.08);
          playTone(900, 1400, 0.3, "sine", 0.03);
          break;
        case "boss_spawn":
          playTone(130, 55, 0.55, "sawtooth", 0.13, 0);
          playTone(98, 42, 0.65, "square", 0.10, 0.15);
          break;
        default:
          break;
      }
    } catch (_) {}
  }

  window.VoxelAudio = {
    play,
    setMuted: (v) => { muted = Boolean(v); },
    isMuted: () => muted
  };
})();

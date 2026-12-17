/* 《再派见习骑士来！》2.5D — 高质感 Web Audio 音效引擎（重点打磨清脆升调连击捡金币音效） */
(() => {
  "use strict";

  const PENTATONIC = [
    1046.50, // C6
    1174.66, // D6
    1318.51, // E6
    1567.98, // G6
    1760.00, // A6
    2093.00, // C7
    2349.32, // D7
    2637.02, // E7
    3135.96  // G7
  ];

  let ac = null;
  let enabled = true;
  let forceMuted = false;
  let unlocked = false;

  let coinStreak = 0;
  let lastCoinAt = 0;
  let lastDummySoundAt = 0;
  let lastHitSoundAt = 0;

  function ensureContext() {
    if (!enabled || forceMuted) return null;
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC(); } catch (_) { return null; }
    }
    if (ac.state === "suspended") {
      ac.resume().catch(() => {});
    }
    return ac;
  }

  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    ensureContext();
  }

  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio, { passive: true });

  function playTone(freq, dur, opts = {}) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + (opts.delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type || "triangle";
    osc.frequency.setValueAtTime(freq, now);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.slideTo), now + dur);
    }
    const peak = opts.gain ?? 0.08;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.012, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  const audio = {
    isEnabled: () => enabled,
    setEnabled(val) {
      enabled = !!val;
      if (enabled) {
        ensureContext();
        playTone(880, 0.07, { type: "triangle", gain: 0.06, slideTo: 1318 });
      }
    },
    setForceMuted(val) {
      forceMuted = !!val;
    },

    // 核心解压音效：清脆多层次升调连击捡金币！
    coinCollect(isClickCrit = false, isRareGem = false) {
      const nowMs = performance.now();
      if (nowMs - lastCoinAt < 480) {
        coinStreak = Math.min(PENTATONIC.length - 1, coinStreak + 1);
      } else {
        coinStreak = 0;
      }
      lastCoinAt = nowMs;

      const base = PENTATONIC[coinStreak];
      if (isRareGem) {
        // 宝石：清亮水晶双和弦
        playTone(base, 0.14, { type: "sine", gain: 0.10 });
        playTone(base * 1.25, 0.16, { type: "triangle", gain: 0.08, delay: 0.035 });
        playTone(base * 1.5, 0.20, { type: "sine", gain: 0.07, delay: 0.07 });
        return;
      }
      // 主音：清脆金属叮当
      playTone(base, 0.085, { type: "triangle", gain: isClickCrit ? 0.115 : 0.095 });
      // 紧随的五度/八度高音泛音“叮-铃！”
      playTone(base * 1.5, 0.12, { type: "sine", gain: isClickCrit ? 0.09 : 0.065, delay: 0.032 });
      // 点击暴击额外加一层极亮微闪金属谐音
      if (isClickCrit) {
        playTone(base * 2.0, 0.11, { type: "sine", gain: 0.055, delay: 0.055 });
      }
    },

    // 运宝马车整批入库叮当声
    cartDeposit() {
      playTone(784, 0.08, { type: "triangle", gain: 0.075 });
      playTone(987.77, 0.09, { type: "triangle", gain: 0.075, delay: 0.05 });
      playTone(1318.51, 0.14, { type: "sine", gain: 0.085, delay: 0.10 });
    },

    // 木桩训练敲击（节流避免同时 25 人砍桩太吵）
    dummyTap() {
      const now = performance.now();
      if (now - lastDummySoundAt < 140) return;
      lastDummySoundAt = now;
      playTone(230 + Math.random() * 55, 0.045, { type: "square", gain: 0.024, slideTo: 120 });
    },

    // 训练完成转职闪光音
    classPromote() {
      playTone(587.33, 0.07, { type: "triangle", gain: 0.055 });
      playTone(880, 0.11, { type: "sine", gain: 0.06, delay: 0.045 });
    },

    // 满编齐发出征号角！
    marchHorn() {
      playTone(392.00, 0.11, { type: "sawtooth", gain: 0.05 });
      playTone(523.25, 0.12, { type: "sawtooth", gain: 0.055, delay: 0.09 });
      playTone(659.25, 0.22, { type: "triangle", gain: 0.075, delay: 0.18 });
    },

    hit() {
      const now = performance.now();
      if (now - lastHitSoundAt < 85) return;
      lastHitSoundAt = now;
      playTone(210 + Math.random() * 70, 0.05, { type: "square", gain: 0.025, slideTo: 95 });
    },

    arrow() {
      const now = performance.now();
      if (now - lastHitSoundAt < 90) return;
      lastHitSoundAt = now;
      playTone(720, 0.045, { type: "triangle", gain: 0.025, slideTo: 360 });
    },

    magic() {
      const now = performance.now();
      if (now - lastHitSoundAt < 95) return;
      lastHitSoundAt = now;
      playTone(520, 0.08, { type: "sine", gain: 0.032, slideTo: 880 });
    },

    reaction() {
      playTone(240, 0.12, { type: "sawtooth", gain: 0.06, slideTo: 760 });
      playTone(660, 0.16, { type: "triangle", gain: 0.065, delay: 0.04, slideTo: 1320 });
    },

    build() {
      playTone(180, 0.09, { type: "triangle", gain: 0.09, slideTo: 90 });
      playTone(523.25, 0.09, { type: "triangle", gain: 0.07, delay: 0.06 });
      playTone(783.99, 0.15, { type: "sine", gain: 0.075, delay: 0.12 });
    },

    techUnlock() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        playTone(f, 0.12, { type: "triangle", gain: 0.065, delay: i * 0.055 });
      });
    },

    campCapture() {
      [440, 554.37, 659.25, 880].forEach((f, i) => {
        playTone(f, 0.16, { type: "triangle", gain: 0.08, delay: i * 0.08 });
      });
    },

    victoryFanfare() {
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        playTone(f, 0.22, { type: "triangle", gain: 0.085, delay: i * 0.095 });
      });
    }
  };

  window.SquireAudio = audio;
})();

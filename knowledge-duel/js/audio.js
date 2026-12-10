/* 《脑力守护者：知识卡牌对决》零体积程序化 Web Audio 音效、学院/凯尔特酒馆双主题 BGM 与炉石开包音效套件 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  let ctx = null;
  let masterGain = null;
  let bgmGain = null;
  let sfxGain = null;
  let voiceGain = null;
  let reverbGain = null;
  let bgmMuted = false;
  let sfxMuted = false;
  let bgmTimer = null;
  let bgmStep = 0;
  let bgmPlaying = false;
  let bgmTheme = 'academy'; // 'academy' | 'tavern'
  let isActive = true;

  // 仪式阵悬停持续嗡鸣节点
  let altarHumNodes = null;
  // 酒馆篝火劈啪环境定时器
  let tavernAmbienceTimer = null;

  // 轻快魔法学院五声/大调竖琴旋律（频率 Hz）
  const BGM_NOTES = [
    523.25, 659.25, 783.99, 1046.5, 783.99, 659.25,
    587.33, 698.46, 880.00, 1174.66, 880.00, 698.46,
    493.88, 659.25, 783.99, 987.77, 783.99, 659.25,
    440.00, 523.25, 659.25, 880.00, 659.25, 523.25
  ];
  const BASS_NOTES = [261.63, 293.66, 246.94, 220.00];

  // 凯尔特/中世纪魔法酒馆 6/8 欢快笛子+手风琴旋律（D大调 Jig）
  const TAVERN_MELODY = [
    587.33, 659.25, 739.99, 880.00, 739.99, 659.25,
    783.99, 880.00, 987.77, 880.00, 739.99, 587.33,
    659.25, 739.99, 880.00, 987.77, 1174.66, 987.77,
    880.00, 739.99, 659.25, 739.99, 587.33, 440.00
  ];
  const TAVERN_CHORDS = [
    [146.83, 220.00, 293.66, 369.99], // D
    [196.00, 246.94, 293.66, 392.00], // G
    [220.00, 277.18, 329.63, 440.00], // A
    [146.83, 220.00, 293.66, 369.99]  // D
  ];

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended' && isActive) {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = 0.72;
      masterGain.connect(ctx.destination);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : 0.16;
      bgmGain.connect(masterGain);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxMuted ? 0 : 0.56;
      sfxGain.connect(masterGain);

      // RVC 真人旅店老板配音独立总线（母带已内置酒馆大厅混响，直通主输出保持人声清晰饱满）
      voiceGain = ctx.createGain();
      voiceGain.gain.value = sfxMuted ? 0 : 1.18;
      voiceGain.connect(masterGain);

      // 魔法酒馆大厅混响总线（1.35s 温暖衰减立体声脉冲响应）
      try {
        const convolver = ctx.createConvolver();
        const rate = ctx.sampleRate;
        const len = Math.floor(rate * 1.35);
        const ir = ctx.createBuffer(2, len, rate);
        for (let ch = 0; ch < 2; ch += 1) {
          const d = ir.getChannelData(ch);
          for (let i = 0; i < len; i += 1) {
            const decay = Math.pow(1 - i / len, 2.7);
            d[i] = (Math.random() * 2 - 1) * decay * 0.42;
          }
        }
        convolver.buffer = ir;
        reverbGain = ctx.createGain();
        reverbGain.gain.value = sfxMuted ? 0 : 0.24;
        sfxGain.connect(convolver);
        convolver.connect(reverbGain);
        reverbGain.connect(masterGain);
      } catch (_re) {}
      return ctx;
    } catch (_e) {
      return null;
    }
  }

  function tone(freq, dur, type, vol, startOffset, targetNode, slideTo) {
    const c = ensureContext();
    if (!c || !isActive) return;
    const now = c.currentTime + (startOffset || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(32, slideTo), now + dur);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol || 0.25, now + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(targetNode || sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  function noiseBurst(dur, vol, cutoffFreq, startOffset, filterType, qVal, slideFreqTo, targetNode) {
    const c = ensureContext();
    if (!c || !isActive) return;
    if (!targetNode && sfxMuted) return;
    const now = c.currentTime + (startOffset || 0);
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.35);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = filterType || 'lowpass';
    filter.frequency.setValueAtTime(cutoffFreq || 1400, now);
    if (slideFreqTo) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, slideFreqTo), now + dur);
    }
    if (qVal) filter.Q.value = qVal;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(vol || 0.22, now + Math.min(0.025, dur * 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(targetNode || sfxGain);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  // 纸张/皮革撕裂声（多段高频带通噪波 + 颗粒裂纹）
  function playRipNoise() {
    const c = ensureContext();
    if (!c || !isActive || sfxMuted) return;
    const dur = 0.36;
    const now = c.currentTime;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      const t = i / len;
      // 模拟纸纤维被快速撕开的锯齿颗粒包络
      const grain = 0.55 + 0.45 * Math.sin(i * 0.095) * Math.sin(i * 0.027);
      const env = Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5) * Math.pow(1 - t, 0.7);
      d[i] = (Math.random() * 2 - 1) * grain * env;
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(4200, now + dur * 0.75);
    bp.frequency.exponentialRampToValueAtTime(2100, now + dur);

    const g = c.createGain();
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(sfxGain);
    src.start(now);
    src.stop(now + dur + 0.02);

    // 撕裂瞬间附带魔力爆裂冲击与高音星芒
    tone(190, 0.16, 'triangle', 0.28, 0.04, sfxGain, 70);
    tone(1046.5, 0.22, 'sine', 0.18, 0.08, sfxGain, 1567.98);
  }

  // 本地 RVC v2 渲染的旅店老板真人中文配音引擎（Web Audio Buffer 优先 + HTMLAudio 零延迟回退，彻底告别机械 TTS）
  const VOICE_ASSET_VER = 'hd8';
  const VOICE_FILES = {
    pack_hover: `assets/sfx/voice_pack_hover.mp3?v=${VOICE_ASSET_VER}`,
    epic: `assets/sfx/voice_epic.mp3?v=${VOICE_ASSET_VER}`,
    legendary_full: `assets/sfx/voice_legendary_full.mp3?v=${VOICE_ASSET_VER}`,
    legendary_1: `assets/sfx/voice_legendary_1.mp3?v=${VOICE_ASSET_VER}`,
    legendary_2: `assets/sfx/voice_legendary_2.mp3?v=${VOICE_ASSET_VER}`,
    interrupt: `assets/sfx/voice_interrupt.mp3?v=${VOICE_ASSET_VER}`
  };
  const voiceRawBytes = {};
  const voiceBuffers = {};
  const voiceLoading = {};
  const voiceHtmlCache = {};
  let activeVoiceNode = null;
  let activeVoiceHtml = null;
  let voicePlaySeqToken = 0;
  let lastHoverVoiceAt = 0;
  let speechTimers = [];

  function clearSpeechTimers() {
    speechTimers.forEach((id) => clearTimeout(id));
    speechTimers = [];
  }

  function stopActiveVoice() {
    voicePlaySeqToken += 1;
    clearSpeechTimers();
    if (activeVoiceNode) {
      try {
        activeVoiceNode.onended = null;
        activeVoiceNode.stop();
      } catch (_e) {}
      activeVoiceNode = null;
    }
    if (activeVoiceHtml) {
      try {
        activeVoiceHtml.onended = null;
        activeVoiceHtml.pause();
        activeVoiceHtml.currentTime = 0;
      } catch (_e) {}
      activeVoiceHtml = null;
    }
  }

  function ensureVoiceHtml(key) {
    const url = VOICE_FILES[key];
    if (!url || typeof Audio === 'undefined') return null;
    if (!voiceHtmlCache[key]) {
      const a = new Audio(url);
      a.preload = 'auto';
      voiceHtmlCache[key] = a;
    }
    return voiceHtmlCache[key];
  }

  function fetchVoiceBuffer(key) {
    const url = VOICE_FILES[key];
    if (!url) return Promise.resolve(null);
    if (voiceBuffers[key]) return Promise.resolve(voiceBuffers[key]);
    if (voiceLoading[key]) return voiceLoading[key];
    if (typeof fetch !== 'function' || (window.location && window.location.protocol === 'file:')) {
      ensureVoiceHtml(key);
      return Promise.resolve(null);
    }
    voiceLoading[key] = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (!arr) return null;
        voiceRawBytes[key] = arr.slice(0);
        if (!ctx) return null;
        return ctx.decodeAudioData(arr).then((decoded) => {
          voiceBuffers[key] = decoded;
          return decoded;
        });
      })
      .catch(() => null)
      .finally(() => {
        delete voiceLoading[key];
      });
    return voiceLoading[key];
  }

  function decodePendingVoices() {
    if (!ctx) return;
    Object.keys(VOICE_FILES).forEach((key) => {
      if (voiceBuffers[key]) return;
      if (voiceRawBytes[key]) {
        const copy = voiceRawBytes[key].slice(0);
        ctx.decodeAudioData(copy).then((decoded) => {
          voiceBuffers[key] = decoded;
        }).catch(() => {});
      } else {
        fetchVoiceBuffer(key);
      }
    });
  }

  function preloadVoices() {
    Object.keys(VOICE_FILES).forEach((key) => {
      ensureVoiceHtml(key);
      fetchVoiceBuffer(key);
    });
  }

  function playSingleVoiceClip(key, gainMul, token, onDone) {
    if (token !== voicePlaySeqToken || sfxMuted || !isActive) return;
    const c = ensureContext();
    const volMul = gainMul != null ? gainMul : 1.0;

    if (c && voiceGain && voiceBuffers[key]) {
      try {
        const src = c.createBufferSource();
        src.buffer = voiceBuffers[key];
        const g = c.createGain();
        g.gain.value = volMul;
        src.connect(g);
        g.connect(voiceGain);
        activeVoiceNode = src;
        src.onended = () => {
          if (activeVoiceNode === src) activeVoiceNode = null;
          if (token === voicePlaySeqToken && typeof onDone === 'function') onDone();
        };
        src.start(0);
        return;
      } catch (_e) {}
    }

    // 若仍在解码或通过 file:// 打开，使用 HTMLAudio 零延迟播放同一条 RVC MP3
    const baseAudio = ensureVoiceHtml(key);
    if (baseAudio) {
      try {
        const a = baseAudio.cloneNode ? baseAudio.cloneNode(true) : new Audio(VOICE_FILES[key]);
        a.volume = Math.max(0, Math.min(1, 0.92 * volMul));
        activeVoiceHtml = a;
        a.onended = () => {
          if (activeVoiceHtml === a) activeVoiceHtml = null;
          if (token === voicePlaySeqToken && typeof onDone === 'function') onDone();
        };
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        fetchVoiceBuffer(key);
      } catch (_e) {}
    }
  }

  function playVoiceClip(key, opts) {
    if (sfxMuted || !isActive || !VOICE_FILES[key]) return;
    const cfg = opts || {};
    stopActiveVoice();
    const token = voicePlaySeqToken;
    const startFn = () => playSingleVoiceClip(key, cfg.gain != null ? cfg.gain : 1.05, token, cfg.onEnd);
    if (cfg.delayMs && cfg.delayMs > 0) {
      speechTimers.push(setTimeout(startFn, cfg.delayMs));
    } else {
      startFn();
    }
  }

  function playVoiceSequence(keys, opts) {
    if (sfxMuted || !isActive || !Array.isArray(keys) || keys.length === 0) return;
    const cfg = opts || {};
    stopActiveVoice();
    const token = voicePlaySeqToken;
    const gapMs = cfg.gapMs != null ? cfg.gapMs : 55;
    const gainMul = cfg.gain != null ? cfg.gain : 1.15;
    let idx = 0;
    const next = () => {
      if (token !== voicePlaySeqToken || idx >= keys.length || sfxMuted || !isActive) return;
      const key = keys[idx++];
      playSingleVoiceClip(key, gainMul, token, () => {
        if (idx < keys.length && token === voicePlaySeqToken) {
          speechTimers.push(setTimeout(next, gapMs));
        } else if (typeof cfg.onEnd === 'function') {
          cfg.onEnd();
        }
      });
    };
    if (cfg.delayMs && cfg.delayMs > 0) {
      speechTimers.push(setTimeout(next, cfg.delayMs));
    } else {
      next();
    }
  }

  // 兼容旧调用签名：自动映射到对应的本地 RVC 旅店老板配音，不再调用人机 TTS
  function speakAnnounce(text) {
    if (sfxMuted || !isActive) return;
    const t = String(text || '');
    if (/金色传说|哇哦/.test(t)) {
      playVoiceClip('legendary_full', { gain: 1.28 });
    } else if (/史诗/.test(t)) {
      playVoiceClip('epic', { gain: 1.15 });
    } else if (/打断|反击|天呐|抢先/.test(t)) {
      playVoiceClip('interrupt', { gain: 1.18 });
    } else if (/看看|好东西/.test(t)) {
      playVoiceClip('pack_hover', { gain: 1.08 });
    }
  }

  // 启动时即后台预加载 5 条 RVC 语音（总计仅 ~200 KB）
  preloadVoices();

  // 炉石式“翻牌骤静”：瞬间压低酒馆 BGM 营造悬念，再猛然爆开
  function duckBgm(silenceMs, recoverSec) {
    if (!ctx || !bgmGain || bgmMuted) return;
    const now = ctx.currentTime;
    try {
      bgmGain.gain.cancelScheduledValues(now);
      bgmGain.gain.setValueAtTime(bgmGain.gain.value, now);
      bgmGain.gain.linearRampToValueAtTime(0.008, now + 0.04);
      bgmGain.gain.setValueAtTime(0.008, now + (silenceMs || 220) / 1000);
      bgmGain.gain.linearRampToValueAtTime(0.16, now + (silenceMs || 220) / 1000 + (recoverSec || 0.75));
    } catch (_e) {}
  }

  // 群众惊叹“Whoooa!”与欢呼鼓掌合成音效
  function playCrowdGaspAndCheer(startOffset, intensity) {
    const off = startOffset || 0;
    const amp = intensity || 1.0;
    // 1. 同步惊叹气声 "Whoooa!"（双共振峰上扬滑音噪波）
    noiseBurst(0.52, 0.22 * amp, 480, off, 'bandpass', 3.4, 1180);
    noiseBurst(0.48, 0.16 * amp, 1150, off + 0.03, 'bandpass', 3.8, 2100);
    // 2. 紧随其后的热烈酒馆欢呼与掌声浪
    noiseBurst(0.95, 0.19 * amp, 1650, off + 0.28, 'bandpass', 1.4, 2400);
    for (let i = 0; i < 7; i += 1) {
      noiseBurst(0.055, (0.09 + Math.random() * 0.06) * amp, 2200 + i * 180, off + 0.34 + i * 0.09, 'bandpass', 2.2);
    }
  }

  // 连击递增音阶（答对第 1, 2, 3... 题音高节节攀升！）
  function playComboHit(streakCount) {
    if (sfxMuted || !isActive || !ensureContext()) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.5, 1174.66, 1318.5, 1567.98, 1760.0];
    const idx = Math.max(0, Math.min(scale.length - 1, (Number(streakCount) || 1) - 1));
    const f = scale[idx];
    tone(f, 0.14, 'triangle', 0.26, 0, sfxGain, f * 1.04);
    tone(f * 1.5, 0.16, 'sine', 0.15, 0.03, sfxGain);
  }

  // 悬停仪式阵时的低沉魔法嗡鸣 + 粉笔火花滋滋声
  function setAltarHum(active) {
    if (!active || sfxMuted || !isActive) {
      if (altarHumNodes) {
        try {
          const now = ctx ? ctx.currentTime : 0;
          altarHumNodes.gain.gain.setTargetAtTime(0.0001, now, 0.06);
          setTimeout(() => {
            if (altarHumNodes) {
              try { altarHumNodes.osc1.stop(); } catch (_e) {}
              try { altarHumNodes.osc2.stop(); } catch (_e) {}
              try { altarHumNodes.lfo.stop(); } catch (_e) {}
              altarHumNodes = null;
            }
          }, 160);
        } catch (_e) {
          altarHumNodes = null;
        }
      }
      return;
    }
    if (altarHumNodes) return;
    const c = ensureContext();
    if (!c) return;
    try {
      const now = c.currentTime;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.14, now + 0.18);

      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 520;

      const osc1 = c.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.value = 110;

      const osc2 = c.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = 164.81;

      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      lfo.frequency.value = 5.5;
      lfoGain.gain.value = 8;
      lfo.connect(lfoGain);
      lfoGain.connect(osc2.frequency);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(sfxGain);

      osc1.start(now);
      osc2.start(now);
      lfo.start(now);
      altarHumNodes = { osc1, osc2, lfo, gain: g };

      // 悬停瞬间加一点粉笔魔力滋滋火花
      noiseBurst(0.14, 0.12, 3200, 0, 'bandpass', 2.4, 5200);
      tone(880, 0.18, 'sine', 0.1, 0.02, sfxGain, 1174);
    } catch (_e) {}
  }

  function playSfx(name) {
    if (sfxMuted || !isActive) return;
    if (!ensureContext()) return;
    switch (name) {
      case 'click':
        tone(660, 0.06, 'sine', 0.16, 0, sfxGain, 840);
        break;
      case 'cardPick':
        tone(520, 0.08, 'triangle', 0.18, 0, sfxGain, 760);
        break;
      case 'cardCast':
        tone(440, 0.12, 'triangle', 0.22, 0, sfxGain, 880);
        tone(660, 0.14, 'sine', 0.18, 0.05, sfxGain, 1180);
        break;
      case 'duelOpen':
        tone(392, 0.14, 'triangle', 0.22, 0, sfxGain);
        tone(523.25, 0.18, 'triangle', 0.22, 0.08, sfxGain);
        tone(659.25, 0.24, 'sine', 0.24, 0.16, sfxGain);
        break;
      case 'tickUrgent':
        tone(880, 0.05, 'square', 0.08, 0, sfxGain, 660);
        break;
      case 'correct':
        tone(523.25, 0.12, 'triangle', 0.28, 0, sfxGain);
        tone(659.25, 0.12, 'triangle', 0.28, 0.08, sfxGain);
        tone(783.99, 0.14, 'triangle', 0.30, 0.16, sfxGain);
        tone(1046.5, 0.28, 'sine', 0.32, 0.24, sfxGain);
        break;
      case 'wrong':
        tone(310, 0.18, 'sawtooth', 0.18, 0, sfxGain, 210);
        tone(210, 0.28, 'sawtooth', 0.18, 0.14, sfxGain, 130);
        noiseBurst(0.24, 0.16, 700, 0.08);
        break;
      case 'hitMath':
        tone(920, 0.16, 'sawtooth', 0.2, 0, sfxGain, 260);
        tone(1320, 0.12, 'sine', 0.22, 0.04, sfxGain, 540);
        noiseBurst(0.18, 0.22, 2400, 0.03);
        break;
      case 'hitChinese':
        tone(260, 0.22, 'sawtooth', 0.24, 0, sfxGain, 95);
        tone(520, 0.16, 'triangle', 0.2, 0.04, sfxGain, 220);
        noiseBurst(0.26, 0.28, 1200, 0.02);
        break;
      case 'hitEnglish':
        tone(1280, 0.1, 'square', 0.14, 0, sfxGain, 420);
        tone(860, 0.14, 'triangle', 0.2, 0.06, sfxGain, 300);
        noiseBurst(0.16, 0.24, 3400, 0);
        break;
      case 'shieldUp':
        tone(440, 0.16, 'sine', 0.24, 0, sfxGain, 660);
        tone(880, 0.22, 'triangle', 0.2, 0.08, sfxGain, 1100);
        break;
      case 'healUp':
        tone(523.25, 0.16, 'sine', 0.2, 0, sfxGain);
        tone(659.25, 0.16, 'sine', 0.22, 0.09, sfxGain);
        tone(783.99, 0.26, 'sine', 0.22, 0.18, sfxGain);
        break;
      case 'turnStart':
        tone(440, 0.1, 'triangle', 0.16, 0, sfxGain);
        tone(587.33, 0.15, 'triangle', 0.18, 0.07, sfxGain);
        break;
      case 'victory':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          tone(f, 0.26, 'triangle', 0.26, i * 0.11, sfxGain);
        });
        break;
      case 'defeat':
        [392, 349.23, 311.13, 261.63].forEach((f, i) => {
          tone(f, 0.26, 'sawtooth', 0.16, i * 0.15, sfxGain);
        });
        break;

      // ===== 炉石风 8 阶段开包仪式专属音效套件 =====
      case 'packGrab':
        // 皮革抓握闷响 + 纸包沙沙 + 微小金属徽章清响
        tone(135, 0.11, 'triangle', 0.24, 0, sfxGain, 76);
        noiseBurst(0.14, 0.15, 1800, 0.01, 'bandpass', 1.4, 2800);
        tone(1864, 0.11, 'sine', 0.11, 0.04, sfxGain);
        tone(2489, 0.14, 'sine', 0.09, 0.07, sfxGain);
        break;
      case 'packRustle':
        noiseBurst(0.12, 0.1, 2200, 0, 'bandpass', 1.8, 1200);
        break;
      case 'packShake':
        // 渐强震动隆隆声 + 魔力膨胀嗡鸣（0.7s）
        tone(92, 0.68, 'sawtooth', 0.15, 0, sfxGain, 240);
        tone(148, 0.68, 'triangle', 0.18, 0.04, sfxGain, 390);
        for (let i = 0; i < 6; i += 1) {
          noiseBurst(0.08, 0.09 + i * 0.025, 950 + i * 260, i * 0.105, 'bandpass', 1.4);
        }
        break;
      case 'packGlow':
        // 徽章猛烈闪耀 + 风铃高频星芒爬升（0.6s）
        tone(330, 0.58, 'triangle', 0.2, 0, sfxGain, 880);
        [880, 1174.66, 1396.91, 1760, 2093, 2637].forEach((f, idx) => {
          tone(f, 0.26, 'sine', 0.14 + idx * 0.015, idx * 0.085, sfxGain);
        });
        noiseBurst(0.42, 0.12, 3200, 0.12, 'bandpass', 2.2, 6000);
        break;
      case 'packRip':
        // 帧④ 纸张/帆布狠狠撕裂爆开！
        playRipNoise();
        break;
      case 'packBurst':
        // 帧⑤ 魔力大爆炸 + 学识漩涡呼啸 + 星尘回响
        tone(138, 0.45, 'triangle', 0.34, 0, sfxGain, 42);
        noiseBurst(0.55, 0.34, 1800, 0, 'lowpass', 0.8, 380);
        noiseBurst(0.5, 0.22, 2600, 0.04, 'bandpass', 1.5, 5400);
        [587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, idx) => {
          tone(f, 0.34, 'sine', 0.16, 0.06 + idx * 0.055, sfxGain);
        });
        break;
      case 'cardDeal':
        // 帧⑥ 飞牌嗖声 + 落地闷响
        noiseBurst(0.13, 0.18, 2800, 0, 'bandpass', 1.6, 820);
        tone(190, 0.08, 'triangle', 0.18, 0.09, sfxGain, 95);
        break;
      case 'cardHoverTap':
        tone(420, 0.05, 'triangle', 0.11, 0, sfxGain, 560);
        break;
      case 'cardHoverRare':
        tone(587.33, 0.14, 'sine', 0.13, 0, sfxGain, 880);
        break;
      case 'cardHoverEpic':
        tone(523.25, 0.18, 'triangle', 0.14, 0, sfxGain, 783.99);
        tone(1046.5, 0.2, 'sine', 0.1, 0.04, sfxGain);
        break;
      case 'cardHoverLegendary':
        tone(440, 0.24, 'triangle', 0.16, 0, sfxGain, 880);
        tone(1318.5, 0.26, 'sine', 0.13, 0.04, sfxGain, 1760);
        break;
      case 'cardFlipCommon':
        noiseBurst(0.09, 0.14, 2400, 0, 'bandpass', 1.5, 1100);
        tone(587.33, 0.11, 'triangle', 0.2, 0.02, sfxGain, 783.99);
        break;
      case 'cardFlipRare':
        noiseBurst(0.11, 0.16, 2800, 0, 'bandpass', 1.5, 1400);
        [659.25, 830.61, 987.77, 1318.5].forEach((f, i) => {
          tone(f, 0.24, 'triangle', 0.2, i * 0.055, sfxGain);
        });
        break;
      case 'packHoverVoice': {
        const nowTs = Date.now();
        if (nowTs - lastHoverVoiceAt > 5600) {
          lastHoverVoiceAt = nowTs;
          // ai.md 1. 抽卡期待阶段（本地 RVC v2 旅店老板真人音色）
          playVoiceClip('pack_hover', { gain: 1.12 });
        }
        break;
      }
      case 'fuseTick':
        noiseBurst(0.045, 0.075, 3400, 0, 'bandpass', 2.5, 1800);
        break;
      case 'interruptClash':
        // 实时抢答打断 + 碎屏玻璃爆裂 + ai.md 4. 本地 RVC v2 极速解说绝杀语音
        duckBgm(320, 0.75);
        tone(160, 0.28, 'sawtooth', 0.28, 0, sfxGain, 48);
        noiseBurst(0.32, 0.30, 4800, 0, 'highpass', 1.2, 1600);
        for (let i = 0; i < 6; i += 1) {
          tone(1800 + i * 420, 0.08, 'triangle', 0.13, 0.02 + i * 0.032, sfxGain, 950);
        }
        playVoiceClip('interrupt', { gain: 1.22, delayMs: 45 });
        break;
      case 'cardFlipEpic':
        // 骤静 -> 简洁魔法重击 + 清亮和弦 + 本地 RVC v2 中文旅店老板配音主体突出！
        duckBgm(320, 0.9);
        tone(110, 0.24, 'triangle', 0.18, 0.02, sfxGain, 55);
        [293.66, 440, 587.33, 880].forEach((f, i) => {
          tone(f, 0.36, 'triangle', 0.14, 0.03 + i * 0.035, sfxGain);
        });
        playVoiceClip('epic', { gain: 1.25, delayMs: 90 });
        break;
      case 'cardFlipLegendary':
        // ai.md 3. 全场最高潮：骤静 -> 宏大开场钟声 -> 完整无缝高激情「哇——！金色传说！！」爆发 -> 尾部礼花欢呼！
        duckBgm(420, 1.55);
        tone(98, 0.34, 'triangle', 0.22, 0.02, sfxGain, 48);
        [261.63, 392.00, 523.25, 783.99, 1046.5].forEach((f, i) => {
          tone(f, 0.48, 'triangle', 0.15, 0.04 + i * 0.038, sfxGain);
        });
        playVoiceClip('legendary_full', { gain: 1.35, delayMs: 110 });
        playCrowdGaspAndCheer(2.45, 0.36);
        break;
      case 'packComplete':
        // 帧⑧ 欢庆小号乐曲 + 卡牌金币入袋
        [587.33, 739.99, 880, 1174.66, 987.77, 1174.66, 1479.98].forEach((f, i) => {
          tone(f, i === 6 ? 0.5 : 0.18, 'triangle', 0.22, i * 0.085, sfxGain);
        });
        noiseBurst(0.22, 0.12, 2400, 0.25, 'bandpass', 1.6, 1000);
        break;
      default:
        break;
    }
  }

  function stopTavernAmbience() {
    if (tavernAmbienceTimer) {
      clearInterval(tavernAmbienceTimer);
      tavernAmbienceTimer = null;
    }
  }

  function startTavernAmbience() {
    stopTavernAmbience();
    // 轻柔的壁炉篝火劈啪声与暖酒馆呼吸底噪
    tavernAmbienceTimer = setInterval(() => {
      if (bgmTheme !== 'tavern' || !bgmPlaying || bgmMuted || !isActive || document.hidden || !ctx || ctx.state !== 'running') {
        return;
      }
      if (Math.random() < 0.65) {
        // 极轻的篝火火星劈啪声
        noiseBurst(0.035 + Math.random() * 0.04, 0.045, 2200 + Math.random() * 1800, 0, 'bandpass', 2.8, 900, bgmGain);
      }
      if (Math.random() < 0.28) {
        // 极轻的温暖酒馆低频底噪呼吸
        noiseBurst(0.32, 0.03, 520 + Math.random() * 260, 0.04, 'bandpass', 1.6, 420, bgmGain);
      }
    }, 360);
  }

  function runBgmTick() {
    if (!bgmPlaying || bgmMuted || !isActive || document.hidden || !ctx || ctx.state !== 'running') {
      return;
    }
    if (bgmTheme === 'tavern') {
      // 欢快凯尔特酒馆 6/8 拍（笛子主旋律 + 手风琴双声部和弦 + 拨弦低音）
      const m = TAVERN_MELODY[bgmStep % TAVERN_MELODY.length];
      // 笛子主音（轻快跳跃）
      tone(m, 0.22, 'sine', 0.22, 0, bgmGain);
      tone(m * 2, 0.16, 'sine', 0.05, 0, bgmGain);
      // 拍 1 和 拍 4：手风琴+低音拨弦
      if (bgmStep % 6 === 0) {
        const chord = TAVERN_CHORDS[Math.floor(bgmStep / 6) % TAVERN_CHORDS.length];
        tone(chord[0], 0.55, 'triangle', 0.24, 0, bgmGain);
        tone(chord[1], 0.42, 'triangle', 0.11, 0.01, bgmGain);
        tone(chord[2], 0.42, 'triangle', 0.10, 0.01, bgmGain);
      } else if (bgmStep % 6 === 3) {
        const chord = TAVERN_CHORDS[Math.floor(bgmStep / 6) % TAVERN_CHORDS.length];
        tone(chord[1], 0.28, 'triangle', 0.13, 0, bgmGain);
        tone(chord[3], 0.26, 'triangle', 0.10, 0, bgmGain);
      }
      bgmStep = (bgmStep + 1) % TAVERN_MELODY.length;
    } else {
      const note = BGM_NOTES[bgmStep % BGM_NOTES.length];
      tone(note, 0.34, 'sine', 0.24, 0, bgmGain);
      if (bgmStep % 6 === 0) {
        const bass = BASS_NOTES[Math.floor(bgmStep / 6) % BASS_NOTES.length];
        tone(bass, 0.9, 'triangle', 0.22, 0, bgmGain);
      }
      bgmStep = (bgmStep + 1) % BGM_NOTES.length;
    }
  }

  function restartBgmInterval() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
    if (!bgmPlaying) return;
    const ms = bgmTheme === 'tavern' ? 235 : 340;
    bgmTimer = setInterval(runBgmTick, ms);
    if (bgmTheme === 'tavern') startTavernAmbience();
    else stopTavernAmbience();
  }

  function startBgm() {
    if (bgmPlaying) return;
    bgmPlaying = true;
    restartBgmInterval();
  }

  function stopBgm() {
    bgmPlaying = false;
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
    stopTavernAmbience();
    setAltarHum(false);
  }

  function setBgmTheme(theme) {
    const next = theme === 'tavern' ? 'tavern' : 'academy';
    if (bgmTheme === next) return;
    bgmTheme = next;
    bgmStep = 0;
    if (bgmPlaying) {
      restartBgmInterval();
    } else if (next === 'tavern' && !bgmMuted) {
      startBgm();
    }
  }

  function syncGains() {
    if (!ctx) return;
    if (bgmGain) bgmGain.gain.setTargetAtTime(bgmMuted ? 0 : 0.16, ctx.currentTime, 0.03);
    if (sfxGain) sfxGain.gain.setTargetAtTime(sfxMuted ? 0 : 0.56, ctx.currentTime, 0.03);
    if (voiceGain) voiceGain.gain.setTargetAtTime(sfxMuted ? 0 : 1.18, ctx.currentTime, 0.03);
    if (reverbGain) reverbGain.gain.setTargetAtTime(sfxMuted ? 0 : 0.24, ctx.currentTime, 0.03);
    if (sfxMuted) {
      setAltarHum(false);
      stopActiveVoice();
    }
  }

  function unlock() {
    ensureContext();
    decodePendingVoices();
    if (bgmPlaying && !bgmMuted && isActive && ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  KD.Audio = {
    unlock,
    playSfx,
    playComboHit,
    playVoiceClip,
    playVoiceSequence,
    stopActiveVoice,
    preloadVoices,
    speakAnnounce,
    duckBgm,
    setAltarHum,
    setBgmTheme,
    getBgmTheme: () => bgmTheme,
    startBgm,
    stopBgm,
    isBgmMuted: () => bgmMuted,
    isSfxMuted: () => sfxMuted,
    toggleBgm() {
      bgmMuted = !bgmMuted;
      syncGains();
      return bgmMuted;
    },
    toggleSfx() {
      sfxMuted = !sfxMuted;
      syncGains();
      return sfxMuted;
    },
    setMute(bgm, sfx) {
      bgmMuted = !!bgm;
      sfxMuted = !!sfx;
      syncGains();
    },
    setActive(active) {
      isActive = !!active;
      if (!isActive) {
        setAltarHum(false);
        stopActiveVoice();
      }
      if (!ctx) return;
      if (!isActive && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      } else if (isActive && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }
  };
})();

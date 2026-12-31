// 《三角海行动》双引擎沉浸式航海音频系统 (uilianks/chirp 工作室级 WAV 配乐/环境音/海战音效 + WebAudio 零外链混合总线)
window.SailGame = window.SailGame || {};

(function (G) {
  // chirp 预合成高保真 WAV 资源清单（5 BGM + 3 环境音 + 19 SFX，100% file:/// 离线本地直读，零 fetch / 零跨域！）
  G.AUDIO_FILES = {
    music: {
      harbor: 'assets/audio/out/music/bgm_harbor.wav',
      calm:   'assets/audio/out/music/bgm_voyage.wav',
      voyage: 'assets/audio/out/music/bgm_voyage.wav',
      frost:  'assets/audio/out/music/bgm_frost.wav',
      storm:  'assets/audio/out/music/bgm_storm.wav',
      boss:   'assets/audio/out/music/bgm_boss.wav',
    },
    ambience: {
      harbor: 'assets/audio/out/sfx/amb_harbor.wav',
      sea:    'assets/audio/out/sfx/amb_sea.wav',
      storm:  'assets/audio/out/sfx/amb_storm.wav',
    },
    sfx: {
      cannon_light: 'assets/audio/out/sfx/sfx_cannon_light.wav',
      cannon_heavy: 'assets/audio/out/sfx/sfx_cannon_heavy.wav',
      hit_wood:     'assets/audio/out/sfx/sfx_hit_wood.wav',
      ricochet:     'assets/audio/out/sfx/sfx_ricochet.wav',
      armor_break:  'assets/audio/out/sfx/sfx_armor_break.wav',
      explosion:    'assets/audio/out/sfx/sfx_explosion.wav',
      smoke_deploy: 'assets/audio/out/sfx/sfx_smoke_deploy.wav',
      torpedo_drop: 'assets/audio/out/sfx/sfx_torpedo_drop.wav',
      dash_wind:    'assets/audio/out/sfx/sfx_dash_wind.wav',
      repair_tick:  'assets/audio/out/sfx/sfx_repair_tick.wav',
      repair_done:  'assets/audio/out/sfx/sfx_repair_done.wav',
      search_tick:  'assets/audio/out/sfx/sfx_search_tick.wav',
      reveal_gold:  'assets/audio/out/sfx/sfx_reveal_gold.wav',
      reveal_red:   'assets/audio/out/sfx/sfx_reveal_red.wav',
      coin:         'assets/audio/out/sfx/sfx_coin.wav',
      harbor_bell:  'assets/audio/out/sfx/sfx_harbor_bell.wav',
      extract_victory: 'assets/audio/out/sfx/sfx_extract_victory.wav',
      pvp_kill:        'assets/audio/out/sfx/sfx_pvp_kill.wav',
      crate_open:      'assets/audio/out/sfx/sfx_crate_open.wav',
    },
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.comp = null;
      this.muted = false;
      this.musicEnabled = true;
      this.musicMood = 'harbor';   // 'harbor' | 'calm' | 'frost' | 'storm' | 'boss'
      this.ambientMood = 'harbor'; // 'harbor' | 'sea' | 'storm'
      this.stormIntensity = 0;
      this.volume = 0.62;
      this.bgmMix = 0.44;
      this.ambMix = 0.36;
      this.sfxMix = 0.72;

      this.unlocked = false;
      this._bgmTracks = {};
      this._ambTracks = {};
      this._sfxPools = {};
      this._sfxLastPlay = {};
      this._fadeTimer = null;

      this._bindAutoUnlock();
    }

    _hasHtmlAudio() {
      return typeof Audio === 'function';
    }

    _bindAutoUnlock() {
      if (typeof window === 'undefined' || !window.addEventListener) return;
      const unlock = () => {
        this.init();
        if (this.unlocked) {
          window.removeEventListener('pointerdown', unlock, true);
          window.removeEventListener('keydown', unlock, true);
        }
      };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
    }

    init() {
      this.unlocked = true;
      // 1. 初始化 WebAudio 辅助总线（用于冰炮/火炮/雷电/声纳/晶盾等特殊合成音效）
      if (!this.ctx && typeof window !== 'undefined') {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
          this.ctx = new AC();
          this.comp = this.ctx.createDynamicsCompressor();
          this.comp.threshold.value = -14;
          this.comp.knee.value = 18;
          this.comp.ratio.value = 6;
          this.master = this.ctx.createGain();
          this.master.gain.value = this.muted ? 0 : this.volume;
          this.comp.connect(this.master);
          this.master.connect(this.ctx.destination);
        }
      } else if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      // 2. 启动 chirp 无缝循环 BGM + 环境音淡入淡出混音器
      if (this._hasHtmlAudio()) {
        this._ensureLoopTrack(this._bgmTracks, this.musicMood, G.AUDIO_FILES.music[this.musicMood] || G.AUDIO_FILES.music.harbor);
        this._ensureLoopTrack(this._ambTracks, this.ambientMood, G.AUDIO_FILES.ambience[this.ambientMood] || G.AUDIO_FILES.ambience.harbor);
        this._startCrossfadeTicker();
        this._kickActiveLoops();
      }
    }

    _ensureLoopTrack(store, key, src) {
      if (!this._hasHtmlAudio() || !src) return null;
      if (store[key]) return store[key];
      const el = new Audio(src);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      store[key] = { el, curVol: 0, src };
      return store[key];
    }

    _kickActiveLoops() {
      if (!this.unlocked || !this._hasHtmlAudio()) return;
      if (!this.muted && this.musicEnabled) {
        const bt = this._ensureLoopTrack(this._bgmTracks, this.musicMood, G.AUDIO_FILES.music[this.musicMood]);
        if (bt && bt.el.paused) this._safePlay(bt.el);
      }
      if (!this.muted) {
        const at = this._ensureLoopTrack(this._ambTracks, this.ambientMood, G.AUDIO_FILES.ambience[this.ambientMood]);
        if (at && at.el.paused) this._safePlay(at.el);
      }
    }

    _safePlay(el) {
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (_) {}
    }

    _startCrossfadeTicker() {
      if (this._fadeTimer || typeof setInterval !== 'function') return;
      this._fadeTimer = setInterval(() => this._tickCrossfade(), 60);
    }

    _tickCrossfade() {
      if (!this.unlocked) return;
      const step = 0.045;
      // BGM 5 生态平滑交叉淡入淡出
      const bgmTargetMax = (this.muted || !this.musicEnabled) ? 0 : Math.min(1, this.volume * this.bgmMix);
      for (const [k, tr] of Object.entries(this._bgmTracks)) {
        const target = k === this.musicMood ? bgmTargetMax : 0;
        if (target > 0.005 && tr.el.paused) this._safePlay(tr.el);
        const diff = target - tr.curVol;
        if (Math.abs(diff) <= step) tr.curVol = target;
        else tr.curVol += Math.sign(diff) * step;
        tr.el.volume = Math.max(0, Math.min(1, tr.curVol));
        if (tr.curVol <= 0.001 && target === 0 && !tr.el.paused) {
          tr.el.pause();
        }
      }
      // 海洋/港口/风暴 3 生态立体环境音平滑交叉淡入淡出
      const stormBoost = this.ambientMood === 'storm' ? 1.18 : (1.0 + this.stormIntensity * 0.25);
      const ambTargetMax = this.muted ? 0 : Math.min(1, this.volume * this.ambMix * stormBoost);
      for (const [k, tr] of Object.entries(this._ambTracks)) {
        const target = k === this.ambientMood ? ambTargetMax : 0;
        if (target > 0.005 && tr.el.paused) this._safePlay(tr.el);
        const diff = target - tr.curVol;
        if (Math.abs(diff) <= step) tr.curVol = target;
        else tr.curVol += Math.sign(diff) * step;
        tr.el.volume = Math.max(0, Math.min(1, tr.curVol));
        if (tr.curVol <= 0.001 && target === 0 && !tr.el.paused) {
          tr.el.pause();
        }
      }
    }

    // 播放 chirp 预合成高质量 WAV 音效（带复音池 + 防抖冷却 + 细微音高随机变化杜绝机械感！）
    _playSfxFile(key, opts = {}) {
      if (this.muted || !this._hasHtmlAudio()) return false;
      const src = G.AUDIO_FILES.sfx[key];
      if (!src) return false;
      const now = Date.now();
      const cdMs = opts.cdMs != null ? opts.cdMs : 45;
      if (cdMs > 0 && now - (this._sfxLastPlay[key] || 0) < cdMs) return true;
      this._sfxLastPlay[key] = now;

      let pool = this._sfxPools[key];
      if (!pool) {
        pool = [];
        this._sfxPools[key] = pool;
      }
      let voice = pool.find((a) => a.paused || a.ended);
      if (!voice) {
        if (pool.length < (opts.maxVoices || 4)) {
          voice = new Audio(src);
          voice.preload = 'auto';
          pool.push(voice);
        } else {
          voice = pool[0];
          try { voice.currentTime = 0; } catch (_) {}
        }
      } else {
        try { voice.currentTime = 0; } catch (_) {}
      }
      const vol = Math.max(0, Math.min(1, this.volume * this.sfxMix * (opts.vol != null ? opts.vol : 1.0)));
      voice.volume = vol;
      if (opts.pitchVar && opts.pitchVar > 0) {
        try { voice.playbackRate = 1 + (Math.random() * 2 - 1) * opts.pitchVar; } catch (_) {}
      } else {
        try { voice.playbackRate = opts.rate || 1.0; } catch (_) {}
      }
      this._safePlay(voice);
      return true;
    }

    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      if (this.musicEnabled) this._kickActiveLoops();
      this._tickCrossfade();
      return this.musicEnabled;
    }

    setMusicMood(mood) {
      const norm = mood === 'voyage' ? 'calm' : (G.AUDIO_FILES.music[mood] ? mood : 'calm');
      if (this.musicMood === norm) return;
      this.musicMood = norm;
      if (this.unlocked && this._hasHtmlAudio()) {
        this._ensureLoopTrack(this._bgmTracks, norm, G.AUDIO_FILES.music[norm]);
        this._kickActiveLoops();
      }
    }

    setAmbientMood(mood) {
      const norm = G.AUDIO_FILES.ambience[mood] ? mood : 'sea';
      if (this.ambientMood === norm) return;
      this.ambientMood = norm;
      if (this.unlocked && this._hasHtmlAudio()) {
        this._ensureLoopTrack(this._ambTracks, norm, G.AUDIO_FILES.ambience[norm]);
        this._kickActiveLoops();
      }
    }

    setStormIntensity(level) {
      this.stormIntensity = Math.max(0, Math.min(1, Number(level) || 0));
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    setMuted(muted) {
      this.muted = !!muted;
      if (this.master && this.ctx && this.master.gain) {
        if (typeof this.master.gain.setTargetAtTime === 'function') {
          this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
        } else {
          this.master.gain.value = this.muted ? 0 : this.volume;
        }
      }
      if (this.muted) {
        for (const pool of Object.values(this._sfxPools)) {
          for (const a of pool) { try { a.pause(); } catch (_) {} }
        }
        for (const store of [this._bgmTracks, this._ambTracks]) {
          for (const tr of Object.values(store)) { try { tr.el.pause(); } catch (_) {} }
        }
      } else {
        if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
          this.ctx.resume().catch(() => {});
        }
        this._kickActiveLoops();
      }
      this._tickCrossfade();
      return this.muted;
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v)));
      if (this.master && this.ctx && !this.muted) {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
      }
      this._tickCrossfade();
      return this.volume;
    }

    // ==================== 核心海战与三角洲交互音效（优先 chirp 工作室级 WAV！） ====================

    playCannon(heavy = false) {
      this.init(); if (this.muted) return;
      if (this._playSfxFile(heavy ? 'cannon_heavy' : 'cannon_light', { vol: heavy ? 0.96 : 0.84, pitchVar: 0.07, cdMs: 55 })) return;
      this._synthCannonFallback(heavy);
    }

    playHit(big = false) {
      this.init(); if (this.muted) return;
      if (big && this._playSfxFile('armor_break', { vol: 0.85, pitchVar: 0.06, cdMs: 60 })) return;
      if (this._playSfxFile('hit_wood', { vol: 0.78, pitchVar: 0.08, cdMs: 45 })) return;
      this._synthHitFallback(big);
    }

    // 低级子弹无法击穿高级船甲 -> 清脆金属跳弹声！
    playRicochet() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('ricochet', { vol: 0.86, pitchVar: 0.09, cdMs: 65 })) return;
      this._synthHitFallback(false);
    }

    // 高穿弹药击碎目标船甲 -> 厚重破甲撕裂声！
    playArmorBreak() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('armor_break', { vol: 0.92, pitchVar: 0.06, cdMs: 70 })) return;
      this._synthHitFallback(true);
    }

    // 沉船 / 鱼雷 / 迫击炮海面大爆炸
    playExplosion() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('explosion', { vol: 0.95, pitchVar: 0.05, cdMs: 80 })) return;
      this._synthCannonFallback(true);
    }

    // [Q] 海雾烟幕释放
    playSmoke() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('smoke_deploy', { vol: 0.90, cdMs: 120 })) return;
      this.playDash();
    }

    // [E] 潜航鱼雷水雷投放
    playTorpedo() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('torpedo_drop', { vol: 0.88, cdMs: 100 })) return;
      this.playSplash();
    }

    // [Space] 顺风疾驰 / 涡轮冲刺
    playDash() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('dash_wind', { vol: 0.88, pitchVar: 0.05, cdMs: 100 })) return;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(0.35);
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(420, t);
      f.frequency.exponentialRampToValueAtTime(1400, t + 0.25);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      n.connect(f); f.connect(g); g.connect(this.comp);
      n.start(t);
    }

    // [F] 三角洲维修包读条打血脉动 & 完成音效
    playRepairTick() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('repair_tick', { vol: 0.78, pitchVar: 0.04, cdMs: 180 })) return;
      this.playSnap(false);
    }

    playRepairDone() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('repair_done', { vol: 0.86, cdMs: 150 })) return;
      this.playSnap(true);
    }

    playSearchTick() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('search_tick', { vol: 0.66, pitchVar: 0.03, cdMs: 65 })) return;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, t);
      osc.frequency.exponentialRampToValueAtTime(640, t + 0.045);
      g.gain.setValueAtTime(0.06, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.055);
    }

    playTierReveal(tierId = 1) {
      this.init(); if (this.muted) return;
      if (tierId >= 6 && this._playSfxFile('reveal_red', { vol: 1.0, cdMs: 120 })) return;
      if (tierId === 5 && this._playSfxFile('reveal_gold', { vol: 0.94, cdMs: 90 })) return;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      if (tierId >= 4) {
        [587.3, 880].forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          const st = t + i * 0.05;
          osc.frequency.setValueAtTime(freq, st);
          g.gain.setValueAtTime(0.13, st);
          g.gain.exponentialRampToValueAtTime(0.001, st + 0.20);
          osc.connect(g); g.connect(this.comp);
          osc.start(st); osc.stop(st + 0.22);
        });
      } else {
        const f = tierId === 3 ? 740 : (tierId === 2 ? 620 : 520);
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.10, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(g); g.connect(this.comp);
        osc.start(t); osc.stop(t + 0.14);
      }
    }

    playCoin(combo = 1) {
      this.init(); if (this.muted) return;
      const rate = 1 + Math.min(3, Math.max(0, combo - 1)) * 0.06;
      if (this._playSfxFile('coin', { vol: 0.80, rate, cdMs: 55 })) return;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const notes = [880, 1175, 1318.5, 1568];
      const count = Math.min(4, Math.max(1, combo));
      for (let i = 0; i < count; i++) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        const st = t + i * 0.055;
        osc.frequency.setValueAtTime(notes[i], st);
        g.gain.setValueAtTime(0.11, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.17);
      }
    }

    playHarborBell() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('harbor_bell', { vol: 0.88, cdMs: 250 })) return;
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      [659.25, 987.77].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.14);
        g.gain.setValueAtTime(0.16, t + i * 0.14);
        g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.14 + 0.65);
        osc.connect(g); g.connect(this.comp);
        osc.start(t + i * 0.14); osc.stop(t + i * 0.14 + 0.7);
      });
    }

    // 成功撤离结算：黄金铜管凯旋号角 + 金钟 + 金币落袋（优先 WAV，回退 WebAudio 合成）
    playExtractVictory() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('extract_victory', { vol: 0.96, cdMs: 240 })) return;
      this._synthExtractVictoryFallback();
    }

    // 击沉玩家战舰：深沉战鼓连击 + 清越铜锣破浪（优先 WAV，回退 WebAudio 合成）
    playPvpKill() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('pvp_kill', { vol: 0.96, cdMs: 160 })) return;
      this._synthPvpKillFallback();
    }

    // [G] 撬开沉船残骸：铁锁弹开咔哒 + 潮湿木盖掀开（优先 WAV，回退 WebAudio 合成）
    playCrateOpen() {
      this.init(); if (this.muted) return;
      if (this._playSfxFile('crate_open', { vol: 0.92, cdMs: 90 })) return;
      this._synthCrateOpenFallback();
    }

    _synthExtractVictoryFallback() {
      if (!this.ctx || !this.comp) return;
      try {
        const t = this.ctx.currentTime;
        const brass = (freqs, start, dur, peak = 0.11) => {
          freqs.forEach((freq) => {
            const osc = this.ctx.createOscillator();
            const flt = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t + start);
            flt.type = 'lowpass'; flt.frequency.value = 2100;
            g.gain.setValueAtTime(0.001, t + start);
            g.gain.linearRampToValueAtTime(peak, t + start + 0.025);
            g.gain.setValueAtTime(peak * 0.85, t + start + Math.max(0.03, dur - 0.12));
            g.gain.exponentialRampToValueAtTime(0.001, t + start + dur + 0.22);
            osc.connect(flt); flt.connect(g); g.connect(this.comp);
            osc.start(t + start); osc.stop(t + start + dur + 0.25);
          });
        };
        brass([392, 493.88, 587.33], 0, 0.16, 0.08);
        brass([440, 554.37, 659.25], 0.17, 0.16, 0.08);
        brass([293.66, 440, 587.33, 739.99], 0.35, 0.62, 0.085);
        [[523.25, 0.37], [880, 0.92]].forEach(([freq, st]) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t + st);
          g.gain.setValueAtTime(0.001, t + st);
          g.gain.linearRampToValueAtTime(0.14, t + st + 0.008);
          g.gain.exponentialRampToValueAtTime(0.001, t + st + 0.58);
          osc.connect(g); g.connect(this.comp);
          osc.start(t + st); osc.stop(t + st + 0.62);
        });
        for (let i = 0; i < 12; i++) {
          const st = 0.42 + i * 0.055;
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(1600 + (i % 4) * 260, t + st);
          g.gain.setValueAtTime(0.06, t + st);
          g.gain.exponentialRampToValueAtTime(0.001, t + st + 0.09);
          osc.connect(g); g.connect(this.comp);
          osc.start(t + st); osc.stop(t + st + 0.1);
        }
      } catch (_) {}
    }

    _synthPvpKillFallback() {
      if (!this.ctx || !this.comp) return;
      try {
        const t = this.ctx.currentTime;
        [[0, 105], [0.115, 112], [0.23, 120], [0.34, 92]].forEach(([st, f], i) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, t + st);
          osc.frequency.exponentialRampToValueAtTime(34, t + st + 0.16);
          g.gain.setValueAtTime(i === 3 ? 0.42 : 0.25, t + st);
          g.gain.exponentialRampToValueAtTime(0.001, t + st + 0.26);
          osc.connect(g); g.connect(this.comp);
          osc.start(t + st); osc.stop(t + st + 0.28);
        });
        [196, 294, 587.33, 880].forEach((freq, i) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = i < 2 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, t + 0.34);
          g.gain.setValueAtTime(0.001, t + 0.34);
          g.gain.linearRampToValueAtTime(0.12 / (i + 1), t + 0.35);
          g.gain.exponentialRampToValueAtTime(0.001, t + 1.02 - i * 0.06);
          osc.connect(g); g.connect(this.comp);
          osc.start(t + 0.34); osc.stop(t + 1.05);
        });
      } catch (_) {}
    }

    _synthCrateOpenFallback() {
      if (!this.ctx || !this.comp) return;
      try {
        const t = this.ctx.currentTime;
        [[0, 1550, 850], [0.062, 980, 520]].forEach(([st, f0, f1]) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(f0, t + st);
          osc.frequency.exponentialRampToValueAtTime(f1, t + st + 0.024);
          g.gain.setValueAtTime(0.11, t + st);
          g.gain.exponentialRampToValueAtTime(0.001, t + st + 0.035);
          osc.connect(g); g.connect(this.comp);
          osc.start(t + st); osc.stop(t + st + 0.04);
        });
        const n = this.ctx.createBufferSource();
        n.buffer = this._noiseBuffer(0.28);
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = 560; f.Q.value = 3.2;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t + 0.11);
        g.gain.linearRampToValueAtTime(0.18, t + 0.16);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        n.connect(f); f.connect(g); g.connect(this.comp);
        n.start(t + 0.11); n.stop(t + 0.38);
      } catch (_) {}
    }

    // ==================== WebAudio 特效合成器（元素法炮/声纳/海怪/钓具/UI 轻触） ====================

    _noiseBuffer(sec = 1.0) {
      const len = Math.floor(this.ctx.sampleRate * sec);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.06 * w) / 1.06;
        d[i] = last * 2.8;
      }
      return buf;
    }

    _synthCannonFallback(heavy = false) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(heavy ? 115 : 155, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + (heavy ? 0.34 : 0.22));
      g.gain.setValueAtTime(heavy ? 0.55 : 0.42, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.36 : 0.24));
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.38);
    }

    _synthHitFallback(big = false) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(big ? 0.45 : 0.22);
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = big ? 420 : 880;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(big ? 0.55 : 0.32, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.42 : 0.2));
      n.connect(f); f.connect(g); g.connect(this.comp);
      n.start(t);
    }

    playFrost() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [1318.5, 1760].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + i * 0.03);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.45, t + 0.22);
        g.gain.setValueAtTime(0.16, t + i * 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g); g.connect(this.comp);
        osc.start(t + i * 0.03); osc.stop(t + 0.25);
      });
    }

    playFlame() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(0.45);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(680, t);
      flt.frequency.exponentialRampToValueAtTime(1950, t + 0.14);
      flt.frequency.exponentialRampToValueAtTime(360, t + 0.42);
      flt.Q.value = 1.1;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.42, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      n.connect(flt); flt.connect(g); g.connect(this.comp);
      n.start(t);
    }

    playCrit() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [1046.5, 1568, 2093].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        const st = t + i * 0.025;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.14, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.18);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.19);
      });
    }

    playLaser(isRainbow = false) {
      this.init(); if (!this.ctx || this.muted) return;
      const ctx = this.ctx, t = ctx.currentTime;
      const sweep = (type, start, end, volume, duration) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(start, t);
        osc.frequency.exponentialRampToValueAtTime(end, t + duration);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(volume, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(gain); gain.connect(this.comp);
        osc.start(t); osc.stop(t + duration);
      };
      sweep('sawtooth', 2400, 125, 0.095, 0.24);
      sweep('triangle', 4100, 360, 0.16, 0.19);
      if (isRainbow) for (const hz of [880, 1100, 1320]) sweep('sine', hz, hz * 0.99, 0.052, 0.34);
      const noise = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      noise.buffer = this._noiseBuffer(0.09);
      filter.type = 'highpass'; filter.frequency.value = 3200;
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      noise.connect(filter); filter.connect(gain); gain.connect(this.comp);
      noise.start(t);
    }

    playLightning() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1680, t);
      osc.frequency.exponentialRampToValueAtTime(280, t + 0.18);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.21);

      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(0.22);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'highpass'; flt.frequency.value = 1800;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      n.connect(flt); flt.connect(ng); ng.connect(this.comp);
      n.start(t);
    }

    playSonar() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [880, 1318.5].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        const st = t + i * 0.16;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(i === 0 ? 0.22 : 0.12, st + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.65);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.68);
      });
    }

    playHarpoon() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(720, t);
      osc.frequency.exponentialRampToValueAtTime(210, t + 0.16);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.19);
    }

    playSplash() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(0.24);
      const f = this.ctx.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 650;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      n.connect(f); f.connect(g); g.connect(this.comp);
      n.start(t);
    }

    playSnap(synergy = false) {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = synergy ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(synergy ? 587 : 320, t);
      osc.frequency.exponentialRampToValueAtTime(synergy ? 1174 : 480, t + 0.11);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.15);
    }

    playHorn(victory = false) {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const freqs = victory ? [261.6, 329.6, 392.0, 523.25] : [196, 246.9, 293.7];
      freqs.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        const flt = this.ctx.createBiquadFilter();
        flt.type = 'lowpass'; flt.frequency.value = 900;
        const st = t + idx * 0.11;
        osc.frequency.setValueAtTime(f, st);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.14, st + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.45);
        osc.connect(flt); flt.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.48);
      });
    }

    playThunder() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const n = this.ctx.createBufferSource();
      n.buffer = this._noiseBuffer(1.1);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(340, t);
      f.frequency.exponentialRampToValueAtTime(70, t + 1.0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.05);
      n.connect(f); f.connect(g); g.connect(this.comp);
      n.start(t);
    }

    playBossRoar() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.55);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 320;
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
      osc.connect(f); f.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.6);
    }

    playFishCast() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.14);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g); g.connect(this.comp);
      osc.start(t); osc.stop(t + 0.17);
      this.playSplash();
    }

    playFishCatch() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        const st = t + i * 0.065;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.18, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.26);
      });
    }

    playShieldBlock() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [783.99, 1174.66, 1567.98].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        const st = t + i * 0.025;
        osc.frequency.setValueAtTime(freq, st);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, st + 0.16);
        g.gain.setValueAtTime(0.12, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.24);
      });
    }

    playFireworks() {
      this.init(); if (!this.ctx || this.muted) return;
      const t = this.ctx.currentTime;
      [0, 0.14, 0.28].forEach((off, idx) => {
        const st = t + off;
        const n = this.ctx.createBufferSource();
        n.buffer = this._noiseBuffer(0.24);
        const f = this.ctx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = 1200 + idx * 420; f.Q.value = 1.6;
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.22, st);
        ng.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
        n.connect(f); f.connect(ng); ng.connect(this.comp);
        n.start(st);

        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime([587.33, 783.99, 1046.5][idx], st);
        osc.frequency.exponentialRampToValueAtTime([880, 1174.66, 1567.98][idx], st + 0.18);
        g.gain.setValueAtTime(0.13, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.26);
        osc.connect(g); g.connect(this.comp);
        osc.start(st); osc.stop(st + 0.28);
      });
    }
  }

  G.sound = new SoundEngine();
})(window.SailGame);

/* ==========================================================================
 * 混乱大枪战 (Gun Mayhem) 客户端引擎
 * 60/120Hz 本地零延迟预测 + 25套优化 PixelFX 精灵表 + 搞笑方块换装小人 + WebAudio 音效
 * ========================================================================== */

(() => {
  "use strict";

  const Shared = window.GunMayhemShared;
  if (!Shared) return;

  const {
    WORLD,
    PHYSICS,
    HATS,
    BODY_PALETTES,
    WEAPONS,
    BUFFS,
    MAPS,
    MAP_ORDER,
    MAP_PROP_DEFS,
    registerCustomMap,
    clamp,
    getMap,
    getWeapon,
    computeSmashKnockbackMult,
    getSmashPctColor,
    apply2DRecoil,
    computeMapContraptions,
    stepFighterPhysics,
    detectOutOfBounds
  } = Shared;

  const ARENA_ROOM_ID = "arena_lobby";
  const INPUT_SEND_MS = 33; // 30Hz sync matching server tick
  const CONTROL_TOKEN_KEY = "chat_gm_control_token_v1";
  const LOOK_STORAGE_KEY = "chat_gm_look_v1";

  const GM_VFX_VERSION = "gm15";
  const GM_VFX_DEFS = Object.freeze({
    muzzle_pistol:   { file: "assets/vfx-gm/gm_muzzle_pistol.png",   fps: 42, loop: false, frames: 9,  frameSize: [96, 72],   columns: 3, pivot: [44, 66],  renderScale: 1, priority: 1 },
    muzzle_shotgun:  { file: "assets/vfx-gm/gm_muzzle_shotgun.png",  fps: 42, loop: false, frames: 14, frameSize: [160, 88],  columns: 3, pivot: [44, 82],  renderScale: 1, priority: 1 },
    muzzle_smg:      { file: "assets/vfx-gm/gm_muzzle_smg.png",      fps: 45, loop: false, frames: 5,  frameSize: [112, 72],  columns: 2, pivot: [56, 66],  renderScale: 1, priority: 1 },
    muzzle_flamer:   { file: "assets/vfx-gm/gm_muzzle_flamer.png",   fps: 34, loop: false, frames: 9,  frameSize: [184, 104], columns: 3, pivot: [30, 60],  renderScale: 1, priority: 2 },
    proj_tracer:     { file: "assets/vfx-gm/gm_proj_tracer.png",     fps: 30, loop: true,  frames: 18, frameSize: [200, 40],  columns: 2, pivot: [184, 18], renderScale: 1, priority: 1 },
    beam_sniper:     { file: "assets/vfx-gm/gm_beam_sniper.png",     fps: 38, loop: false, frames: 16, frameSize: [300, 96],  columns: 3, pivot: [32, 62],  renderScale: 1, priority: 1 },
    proj_rocket:     { file: "assets/vfx-gm/gm_proj_rocket.png",     fps: 18, loop: true,  frames: 18, frameSize: [288, 76],  columns: 3, pivot: [252, 42], renderScale: 1, priority: 2 },
    proj_laser:      { file: "assets/vfx-gm/gm_proj_laser.png",      fps: 30, loop: true,  frames: 15, frameSize: [128, 32],  columns: 2, pivot: [108, 16], renderScale: 1, priority: 1 },
    proj_plasma:     { file: "assets/vfx-gm/gm_proj_plasma.png",     fps: 30, loop: true,  frames: 24, frameSize: [144, 60],  columns: 4, pivot: [108, 30], renderScale: 1, priority: 2 },
    blast_grenade:   { file: "assets/vfx-gm/gm_blast_grenade.png",   fps: 26, loop: false, frames: 23, frameSize: [300, 200], columns: 4, pivot: [160, 170],renderScale: 1, priority: 1 },
    blast_rocket:    { file: "assets/vfx-gm/gm_blast_rocket.png",    fps: 28, loop: false, frames: 33, frameSize: [300, 240], columns: 6, pivot: [150, 196],renderScale: 1, priority: 2 },
    blast_nuke:      { file: "assets/vfx-gm/gm_blast_nuke.png",      fps: 20, loop: false, frames: 42, frameSize: [180, 150], columns: 6, pivot: [90, 131], renderScale: 2, priority: 2 },
    blast_plasma:    { file: "assets/vfx-gm/gm_blast_plasma.png",    fps: 34, loop: false, frames: 25, frameSize: [224, 200], columns: 5, pivot: [112, 100],renderScale: 1, priority: 2 },
    blast_smoke:     { file: "assets/vfx-gm/gm_blast_smoke.png",     fps: 18, loop: false, frames: 35, frameSize: [260, 176], columns: 5, pivot: [130, 156],renderScale: 1, priority: 2 },
    hit_spark:       { file: "assets/vfx-gm/gm_hit_spark.png",       fps: 42, loop: false, frames: 12, frameSize: [152, 100], columns: 3, pivot: [116, 84], renderScale: 1, priority: 1 },
    hit_ricochet:    { file: "assets/vfx-gm/gm_hit_ricochet.png",    fps: 42, loop: false, frames: 12, frameSize: [232, 84],  columns: 3, pivot: [64, 60],  renderScale: 1, priority: 1 },
    hit_knockback:   { file: "assets/vfx-gm/gm_hit_knockback.png",   fps: 38, loop: false, frames: 14, frameSize: [220, 132], columns: 3, pivot: [56, 94],  renderScale: 1, priority: 1 },
    hit_shield:      { file: "assets/vfx-gm/gm_hit_shield.png",      fps: 40, loop: false, frames: 17, frameSize: [148, 104], columns: 4, pivot: [40, 88],  renderScale: 1, priority: 1 },
    crate_drop:      { file: "assets/vfx-gm/gm_crate_drop.png",      fps: 30, loop: false, frames: 79, frameSize: [168, 176], columns: 10,pivot: [84, 158], renderScale: 1, priority: 1 },
    loot_flash:      { file: "assets/vfx-gm/gm_loot_flash.png",      fps: 38, loop: false, frames: 19, frameSize: [112, 108], columns: 5, pivot: [56, 94],  renderScale: 1, priority: 1 },
    buff_star:       { file: "assets/vfx-gm/gm_buff_star.png",       fps: 18, loop: true,  frames: 24, frameSize: [88, 84],   columns: 5, pivot: [44, 76],  renderScale: 1, priority: 2 },
    move_doublejump: { file: "assets/vfx-gm/gm_move_doublejump.png", fps: 40, loop: false, frames: 13, frameSize: [136, 84],  columns: 3, pivot: [68, 42],  renderScale: 1, priority: 1 },
    move_land:       { file: "assets/vfx-gm/gm_move_land.png",       fps: 40, loop: false, frames: 19, frameSize: [176, 80],  columns: 3, pivot: [88, 60],  renderScale: 1, priority: 1 },
    ko_beam:         { file: "assets/vfx-gm/gm_ko_beam.png",         fps: 34, loop: false, frames: 33, frameSize: [220, 220], columns: 6, pivot: [110, 206],renderScale: 1, priority: 1 },
    respawn_beam:    { file: "assets/vfx-gm/gm_respawn_beam.png",    fps: 30, loop: false, frames: 22, frameSize: [128, 150], columns: 6, pivot: [64, 136], renderScale: 1, priority: 1 },
    // v5 Stick-Fight 风格 9 套夸张特效
    flamer_inferno:  { file: "assets/vfx-gm/gm_flamer_inferno.png",  fps: 26, loop: true,  frames: 14, frameSize: [248, 132], columns: 3, pivot: [14, 72],  renderScale: 1, priority: 1 },
    hit_crit:        { file: "assets/vfx-gm/gm_hit_crit.png",        fps: 40, loop: false, frames: 16, frameSize: [216, 136], columns: 4, pivot: [108, 108],renderScale: 1, priority: 1 },
    hit_pow:         { file: "assets/vfx-gm/gm_hit_pow.png",         fps: 42, loop: false, frames: 25, frameSize: [184, 144], columns: 5, pivot: [92, 72],  renderScale: 1, priority: 1 },
    hit_zap:         { file: "assets/vfx-gm/gm_hit_zap.png",         fps: 38, loop: false, frames: 15, frameSize: [144, 112], columns: 4, pivot: [92, 56],  renderScale: 1, priority: 1 },
    burn_aura:       { file: "assets/vfx-gm/gm_burn_aura.png",       fps: 20, loop: true,  frames: 12, frameSize: [84, 96],   columns: 4, pivot: [42, 74],  renderScale: 1, priority: 2 },
    wall_slam:       { file: "assets/vfx-gm/gm_wall_slam.png",       fps: 32, loop: false, frames: 17, frameSize: [288, 208], columns: 4, pivot: [144, 168],renderScale: 1, priority: 1 },
    shatter_wood:    { file: "assets/vfx-gm/gm_shatter_wood.png",    fps: 34, loop: false, frames: 19, frameSize: [220, 132], columns: 4, pivot: [110, 74], renderScale: 1, priority: 1 },
    shatter_ice:     { file: "assets/vfx-gm/gm_shatter_ice.png",     fps: 32, loop: false, frames: 15, frameSize: [224, 112], columns: 3, pivot: [112, 92], renderScale: 1, priority: 1 },
    blast_barrel:    { file: "assets/vfx-gm/gm_blast_barrel.png",    fps: 28, loop: false, frames: 23, frameSize: [300, 240], columns: 5, pivot: [150, 210],renderScale: 1, priority: 1 },
    // v6 Stick-Fight 全屏像素回合转场动画 (320×180 完美 5× 像素缩放至 1600×900)
    trans_slash:     { file: "assets/vfx-gm/gm_trans_slash.png",     fps: 20, loop: false, frames: 25, frameSize: [320, 180], columns: 4, pivot: [160, 90], renderScale: 1, priority: 1 },
    trans_shatter:   { file: "assets/vfx-gm/gm_trans_shatter.png",   fps: 20, loop: false, frames: 27, frameSize: [320, 180], columns: 4, pivot: [160, 90], renderScale: 1, priority: 1 },
    // v7 全新 6 大特色武器专属 pixelfx 特效（总计 46 套！）
    proj_saw:        { file: "assets/vfx-gm/gm_proj_saw.png",        fps: 30, loop: true,  frames: 15, frameSize: [120, 52],  columns: 3, pivot: [92, 26],  renderScale: 1, priority: 1 },
    proj_icelance:   { file: "assets/vfx-gm/gm_proj_icelance.png",   fps: 22, loop: true,  frames: 12, frameSize: [176, 64],  columns: 3, pivot: [146, 32], renderScale: 1, priority: 1 },
    blast_frost:     { file: "assets/vfx-gm/gm_blast_frost.png",     fps: 30, loop: false, frames: 22, frameSize: [288, 192], columns: 4, pivot: [144, 150],renderScale: 1, priority: 1 },
    beam_lightning:  { file: "assets/vfx-gm/gm_beam_lightning.png",  fps: 36, loop: false, frames: 17, frameSize: [248, 104], columns: 3, pivot: [24, 62],  renderScale: 1, priority: 1 },
    blast_thunder:   { file: "assets/vfx-gm/gm_blast_thunder.png",   fps: 34, loop: false, frames: 15, frameSize: [288, 156], columns: 3, pivot: [144, 124],renderScale: 1, priority: 1 },
    proj_blackhole:  { file: "assets/vfx-gm/gm_proj_blackhole.png",  fps: 18, loop: true,  frames: 24, frameSize: [184, 132], columns: 5, pivot: [92, 66],  renderScale: 1, priority: 1 },
    blast_void:      { file: "assets/vfx-gm/gm_blast_void.png",      fps: 28, loop: false, frames: 19, frameSize: [280, 248], columns: 5, pivot: [140, 140],renderScale: 1, priority: 1 },
    proj_fireball:   { file: "assets/vfx-gm/gm_proj_fireball.png",   fps: 24, loop: true,  frames: 18, frameSize: [136, 56],  columns: 3, pivot: [112, 28], renderScale: 1, priority: 1 },
    proj_arcane:     { file: "assets/vfx-gm/gm_proj_arcane.png",     fps: 22, loop: true,  frames: 24, frameSize: [136, 112], columns: 5, pivot: [68, 56],  renderScale: 1, priority: 1 },
    blast_arcane:    { file: "assets/vfx-gm/gm_blast_arcane.png",    fps: 34, loop: false, frames: 19, frameSize: [208, 150], columns: 4, pivot: [104, 88], renderScale: 1, priority: 1 },
    // v8 机关10秒觉醒爆发特效 + 最后一击动漫冲击帧（总计 49 套！）
    trap_unlock:     { file: "assets/vfx-gm/gm_trap_unlock.png",     fps: 30, loop: false, frames: 14, frameSize: [272, 184], columns: 4, pivot: [124, 148], renderScale: 1, priority: 1 },
    trap_emp:        { file: "assets/vfx-gm/gm_trap_emp.png",        fps: 32, loop: false, frames: 20, frameSize: [152, 116], columns: 4, pivot: [76, 84],  renderScale: 1, priority: 1 },
    ko_impact:       { file: "assets/vfx-gm/gm_ko_impact.png",       fps: 36, loop: false, frames: 8,  frameSize: [320, 180], columns: 3, pivot: [160, 90], renderScale: 1, priority: 1 }
  });

  const stage = document.getElementById("arena-game-stage");
  const canvas = document.getElementById("arena-canvas");
  if (!stage || !canvas) return;
  canvas.width = WORLD.width;
  canvas.height = WORLD.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const ui = {
    joinBtn: document.getElementById("arena-join-btn"),
    closeBtn: document.getElementById("arena-close-stage-btn"),
    mapBtn: document.getElementById("arena-map-btn"),
    studioBtn: document.getElementById("arena-studio-btn"),
    startStudioBtn: document.getElementById("arena-start-studio-btn"),
    startGalleryBtn: document.getElementById("arena-start-gallery-btn"),
    playtestBar: document.getElementById("arena-playtest-bar"),
    playtestBackBtn: document.getElementById("arena-playtest-back-btn"),
    playtestTitle: document.getElementById("arena-playtest-title"),
    hatBtn: document.getElementById("arena-hat-btn"),
    botsBtn: document.getElementById("arena-bots-btn"),
    muteBtn: document.getElementById("arena-mute-btn"),
    alivePill: document.getElementById("arena-alive-pill"),
    scorePill: document.getElementById("arena-score-pill"),
    timePill: document.getElementById("arena-time-pill"),
    promptRole: document.getElementById("arena-prompt-role"),
    promptTip: document.getElementById("arena-prompt-tip"),
    roundLabel: document.getElementById("arena-round-label"),
    rankGoal: document.getElementById("arena-rank-goal"),
    leaderboard: document.getElementById("arena-leaderboard-list"),
    killFeed: document.getElementById("arena-kill-feed"),
    weaponHud: document.getElementById("arena-weapon-hud"),
    weaponName: document.getElementById("arena-weapon-name"),
    weaponAmmo: document.getElementById("arena-weapon-ammo"),
    weaponTimer: document.querySelector(".arena-weapon-timer"),
    weaponTimerFill: document.getElementById("arena-weapon-timer-fill"),
    grenadePips: document.getElementById("arena-grenade-pips"),
    lootToast: document.getElementById("arena-loot-toast"),
    lootFeed: document.getElementById("arena-loot-feed"),
    compactScore: document.getElementById("arena-compact-score"),
    respawnOverlay: document.getElementById("arena-respawn-overlay"),
    respawnTitle: document.getElementById("arena-respawn-title"),
    respawnCountdown: document.getElementById("arena-respawn-countdown"),
    roundOverlay: document.getElementById("arena-round-overlay"),
    roundKicker: document.getElementById("arena-round-kicker"),
    roundTitle: document.getElementById("arena-round-title"),
    mvpHero: document.getElementById("arena-mvp-hero"),
    mvpAwards: document.getElementById("arena-mvp-awards"),
    roundScoreboard: document.getElementById("arena-round-scoreboard"),
    restartTip: document.getElementById("arena-restart-tip"),
    spectatorBanner: document.getElementById("arena-spectator-banner"),
    spectatorText: document.getElementById("arena-spectator-text"),
    entryOverlay: document.getElementById("arena-entry-overlay"),
    loadingView: document.getElementById("arena-loading-view"),
    loadBar: document.getElementById("arena-load-bar"),
    loadFill: document.getElementById("arena-load-fill"),
    loadText: document.getElementById("arena-load-text"),
    startView: document.getElementById("arena-start-view"),
    lobbyStatus: document.getElementById("arena-lobby-status"),
    startHatBtn: document.getElementById("arena-start-hat-btn"),
    startPlayBtn: document.getElementById("arena-start-play-btn"),
    railBtn: document.getElementById("rail-arena-btn"),
    headerBtn: document.getElementById("header-toggle-arena-btn"),
    toolbarBtn: document.getElementById("btn-toggle-arena"),
    channelCard: document.getElementById("channel-card-arena"),
    touchLeft: document.getElementById("arena-touch-left"),
    touchRight: document.getElementById("arena-touch-right"),
    touchDown: document.getElementById("arena-touch-down"),
    touchJump: document.getElementById("arena-touch-jump"),
    touchFire: document.getElementById("arena-touch-fire")
  };

  /* ========================================================================
   * 1. 程序化 WebAudio 街机枪战音效引擎 v2（动态压限母线 + 多层瞬态/低频冲击/微随机音高）
   * ======================================================================== */
  const sfx = (() => {
    let actx = null;
    let masterBus = null;
    let noiseBuf = null;
    let warmNoiseBuf = null;
    let muted = false;
    const lastShotAt = new Map();

    function ensure() {
      if (muted) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!actx) {
        try { actx = new AC(); } catch (_) { return null; }
      }
      if (actx.state === "suspended") {
        actx.resume().catch(() => {});
      }
      if (!masterBus && actx) {
        try {
          const mg = actx.createGain();
          mg.gain.setValueAtTime(0.88, actx.currentTime);
          if (typeof actx.createDynamicsCompressor === "function") {
            const comp = actx.createDynamicsCompressor();
            comp.threshold.setValueAtTime(-14, actx.currentTime);
            comp.knee.setValueAtTime(16, actx.currentTime);
            comp.ratio.setValueAtTime(6, actx.currentTime);
            comp.attack.setValueAtTime(0.002, actx.currentTime);
            comp.release.setValueAtTime(0.11, actx.currentTime);
            mg.connect(comp);
            comp.connect(actx.destination);
          } else {
            mg.connect(actx.destination);
          }
          masterBus = mg;
        } catch (_) {
          masterBus = actx.destination;
        }
      }
      if (!noiseBuf && actx) {
        const len = Math.floor(actx.sampleRate * 1.0);
        noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
        warmNoiseBuf = actx.createBuffer(1, len, actx.sampleRate);
        const ch = noiseBuf.getChannelData(0);
        const wch = warmNoiseBuf.getChannelData(0);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          ch[i] = white;
          lp = lp * 0.72 + white * 0.28;
          wch[i] = lp * 1.75;
        }
      }
      return actx;
    }

    function jitter(base, span = 0.055) {
      return base * (1 + (Math.random() * 2 - 1) * span);
    }

    function playNoise(dur, freq, q, gainVal, type = "bandpass", opts = null) {
      const c = ensure();
      if (!c || !noiseBuf || !masterBus) return;
      const delay = opts && opts.delay ? opts.delay : 0;
      const t0 = c.currentTime + delay;
      const buf = (opts && opts.warm && warmNoiseBuf) ? warmNoiseBuf : noiseBuf;
      const src = c.createBufferSource();
      src.buffer = buf;
      const flt = c.createBiquadFilter();
      flt.type = type;
      const f0 = Math.max(40, freq);
      const f1 = opts && opts.freqEnd ? Math.max(40, opts.freqEnd) : f0;
      flt.frequency.setValueAtTime(f0, t0);
      if (f1 !== f0) {
        flt.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      }
      flt.Q.value = q;
      const g = c.createGain();
      const peak = Math.max(0.002, gainVal);
      const atk = Math.min(0.004, dur * 0.15);
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(masterBus);
      const offset = Math.random() * Math.max(0, Math.min(0.45, buf.duration - dur - 0.05));
      src.start(t0, offset);
      src.stop(t0 + dur + 0.025);
    }

    function playTone(f0, f1, dur, wave, gainVal, opts = null) {
      const c = ensure();
      if (!c || !masterBus) return;
      const delay = opts && opts.delay ? opts.delay : 0;
      const t0 = c.currentTime + delay;
      const osc = c.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(20, f0), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      const g = c.createGain();
      const peak = Math.max(0.002, gainVal);
      const atk = Math.min(0.004, dur * 0.15);
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + atk);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
      if (opts && opts.filterFreq) {
        const flt = c.createBiquadFilter();
        flt.type = opts.filterType || "lowpass";
        flt.frequency.setValueAtTime(opts.filterFreq, t0);
        if (opts.filterEnd) {
          flt.frequency.exponentialRampToValueAtTime(Math.max(60, opts.filterEnd), t0 + dur);
        }
        flt.Q.value = opts.filterQ || 1.2;
        osc.connect(flt);
        flt.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(masterBus);
      osc.start(t0);
      osc.stop(t0 + dur + 0.025);
    }

    return {
      get muted() { return muted; },
      toggleMute() {
        muted = !muted;
        return muted;
      },
      shot(weaponId, isSelf = true) {
        if (muted) return;
        const nowMs = performance.now();
        const gateKey = `${isSelf ? "s" : "r"}:${weaponId || "pistol"}`;
        const minGap = weaponId === "flamer" ? 48 : (isSelf ? 18 : 34);
        if (nowMs - (lastShotAt.get(gateKey) || 0) < minGap) return;
        lastShotAt.set(gateKey, nowMs);

        const vol = isSelf ? 1.0 : 0.56;
        if (weaponId === "shotgun") {
          // 轰雷双管霰弹：厚重胸腔低频轰鸣 + 宽频扫频火药爆响 + 清脆上膛泵动声！
          playTone(jitter(168), jitter(34), 0.19, "sine", 0.40 * vol);
          playTone(jitter(295), jitter(62), 0.11, "triangle", 0.22 * vol);
          playNoise(0.24, jitter(2100), 0.65, 0.36 * vol, "lowpass", { warm: true, freqEnd: jitter(240) });
          playNoise(0.036, jitter(3200), 0.9, 0.24 * vol, "highpass", { freqEnd: 1400 });
          if (isSelf) {
            playNoise(0.034, 2200, 2.2, 0.08 * vol, "bandpass", { delay: 0.14, freqEnd: 1400 });
            playNoise(0.032, 2700, 2.4, 0.09 * vol, "bandpass", { delay: 0.21, freqEnd: 1800 });
          }
        } else if (weaponId === "sniper") {
          // 巴雷特重狙：超音速尖锐破空爆裂 + 震撼低音炮击 + 悠长尾响 + 拉栓金属声
          playNoise(0.048, jitter(3800), 0.8, 0.34 * vol, "highpass", { freqEnd: 1200 });
          playTone(jitter(230), jitter(30), 0.28, "sine", 0.42 * vol);
          playTone(jitter(520), jitter(72), 0.18, "sawtooth", 0.20 * vol, { filterFreq: 1850, filterEnd: 320 });
          playNoise(0.32, jitter(1150), 0.7, 0.24 * vol, "lowpass", { warm: true, delay: 0.02, freqEnd: 220 });
          if (isSelf) {
            playTone(1620, 880, 0.032, "triangle", 0.07 * vol, { delay: 0.22 });
          }
        } else if (weaponId === "smg") {
          // 狂风冲锋枪：干净利落的高频脆响 + 紧致弹跳低频 + 机栓滴答（连射丝滑不刺耳）
          playNoise(0.030, jitter(2650, 0.07), 1.3, 0.16 * vol, "bandpass", { freqEnd: 1180 });
          playTone(jitter(310, 0.07), jitter(92, 0.07), 0.056, "triangle", 0.19 * vol);
          playTone(jitter(1420, 0.06), 520, 0.018, "square", 0.055 * vol, { filterFreq: 2800 });
        } else if (weaponId === "minigun") {
          // 火神加特林：浑厚转管敲击低音 + 粗粝枪口爆音 + 金属转筒共鸣
          playTone(jitter(215, 0.06), jitter(68, 0.06), 0.064, "triangle", 0.21 * vol);
          playNoise(0.040, jitter(1950, 0.06), 1.1, 0.18 * vol, "bandpass", { freqEnd: 720 });
          playTone(jitter(540, 0.05), 400, 0.044, "sawtooth", 0.06 * vol, { filterFreq: 1550 });
        } else if (weaponId === "laser") {
          // 高能电弧激光枪：滤波丝滑科幻双振能量脉冲 + 电弧瞬态嘶鸣
          playTone(jitter(1680), jitter(240), 0.135, "sawtooth", 0.16 * vol, { filterFreq: 2800, filterEnd: 520, filterQ: 2.0 });
          playTone(jitter(840), jitter(175), 0.115, "sine", 0.19 * vol);
          playNoise(0.026, jitter(4200), 1.5, 0.12 * vol, "highpass", { freqEnd: 1800 });
        } else if (weaponId === "flamer") {
          // 龙息喷火器：暖噪声高压烈焰呼啸 + 火星噼啪声
          playNoise(0.145, jitter(540, 0.08), 0.9, 0.17 * vol, "bandpass", { warm: true, freqEnd: jitter(1360, 0.08) });
          playNoise(0.075, jitter(2600, 0.09), 1.4, 0.06 * vol, "bandpass", { freqEnd: 920 });
        } else if (weaponId === "rocket") {
          // RPG 火箭筒：炮管沉闷“嘭”发射 + 上扬喷气推进呼啸！
          playTone(jitter(162), jitter(46), 0.16, "sine", 0.31 * vol);
          playNoise(0.28, jitter(340), 1.1, 0.25 * vol, "bandpass", { warm: true, freqEnd: 1650 });
          playTone(jitter(135), jitter(285), 0.18, "sawtooth", 0.10 * vol, { filterFreq: 960 });
        } else if (weaponId === "nuke") {
          // 末日核爆炮：超深沉重炮发射轰鸣 + 强压排气嘶啸
          playTone(jitter(125), jitter(26), 0.36, "sine", 0.44 * vol);
          playTone(jitter(210), jitter(54), 0.26, "sawtooth", 0.18 * vol, { filterFreq: 720 });
          playNoise(0.36, jitter(260), 0.8, 0.30 * vol, "lowpass", { warm: true, freqEnd: 980 });
        } else if (weaponId === "plasma") {
          // 超载等离子炮：谐波共鸣能量球弹射
          playTone(jitter(680), jitter(130), 0.20, "sine", 0.26 * vol);
          playTone(jitter(1020), jitter(210), 0.16, "triangle", 0.16 * vol);
          playNoise(0.085, jitter(2400), 2.2, 0.14 * vol, "bandpass", { freqEnd: 620 });
        } else if (weaponId === "sawgun") {
          // 弹射链锯盘炮：高转速金属锯刃撕裂飞出
          playTone(jitter(520), jitter(1560), 0.13, "sawtooth", 0.17 * vol, { filterFreq: 2800 });
          playTone(jitter(1560), jitter(860), 0.09, "triangle", 0.12 * vol, { delay: 0.05 });
          playNoise(0.12, jitter(3200), 1.8, 0.14 * vol, "bandpass", { freqEnd: 1400 });
        } else if (weaponId === "frostgun") {
          // 极寒冰矛炮：晶莹冰晶风铃泛音 + 极寒气爆 + 发射推力
          playTone(jitter(1760), jitter(680), 0.15, "triangle", 0.17 * vol);
          playTone(jitter(2640), jitter(1120), 0.13, "sine", 0.11 * vol);
          playNoise(0.14, jitter(4400), 1.4, 0.15 * vol, "highpass", { freqEnd: 2000 });
          playTone(jitter(210), jitter(75), 0.08, "sine", 0.18 * vol);
        } else if (weaponId === "railgun") {
          // 雷神电磁枪：瞬间高压电弧闪爆 + 电磁线圈轰鸣 + 闷雷余震
          playNoise(0.06, jitter(4600), 0.9, 0.30 * vol, "highpass", { freqEnd: 1200 });
          playTone(jitter(1480), jitter(130), 0.26, "sawtooth", 0.22 * vol, { filterFreq: 2400, filterEnd: 380 });
          playTone(jitter(190), jitter(36), 0.28, "sine", 0.34 * vol);
          playNoise(0.28, jitter(1200), 0.7, 0.22 * vol, "lowpass", { warm: true, delay: 0.03, freqEnd: 260 });
        } else if (weaponId === "blackhole") {
          // 虚空黑洞炮：深空引力坍缩低频震颤
          playTone(jitter(240), jitter(36), 0.38, "sine", 0.36 * vol);
          playTone(jitter(360), jitter(72), 0.32, "triangle", 0.18 * vol);
          playNoise(0.28, jitter(220), 1.6, 0.16 * vol, "bandpass", { warm: true, freqEnd: 820 });
        } else if (weaponId === "meteor") {
          // 炎龙熔岩大炮：火山迫击炮轰击
          playTone(jitter(150), jitter(34), 0.25, "sine", 0.38 * vol);
          playTone(jitter(240), jitter(56), 0.18, "sawtooth", 0.18 * vol, { filterFreq: 880 });
          playNoise(0.28, jitter(1100), 0.7, 0.28 * vol, "lowpass", { warm: true, freqEnd: 220 });
        } else if (weaponId === "arcane") {
          // 星穹追踪魔导炮：清亮星光魔法双音弹射
          playTone(jitter(740), jitter(1380), 0.12, "sine", 0.17 * vol);
          playTone(jitter(1110), jitter(660), 0.11, "triangle", 0.12 * vol, { delay: 0.025 });
          playNoise(0.07, jitter(3600), 1.8, 0.08 * vol, "highpass", { freqEnd: 1800 });
        } else if (weaponId === "grenade") {
          // 高爆手雷：清脆炮筒“咚！”抛射 + 气浪噗声
          playTone(jitter(320), jitter(88), 0.13, "sine", 0.28 * vol);
          playTone(jitter(540), jitter(210), 0.07, "triangle", 0.14 * vol);
          playNoise(0.09, jitter(1350), 1.2, 0.14 * vol, "bandpass", { warm: true, freqEnd: 480 });
        } else {
          // 经典重手枪（高频使用核心枪感！）：清脆瞬态爆裂 + 扎实低中频重击 + 金属击锤 + 干脆火药尾音
          playNoise(0.034, jitter(2900), 1.0, 0.24 * vol, "bandpass", { freqEnd: 1100 });
          playTone(jitter(235), jitter(58), 0.098, "triangle", 0.30 * vol);
          playTone(jitter(1150), jitter(320), 0.026, "square", 0.08 * vol, { filterFreq: 2600 });
          playNoise(0.11, jitter(920), 0.8, 0.14 * vol, "lowpass", { warm: true, delay: 0.012, freqEnd: 320 });
        }
      },
      trapBeep(isFinal) {
        if (muted) return;
        if (isFinal) {
          playTone(960, 1080, 0.11, "square", 0.13);
        } else {
          playTone(680, 680, 0.08, "square", 0.10);
        }
      },
      trapUnlock() {
        if (muted) return;
        playNoise(0.32, 540, 0.7, 0.28, "lowpass");
        playTone(140, 520, 0.28, "sawtooth", 0.18);
        setTimeout(() => playTone(880, 220, 0.20, "triangle", 0.16), 75);
      },
      finalKo() {
        if (muted) return;
        playNoise(0.45, 380, 0.6, 0.34, "lowpass");
        playTone(190, 34, 0.50, "sine", 0.32);
        playTone(760, 180, 0.36, "sawtooth", 0.14);
      },
      introReady(step) {
        if (muted) return;
        if (step >= 2) {
          playTone(659, 880, 0.11, "triangle", 0.16);
        } else {
          playTone(523, 659, 0.09, "triangle", 0.14);
        }
      },
      roundFight() {
        if (muted) return;
        playNoise(0.14, 1450, 0.9, 0.19, "bandpass");
        playTone(523, 530, 0.24, "sawtooth", 0.11);
        playTone(659, 666, 0.24, "triangle", 0.14);
        playTone(1046, 1054, 0.30, "triangle", 0.17);
      },
      portal() {
        if (muted) return;
        playTone(360, 1240, 0.14, "sine", 0.18);
        setTimeout(() => playTone(980, 520, 0.12, "triangle", 0.12), 55);
      },
      blast(kindTag) {
        if (muted) return;
        if (kindTag === "frost") {
          playNoise(0.20, 2900, 1.2, 0.22, "highpass");
          playTone(1440, 480, 0.18, "triangle", 0.18);
          return;
        }
        if (kindTag === "thunder") {
          playNoise(0.28, 1800, 0.8, 0.30, "bandpass");
          playTone(420, 55, 0.28, "sawtooth", 0.24);
          return;
        }
        if (kindTag === "void") {
          playTone(180, 26, 0.48, "sine", 0.34);
          playNoise(0.38, 320, 0.7, 0.30, "lowpass");
          return;
        }
        if (kindTag === "arcane") {
          playTone(880, 320, 0.15, "triangle", 0.16);
          playTone(1320, 620, 0.12, "sine", 0.12);
          return;
        }
        const big = kindTag === "nuke" || kindTag === "barrel";
        playNoise(big ? 0.46 : 0.28, big ? 290 : 420, 0.6, big ? 0.36 : 0.28, "lowpass");
        playTone(big ? 128 : 140, 28, big ? 0.42 : 0.25, "sine", big ? 0.34 : 0.26);
      },
      shatter(material) {
        if (muted) return;
        if (material === "ice" || material === "glass") {
          playNoise(0.18, 2800, 1.4, 0.22, "highpass");
          playTone(1480, 620, 0.14, "triangle", 0.16);
          setTimeout(() => playTone(1920, 880, 0.12, "sine", 0.12), 40);
        } else {
          playNoise(0.22, 640, 0.8, 0.26, "bandpass");
          playTone(185, 48, 0.18, "sawtooth", 0.20);
        }
      },
      slam() {
        if (muted) return;
        playNoise(0.16, 480, 0.7, 0.24, "lowpass");
        playTone(165, 44, 0.15, "triangle", 0.22);
      },
      zap() {
        if (muted) return;
        playNoise(0.11, 2400, 1.8, 0.16, "bandpass");
        playTone(960, 280, 0.12, "sawtooth", 0.14);
      },
      jump(isDouble) {
        if (muted) return;
        if (isDouble) {
          playTone(340, 740, 0.11, "triangle", 0.13);
        } else {
          playTone(210, 440, 0.08, "sine", 0.11);
        }
      },
      bounce() {
        if (muted) return;
        playTone(180, 820, 0.19, "triangle", 0.18);
      },
      hit(heavy, shielded) {
        if (muted) return;
        if (shielded) {
          playTone(jitter(880, 0.04), jitter(1380, 0.04), 0.10, "sine", 0.15);
          playTone(jitter(1320, 0.04), jitter(1760, 0.04), 0.08, "triangle", 0.09);
        } else if (heavy) {
          playNoise(0.11, jitter(1150), 0.9, 0.24, "bandpass", { warm: true, freqEnd: 340 });
          playTone(jitter(200), jitter(46), 0.14, "sine", 0.26);
          playTone(jitter(360), jitter(110), 0.08, "triangle", 0.14);
        } else {
          playNoise(0.045, jitter(1650), 1.2, 0.13, "bandpass", { freqEnd: 620 });
          playTone(jitter(275), jitter(95), 0.065, "triangle", 0.15);
        }
      },
      pickup() {
        if (muted) return;
        playTone(523, 784, 0.09, "triangle", 0.14);
        setTimeout(() => playTone(784, 1046, 0.13, "triangle", 0.14), 65);
      },
      ko() {
        if (muted) return;
        playNoise(0.32, 700, 0.5, 0.24, "bandpass");
        playTone(620, 110, 0.36, "sawtooth", 0.18);
      },
      transition(kind) {
        if (muted) return;
        if (kind === "shatter_open") {
          playNoise(0.24, 3000, 1.3, 0.24, "highpass");
          playTone(1580, 520, 0.18, "triangle", 0.18);
        } else if (kind === "shatter_close") {
          playNoise(0.18, 420, 0.7, 0.22, "lowpass");
          playTone(210, 62, 0.16, "triangle", 0.20);
        } else if (kind === "slash_open") {
          playNoise(0.16, 2200, 1.1, 0.22, "bandpass");
          playTone(920, 1840, 0.14, "sawtooth", 0.14);
        } else {
          playNoise(0.16, 1750, 1.0, 0.20, "bandpass");
          playTone(680, 190, 0.16, "sawtooth", 0.15);
        }
      },
      fanfare(isMvp) {
        if (muted) return;
        const notes = isMvp ? [523, 659, 784, 1046] : [440, 554, 659];
        notes.forEach((f, idx) => {
          setTimeout(() => playTone(f, f * 1.01, isMvp ? 0.26 : 0.16, "triangle", 0.15), idx * 95);
        });
      }
    };
  })();

  /* ========================================================================
   * 2. 客户端状态与本地零延迟预测模型
   * ======================================================================== */
  function readSavedLook() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOOK_STORAGE_KEY) || "null");
      if (raw && typeof raw === "object") {
        return {
          hat: HATS.some((h) => h.id === raw.hat) ? raw.hat : HATS[0].id,
          paletteIdx: Number.isInteger(raw.paletteIdx) ? raw.paletteIdx % BODY_PALETTES.length : 0
        };
      }
    } catch (_) {}
    return { hat: HATS[0].id, paletteIdx: 0 };
  }

  function saveLook(hat, paletteIdx) {
    try { localStorage.setItem(LOOK_STORAGE_KEY, JSON.stringify({ hat, paletteIdx })); } catch (_) {}
  }

  const savedLook = readSavedLook();
  const reducedMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const state = {
    isOpen: false,
    joined: false,
    wantsJoin: false,
    joining: false,
    selfUserId: "",
    controlToken: (() => {
      try { return String(sessionStorage.getItem(CONTROL_TOKEN_KEY) || ""); } catch (_) { return ""; }
    })(),
    myHat: savedLook.hat,
    myPaletteIdx: savedLook.paletteIdx,
    snapshot: null,
    snapshotReceivedAt: 0,
    inputSeq: 0,
    inputTimer: null,
    renderFrameId: null,
    joinWatchdog: null,
    returnFocusElement: null,
    reducedMotion: !!reducedMotionQuery?.matches,

    // 本地零延迟玩家物理副本
    local: null,
    pendingJumpTap: false,
    pendingDownTap: false,
    pendingDoubleJumped: false,
    pendingBounced: false,
    pendingTeleported: null,
    pendingSlammed: null,
    localFireCooldownUntil: 0,
    // 自制地图资源缓存（按需懒加载，不影响首屏速度）+ 零服务器负担本地单人试玩沙盒
    bgImages: new Map(),
    propSheets: new Map(),
    pendingJoinMapId: "",
    localPlaytest: null,
    // 360° 鼠标瞄准坐标 + 战术准星动态反馈
    pointer: { active: false, x: WORLD.width * 0.65, y: WORLD.height * 0.45, kick: 0 },
    slowMoUntil: 0,
    impactFrame: null,
    lastTrapWarnSec: 0,
    // 开场聚光灯定位 & FIGHT! 演出状态 & 动态 MVP / 回合胜者放大头像状态
    fightBannerUntil: 0,
    selfLocatorUntil: 0,
    lastIntroStage: 0,
    introWasActive: false,
    pendingOpeningCurtain: false,
    lastMvpId: "",
    roundWinShowAt: 0,
    roundWinConfetti: [],

    // 远端玩家平滑插值表 + 角色弹性动画表 + 平台碎裂抖动表
    remoteLerp: new Map(), // userId -> { x, y, vx, vy, kvx, facing, aimAngle }
    animMap: new Map(),    // userId -> { scaleX, scaleY, recoil, walkPhase, tilt, spinAngle, spinVel, blinkAt, flashUntil, shootFaceUntil }
    padCompress: new Map(),// padId -> 0..1
    platShake: new Map(),  // platId -> 0..1
    brokenPlatSet: new Set(),
    damagedPlatMap: new Map(),
    cameraKickX: 0,
    cameraKickY: 0,
    // 大型动态机关 & 火柴人大乱斗丝滑像素转场状态
    contraptions: null,
    transition: null,
    transitionHoldCanvas: null,
    mapIntroAt: 0,

    // 键盘 & 触屏输入
    input: { left: false, right: false, down: false, jump: false, shoot: false },
    shootSources: new Set(),
    touchPointers: { left: new Set(), right: new Set(), down: new Set(), jump: new Set(), fire: new Set() },

    // 特效、粒子、浮字、顿帧、震屏 & 资源加载进度
    vfxSheets: new Map(),
    assetsTotal: Object.keys(GM_VFX_DEFS).length,
    assetsDone: 0,
    assetsReady: false,
    assetsSafetyTimer: null,
    vfxInstances: [],
    particles: [],
    popTexts: [],
    seenEventIds: new Set(),
    trauma: 0,
    shakeTime: 0,
    hitstopUntil: 0,
    lastFrameAt: 0,

    // 预烘焙静态地图画布缓存
    bgCache: new Map(),
    snowflakes: Array.from({ length: 28 }, (_, i) => ({
      x: (i * 97) % WORLD.width,
      y: (i * 61) % WORLD.height,
      vy: 28 + (i % 5) * 12,
      vx: -14 - (i % 3) * 8,
      sz: i % 3 === 0 ? 3 : 2
    })),

    // DOM 变更签名防抖
    lastLeaderboardSig: "",
    lastKillFeedSig: "",
    lastWeaponSig: "",
    lastRoundSig: "",
    lastPromptKey: "",
    lastJoinKey: "",
    lootToastTimer: null,

    // 性能统计
    renderCount: 0,
    snapshotCount: 0,
    inputSendCount: 0,
    renderDurationSamples: []
  };

  function rememberToken(token) {
    if (!token) return;
    state.controlToken = String(token);
    try { sessionStorage.setItem(CONTROL_TOKEN_KEY, state.controlToken); } catch (_) {}
  }

  function hasOpenSocket() {
    return typeof ws !== "undefined" && !!ws && ws.readyState === WebSocket.OPEN;
  }

  function sendMessage(type, payload = {}) {
    if (!hasOpenSocket()) return false;
    try {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function isArenaUnavailable() {
    return (typeof gameConfig !== "undefined" && !gameConfig.arenaEnabled) ||
      (typeof pendingGameShutdowns !== "undefined" && pendingGameShutdowns.arena > Date.now());
  }

  function isTypingTarget(target) {
    if (!target) return false;
    const tag = String(target.tagName || "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || tag === "button" || tag === "a" || !!target.isContentEditable;
  }

  function setText(el, val) {
    if (el && el.textContent !== String(val)) el.textContent = String(val);
  }

  function getAnim(userId) {
    let a = state.animMap.get(userId);
    if (!a) {
      a = {
        scaleX: 1,
        scaleY: 1,
        recoil: 0,
        walkPhase: 0,
        tilt: 0,
        spinAngle: 0,
        spinVel: 0,
        blinkAt: performance.now() + 2000 + Math.random() * 2500,
        flashUntil: 0,
        shootFaceUntil: 0,
        pctPopAt: 0,
        nextSmokeAt: 0
      };
      state.animMap.set(userId, a);
    }
    return a;
  }

  /* ========================================================================
   * 3. 25 套 PixelFX 精灵表：全量预载进度 + createImageBitmap GPU 加速
   * ======================================================================== */
  function updateAssetLoadProgress() {
    let done = 0;
    state.vfxSheets.forEach((entry) => {
      if (entry.loaded || entry.failed) done += 1;
    });
    state.assetsDone = done;
    const total = Math.max(1, state.assetsTotal);
    const pct = state.assetsReady ? 100 : Math.min(100, Math.round((done / total) * 100));

    if (!state.assetsReady && done >= total) {
      // 全部精灵表加载完成后，顺手把 3 张悬空地图静态画布一次性预烘焙完成！
      for (const mid of MAP_ORDER) getMapBackground(mid);
      state.assetsReady = true;
      if (state.assetsSafetyTimer) {
        clearTimeout(state.assetsSafetyTimer);
        state.assetsSafetyTimer = null;
      }
    }

    if (ui.loadFill) ui.loadFill.style.width = `${state.assetsReady ? 100 : pct}%`;
    if (ui.loadBar) ui.loadBar.setAttribute("aria-valuenow", String(state.assetsReady ? 100 : pct));
    setText(ui.loadText, state.assetsReady ? `全部美术资源加载完成 (${total}/${total})` : `加载进度 ${done} / ${total} (${pct}%)`);
    if (state.assetsReady) updateHud();
    else updateEntryOverlay();
  }

  function loadSingleSheet(key, def) {
    if (state.vfxSheets.has(key)) return;
    const entry = { img: null, bitmap: null, loaded: false, failed: false };
    state.vfxSheets.set(key, entry);
    if (typeof Image !== "function") {
      entry.loaded = true;
      updateAssetLoadProgress();
      return;
    }
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      entry.img = img;
      entry.loaded = true;
      if (typeof createImageBitmap === "function") {
        createImageBitmap(img).then((bmp) => {
          entry.bitmap = bmp;
        }).catch(() => {});
      }
      updateAssetLoadProgress();
    };
    img.onerror = () => {
      entry.failed = true;
      updateAssetLoadProgress();
    };
    img.src = `${def.file}?v=${GM_VFX_VERSION}`;
    entry.img = img;
  }

  function preloadVfxSheets() {
    const entries = Object.entries(GM_VFX_DEFS);
    for (const [k, def] of entries) {
      loadSingleSheet(k, def);
    }
    if (!state.assetsReady && !state.assetsSafetyTimer) {
      // 极端弱网兜底：最多等待 6 秒自动解锁开始按钮，绝不卡死在加载页
      state.assetsSafetyTimer = window.setTimeout(() => {
        state.assetsSafetyTimer = null;
        if (!state.assetsReady) {
          for (const mid of MAP_ORDER) getMapBackground(mid);
          state.assetsReady = true;
          updateAssetLoadProgress();
        }
      }, 6000);
    }
    updateAssetLoadProgress();
  }

  function drawSheetFrame(key, frameIndex, x, y, opts = {}) {
    const def = GM_VFX_DEFS[key];
    if (!def) return false;
    const entry = state.vfxSheets.get(key);
    if (!entry || !entry.loaded) return false;
    const source = entry.bitmap || entry.img;
    if (!source) return false;

    const frame = clamp(Math.floor(frameIndex), 0, def.frames - 1);
    const [fw, fh] = def.frameSize;
    const sx = (frame % def.columns) * fw;
    const sy = Math.floor(frame / def.columns) * fh;
    const scale = (Number(opts.scale) || 1) * (def.renderScale || 1);
    const scaleX = opts.flipX ? -scale : scale;
    const scaleY = opts.flipY ? -scale : scale;
    const alpha = opts.alpha === undefined ? 1 : clamp(Number(opts.alpha), 0, 1);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (alpha < 0.995) ctx.globalAlpha = alpha;
    ctx.translate(Math.round(x), Math.round(y));
    if (opts.rotation) ctx.rotate(opts.rotation);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    const lox = Number(opts.localOffsetX || 0);
    const loy = Number(opts.localOffsetY || 0);
    ctx.drawImage(source, sx, sy, fw, fh, -def.pivot[0] + lox, -def.pivot[1] + loy, fw, fh);
    ctx.restore();
    return true;
  }

  function getFighterLiveCoords(userId) {
    if (!userId) return null;
    if (userId === state.selfUserId && state.local) return state.local;
    const srv = state.snapshot?.players?.find((p) => p.userId === userId);
    if (!srv) return null;
    const rm = state.remoteLerp.get(userId);
    return rm ? { ...srv, x: rm.x, y: rm.y, aimAngle: Number.isFinite(rm.aimAngle) ? rm.aimAngle : srv.aimAngle } : srv;
  }

  function spawnVfx(key, x, y, opts = {}) {
    if (state.reducedMotion) return null;
    const def = GM_VFX_DEFS[key];
    if (!def) return null;
    loadSingleSheet(key, def);
    const baseDur = def.frames / def.fps;
    const duration = opts.maxDurationSec ? Math.min(baseDur, Number(opts.maxDurationSec)) : baseDur;
    const item = {
      key,
      x: Number(x) || 0,
      y: Number(y) || 0,
      scale: Number(opts.scale || 1),
      flipX: Boolean(opts.flipX),
      flipY: Boolean(opts.flipY),
      rotation: Number(opts.rotation || 0),
      localOffsetX: Number(opts.localOffsetX || 0),
      localOffsetY: Number(opts.localOffsetY || 0),
      alpha: opts.alpha === undefined ? 1 : Number(opts.alpha),
      layer: opts.layer === "back" ? "back" : "front",
      elapsed: Number(opts.startAgeSec || 0),
      duration,
      attachOwnerId: opts.attachOwnerId || "",
      attachOffsetX: Number(opts.attachOffsetX || 0),
      attachOffsetY: Number(opts.attachOffsetY || 0),
      attachRadialDist: Number(opts.attachRadialDist || 0),
      replaceSlot: opts.replaceSlot || ""
    };
    if (item.replaceSlot) {
      const existingIdx = state.vfxInstances.findIndex((v) => v.replaceSlot === item.replaceSlot);
      if (existingIdx >= 0) {
        state.vfxInstances[existingIdx] = item;
        return item;
      }
    }
    state.vfxInstances.push(item);
    if (state.vfxInstances.length > 48) {
      state.vfxInstances.splice(0, state.vfxInstances.length - 48);
    }
    return item;
  }

  function pushParticle(p) {
    if (state.reducedMotion) return;
    state.particles.push(p);
    if (state.particles.length > 140) {
      state.particles.splice(0, state.particles.length - 140);
    }
  }

  function spawnShellCasing(x, y, dir) {
    pushParticle({
      kind: "casing",
      x: x - dir * 8,
      y: y - 4,
      vx: -dir * (65 + Math.random() * 55),
      vy: -170 - Math.random() * 65,
      gravity: 660,
      life: 0.72,
      maxLife: 0.72,
      color: "#fbbf24"
    });
  }

  function spawnSparkBurst(x, y, color, count = 8, dir = 0) {
    for (let i = 0; i < count; i++) {
      const ang = dir ? (dir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.5 : Math.random() * Math.PI * 2;
      const spd = 90 + Math.random() * 210;
      pushParticle({
        kind: "spark",
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        gravity: 340,
        life: 0.22 + Math.random() * 0.22,
        maxLife: 0.44,
        size: i % 3 === 0 ? 4 : 2,
        color: i % 3 === 0 ? "#ffffff" : color
      });
    }
  }

  function spawnPopText(x, y, text, color = "#fde047", big = false) {
    state.popTexts.push({
      x,
      y,
      vy: big ? -52 : -42,
      text,
      color,
      big,
      life: big ? 1.25 : 0.85,
      maxLife: big ? 1.25 : 0.85
    });
    if (state.popTexts.length > 14) state.popTexts.shift();
  }

  function addTrauma(amount) {
    if (state.reducedMotion) return;
    state.trauma = clamp(state.trauma + Number(amount || 0), 0, 1);
  }

  function triggerHitstop(ms) {
    if (state.reducedMotion || !ms) return;
    state.hitstopUntil = Math.max(state.hitstopUntil, performance.now() + ms);
  }

  function resetVisualEffects() {
    state.vfxInstances = [];
    state.particles = [];
    state.popTexts = [];
    state.seenEventIds.clear();
    state.trauma = 0;
    state.cameraKickX = 0;
    state.cameraKickY = 0;
    state.hitstopUntil = 0;
    state.slowMoUntil = 0;
    state.impactFrame = null;
    state.lastTrapWarnSec = 0;
    state.fightBannerUntil = 0;
    state.selfLocatorUntil = 0;
    state.lastIntroStage = 0;
    state.introWasActive = false;
    state.pointer.kick = 0;
    state.remoteLerp.clear();
    state.padCompress.clear();
    state.platShake.clear();
    state.brokenPlatSet.clear();
    state.damagedPlatMap.clear();
  }

  function punchCamera(dx, dy) {
    if (state.reducedMotion) return;
    state.cameraKickX = clamp(state.cameraKickX + dx, -26, 26);
    state.cameraKickY = clamp(state.cameraKickY + dy, -22, 22);
  }

  function drawSinglePlatform(g, pl, hpRatio = 1, shakeX = 0, shakeY = 0, theme = "sky") {
    const px = Math.round(pl.x + shakeX);
    const py = Math.round(pl.y + shakeY);
    const pw = pl.w;
    const ph = pl.h;

    // 投射阴影
    g.fillStyle = "rgba(2, 6, 23, 0.35)";
    g.fillRect(px + 6, py + 8, pw, ph + 4);

    if (pl.style === "glass") {
      g.fillStyle = "rgba(56, 189, 248, 0.38)";
      g.fillRect(px, py, pw, ph);
      g.fillStyle = "rgba(232, 121, 249, 0.35)";
      g.fillRect(px, py + ph - 5, pw, 5);
      g.fillStyle = "rgba(224, 242, 254, 0.85)";
      g.fillRect(px + 2, py + 1, pw - 4, 4);
      // 玻璃斜向高光条
      g.fillStyle = "rgba(255, 255, 255, 0.32)";
      for (let gx = px + 18; gx < px + pw - 22; gx += 64) {
        g.fillRect(gx, py + 4, 14, ph - 8);
      }
      g.strokeStyle = "#67e8f9";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "ice") {
      g.fillStyle = pl.destructible ? "#0ea5e9" : "#38bdf8";
      g.fillRect(px, py, pw, ph);
      g.fillStyle = "#bae6fd";
      g.fillRect(px, py, pw, 8);
      g.fillStyle = "#f0f9ff";
      g.fillRect(px + 2, py + 1, pw - 4, 3);
      g.fillStyle = "#7dd3fc";
      for (let ix = px + 16; ix < px + pw - 16; ix += 38) {
        g.fillRect(ix, py + ph, 8, 8);
        g.fillRect(ix + 2, py + ph + 8, 4, 6);
      }
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "steel" || pl.style === "hazard") {
      g.fillStyle = "#334155";
      g.fillRect(px, py, pw, ph);
      g.fillStyle = "#64748b";
      g.fillRect(px, py, pw, 5);
      if (pl.style === "hazard") {
        for (let hx = px; hx < px + pw - 10; hx += 24) {
          g.fillStyle = "#f59e0b";
          g.fillRect(hx, py + ph - 6, 12, 6);
          g.fillStyle = "#111827";
          g.fillRect(hx + 12, py + ph - 6, 12, 6);
        }
      } else {
        g.fillStyle = "#94a3b8";
        for (let rx = px + 14; rx < px + pw - 12; rx += 36) {
          g.fillRect(rx, py + 10, 4, 4);
        }
      }
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "gold") {
      g.fillStyle = "#b45309";
      g.fillRect(px, py, pw, ph);
      g.fillStyle = "#fbbf24";
      g.fillRect(px, py, pw, 6);
      g.fillStyle = "#fef08a";
      g.fillRect(px + 4, py + 1, pw - 8, 2);
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "stone") {
      const isLava = theme === "lava";
      g.fillStyle = isLava ? "#292524" : "#475569";
      g.fillRect(px, py + 6, pw, ph - 6);
      g.fillStyle = isLava ? "#1c1917" : "#334155";
      g.fillRect(px + 16, py + ph, pw - 32, 9);
      g.fillStyle = isLava
        ? (pl.destructible ? "#b45309" : "#ea580c")
        : (pl.destructible ? "#94a3b8" : "#22c55e");
      g.fillRect(px - 2, py, pw + 4, 8);
      g.fillStyle = isLava
        ? (pl.destructible ? "#fcd34d" : "#fdba74")
        : (pl.destructible ? "#e2e8f0" : "#86efac");
      g.fillRect(px, py, pw, 3);
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "lava_rock") {
      // 🌋 火山玄武岩 + 发光熔岩裂纹
      g.fillStyle = "#1c1917";
      g.fillRect(px, py + 4, pw, ph - 4);
      g.fillStyle = "#ea580c";
      g.fillRect(px - 1, py, pw + 2, 6);
      g.fillStyle = "#fde047";
      g.fillRect(px + 2, py + 1, pw - 4, 2);
      g.fillStyle = "#f97316";
      for (let lx = px + 24; lx < px + pw - 18; lx += 52) {
        g.fillRect(lx, py + 8, 12, 3);
        g.fillRect(lx + 6, py + 11, 8, 3);
      }
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "candy") {
      // 🍰 草莓奶油蛋糕台（粉白糖霜波浪+五彩糖针！）
      g.fillStyle = "#fde68a";
      g.fillRect(px, py + 7, pw, ph - 7);
      g.fillStyle = "#f59e0b";
      g.fillRect(px, py + ph - 5, pw, 5);
      g.fillStyle = "#f472b6";
      g.fillRect(px - 2, py, pw + 4, 9);
      g.fillStyle = "#fdf2f8";
      g.fillRect(px, py + 1, pw, 3);
      for (let sx = px + 10; sx < px + pw - 14; sx += 26) {
        g.fillStyle = "#f472b6";
        g.fillRect(sx, py + 9, 10, 4);
        g.fillStyle = sx % 52 === 10 ? "#38bdf8" : "#facc15";
        g.fillRect(sx + 4, py + 4, 5, 2);
      }
      g.strokeStyle = "#831843";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "space") {
      // 🚀 太空钛合金甲板 + 青色霓虹导轨
      g.fillStyle = "#0f172a";
      g.fillRect(px, py, pw, ph);
      g.fillStyle = "#1e293b";
      g.fillRect(px + 3, py + 5, pw - 6, ph - 9);
      g.fillStyle = "#38bdf8";
      g.fillRect(px, py, pw, 4);
      g.fillStyle = "#e0f2fe";
      g.fillRect(px + 6, py + 1, pw - 12, 2);
      g.fillStyle = "#0284c7";
      for (let rx = px + 18; rx < px + pw - 18; rx += 42) {
        g.fillRect(rx, py + Math.floor(ph * 0.52), 14, 3);
      }
      g.strokeStyle = "#38bdf8";
      g.lineWidth = 1.5;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "bamboo") {
      // 🎋 青翠竹筏桥（分节竹竿+草绳捆扎）
      g.fillStyle = "#15803d";
      g.fillRect(px, py + 4, pw, ph - 4);
      g.fillStyle = "#4ade80";
      g.fillRect(px, py, pw, 7);
      g.fillStyle = "#bbf7d0";
      g.fillRect(px + 3, py + 1, pw - 6, 2);
      for (let bx = px + 36; bx < px + pw - 16; bx += 46) {
        g.fillStyle = "#14532d";
        g.fillRect(bx, py + 1, 3, ph - 2);
        g.fillStyle = "#fde68a";
        g.fillRect(bx - 2, py + 6, 7, 3);
      }
      g.strokeStyle = "#052e16";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else if (pl.style === "coral") {
      // 🪸 深海亚特兰蒂斯珊瑚礁石台
      g.fillStyle = "#115e59";
      g.fillRect(px, py + 6, pw, ph - 6);
      g.fillStyle = "#0f766e";
      g.fillRect(px + 10, py + ph, pw - 20, 6);
      g.fillStyle = "#2dd4bf";
      g.fillRect(px - 2, py, pw + 4, 8);
      g.fillStyle = "#ccfbf1";
      g.fillRect(px + 2, py + 1, pw - 4, 3);
      for (let cx = px + 22; cx < px + pw - 22; cx += 48) {
        g.fillStyle = cx % 96 === 22 ? "#fb7185" : "#38bdf8";
        g.fillRect(cx, py - 4, 6, 4);
      }
      g.strokeStyle = "#042f2e";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    } else {
      // 可破坏木质浮桥 / 踏板
      g.fillStyle = "#78350f";
      g.fillRect(px, py + 5, pw, ph - 5);
      g.fillStyle = "#b45309";
      g.fillRect(px, py, pw, 7);
      g.fillStyle = "#fde68a";
      g.fillRect(px + 2, py + 1, pw - 4, 2);
      g.fillStyle = "#451a03";
      for (let bx = px + 28; bx < px + pw - 16; bx += 44) {
        g.fillRect(bx, py + 5, 2, ph - 5);
      }
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px + 1, py + 1, pw - 2, ph - 2);
    }

    // 可破坏平台的清晰标记 + 随血量递进的龟裂纹！
    if (pl.destructible) {
      // 角落脆裂提示铆钉
      g.fillStyle = hpRatio < 0.45 ? "#ef4444" : (pl.style === "glass" ? "#f0abfc" : "#fbbf24");
      g.fillRect(px + 5, py + 4, 4, 4);
      g.fillRect(px + pw - 9, py + 4, 4, 4);

      if (hpRatio < 0.99) {
        const crackCount = hpRatio < 0.35 ? 6 : (hpRatio < 0.7 ? 4 : 2);
        g.strokeStyle = pl.style === "glass" || pl.style === "ice" ? "#ffffff" : "#0f172a";
        g.lineWidth = hpRatio < 0.4 ? 2.5 : 1.8;
        g.beginPath();
        for (let i = 0; i < crackCount; i++) {
          const cx = px + Math.round(((i + 0.5) / crackCount) * pw);
          g.moveTo(cx, py + 1);
          g.lineTo(cx + (i % 2 ? 7 : -7), py + Math.round(ph * 0.48));
          g.lineTo(cx + (i % 2 ? -5 : 6), py + ph - 1);
        }
        g.stroke();
        if (hpRatio < 0.45) {
          g.fillStyle = "rgba(239, 68, 68, 0.24)";
          g.fillRect(px + 2, py + 2, pw - 4, ph - 4);
        }
      }
    }
  }

  /* ========================================================================
   * 4. 预烘焙悬空地图静态背景（支持官方 5 图 + 10 张 AI 像素风自制地图背景 + 6 套动态道具精灵表）
   * ======================================================================== */
  function loadBgImage(bgFile, onReady) {
    if (!bgFile) return null;
    let entry = state.bgImages.get(bgFile);
    if (!entry) {
      entry = { img: null, loaded: false, failed: false, callbacks: [] };
      state.bgImages.set(bgFile, entry);
      if (typeof Image === "function") {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          entry.loaded = true;
          state.bgCache.clear();
          const cbs = entry.callbacks.splice(0);
          for (const fn of cbs) { try { fn(); } catch (_) {} }
        };
        img.onerror = () => { entry.failed = true; };
        img.src = `${bgFile}?v=${GM_VFX_VERSION}`;
        entry.img = img;
      }
    }
    if (onReady && !entry.loaded && !entry.failed) entry.callbacks.push(onReady);
    return entry;
  }

  function loadMapPropSheet(propId) {
    const def = MAP_PROP_DEFS && MAP_PROP_DEFS[propId];
    if (!def) return null;
    let entry = state.propSheets.get(propId);
    if (entry) return entry;
    entry = { img: null, bitmap: null, loaded: false, failed: false };
    state.propSheets.set(propId, entry);
    if (typeof Image !== "function") {
      entry.loaded = true;
      return entry;
    }
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      entry.loaded = true;
      if (typeof createImageBitmap === "function") {
        createImageBitmap(img).then((bmp) => { entry.bitmap = bmp; }).catch(() => {});
      }
    };
    img.onerror = () => { entry.failed = true; };
    img.src = `${def.file}?v=${GM_VFX_VERSION}`;
    entry.img = img;
    return entry;
  }

  function preloadAllMapProps() {
    if (!MAP_PROP_DEFS) return;
    Object.keys(MAP_PROP_DEFS).forEach((k) => loadMapPropSheet(k));
  }

  function drawMapPropSprite(g, propId, x, y, now, scale = 1, alpha = 1) {
    const def = MAP_PROP_DEFS && MAP_PROP_DEFS[propId];
    if (!def) return false;
    const entry = loadMapPropSheet(propId);
    if (!entry || !entry.loaded) return false;
    const src = entry.bitmap || entry.img;
    if (!src) return false;
    const fi = Math.floor((now / 1000) * def.fps) % def.frames;
    const [fw, fh] = def.frameSize;
    const sx = (fi % def.columns) * fw;
    const sy = Math.floor(fi / def.columns) * fh;
    g.save();
    g.imageSmoothingEnabled = false;
    if (alpha < 0.995) g.globalAlpha = alpha;
    g.translate(Math.round(x), Math.round(y));
    if (scale !== 1) g.scale(scale, scale);
    g.drawImage(src, sx, sy, fw, fh, -def.pivot[0], -def.pivot[1], fw, fh);
    g.restore();
    return true;
  }

  function drawCustomMapExtras(g, map, now) {
    if (!map) return;
    // 1. 动态像素氛围装饰（火把、悬浮冰晶、全息投影、琥珀符文）
    if (Array.isArray(map.props) && map.props.length > 0) {
      for (const pr of map.props) {
        const drawn = drawMapPropSprite(g, pr.propId, pr.x, pr.y, now, pr.scale || 1, 0.96);
        if (!drawn) {
          g.fillStyle = "#facc15";
          g.fillRect(Math.round(pr.x - 8), Math.round(pr.y - 24), 16, 24);
        }
      }
    }

    // 2. 反重力上升气流风道（青色半透明光幕 + 向上飘动气浪线 + pixelfx 底座）
    if (Array.isArray(map.updrafts) && map.updrafts.length > 0) {
      for (const u of map.updrafts) {
        const hw = (u.w || 88) * 0.5;
        const uh = u.h || 260;
        const topY = Math.round(u.y - uh);
        g.save();
        const grad = g.createLinearGradient(0, u.y, 0, topY);
        grad.addColorStop(0, "rgba(56, 189, 248, 0.34)");
        grad.addColorStop(0.65, "rgba(103, 232, 249, 0.16)");
        grad.addColorStop(1, "rgba(103, 232, 249, 0)");
        g.fillStyle = grad;
        g.fillRect(Math.round(u.x - hw), topY, Math.round(u.w || 88), uh);
        // 向上流动像素风线
        g.fillStyle = "rgba(224, 242, 254, 0.72)";
        for (let k = 0; k < 5; k++) {
          const phase = ((now / 700) + k * 0.2) % 1;
          const wy = Math.round(u.y - phase * uh);
          const wx = Math.round(u.x - hw * 0.65 + (k % 3) * (hw * 0.65));
          g.fillRect(wx, wy, 3, 18);
        }
        g.restore();
        drawMapPropSprite(g, "prop_updraft", u.x, u.y, now, (u.w || 88) / 88, 0.98);
      }
    }

    // 3. 星门双向/环形传送门（炫酷紫色涡旋 + 编号标）
    if (Array.isArray(map.portals) && map.portals.length > 0) {
      for (let i = 0; i < map.portals.length; i++) {
        const pt = map.portals[i];
        const drawn = drawMapPropSprite(g, "prop_portal", pt.x, pt.y, now, 0.92, 1);
        if (!drawn) {
          g.save();
          g.strokeStyle = "#c084fc";
          g.lineWidth = 4;
          g.beginPath();
          g.ellipse(pt.x, pt.y - 34, 20, 32, 0, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
        g.save();
        g.fillStyle = "rgba(15, 23, 42, 0.78)";
        g.fillRect(Math.round(pt.x - 14), Math.round(pt.y - 82), 28, 15);
        g.fillStyle = "#e879f9";
        g.font = '900 10px "Bahnschrift", sans-serif';
        g.textAlign = "center";
        g.fillText(`P${i + 1}`, Math.round(pt.x), Math.round(pt.y - 71));
        g.restore();
      }
    }
  }

  function renderMapBackdropTo(g, map, includeSolidPlats = true) {
    const bgEntry = map.bgFile ? loadBgImage(map.bgFile) : null;
    if (bgEntry && bgEntry.loaded && bgEntry.img) {
      g.save();
      g.imageSmoothingEnabled = true;
      g.drawImage(bgEntry.img, 0, 0, WORLD.width, WORLD.height);
      // 轻柔暗层保证前景方块小人和亮色子弹永远清晰可读
      g.fillStyle = "rgba(7, 11, 24, 0.14)";
      g.fillRect(0, 0, WORLD.width, WORLD.height);
      g.restore();
    } else if (map.theme === "sky") {
      const sky = g.createLinearGradient(0, 0, 0, WORLD.height);
      sky.addColorStop(0, "#1d4ed8");
      sky.addColorStop(0.42, "#38bdf8");
      sky.addColorStop(0.78, "#bae6fd");
      sky.addColorStop(1, "#fef3c7");
      g.fillStyle = sky;
      g.fillRect(0, 0, WORLD.width, WORLD.height);

      g.fillStyle = "rgba(254, 240, 138, 0.28)";
      g.fillRect(1490, 68, 152, 152);
      g.fillStyle = "rgba(255, 251, 235, 0.85)";
      g.fillRect(1522, 100, 88, 88);

      const clouds = [
        [110, 120, 220, 32], [510, 86, 260, 36], [1020, 146, 220, 30],
        [1540, 230, 250, 34], [80, 410, 195, 26], [780, 315, 210, 28],
        [210, 910, 340, 40], [840, 940, 390, 42], [1420, 900, 350, 38]
      ];
      for (const [cx, cy, cw, ch] of clouds) {
        g.fillStyle = "rgba(255, 255, 255, 0.52)";
        g.fillRect(cx, cy, cw, ch);
        g.fillStyle = "rgba(255, 255, 255, 0.82)";
        g.fillRect(cx + 26, cy - 16, cw - 52, 18);
        g.fillStyle = "rgba(186, 230, 253, 0.45)";
        g.fillRect(cx + 12, cy + ch - 6, cw - 24, 6);
      }

      const islets = [[180, 740, 140], [1610, 520, 124], [910, 710, 110]];
      for (const [ix, iy, iw] of islets) {
        g.fillStyle = "rgba(30, 64, 175, 0.16)";
        g.fillRect(ix, iy, iw, 20);
        g.fillRect(ix + 18, iy + 20, iw - 36, 22);
        g.fillRect(ix + 36, iy + 42, iw - 72, 20);
      }
    } else if (map.theme === "frost") {
      const sky = g.createLinearGradient(0, 0, 0, WORLD.height);
      sky.addColorStop(0, "#090d1f");
      sky.addColorStop(0.5, "#0f172a");
      sky.addColorStop(1, "#164e63");
      g.fillStyle = sky;
      g.fillRect(0, 0, WORLD.width, WORLD.height);

      for (let i = 0; i < 46; i++) {
        const ax = i * 44;
        const ay = 90 + Math.round(Math.sin(i * 0.45) * 44);
        g.fillStyle = i % 2 === 0 ? "rgba(52, 211, 153, 0.16)" : "rgba(56, 189, 248, 0.14)";
        g.fillRect(ax, ay, 46, 155);
        g.fillStyle = "rgba(167, 243, 208, 0.12)";
        g.fillRect(ax, ay + 22, 46, 48);
      }

      g.fillStyle = "rgba(241, 245, 249, 0.72)";
      for (let i = 0; i < 68; i++) {
        g.fillRect((i * 197 + 29) % WORLD.width, (i * 107 + 17) % 490, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 3 : 2);
      }

      g.fillStyle = "rgba(30, 58, 138, 0.34)";
      const peaks = [[80, 1040, 360, 310], [580, 1040, 470, 370], [1180, 1040, 430, 330], [1600, 1040, 340, 290]];
      for (const [px, py, pw, ph] of peaks) {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + pw / 2, py - ph);
        g.lineTo(px + pw, py);
        g.closePath();
        g.fill();
      }
    } else if (map.theme === "lava") {
      // 🌋 熔岩火山深渊
      const sky = g.createLinearGradient(0, 0, 0, WORLD.height);
      sky.addColorStop(0, "#18080c");
      sky.addColorStop(0.5, "#450a0a");
      sky.addColorStop(0.84, "#9a3412");
      sky.addColorStop(1, "#f97316");
      g.fillStyle = sky;
      g.fillRect(0, 0, WORLD.width, WORLD.height);

      // 火山剪影与岩浆柱
      g.fillStyle = "rgba(15, 6, 8, 0.56)";
      const spires = [[40, 1060, 310, 500], [600, 1060, 270, 340], [1100, 1060, 330, 410], [1580, 1060, 320, 540]];
      for (const [sx, sy, sw, sh] of spires) {
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(sx + sw * 0.45, sy - sh);
        g.lineTo(sx + sw * 0.62, sy - sh * 0.92);
        g.lineTo(sx + sw, sy);
        g.closePath();
        g.fill();
      }
      // 飘浮火山灰烬星点
      g.fillStyle = "rgba(253, 186, 116, 0.48)";
      for (let i = 0; i < 60; i++) {
        g.fillRect((i * 179 + 41) % WORLD.width, (i * 113 + 70) % 980, i % 3 === 0 ? 4 : 2, i % 3 === 0 ? 4 : 2);
      }
    } else if (map.theme === "neon") {
      // 💎 赛博霓虹玻璃塔夜景
      const sky = g.createLinearGradient(0, 0, 0, WORLD.height);
      sky.addColorStop(0, "#050714");
      sky.addColorStop(0.55, "#111033");
      sky.addColorStop(1, "#2e1065");
      g.fillStyle = sky;
      g.fillRect(0, 0, WORLD.width, WORLD.height);

      // 远景赛博高楼与霓虹网格
      g.strokeStyle = "rgba(56, 189, 248, 0.08)";
      g.lineWidth = 1;
      for (let x = 0; x < WORLD.width; x += 64) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x, WORLD.height); g.stroke();
      }
      for (let y = 0; y < WORLD.height; y += 64) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(WORLD.width, y); g.stroke();
      }
      g.fillStyle = "rgba(15, 23, 42, 0.65)";
      const towers = [[60, 540, 145, 540], [260, 640, 115, 440], [1500, 600, 130, 480], [1690, 500, 160, 580]];
      for (const [tx, ty, tw, th] of towers) {
        g.fillRect(tx, ty, tw, th);
        g.fillStyle = "rgba(232, 121, 249, 0.28)";
        for (let wy = ty + 20; wy < WORLD.height - 40; wy += 30) {
          g.fillRect(tx + 18, wy, tw - 36, 6);
        }
        g.fillStyle = "rgba(15, 23, 42, 0.65)";
      }
    } else {
      // ⚙️ 机械蒸汽高空工厂
      const sky = g.createLinearGradient(0, 0, 0, WORLD.height);
      sky.addColorStop(0, "#1c1917");
      sky.addColorStop(0.55, "#431407");
      sky.addColorStop(1, "#7c2d12");
      g.fillStyle = sky;
      g.fillRect(0, 0, WORLD.width, WORLD.height);

      g.fillStyle = "rgba(15, 23, 42, 0.36)";
      for (let x = 90; x < WORLD.width; x += 300) {
        g.fillRect(x, 0, 28, WORLD.height);
        g.fillRect(x - 20, 160, 68, 18);
        g.fillRect(x - 20, 580, 68, 18);
      }
      g.strokeStyle = "rgba(251, 146, 60, 0.14)";
      g.lineWidth = 14;
      g.beginPath();
      g.arc(360, 310, 130, 0, Math.PI * 2);
      g.arc(1540, 360, 155, 0, Math.PI * 2);
      g.stroke();
    }

    // 底部深渊警示微光
    const abyss = g.createLinearGradient(0, WORLD.height - 96, 0, WORLD.height);
    abyss.addColorStop(0, "rgba(0, 0, 0, 0)");
    abyss.addColorStop(1, map.theme === "lava" ? "rgba(249, 115, 22, 0.45)" : (map.theme === "sky" ? "rgba(15, 23, 42, 0.34)" : "rgba(2, 6, 23, 0.65)"));
    g.fillStyle = abyss;
    g.fillRect(0, WORLD.height - 96, WORLD.width, 96);

    // 仅将不可破坏的锚点平台预烘焙进背景；可破坏平台实时动态渲染（支持龟裂纹、震动与瞬间破碎！）
    if (includeSolidPlats) {
      for (const pl of map.platforms || []) {
        if (pl.destructible) continue;
        drawSinglePlatform(g, pl, 1, 0, 0, map.theme);
      }
    }
  }

  function getMapBackground(mapId, overrideMap = null) {
    const map = getMap(mapId, overrideMap);
    const cacheKey = map.isCustom ? `${map.id}:${map.bgFile || map.theme}:${(map.platforms || []).length}` : map.id;
    if (state.bgCache.has(cacheKey)) return state.bgCache.get(cacheKey);
    const buf = document.createElement("canvas");
    buf.width = WORLD.width;
    buf.height = WORLD.height;
    const g = buf.getContext("2d");
    if (!g) return null;
    renderMapBackdropTo(g, map, true);
    state.bgCache.set(cacheKey, buf);
    return buf;
  }

  function drawDestructiblePlatforms(map, dt) {
    for (const pl of map.platforms) {
      if (!pl.destructible) continue;
      if (pl.id && state.brokenPlatSet.has(pl.id)) continue;
      const maxHp = pl.maxHp || 60;
      const curHp = state.damagedPlatMap.has(pl.id) ? state.damagedPlatMap.get(pl.id) : maxHp;
      let sh = state.platShake.get(pl.id) || 0;
      if (sh > 0) {
        sh = Math.max(0, sh - dt * 5.2);
        state.platShake.set(pl.id, sh);
      }
      const jx = sh > 0 ? Math.round((Math.random() - 0.5) * sh * 10) : 0;
      const jy = sh > 0 ? Math.round((Math.random() - 0.5) * sh * 6) : 0;
      drawSinglePlatform(ctx, pl, clamp(curHp / maxHp, 0, 1), jx, jy, map.theme);
    }
  }

  function getCurrentContraptions(now) {
    const snap = state.snapshot;
    const map = getMap(snap?.mapId || MAP_ORDER[0], snap?.customMap || null);
    const baseElapsed = snap?.status === "running" ? (Number(snap.roundElapsedMs) || 0) : 0;
    const ageMs = snap?.status === "running" ? clamp(now - state.snapshotReceivedAt, 0, 140) : 0;
    const ct = computeMapContraptions(map, baseElapsed + ageMs, !!snap?.suddenDeath);
    state.contraptions = ct;
    return ct;
  }

  function drawContraptions(map, contraptions, now) {
    if (!contraptions) return;
    const list = map.contraptions || [];

    // 1. 移动平台导轨 + 穿梭渡船 / 缆车 / 升降货梯
    for (let i = 0; i < contraptions.movingPlats.length; i++) {
      const mp = contraptions.movingPlats[i];
      const def = list.find((c) => c.id === mp.id);
      if (def) {
        ctx.save();
        ctx.strokeStyle = map.theme === "neon" ? "rgba(56, 189, 248, 0.38)" : "rgba(226, 232, 240, 0.32)";
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(def.x0 + def.w / 2, def.y0 + def.h / 2);
        ctx.lineTo(def.x1 + def.w / 2, def.y1 + def.h / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 轨道两端铆钉限位桩
        ctx.fillStyle = "#facc15";
        ctx.fillRect(Math.round(def.x0 + def.w / 2 - 5), Math.round(def.y0 + def.h / 2 - 5), 10, 10);
        ctx.fillRect(Math.round(def.x1 + def.w / 2 - 5), Math.round(def.y1 + def.h / 2 - 5), 10, 10);
        ctx.restore();
      }
      drawSinglePlatform(ctx, mp, 1, 0, 0, map.theme);
      // 底部推进器辉光 + 方向箭头
      const cx = Math.round(mp.x + mp.w / 2);
      const by = Math.round(mp.y + mp.h);
      const flick = 4 + Math.round(Math.sin(now / 45 + i) * 3);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(Math.round(mp.x + 18), by, 16, 4 + flick);
      ctx.fillRect(Math.round(mp.x + mp.w - 34), by, 16, 4 + flick);
      ctx.fillStyle = "#fef08a";
      ctx.font = '900 11px "Bahnschrift", sans-serif';
      ctx.textAlign = "center";
      const arrow = Math.abs(mp.vy) > Math.abs(mp.vx)
        ? (mp.vy >= 0 ? "▼" : "▲")
        : (mp.vx >= 0 ? "▶▶" : "◀◀");
      ctx.fillText(arrow, cx, Math.round(mp.y + mp.h - 4));
    }

    // 2. 巨型尖刺铁球大摆锤 (pendulums) — 0~7s 高挂锁死，7~10s 红灯抖动充能，10s 破锁呼啸摆出！
    for (const pd of contraptions.pendulums) {
      ctx.save();
      const locked = !pd.active;
      // 摆动轨迹淡弧提示
      ctx.strokeStyle = pd.arming
        ? `rgba(250, 204, 21, ${0.22 + Math.sin(now / 65) * 0.14})`
        : (locked ? "rgba(148, 163, 184, 0.10)" : "rgba(255, 255, 255, 0.16)");
      ctx.lineWidth = pd.arming ? 4 : 3;
      ctx.setLineDash([8, 12]);
      ctx.beginPath();
      ctx.arc(pd.pivotX, pd.pivotY, pd.length, Math.PI * 0.5 - 1.05, Math.PI * 0.5 + 1.05);
      ctx.stroke();
      ctx.setLineDash([]);

      // 粗铁链条（逐节绘制，力量感拉满！）
      const links = 15;
      for (let k = 1; k < links; k++) {
        const u = k / links;
        const lx = pd.pivotX + (pd.bx - pd.pivotX) * u;
        const ly = pd.pivotY + (pd.by - pd.pivotY) * u;
        ctx.fillStyle = k % 2 === 0 ? "#334155" : "#64748b";
        ctx.fillRect(Math.round(lx - 6), Math.round(ly - 6), 12, 12);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(lx - 6), Math.round(ly - 6), 12, 12);
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(Math.round(lx - 3), Math.round(ly - 3), 3, 3);
      }

      // 顶部钢铁基座转轴
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(pd.pivotX - 38, 0, 76, pd.pivotY + 14);
      ctx.fillStyle = pd.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : (locked ? "#64748b" : "#f59e0b");
      ctx.fillRect(pd.pivotX - 34, pd.pivotY + 6, 68, 6);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(pd.pivotX - 38, 0, 76, pd.pivotY + 14);
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.arc(pd.pivotX, pd.pivotY, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 巨型尖刺铁球本体！
      ctx.translate(Math.round(pd.bx), Math.round(pd.by));
      ctx.rotate(-pd.theta);
      const r = pd.radius;
      // 8 根硬核钢铁尖刺
      ctx.fillStyle = locked ? "#94a3b8" : "#cbd5e1";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      for (let s = 0; s < 8; s++) {
        const a = (s / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.16) * (r - 4), Math.sin(a - 0.16) * (r - 4));
        ctx.lineTo(Math.cos(a) * (r + 16), Math.sin(a) * (r + 16));
        ctx.lineTo(Math.cos(a + 0.16) * (r - 4), Math.sin(a + 0.16) * (r - 4));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // 球体金属暗面 + 高光 + 状态核心环
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.25, r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = locked
        ? (pd.arming ? (Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#facc15") : "#475569")
        : (Math.floor(now / 140) % 2 === 0 ? "#ef4444" : "#f97316");
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = locked && !pd.arming ? "#94a3b8" : "#fef08a";
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();

      // 0~10s 机械锁箍（黄黑警戒铁卡扣，7~10s 红光闪烁预热）
      if (locked) {
        ctx.strokeStyle = pd.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#facc15";
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 3. 双轨巡航寒冰巨锯 (sawblades) — 0~10s 泊舱锁定，7~10s 锯齿原地高速预转飞溅警示光
    for (const sw of contraptions.sawblades) {
      ctx.save();
      const locked = !sw.active;
      // 钢轨槽
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fillRect(Math.round(sw.x0), Math.round(sw.y0 - 4), Math.round(sw.x1 - sw.x0), 8);
      ctx.fillStyle = sw.arming ? (Math.floor(now / 70) % 2 === 0 ? "#facc15" : "#ef4444") : (locked ? "#475569" : "#38bdf8");
      ctx.fillRect(Math.round(sw.x0), Math.round(sw.y0 - 1), Math.round(sw.x1 - sw.x0), 2);
      // 旋转锯片
      ctx.translate(Math.round(sw.x), Math.round(sw.y));
      ctx.rotate(sw.spin);
      const r = sw.radius;
      ctx.fillStyle = locked ? "#bae6fd" : "#e0f2fe";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const teeth = 12;
      for (let t = 0; t < teeth; t++) {
        const a0 = (t / teeth) * Math.PI * 2;
        const a1 = ((t + 0.45) / teeth) * Math.PI * 2;
        const a2 = ((t + 0.85) / teeth) * Math.PI * 2;
        if (t === 0) ctx.moveTo(Math.cos(a0) * (r * 0.74), Math.sin(a0) * (r * 0.74));
        else ctx.lineTo(Math.cos(a0) * (r * 0.74), Math.sin(a0) * (r * 0.74));
        ctx.lineTo(Math.cos(a1) * (r + 8), Math.sin(a1) * (r + 8));
        ctx.lineTo(Math.cos(a2) * (r * 0.74), Math.sin(a2) * (r * 0.74));
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = locked ? "#334155" : "#0284c7";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = locked
        ? (sw.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#94a3b8")
        : (Math.floor(now / 120) % 2 === 0 ? "#ef4444" : "#fef08a");
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 停泊期安全舱护罩
      if (locked) {
        ctx.save();
        ctx.strokeStyle = sw.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#facc15";
        ctx.lineWidth = 3;
        ctx.fillStyle = "rgba(15, 23, 42, 0.42)";
        ctx.fillRect(Math.round(sw.x - sw.radius - 6), Math.round(sw.y - sw.radius - 6), Math.round((sw.radius + 6) * 2), Math.round((sw.radius + 6) * 2));
        ctx.strokeRect(Math.round(sw.x - sw.radius - 6), Math.round(sw.y - sw.radius - 6), Math.round((sw.radius + 6) * 2), Math.round((sw.radius + 6) * 2));
        ctx.restore();
      }
    }

    // 4. 巨型液压冲压锤 (crushers)
    for (const cr of contraptions.crushers) {
      ctx.save();
      const locked = !cr.active;
      const cx = Math.round(cr.x + cr.w / 2);
      // 顶部液压活塞杆
      ctx.fillStyle = "#475569";
      ctx.fillRect(cx - 22, 0, 44, Math.round(cr.y));
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(cx - 12, 0, 10, Math.round(cr.y));
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 22, 0, 44, Math.round(cr.y));
      // 预警落点红框提示（或充能期虚线警示框）
      if (cr.warning || cr.slamming) {
        const pulse = cr.slamming ? 0.42 : (0.16 + Math.sin(now / 55) * 0.12);
        ctx.fillStyle = `rgba(239, 68, 68, ${pulse})`;
        ctx.fillRect(Math.round(cr.x + 6), Math.round(cr.y + cr.h), Math.round(cr.w - 12), Math.max(0, Math.round(cr.bottomY + cr.h - (cr.y + cr.h))));
      } else if (cr.arming) {
        ctx.strokeStyle = Math.floor(now / 80) % 2 === 0 ? "rgba(250, 204, 21, 0.72)" : "rgba(239, 68, 68, 0.65)";
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.strokeRect(Math.round(cr.x + 8), Math.round(cr.y + cr.h), Math.round(cr.w - 16), Math.max(0, Math.round(cr.bottomY + cr.h - (cr.y + cr.h))));
        ctx.setLineDash([]);
      }
      // 重型冲压锤头
      const px = Math.round(cr.x), py = Math.round(cr.y);
      ctx.fillStyle = "#334155";
      ctx.fillRect(px, py, cr.w, cr.h);
      ctx.fillStyle = "#64748b";
      ctx.fillRect(px + 6, py + 6, cr.w - 12, 16);
      // 底部黄黑警示冲压面
      for (let hx = px; hx < px + cr.w - 10; hx += 24) {
        ctx.fillStyle = "#facc15";
        ctx.fillRect(hx, py + cr.h - 18, 12, 18);
        ctx.fillStyle = "#111827";
        ctx.fillRect(hx + 12, py + cr.h - 18, 12, 18);
      }
      // 双警示灯
      const lampCol = cr.slamming
        ? "#f97316"
        : ((cr.warning || cr.arming) && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : (locked ? "#1e293b" : "#450a0a"));
      ctx.fillStyle = lampCol;
      ctx.fillRect(px + 22, py + 44, 24, 16);
      ctx.fillRect(px + cr.w - 46, py + 44, 24, 16);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 3;
      ctx.strokeRect(px, py, cr.w, cr.h);
      // 锁定期液压锁销横杠
      if (locked) {
        ctx.fillStyle = cr.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#facc15";
        ctx.fillRect(cx - 32, Math.max(6, py - 14), 64, 8);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 32, Math.max(6, py - 14), 64, 8);
      }
      ctx.restore();
    }

    // 5. 火山熔岩喷泉柱 (geysers)
    for (const gy of contraptions.geysers) {
      ctx.save();
      const halfW = gy.w * 0.5;
      if (!gy.unlocked) {
        // 0~10s 底部熔岩压力阀盖
        ctx.fillStyle = "#292524";
        ctx.fillRect(Math.round(gy.x - halfW - 6), gy.baseY - 18, Math.round(gy.w + 12), 18);
        ctx.fillStyle = gy.arming && Math.floor(now / 70) % 2 === 0 ? "#f97316" : "#78716c";
        ctx.fillRect(Math.round(gy.x - halfW), gy.baseY - 14, Math.round(gy.w), 6);
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(gy.x - halfW - 6), gy.baseY - 18, Math.round(gy.w + 12), 18);
      }
      if (gy.warning) {
        const pulse = 0.45 + Math.sin(now / 60) * 0.35;
        ctx.fillStyle = `rgba(249, 115, 22, ${pulse})`;
        ctx.fillRect(Math.round(gy.x - halfW), gy.baseY - Math.max(28, Math.round(gy.curH || 36)), Math.round(gy.w), Math.max(28, Math.round(gy.curH || 36)));
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(Math.round(gy.x - halfW * 0.65), gy.baseY - Math.max(18, Math.round((gy.curH || 30) * 0.55)), Math.round(gy.w * 0.65), 6);
      }
      if (gy.active && gy.curH > 8) {
        const topY = Math.round(gy.topY);
        const h = Math.round(gy.curH);
        const wob = Math.round(Math.sin(now / 35) * 6);
        ctx.fillStyle = "rgba(220, 38, 38, 0.84)";
        ctx.fillRect(Math.round(gy.x - halfW - 6), topY, Math.round(gy.w + 12), h);
        ctx.fillStyle = "#f97316";
        ctx.fillRect(Math.round(gy.x - halfW * 0.72 + wob * 0.4), topY + 6, Math.round(gy.w * 0.72), h);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(Math.round(gy.x - halfW * 0.34 - wob * 0.3), topY + 14, Math.round(gy.w * 0.34), h);
        // 顶部沸腾火山浪帽
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.arc(gy.x, topY + 10, halfW * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. 360° 旋转双面死光炮 (lasers)
    for (const ls of contraptions.lasers) {
      ctx.save();
      for (const bm of ls.beams) {
        if (ls.active) {
          ctx.strokeStyle = "rgba(232, 121, 249, 0.36)";
          ctx.lineWidth = 24;
          ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
          ctx.strokeStyle = "#f43f5e";
          ctx.lineWidth = 10;
          ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
        } else if (ls.unlocked || ls.arming) {
          ctx.strokeStyle = ls.warning && Math.floor(now / 70) % 2 === 0
            ? "rgba(244, 63, 94, 0.85)"
            : (ls.arming ? `rgba(250, 204, 21, ${0.28 + (ls.armProgress || 0) * 0.45})` : "rgba(56, 189, 248, 0.32)");
          ctx.lineWidth = ls.warning || ls.arming ? 3 : 2;
          ctx.setLineDash([12, 10]);
          ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      // 中心赛博能量炮台核心
      ctx.translate(Math.round(ls.cx), Math.round(ls.cy));
      ctx.rotate(ls.angle);
      ctx.fillStyle = "#0f172a";
      ctx.strokeStyle = ls.active ? "#f43f5e" : (ls.arming ? "#facc15" : (ls.unlocked ? "#38bdf8" : "#64748b"));
      ctx.lineWidth = 3;
      ctx.fillRect(-26, -18, 52, 36);
      ctx.strokeRect(-26, -18, 52, 36);
      ctx.fillStyle = ls.active
        ? "#ffffff"
        : (ls.warning || ls.arming ? (Math.floor(now / 70) % 2 === 0 ? "#fb7185" : "#facc15") : (ls.unlocked ? "#38bdf8" : "#475569"));
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. 伸缩钢刺排 / 弹力碰碰球 / 高压电弧塔 / 烈焰喷火口（v12 扩展学生创意陷阱！）
    drawExtendedTrapsTo(ctx, contraptions, now);

    // 8. 狂暴加时底部上升熔岩浪潮（彻底终结拖局！）
    if (contraptions.lavaTideY < WORLD.height + 10) {
      const ty = Math.round(contraptions.lavaTideY);
      ctx.save();
      const grad = ctx.createLinearGradient(0, ty, 0, WORLD.height);
      grad.addColorStop(0, "rgba(251, 146, 60, 0.92)");
      grad.addColorStop(0.28, "rgba(220, 38, 38, 0.92)");
      grad.addColorStop(1, "rgba(69, 10, 10, 0.98)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, ty, WORLD.width, WORLD.height - ty + 16);
      ctx.fillStyle = "#fef08a";
      for (let x = 0; x < WORLD.width; x += 36) {
        const wy = ty + Math.round(Math.sin(now / 140 + x * 0.04) * 5);
        ctx.fillRect(x, wy, 26, 6);
      }
      ctx.restore();
    }
  }

  function drawExtendedTrapsTo(g, contraptions, now) {
    if (!contraptions) return;
    // A. 伸缩钢刺排 (spikes)
    for (const sp of (contraptions.spikes || [])) {
      g.save();
      const px = Math.round(sp.x), py = Math.round(sp.y), pw = Math.round(sp.w), ph = Math.round(sp.h || 18);
      const ext = clamp(sp.extend ?? 1, 0.1, 1);
      // 底部黄黑钢铁底座槽
      g.fillStyle = "#1e293b";
      g.fillRect(px, py + ph - 7, pw, 7);
      g.fillStyle = sp.active ? "#ef4444" : (sp.arming && Math.floor(now / 70) % 2 === 0 ? "#ef4444" : "#facc15");
      for (let hx = px + 4; hx < px + pw - 8; hx += 18) {
        g.fillRect(hx, py + ph - 5, 10, 3);
      }
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2;
      g.strokeRect(px, py + ph - 7, pw, 7);
      // 寒光三角形钢刺
      const step = 16;
      const tipH = Math.max(4, Math.round((ph - 4) * ext));
      for (let sx = px + 2; sx <= px + pw - step; sx += step) {
        g.fillStyle = sp.active ? "#e2e8f0" : "#94a3b8";
        g.beginPath();
        g.moveTo(sx, py + ph - 7);
        g.lineTo(sx + step * 0.5, py + ph - 7 - tipH);
        g.lineTo(sx + step, py + ph - 7);
        g.closePath();
        g.fill();
        g.fillStyle = sp.active ? "#ffffff" : "#cbd5e1";
        g.beginPath();
        g.moveTo(sx + step * 0.5, py + ph - 7 - tipH);
        g.lineTo(sx + step * 0.5, py + ph - 7);
        g.lineTo(sx + step * 0.2, py + ph - 7);
        g.closePath();
        g.fill();
        g.strokeStyle = "#0f172a";
        g.lineWidth = 1.5;
        g.stroke();
      }
      g.restore();
    }

    // B. 弹力星形碰碰球 (bumpers)
    for (const bm of (contraptions.bumpers || [])) {
      g.save();
      g.translate(Math.round(bm.x), Math.round(bm.y));
      const r = bm.radius || 34;
      const locked = !bm.active;
      const scale = bm.active ? (1 + (bm.pulse || 0) * 0.07) : 1;
      g.scale(scale, scale);
      // 外圈弹性霓虹橡胶环
      g.fillStyle = locked ? (bm.arming && Math.floor(now / 70) % 2 === 0 ? "#facc15" : "#475569") : "#ec4899";
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#0f172a"; g.lineWidth = 3; g.stroke();
      // 内圈亮金星环
      g.fillStyle = locked ? "#64748b" : "#facc15";
      g.beginPath(); g.arc(0, 0, r * 0.72, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.stroke();
      // 中央霓虹五角星
      g.fillStyle = locked ? "#cbd5e1" : "#ffffff";
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2 + (bm.active ? (now / 900) : 0);
        const rad = i % 2 === 0 ? r * 0.48 : r * 0.22;
        if (i === 0) g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.closePath(); g.fill();
      if (locked) {
        g.strokeStyle = bm.arming ? "#ef4444" : "#facc15";
        g.lineWidth = 3;
        g.setLineDash([8, 6]);
        g.beginPath(); g.arc(0, 0, r + 6, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
      }
      g.restore();
    }

    // C. 高压电弧塔 (tesla_coil)
    for (const tc of (contraptions.teslaCoils || [])) {
      g.save();
      const bx = Math.round(tc.x), by = Math.round(tc.y), cy = by - 36;
      const rad = tc.radius || 135;
      // 充能警告范围圈 / 放电 EMP 雷环
      if (tc.active) {
        g.fillStyle = "rgba(56, 189, 248, 0.16)";
        g.beginPath(); g.arc(bx, cy, rad, 0, Math.PI * 2); g.fill();
        g.strokeStyle = Math.floor(now / 50) % 2 === 0 ? "#67e8f9" : "#ffffff";
        g.lineWidth = 4;
        g.beginPath(); g.arc(bx, cy, rad, 0, Math.PI * 2); g.stroke();
        // 6 道随机折线高压电弧
        g.strokeStyle = "#e0f2fe";
        g.lineWidth = 2.5;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + (now / 260);
          g.beginPath();
          g.moveTo(bx, cy);
          g.lineTo(bx + Math.cos(a + 0.18) * rad * 0.52, cy + Math.sin(a + 0.18) * rad * 0.52);
          g.lineTo(bx + Math.cos(a) * rad * 0.96, cy + Math.sin(a) * rad * 0.96);
          g.stroke();
        }
      } else if (tc.warning) {
        g.strokeStyle = `rgba(103, 232, 249, ${0.35 + (tc.charge || 0) * 0.55})`;
        g.lineWidth = 2.5;
        g.setLineDash([10, 8]);
        g.beginPath(); g.arc(bx, cy, rad * (0.45 + (tc.charge || 0) * 0.55), 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
      }
      // 塔座与铜质感应线圈
      g.fillStyle = "#1e293b";
      g.fillRect(bx - 18, by - 12, 36, 12);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.strokeRect(bx - 18, by - 12, 36, 12);
      g.fillStyle = "#334155";
      g.fillRect(bx - 7, by - 36, 14, 24);
      g.fillStyle = "#f59e0b";
      g.fillRect(bx - 12, by - 28, 24, 4);
      g.fillRect(bx - 10, by - 20, 20, 4);
      // 顶部高压放电金属球
      g.fillStyle = tc.active ? "#ffffff" : (tc.warning ? "#67e8f9" : "#38bdf8");
      g.beginPath(); g.arc(bx, cy - 6, 11, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.stroke();
      g.restore();
    }

    // D. 烈焰喷火口 (flame_vent)
    for (const fv of (contraptions.flameVents || [])) {
      g.save();
      const fx = Math.round(fv.x), fy = Math.round(fv.y);
      const ang = fv.dir === "left" ? Math.PI : (fv.dir === "up" ? -Math.PI / 2 : 0);
      g.translate(fx, fy);
      g.rotate(ang);
      // 喷射中的炽热火焰柱 / 预热火舌
      if ((fv.active || fv.warning) && fv.curLen > 8) {
        const len = Math.round(fv.curLen);
        const wOuter = fv.active ? 36 : 18;
        const wob = Math.sin(now / 32) * 5;
        g.fillStyle = fv.active ? "rgba(220, 38, 38, 0.84)" : "rgba(251, 146, 60, 0.55)";
        g.beginPath();
        g.moveTo(14, -wOuter * 0.35);
        g.lineTo(14 + len, -wOuter * 0.55 + wob);
        g.lineTo(14 + len + 12, wob * 0.4);
        g.lineTo(14 + len, wOuter * 0.55 + wob);
        g.lineTo(14, wOuter * 0.35);
        g.closePath();
        g.fill();
        if (fv.active) {
          g.fillStyle = "#f97316";
          g.fillRect(14, -10, Math.max(4, len * 0.82), 20);
          g.fillStyle = "#fef08a";
          g.fillRect(14, -5, Math.max(4, len * 0.56), 10);
        }
      }
      // 重型钢铁喷火嘴本体
      g.fillStyle = "#334155";
      g.fillRect(-16, -14, 28, 28);
      g.fillStyle = fv.active ? "#ef4444" : (fv.warning ? "#facc15" : "#64748b");
      g.fillRect(-10, -8, 12, 16);
      g.fillStyle = "#1e293b";
      g.fillRect(10, -10, 8, 20);
      g.strokeStyle = "#0f172a";
      g.lineWidth = 2.5;
      g.strokeRect(-16, -14, 28, 28);
      g.strokeRect(10, -10, 8, 20);
      g.restore();
    }
  }

  /**
   * 为地图工坊的「可视化素材拖拽面板」实时渲染与游戏实机 100% 一致的像素素材模型缩略图！
   */
  function drawAssetPreview(g, w, h, kind, subId, now = 0) {
    g.clearRect(0, 0, w, h);
    g.save();
    if (kind === "platform") {
      const st = Shared.PLATFORM_STYLE_BY_ID && Shared.PLATFORM_STYLE_BY_ID[subId];
      drawSinglePlatform(g, {
        x: 8, y: Math.round(h / 2 - 11), w: w - 16, h: 22,
        style: subId,
        destructible: st ? st.defaultDestructible : false,
        ice: st ? st.defaultIce : false
      }, 1, 0, 0, "sky");
    } else if (kind === "bouncePad") {
      const px = Math.round(w * 0.18), pw = Math.round(w * 0.64), py = Math.round(h * 0.52);
      g.fillStyle = "#1e293b"; g.fillRect(px + 6, py + 4, pw - 12, 11);
      g.fillStyle = "#f97316"; g.fillRect(px, py, pw, 7);
      g.fillStyle = "#fef08a"; g.fillRect(px + 5, py + 1, pw - 10, 2);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.strokeRect(px, py, pw, 7);
      g.fillStyle = "#fde047";
      g.beginPath(); g.moveTo(w / 2, py - 14); g.lineTo(w / 2 - 8, py - 4); g.lineTo(w / 2 + 8, py - 4); g.closePath(); g.fill();
    } else if (kind === "spawn") {
      const sx = Math.round(w / 2 - 14), sy = Math.round(h / 2 - 20);
      g.fillStyle = "rgba(34, 197, 94, 0.28)"; g.fillRect(sx, sy, 28, 40);
      g.strokeStyle = "#4ade80"; g.lineWidth = 2; g.strokeRect(sx, sy, 28, 40);
      g.fillStyle = "#ffffff"; g.font = '900 13px "Bahnschrift", sans-serif'; g.textAlign = "center";
      g.fillText("P1", w / 2, sy + 25);
    } else if (kind === "crate") {
      const cx = Math.round(w / 2 - 14), cy = Math.round(h / 2 - 10);
      g.fillStyle = "#ef4444";
      g.beginPath(); g.arc(w / 2, cy - 6, 13, Math.PI, 0); g.fill();
      g.strokeStyle = "#fde68a"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(w / 2 - 10, cy - 6); g.lineTo(cx + 4, cy); g.moveTo(w / 2 + 10, cy - 6); g.lineTo(cx + 24, cy); g.stroke();
      g.fillStyle = "#facc15"; g.fillRect(cx, cy, 28, 22);
      g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.strokeRect(cx, cy, 28, 22);
      g.fillStyle = "#0f172a"; g.font = '900 11px "Microsoft YaHei", sans-serif'; g.textAlign = "center";
      g.fillText("枪", w / 2, cy + 15);
    } else if (kind === "prop") {
      const scale = subId === "prop_portal" ? 0.46 : (subId === "prop_updraft" ? 0.52 : (subId === "prop_rune" ? 0.78 : (subId === "prop_torch" ? 0.54 : 0.66)));
      if (subId === "prop_updraft") {
        const grad = g.createLinearGradient(0, h - 6, 0, 6);
        grad.addColorStop(0, "rgba(56, 189, 248, 0.42)");
        grad.addColorStop(1, "rgba(103, 232, 249, 0)");
        g.fillStyle = grad;
        g.fillRect(Math.round(w / 2 - 18), 6, 36, h - 12);
      }
      const ok = drawMapPropSprite(g, subId, w / 2, h - 6, now, scale, 1);
      if (!ok) {
        g.fillStyle = "#c084fc";
        g.beginPath(); g.arc(w / 2, h / 2, 16, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === "trap") {
      if (subId === "spikes") {
        drawExtendedTrapsTo(g, { spikes: [{ x: 10, y: Math.round(h / 2 - 8), w: w - 20, h: 18, extend: 1, active: true }] }, now);
      } else if (subId === "bumper") {
        drawExtendedTrapsTo(g, { bumpers: [{ x: w / 2, y: h / 2, radius: Math.min(w, h) * 0.34, pulse: 0.4, active: true }] }, now);
      } else if (subId === "tesla_coil") {
        g.scale(0.56, 0.56);
        drawExtendedTrapsTo(g, { teslaCoils: [{ x: w / 1.12, y: h / 0.56 - 6, radius: 52, active: true, warning: false, charge: 1 }] }, now);
      } else if (subId === "flame_vent") {
        g.scale(0.76, 0.76);
        drawExtendedTrapsTo(g, { flameVents: [{ x: 24, y: (h / 2) / 0.76, dir: "right", curLen: 74, active: true }] }, now);
      } else if (subId === "moving_plat") {
        g.strokeStyle = "rgba(56, 189, 248, 0.65)"; g.lineWidth = 2; g.setLineDash([5, 4]);
        g.beginPath(); g.moveTo(10, h / 2); g.lineTo(w - 10, h / 2); g.stroke(); g.setLineDash([]);
        drawSinglePlatform(g, { x: Math.round(w / 2 - 28), y: Math.round(h / 2 - 9), w: 56, h: 16, style: "gold" }, 1, 0, 0, "sky");
      } else if (subId === "pendulum") {
        g.strokeStyle = "#94a3b8"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2 + 12, h - 18); g.stroke();
        g.fillStyle = "#facc15"; g.fillRect(w / 2 - 12, 2, 24, 8);
        g.fillStyle = "#334155"; g.strokeStyle = "#facc15"; g.lineWidth = 2;
        g.beginPath(); g.arc(w / 2 + 12, h - 18, 13, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = "#ef4444"; g.beginPath(); g.arc(w / 2 + 12, h - 18, 5, 0, Math.PI * 2); g.fill();
      } else if (subId === "sawblade") {
        g.strokeStyle = "#38bdf8"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(10, h / 2); g.lineTo(w - 10, h / 2); g.stroke();
        g.translate(w / 2, h / 2);
        const r = 16;
        g.fillStyle = "#e0f2fe"; g.strokeStyle = "#0f172a"; g.lineWidth = 1.5;
        g.beginPath();
        for (let t = 0; t < 10; t++) {
          const a0 = (t / 10) * Math.PI * 2, a1 = ((t + 0.5) / 10) * Math.PI * 2;
          if (t === 0) g.moveTo(Math.cos(a0) * (r * 0.72), Math.sin(a0) * (r * 0.72));
          else g.lineTo(Math.cos(a0) * (r * 0.72), Math.sin(a0) * (r * 0.72));
          g.lineTo(Math.cos(a1) * (r + 4), Math.sin(a1) * (r + 4));
        }
        g.closePath(); g.fill(); g.stroke();
        g.fillStyle = "#0284c7"; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
      } else if (subId === "crusher") {
        g.fillStyle = "#64748b"; g.fillRect(w / 2 - 7, 2, 14, 14);
        g.fillStyle = "#334155"; g.fillRect(w / 2 - 22, 14, 44, 28);
        for (let x = w / 2 - 22; x < w / 2 + 20; x += 12) {
          g.fillStyle = "#facc15"; g.fillRect(x, 34, 6, 8);
          g.fillStyle = "#111827"; g.fillRect(x + 6, 34, 6, 8);
        }
        g.strokeStyle = "#0f172a"; g.lineWidth = 2; g.strokeRect(w / 2 - 22, 14, 44, 28);
      } else if (subId === "geyser") {
        g.fillStyle = "rgba(220, 38, 38, 0.85)"; g.fillRect(w / 2 - 14, 12, 28, h - 16);
        g.fillStyle = "#f97316"; g.fillRect(w / 2 - 9, 14, 18, h - 18);
        g.fillStyle = "#fef08a"; g.fillRect(w / 2 - 4, 18, 8, h - 22);
        g.fillStyle = "#fde047"; g.beginPath(); g.arc(w / 2, 14, 10, 0, Math.PI * 2); g.fill();
      } else if (subId === "laser_spinner") {
        g.strokeStyle = "rgba(244, 63, 94, 0.35)"; g.lineWidth = 10;
        g.beginPath(); g.moveTo(10, h - 10); g.lineTo(w - 10, 10); g.stroke();
        g.strokeStyle = "#f43f5e"; g.lineWidth = 4;
        g.beginPath(); g.moveTo(10, h - 10); g.lineTo(w - 10, 10); g.stroke();
        g.strokeStyle = "#ffffff"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(10, h - 10); g.lineTo(w - 10, 10); g.stroke();
        g.fillStyle = "#0f172a"; g.strokeStyle = "#f43f5e"; g.lineWidth = 2;
        g.fillRect(w / 2 - 10, h / 2 - 8, 20, 16); g.strokeRect(w / 2 - 10, h / 2 - 8, 20, 16);
      }
    }
    g.restore();
  }

  /* ========================================================================
   * 5. 超有趣方块小人 + 8种换装帽子 + 10种方块大枪 绘制引擎（零渐变、零阴影、超丝滑）
   * ======================================================================== */
  function drawBlockyHat(hatId, dir, pal, now, vx) {
    if (hatId === "cowboy") {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-16, -34, 32, 5);
      ctx.fillRect(-10, -44, 20, 10);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(-10, -37, 20, 3);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(-16, -34, 32, 5);
      ctx.strokeRect(-10, -44, 20, 10);
    } else if (hatId === "crown") {
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-10, -39, 20, 7);
      ctx.fillRect(-10, -44, 5, 5);
      ctx.fillRect(-2, -45, 5, 6);
      ctx.fillRect(5, -44, 5, 5);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-1, -37, 3, 3);
      ctx.strokeStyle = "#78350f";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-10, -39, 20, 7);
    } else if (hatId === "ninja") {
      // 忍者头带 + 随速度飘动的两条丝带！
      ctx.fillStyle = "#dc2626";
      ctx.fillRect(-12, -31, 24, 5);
      const flutter = Math.sin(now / 70) * 3;
      const tailDir = -dir;
      const tailLen = 11 + Math.min(8, Math.abs(vx) * 0.02);
      ctx.fillRect(tailDir > 0 ? 11 : -11 - tailLen, -31 + flutter * 0.5, tailLen, 3);
      ctx.fillRect(tailDir > 0 ? 11 : -11 - tailLen * 0.8, -27 - flutter * 0.5, tailLen * 0.8, 3);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(dir > 0 ? 1 : -7, -30, 6, 3);
    } else if (hatId === "helmet") {
      ctx.fillStyle = "#3f6212";
      ctx.fillRect(-13, -40, 26, 10);
      ctx.fillRect(-10, -43, 20, 4);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(dir > 0 ? 1 : -10, -37, 9, 5);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(-13, -40, 26, 10);
    } else if (hatId === "mohawk") {
      ctx.fillStyle = "#ec4899";
      ctx.fillRect(-8, -44, 5, 11);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-2, -47, 5, 14);
      ctx.fillStyle = "#22d3ee";
      ctx.fillRect(4, -43, 5, 10);
    } else if (hatId === "tophat") {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-15, -34, 30, 4);
      ctx.fillRect(-9, -49, 18, 15);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-9, -37, 18, 3);
      ctx.strokeStyle = "#020617";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-9, -49, 18, 15);
    } else if (hatId === "viking") {
      ctx.fillStyle = "#64748b";
      ctx.fillRect(-12, -40, 24, 9);
      // 弯角
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-17, -42, 5, 5);
      ctx.fillRect(-19, -47, 4, 6);
      ctx.fillRect(12, -42, 5, 5);
      ctx.fillRect(15, -47, 4, 6);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-12, -40, 24, 9);
    } else if (hatId === "afro") {
      // 超大爆炸头 + 炫酷像素墨镜！
      ctx.fillStyle = "#292524";
      ctx.fillRect(-16, -46, 32, 16);
      ctx.fillRect(-13, -50, 26, 5);
      ctx.fillStyle = "#44403c";
      ctx.fillRect(-12, -45, 7, 5);
      ctx.fillRect(2, -47, 6, 4);
      // 墨镜
      ctx.fillStyle = "#020617";
      ctx.fillRect(dir > 0 ? -4 : -10, -25, 14, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(dir > 0 ? -2 : -8, -24, 3, 2);
      ctx.fillRect(dir > 0 ? 5 : -1, -24, 3, 2);
    }
  }

  function drawBlockyWeapon(weaponId, aimAngle, recoilPx) {
    const ang = Number.isFinite(aimAngle) ? aimAngle : 0;
    const flipY = Math.cos(ang) < 0;
    ctx.save();
    ctx.translate(0, -13);
    ctx.rotate(ang);
    if (flipY) ctx.scale(1, -1);
    ctx.translate(6 - recoilPx, 0);

    // 浮空小方块手
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(-2, 1, 6, 6);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-2, 1, 6, 6);

    if (weaponId === "shotgun") {
      ctx.fillStyle = "#92400e";
      ctx.fillRect(-5, 0, 10, 6);
      ctx.fillStyle = "#475569";
      ctx.fillRect(3, -3, 20, 6);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(3, -3, 20, 2);
    } else if (weaponId === "sniper") {
      ctx.fillStyle = "#334155";
      ctx.fillRect(-6, -1, 34, 5);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(4, -6, 11, 4); // 瞄准镜
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(26, -3, 5, 9); // V型制退器
    } else if (weaponId === "minigun") {
      ctx.fillStyle = "#334155";
      ctx.fillRect(-4, -4, 14, 11);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(10, -3, 18, 3);
      ctx.fillRect(10, 1, 18, 3);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(18, -4, 3, 9);
    } else if (weaponId === "rocket" || weaponId === "nuke") {
      ctx.fillStyle = weaponId === "nuke" ? "#eab308" : "#3f6212";
      ctx.fillRect(-10, -5, 28, 10);
      ctx.fillStyle = weaponId === "nuke" ? "#111827" : "#ef4444";
      ctx.fillRect(16, -4, 8, 8);
      ctx.fillStyle = "#fb923c";
      ctx.fillRect(-12, -3, 4, 6);
    } else if (weaponId === "flamer") {
      ctx.fillStyle = "#ea580c";
      ctx.fillRect(-5, -3, 14, 9);
      ctx.fillStyle = "#475569";
      ctx.fillRect(9, -1, 14, 5);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(23, -1, 4, 4);
    } else if (weaponId === "laser") {
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(-3, -2, 22, 7);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(4, 0, 14, 3);
    } else if (weaponId === "plasma") {
      ctx.fillStyle = "#3b0764";
      ctx.fillRect(-4, -4, 22, 10);
      ctx.fillStyle = "#c084fc";
      ctx.fillRect(5, -2, 10, 6);
      ctx.fillStyle = "#f5d0fe";
      ctx.fillRect(17, -2, 5, 6);
    } else if (weaponId === "smg") {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-2, -2, 18, 6);
      ctx.fillRect(5, 4, 4, 7); // 弹匣
      ctx.fillStyle = "#67e8f9";
      ctx.fillRect(10, -1, 6, 2);
    } else if (weaponId === "sawgun") {
      // 弹射链锯盘发射器（青光锯盘露在炮口！）
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-5, -3, 18, 9);
      ctx.fillStyle = "#0ea5e9";
      ctx.fillRect(13, -5, 9, 12);
      ctx.fillStyle = "#e0f2fe";
      ctx.fillRect(16, -2, 7, 6);
    } else if (weaponId === "frostgun") {
      // 极寒冰矛冻结炮（冰晶炮管）
      ctx.fillStyle = "#0369a1";
      ctx.fillRect(-5, -3, 24, 8);
      ctx.fillStyle = "#bae6fd";
      ctx.fillRect(2, -5, 16, 3);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(19, -2, 8, 5);
    } else if (weaponId === "railgun") {
      // 雷神链电电磁枪（双叉铜线圈导轨）
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-6, -3, 18, 8);
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(12, -5, 16, 3);
      ctx.fillRect(12, 2, 16, 3);
      ctx.fillStyle = "#67e8f9";
      ctx.fillRect(12, -2, 18, 4);
    } else if (weaponId === "blackhole") {
      // 虚空黑洞重力炮（重型紫黑炮筒+悬浮奇点核心）
      ctx.fillStyle = "#1e1b4b";
      ctx.fillRect(-9, -6, 26, 13);
      ctx.fillStyle = "#a855f7";
      ctx.fillRect(15, -5, 6, 11);
      ctx.fillStyle = "#020617";
      ctx.fillRect(21, -3, 6, 6);
      ctx.strokeStyle = "#e879f9";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(21, -3, 6, 6);
    } else if (weaponId === "meteor") {
      // 炎龙熔岩重炮（铜黑加农炮口）
      ctx.fillStyle = "#292524";
      ctx.fillRect(-8, -6, 24, 12);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(-4, -6, 4, 12);
      ctx.fillRect(12, -7, 6, 14);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(18, -4, 4, 8);
    } else if (weaponId === "arcane") {
      // 星穹追踪魔导炮（浮空紫晶法杖枪）
      ctx.fillStyle = "#4c1d95";
      ctx.fillRect(-4, -2, 20, 5);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(14, -5, 5, 11);
      ctx.fillStyle = "#f0abfc";
      ctx.fillRect(19, -4, 7, 9);
    } else if (weaponId === "grenade") {
      // 💣 高爆弹跳手雷（手握拉环菠萝雷！）
      ctx.fillStyle = "#365314";
      ctx.fillRect(3, -6, 12, 12);
      ctx.fillStyle = "#4d7c0f";
      ctx.fillRect(5, -4, 8, 8);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(7, -10, 4, 4);
      ctx.fillRect(11, -9, 4, 2);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(3, -6, 12, 12);
    } else {
      // 经典手枪
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, -2, 14, 5);
      ctx.fillRect(0, 3, 4, 5);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(1, -2, 12, 2);
    }
    ctx.restore();
  }

  function drawFighter(p, now, dt) {
    if (!p.alive || p.eliminated) return;
    const isSelf = p.userId === state.selfUserId;
    const pal = BODY_PALETTES[p.paletteIdx % BODY_PALETTES.length] || BODY_PALETTES[0];
    const anim = getAnim(p.userId);
    const aimAngle = Number.isFinite(p.aimAngle) ? p.aimAngle : (p.facing >= 0 ? 0 : Math.PI);
    const dir = Math.cos(aimAngle) >= 0 ? 1 : -1;
    const footX = p.x + p.w / 2;
    const footY = p.y + p.h;
    const speed = Math.abs(p.vx || 0);
    const kSpeed = Math.abs(p.kvx || 0);
    const panicked = kSpeed > 340 || (p.stunMs || 0) > 40;
    const shooting = now < anim.shootFaceUntil;
    const flashed = now < anim.flashUntil;

    // 弹性复位
    anim.scaleX += (1 - anim.scaleX) * Math.min(1, dt * 14);
    anim.scaleY += (1 - anim.scaleY) * Math.min(1, dt * 14);
    anim.recoil = Math.max(0, anim.recoil - dt * 6.5);
    if (p.grounded && speed > 25) {
      anim.walkPhase += dt * (11 + speed * 0.025);
    } else if (!p.grounded) {
      anim.walkPhase += dt * (panicked ? 24 : 5);
    }
    const targetTilt = panicked
      ? clamp((p.kvx || 0) * 0.0016, -0.78, 0.78)
      : clamp((p.vx || 0) * 0.00038, -0.15, 0.15);
    anim.tilt += (targetTilt - anim.tilt) * Math.min(1, dt * 15);

    // 火柴人大乱斗式受击翻滚旋转（被轰飞在空中疯狂翻跟头，落地迅速回正！）
    if (!p.grounded && (kSpeed > 440 || (p.stunMs || 0) > 40)) {
      const wantSpin = Math.sign(p.kvx || dir) * clamp(kSpeed * 0.015, 5.5, 16);
      anim.spinVel += (wantSpin - anim.spinVel) * Math.min(1, dt * 10);
      anim.spinAngle += anim.spinVel * dt;
    } else {
      anim.spinVel *= Math.exp(-14 * dt);
      // 归一化回 [-PI, PI] 再平滑回正
      anim.spinAngle = Math.atan2(Math.sin(anim.spinAngle), Math.cos(anim.spinAngle));
      anim.spinAngle *= Math.exp(-16 * dt);
      if (Math.abs(anim.spinAngle) < 0.02) anim.spinAngle = 0;
    }

    const runBob = p.grounded && speed > 30 ? Math.abs(Math.sin(anim.walkPhase)) * 3.5 : 0;
    const zapJitterX = p.zapActive ? Math.round((Math.random() - 0.5) * 6) : 0;
    const zapJitterY = p.zapActive ? Math.round((Math.random() - 0.5) * 4) : 0;

    // 被击飞时的火柴人大乱斗漫画风速线！
    if (panicked && !state.reducedMotion) {
      ctx.save();
      ctx.strokeStyle = p.burnActive ? "rgba(251, 146, 60, 0.85)" : (p.zapActive ? "rgba(103, 232, 249, 0.85)" : "rgba(255, 255, 255, 0.78)");
      ctx.lineWidth = 2.5;
      const tail = -Math.sign(p.kvx || dir) * clamp(28 + kSpeed * 0.03, 28, 66);
      ctx.beginPath();
      ctx.moveTo(footX, footY - 36);
      ctx.lineTo(footX + tail, footY - 36);
      ctx.moveTo(footX, footY - 22);
      ctx.lineTo(footX + tail * 1.15, footY - 22);
      ctx.moveTo(footX, footY - 10);
      ctx.lineTo(footX + tail * 0.82, footY - 10);
      ctx.stroke();
      ctx.restore();
    }

    // 脚底投影（站在平台上）
    if (p.grounded) {
      ctx.fillStyle = "rgba(2, 6, 23, 0.34)";
      ctx.fillRect(Math.round(footX - 14), Math.round(footY - 2), 28, 4);
    }

    ctx.save();
    ctx.translate(Math.round(footX + zapJitterX), Math.round(footY + zapJitterY));
    if (p.smokeActive) ctx.globalAlpha = 0.58;
    if (p.isInvincible && !p.starActive && Math.floor(now / 80) % 2 === 0) {
      ctx.globalAlpha = 0.72;
    }
    if (Math.abs(anim.spinAngle) > 0.04) {
      // 绕身体质心翻滚，视觉更有火柴人被轰飞的搞笑布娃娃质感！
      ctx.translate(0, -22);
      ctx.rotate(anim.spinAngle);
      ctx.translate(0, 22);
    } else {
      ctx.rotate(anim.tilt);
    }
    ctx.scale(anim.scaleX, anim.scaleY);

    // 1. 两个扑腾的小方块脚
    const stride = p.grounded && speed > 25
      ? Math.sin(anim.walkPhase) * 6
      : (panicked ? Math.sin(anim.walkPhase) * 8 : 3);
    const footLiftL = p.grounded ? Math.max(0, -Math.cos(anim.walkPhase) * 4) : 2;
    const footLiftR = p.grounded ? Math.max(0, Math.cos(anim.walkPhase) * 4) : 4;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(Math.round(-9 + stride), Math.round(-6 - footLiftL), 7, 6);
    ctx.fillRect(Math.round(2 - stride), Math.round(-6 - footLiftR), 7, 6);

    ctx.translate(0, -Math.round(runBob));

    // 2. 胖乎乎方块躯干
    ctx.fillStyle = flashed ? "#ffffff" : pal.body;
    ctx.fillRect(-11, -21, 22, 16);
    ctx.fillStyle = flashed ? "#fef08a" : pal.shade;
    ctx.fillRect(-11, -10, 22, 5);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-11, -12, 22, 2); // 小腰带
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-2, -12, 4, 2); // 腰带扣
    ctx.strokeStyle = p.powerActive ? "#fb7185" : (isSelf ? "#facc15" : "#0f172a");
    ctx.lineWidth = isSelf || p.powerActive ? 2.5 : 2;
    ctx.strokeRect(-11, -21, 22, 16);

    // 3. Q 版大号方块头
    ctx.fillStyle = flashed ? "#ffffff" : pal.head;
    ctx.fillRect(-11, -35, 22, 17);
    ctx.strokeStyle = isSelf ? "#facc15" : "#0f172a";
    ctx.lineWidth = isSelf ? 2.5 : 2;
    ctx.strokeRect(-11, -35, 22, 17);

    // 4. 灵魂表情（普通眨眼 / 开火凶狠 / 被轰飞惊恐瞪眼！）
    const eyeBaseX = dir > 0 ? -2 : -9;
    const blinking = !panicked && !shooting && now > anim.blinkAt && now < anim.blinkAt + 110;
    if (now > anim.blinkAt + 120) {
      anim.blinkAt = now + 2200 + Math.random() * 2800;
    }

    if (panicked) {
      // 惊恐 O_O 表情 + 张嘴大喊 + 蓝汗滴！
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(eyeBaseX, -31, 6, 7);
      ctx.fillRect(eyeBaseX + 7, -31, 6, 7);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(eyeBaseX + 2, -29, 2, 3);
      ctx.fillRect(eyeBaseX + 9, -29, 2, 3);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(eyeBaseX + 4, -22, 5, 4);
      // 汗滴
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(dir > 0 ? -15 : 12, -33, 3, 5);
    } else if (blinking) {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(eyeBaseX, -27, 5, 2);
      ctx.fillRect(eyeBaseX + 7, -27, 5, 2);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(eyeBaseX, -30, 5, 5);
      ctx.fillRect(eyeBaseX + 7, -30, 5, 5);
      const pupilOff = dir > 0 ? 2 : 0;
      const pupilOffY = clamp(Math.round(Math.sin(aimAngle) * 1.4), -1, 1);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(eyeBaseX + pupilOff, -29 + pupilOffY, 3, 3);
      ctx.fillRect(eyeBaseX + 7 + pupilOff, -29 + pupilOffY, 3, 3);
      if (shooting) {
        // 凶狠八字眉 + 咬牙
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(eyeBaseX, -32, 5, 2);
        ctx.fillRect(eyeBaseX + 7, -32, 5, 2);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(eyeBaseX + 2, -23, 8, 3);
      } else {
        // 得意小嘴
        ctx.fillStyle = "#7c2d12";
        ctx.fillRect(eyeBaseX + 3, -23, 6, 2);
      }
    }

    // 5. 换装帽子
    drawBlockyHat(p.hat, dir, pal, now, p.vx || 0);

    // 6. 360° 自由旋转武器与后坐力踢回
    drawBlockyWeapon(p.weaponId || "pistol", aimAngle, anim.recoil * 8);

    ctx.restore();

    // 7. 护盾 / 无敌金星 / 火焰灼烧 / 电击麻痹 / 寒冰冻结 环绕互动特效！
    if (p.freezeActive) {
      ctx.save();
      ctx.fillStyle = "rgba(125, 211, 252, 0.36)";
      ctx.fillRect(Math.round(footX - 15), Math.round(footY - 40), 30, 40);
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(footX - 15), Math.round(footY - 40), 30, 40);
      ctx.restore();
    }
    if (p.burnActive && !state.reducedMotion) {
      const bdef = GM_VFX_DEFS.burn_aura;
      const bfi = Math.floor((now / 1000) * bdef.fps) % bdef.frames;
      drawSheetFrame("burn_aura", bfi, footX, footY + 4, { scale: 1.05 });
    }
    if (p.zapActive && !state.reducedMotion) {
      ctx.save();
      ctx.strokeStyle = Math.floor(now / 55) % 2 === 0 ? "#67e8f9" : "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const zx = Math.round(footX), zy = Math.round(footY - 24);
      ctx.moveTo(zx - 16, zy - 12);
      ctx.lineTo(zx - 4, zy - 2);
      ctx.lineTo(zx - 10, zy + 8);
      ctx.moveTo(zx + 16, zy - 10);
      ctx.lineTo(zx + 6, zy);
      ctx.lineTo(zx + 14, zy + 12);
      ctx.stroke();
      ctx.restore();
    }
    if (p.starActive) {
      const def = GM_VFX_DEFS.buff_star;
      const fi = Math.floor((now / 1000) * def.fps) % def.frames;
      drawSheetFrame("buff_star", fi, footX, footY + 4, { scale: 1.05 });
    } else if (p.shieldCharges > 0 || p.isInvincible) {
      ctx.save();
      const bx = Math.round(footX - 20);
      const by = Math.round(footY - 49);
      const bw = 40;
      const bh = 51;
      const col = p.shieldCharges > 0 ? "rgba(56, 189, 248, 0.9)" : "rgba(250, 204, 21, 0.72)";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      // 精致四角战术护盾括号，不挡住搞笑方块小人表情！
      const c = 8;
      ctx.beginPath();
      ctx.moveTo(bx, by + c); ctx.lineTo(bx, by); ctx.lineTo(bx + c, by);
      ctx.moveTo(bx + bw - c, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + c);
      ctx.moveTo(bx, by + bh - c); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + c, by + bh);
      ctx.moveTo(bx + bw - c, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - c);
      ctx.stroke();
      ctx.restore();
    }

    // 8. 头顶清爽分层：高帽顶(-50) -> 大乱斗百分比(-56) -> 简洁名牌(-74) -> 当前 MVP 黄金皇冠(-98)，绝不重叠！
    const dmgPct = Math.max(0, Math.round(Number(p.damagePct) || 0));
    const isCurrentMvp = Boolean(p.isMvp || (state.snapshot?.currentMvpId && state.snapshot.currentMvpId === p.userId));

    // 高百分比损伤持续冒烟警告（>=120% 冒黑灰烟，高速击飞时拉出长烟尾！）
    if (!state.reducedMotion && (dmgPct >= 120 || (panicked && dmgPct >= 65)) && now >= (anim.nextSmokeAt || 0)) {
      anim.nextSmokeAt = now + (panicked ? 36 : (dmgPct >= 170 ? 110 : 180));
      pushParticle({
        kind: "spark",
        x: footX + (Math.random() - 0.5) * 14,
        y: footY - 18 - Math.random() * 14,
        vx: panicked ? -(p.kvx || 0) * 0.12 + (Math.random() - 0.5) * 35 : (Math.random() - 0.5) * 28,
        vy: panicked ? -25 - Math.random() * 35 : -55 - Math.random() * 40,
        gravity: -15,
        life: panicked ? 0.34 : 0.48,
        maxLife: panicked ? 0.34 : 0.48,
        size: panicked ? 6 : 5,
        color: dmgPct >= 160 ? "#fca5a5" : (panicked ? "#e2e8f0" : "#94a3b8")
      });
    }

    ctx.save();
    ctx.textAlign = "center";

    // 当前全场 MVP 头顶悬浮动态黄金小皇冠（会随 MVP 实时易主移动！）
    if (isCurrentMvp) {
      const crownBob = Math.sin(now / 170) * 2.8;
      drawMvpCrown(ctx, footX, Math.round(footY - 98 + crownBob), now, 1.08);
    }

    // 名牌（位于百分比上方，清晰易读）
    const nameTopY = Math.round(footY - 84);
    ctx.font = '800 11px "Microsoft YaHei", sans-serif';
    const label = p.isBot ? `🤖${p.username}` : String(p.username || "枪手").slice(0, 7);
    ctx.fillStyle = isCurrentMvp ? "rgba(120, 53, 15, 0.88)" : "rgba(15, 23, 42, 0.80)";
    const tw = Math.max(48, label.length * 10 + 12);
    ctx.fillRect(Math.round(footX - tw / 2), nameTopY, tw, 14);
    if (isCurrentMvp) {
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(footX - tw / 2), nameTopY, tw, 14);
    }
    ctx.fillStyle = isSelf ? "#fde047" : "#f8fafc";
    ctx.fillText(label, Math.round(footX), nameTopY + 11);

    // 任天堂大乱斗百分比徽章（位于帽子上方、名牌下方，零遮挡！随伤害白→黄→橙→红闪烁，受击弹跳！）
    const popAge = now - (anim.pctPopAt || 0);
    const pctScale = popAge >= 0 && popAge < 240 ? (1 + (1 - popAge / 240) * 0.46) : 1;
    const pctJitterX = (popAge >= 0 && popAge < 160) || (dmgPct >= 150 && Math.floor(now / 80) % 2 === 0)
      ? Math.round((Math.random() - 0.5) * (popAge < 160 ? 5 : 2))
      : 0;
    const pctCol = dmgPct >= 175 && Math.floor(now / 110) % 2 === 0 ? "#ffffff" : getSmashPctColor(dmgPct);

    ctx.save();
    ctx.translate(Math.round(footX + pctJitterX), Math.round(footY - 56));
    if (pctScale > 1.01) ctx.scale(pctScale, pctScale);
    ctx.font = '900 14px "Bahnschrift", "Microsoft YaHei", sans-serif';
    const pctText = `${dmgPct}%`;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 4;
    ctx.strokeText(pctText, 0, 0);
    ctx.fillStyle = pctCol;
    ctx.fillText(pctText, 0, 0);
    ctx.restore();

    // 命数心条（仅当捡到额外命箱 >1 命时显示多格，放在名牌右侧外缘绝不遮挡帽子）
    const maxL = Math.max(1, p.maxLives || PHYSICS.maxLives || 1);
    if (maxL > 1) {
      const pipW = 8;
      const pipH = 4;
      const gap = 3;
      const totalW = maxL * pipW + (maxL - 1) * gap;
      const startX = Math.round(footX - totalW / 2);
      for (let i = 0; i < maxL; i++) {
        ctx.fillStyle = i < p.lives ? (isSelf ? "#4ade80" : "#fb7185") : "rgba(15, 23, 42, 0.6)";
        ctx.fillRect(startX + i * (pipW + gap), nameTopY - 6, pipW, pipH);
      }
    }
    ctx.restore();

    // 9. 屏幕外边缘追踪箭头（被打飞出屏但还没死时，一眼看自己在哪！）
    if (footX < 10 || footX > WORLD.width - 10 || footY < 16 || footY > WORLD.height - 6) {
      const ex = clamp(footX, 24, WORLD.width - 24);
      const ey = clamp(footY - 20, 24, WORLD.height - 24);
      ctx.save();
      ctx.fillStyle = isSelf ? "#facc15" : pal.body;
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.fillRect(ex - 12, ey - 12, 24, 24);
      ctx.strokeRect(ex - 12, ey - 12, 24, 24);
      ctx.fillStyle = "#0f172a";
      ctx.font = '900 12px "Bahnschrift", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(isSelf ? "我" : "!", ex, ey + 4);
      ctx.restore();
    }
  }

  /* ========================================================================
   * 6. 地图弹跳板、空投箱（四阶段精灵表）、子弹、飞弹绘制
   * ======================================================================== */
  function drawBouncePads(map, dt) {
    if (!map.bouncePads || map.bouncePads.length === 0) return;
    for (const pad of map.bouncePads) {
      let c = state.padCompress.get(pad.id) || 0;
      if (c > 0) {
        c = Math.max(0, c - dt * 4.5);
        state.padCompress.set(pad.id, c);
      }
      const lift = Math.round(Math.sin(c * Math.PI) * 7);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(pad.x + 8, pad.y + 4, pad.w - 16, pad.h - 2);
      // 弹簧锯齿
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(pad.x + 18, pad.y - lift + 3, 6, 8 + lift);
      ctx.fillRect(pad.x + pad.w - 24, pad.y - lift + 3, 6, 8 + lift);
      // 亮橙顶板
      ctx.fillStyle = "#f97316";
      ctx.fillRect(pad.x, pad.y - lift, pad.w, 7);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(pad.x + 6, pad.y - lift + 1, pad.w - 12, 2);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(pad.x, pad.y - lift, pad.w, 7);
    }
  }

  function drawCrate(crate, now) {
    const ageSec = Math.max(0, (Number(crate.ageMs) || 0) / 1000);
    const fallSec = Math.max(0.1, (Number(crate.fallMs) || 730) / 1000);
    let frameIdx = 0;
    if (ageSec < fallSec) {
      // 0..21 帧：红白降落伞缓降！
      frameIdx = Math.min(21, Math.floor((ageSec / fallSec) * 22));
    } else if (ageSec < fallSec + 0.4) {
      // 22..33 帧：落地挤压回弹扬尘！
      frameIdx = 22 + Math.min(11, Math.floor(((ageSec - fallSec) / 0.4) * 12));
    } else {
      // 34..61 帧：呼吸信号灯 + 金色光柱循环待机！
      frameIdx = 34 + (Math.floor((ageSec - fallSec - 0.4) * 24) % 28);
    }

    const blink = crate.expiresInMs > 0 && crate.expiresInMs < 3200 && Math.floor(now / 110) % 2 === 0;
    const drawn = drawSheetFrame("crate_drop", frameIdx, crate.x, crate.targetY, {
      scale: 1.0,
      alpha: blink ? 0.55 : 1
    });

    // 若精灵表还在加载，绘制清晰方块备选箱
    if (!drawn) {
      const progress = clamp(ageSec / fallSec, 0, 1);
      const cy = crate.targetY - 12 - (1 - progress) * 180;
      ctx.fillStyle = crate.crateKind === "buff" ? "#eab308" : "#15803d";
      ctx.fillRect(crate.x - 13, cy - 12, 26, 24);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = 2;
      ctx.strokeRect(crate.x - 13, cy - 12, 26, 24);
    }

    // 落地后在箱顶标出迷你徽章（武器 / 增益）
    if (ageSec >= fallSec) {
      const label = crate.crateKind === "buff"
        ? (BUFFS[crate.itemId]?.label || "增益")
        : (WEAPONS[crate.itemId]?.short || "武器");
      ctx.save();
      ctx.font = '800 10px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(15, 23, 42, 0.8)";
      ctx.fillRect(Math.round(crate.x - 24), Math.round(crate.targetY - 46), 48, 14);
      ctx.fillStyle = crate.crateKind === "buff" ? "#facc15" : "#67e8f9";
      ctx.fillText(label, Math.round(crate.x), Math.round(crate.targetY - 35));
      ctx.restore();
    }
  }

  function traceCapsule(c, xLeft, xRight, radius) {
    c.beginPath();
    c.arc(xRight, 0, radius, -Math.PI * 0.5, Math.PI * 0.5);
    c.arc(xLeft, 0, radius, Math.PI * 0.5, Math.PI * 1.5);
    c.closePath();
  }

  function drawBullet(b, now) {
    const vx = Number(b.vx) || 0;
    const vy = Number(b.vy) || 0;
    const ang = Math.atan2(vy, vx || 1);
    const w = getWeapon(b.weaponId);

    if (b.weaponId === "flamer") {
      // 超大炫酷火焰浪团（外圈暗红光晕 + 橘红厚火球 + 炽白中心，视觉体积扎实饱满！）
      const r = 20 + (Math.sin(now / 36 + b.x) * 4);
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(ang);
      ctx.fillStyle = "rgba(185, 28, 28, 0.42)";
      ctx.beginPath();
      ctx.arc(-6, 0, r * 1.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(234, 88, 12, 0.86)";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fb923c";
      ctx.beginPath();
      ctx.arc(3, 0, r * 0.74, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.arc(5, 0, r * 0.44, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const isLaser = b.weaponId === "laser";
    const sheetKey = isLaser ? "proj_laser" : "proj_tracer";
    const def = GM_VFX_DEFS[sheetKey];
    const fi = Math.floor((now / 1000) * def.fps) % def.frames;
    const spriteScale = w.visualScale || (isLaser ? 1.38 : 1.2);

    // 1. 先绘制放大的 PixelFX 像素拖尾精灵，保留动态火星与烟尘质感
    drawSheetFrame(sheetKey, fi, b.x, b.y, {
      scale: spriteScale,
      rotation: ang,
      flipX: false,
      flipY: Math.cos(ang) < 0
    });

    // 2. 叠加高对比度大号街机弹头 + 发光尾迹（无论明暗地图，飞来子弹都清晰醒目！）
    const style = isLaser
      ? { tailLen: 68, bodyHalf: 15, radius: 7.8, glow: "rgba(56, 189, 248, 0.36)", tail: "rgba(125, 211, 252, 0.58)", body: "#38bdf8", rim: "#082f49", core: "#ffffff" }
      : (b.weaponId === "shotgun"
        ? { tailLen: 42, bodyHalf: 8.5, radius: 7.8, glow: "rgba(251, 146, 60, 0.38)", tail: "rgba(253, 186, 116, 0.56)", body: "#fb923c", rim: "#431407", core: "#fff7ed" }
        : (b.weaponId === "smg"
          ? { tailLen: 48, bodyHalf: 10.5, radius: 6.6, glow: "rgba(56, 189, 248, 0.34)", tail: "rgba(103, 232, 249, 0.54)", body: "#38bdf8", rim: "#0c4a6e", core: "#ffffff" }
          : (b.weaponId === "minigun"
            ? { tailLen: 54, bodyHalf: 11.5, radius: 7.0, glow: "rgba(245, 158, 11, 0.38)", tail: "rgba(251, 191, 36, 0.58)", body: "#f59e0b", rim: "#451a03", core: "#fefce8" }
            : { tailLen: 58, bodyHalf: 12.5, radius: 8.4, glow: "rgba(250, 204, 21, 0.40)", tail: "rgba(253, 224, 71, 0.60)", body: "#fbbf24", rim: "#0f172a", core: "#ffffff" })));

    ctx.save();
    ctx.translate(Math.round(b.x), Math.round(b.y));
    ctx.rotate(ang);

    // 2a. 渐变锥形发光尾流，强化弹道飞行方向与轨迹可读性
    ctx.fillStyle = style.tail;
    ctx.beginPath();
    ctx.moveTo(0, -style.radius * 0.88);
    ctx.lineTo(-style.tailLen, 0);
    ctx.lineTo(0, style.radius * 0.88);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
    ctx.beginPath();
    ctx.moveTo(-2, -style.radius * 0.38);
    ctx.lineTo(-style.tailLen * 0.62, 0);
    ctx.lineTo(-2, style.radius * 0.38);
    ctx.closePath();
    ctx.fill();

    // 2b. 柔和外发光光晕（纯填充，零 shadowBlur，保持 120fps 丝滑）
    ctx.fillStyle = style.glow;
    traceCapsule(ctx, -style.bodyHalf - 3, style.bodyHalf + 2, style.radius + 5.5);
    ctx.fill();

    // 2c. 粗黑高对比描边 + 饱满高亮弹头主体
    traceCapsule(ctx, -style.bodyHalf, style.bodyHalf, style.radius);
    ctx.fillStyle = style.body;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = style.rim;
    ctx.stroke();

    // 2d. 弹头炽白高光核心
    ctx.fillStyle = style.core;
    traceCapsule(ctx, -style.bodyHalf * 0.45, style.bodyHalf * 0.68, style.radius * 0.44);
    ctx.fill();

    ctx.restore();
  }

  function drawProjectile(pr, now) {
    const vx = Number(pr.vx) || 0;
    const vy = Number(pr.vy) || 0;
    const dir = vx >= 0 ? 1 : -1;
    const ang = Math.atan2(vy, vx || 1);
    if (pr.kind === "grenade") {
      const urgent = pr.fuseInMs > 0 && pr.fuseInMs < 420 && Math.floor(now / 55) % 2 === 0;
      ctx.save();
      ctx.translate(Math.round(pr.x), Math.round(pr.y));
      // 醒目外圈警告光环，飞来手雷一眼看清
      ctx.fillStyle = urgent ? "rgba(239, 68, 68, 0.34)" : "rgba(132, 204, 22, 0.28)";
      ctx.beginPath();
      ctx.arc(0, 0, urgent ? 20 : 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate((now / 90) * dir);
      ctx.fillStyle = urgent ? "#ef4444" : "#4d7c0f";
      ctx.fillRect(-9, -9, 18, 18);
      ctx.strokeStyle = urgent ? "#fef08a" : "#0f172a";
      ctx.lineWidth = 3;
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.fillStyle = "#bef264";
      ctx.fillRect(-5, -5, 10, 4);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-3, -13, 6, 5);
      ctx.restore();
      return;
    }

    if (pr.kind === "blackhole") {
      // 黑洞引力吸扯外圈呼吸环 + 放大旋转吸积盘精灵表！
      ctx.save();
      const pulseR = 78 + Math.sin(now / 70) * 16;
      ctx.strokeStyle = "rgba(168, 85, 247, 0.48)";
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.arc(Math.round(pr.x), Math.round(pr.y), pulseR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      const def = GM_VFX_DEFS.proj_blackhole;
      const fi = Math.floor((now / 1000) * def.fps) % def.frames;
      const drawn = drawSheetFrame("proj_blackhole", fi, pr.x, pr.y, { scale: 1.38 });
      if (!drawn) {
        ctx.fillStyle = "#020617";
        ctx.beginPath(); ctx.arc(pr.x, pr.y, 24, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }

    const projMap = {
      plasma: "proj_plasma",
      sawdisc: "proj_saw",
      frost: "proj_icelance",
      fireball: "proj_fireball",
      arcane: "proj_arcane"
    };
    const glowMap = {
      nuke:     { glow: "rgba(250, 204, 21, 0.36)", tail: "rgba(251, 146, 60, 0.52)", r: 22, len: 86 },
      plasma:   { glow: "rgba(192, 132, 252, 0.38)", tail: "rgba(216, 180, 254, 0.52)", r: 18, len: 74 },
      sawdisc:  { glow: "rgba(56, 189, 248, 0.34)", tail: "rgba(125, 211, 252, 0.48)", r: 19, len: 64 },
      frost:    { glow: "rgba(125, 211, 252, 0.38)", tail: "rgba(186, 230, 253, 0.55)", r: 16, len: 78 },
      fireball: { glow: "rgba(249, 115, 22, 0.38)", tail: "rgba(251, 191, 36, 0.56)", r: 19, len: 76 },
      arcane:   { glow: "rgba(192, 132, 252, 0.36)", tail: "rgba(233, 213, 255, 0.54)", r: 15, len: 66 },
      rocket:   { glow: "rgba(251, 146, 60, 0.34)", tail: "rgba(253, 186, 116, 0.54)", r: 16, len: 78 }
    };
    const gStyle = glowMap[pr.kind] || glowMap.rocket;
    ctx.save();
    ctx.translate(Math.round(pr.x), Math.round(pr.y));
    ctx.rotate(ang);
    ctx.fillStyle = gStyle.tail;
    ctx.beginPath();
    ctx.moveTo(0, -gStyle.r * 0.62);
    ctx.lineTo(-gStyle.len, 0);
    ctx.lineTo(0, gStyle.r * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = gStyle.glow;
    ctx.beginPath();
    ctx.arc(0, 0, gStyle.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const sheetKey = projMap[pr.kind] || "proj_rocket";
    const def = GM_VFX_DEFS[sheetKey];
    const fi = Math.floor((now / 1000) * def.fps) % def.frames;
    const scaleMap = { nuke: 1.55, plasma: 1.38, sawdisc: 1.42, frost: 1.38, fireball: 1.48, arcane: 1.30 };
    const scale = scaleMap[pr.kind] || 1.24;
    const drawn = drawSheetFrame(sheetKey, fi, pr.x, pr.y, {
      scale,
      rotation: pr.kind === "arcane" ? 0 : ang,
      flipX: false,
      flipY: pr.kind === "arcane" ? false : Math.cos(ang) < 0
    });
    if (!drawn) {
      ctx.save();
      ctx.translate(Math.round(pr.x), Math.round(pr.y));
      ctx.rotate(ang);
      traceCapsule(ctx, -14, 14, 9);
      ctx.fillStyle = pr.kind === "frost" ? "#7dd3fc" : (pr.kind === "arcane" || pr.kind === "plasma" ? "#c084fc" : "#fb923c");
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#0f172a";
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ========================================================================
   * 7. 服务端事件驱动全部 49 套 PixelFX 夸张特效 + 机关觉醒 + 最后一击慢动作 + 音效
   * ======================================================================== */
  function spawnWeaponMuzzle(weaponId, x, y, angle, endX, endY, ownerId = "") {
    const w = getWeapon(weaponId);
    const ang = Number.isFinite(angle) ? angle : 0;
    const flipY = Math.cos(ang) < 0;
    const dir = Math.cos(ang) >= 0 ? 1 : -1;

    if (weaponId === "grenade") {
      spawnSparkBurst(x, y, "#fde047", 6, dir);
      return;
    }
    if (weaponId === "sniper") {
      spawnVfx("beam_sniper", x, y, { rotation: ang, flipX: false, flipY, localOffsetY: 22, scale: 1.95 });
      if (Number.isFinite(endX)) {
        pushParticle({ kind: "rail", x1: x, y1: y, x2: endX, y2: Number.isFinite(endY) ? endY : y, life: 0.25, maxLife: 0.25, color: "#fef08a" });
      }
      spawnShellCasing(x, y, dir);
      return;
    }
    if (weaponId === "railgun") {
      spawnVfx("beam_lightning", x, y, { rotation: ang, flipX: false, flipY, localOffsetY: 8, scale: 1.45 });
      if (Number.isFinite(endX)) {
        pushParticle({ kind: "rail", x1: x, y1: y, x2: endX, y2: Number.isFinite(endY) ? endY : y, life: 0.28, maxLife: 0.28, color: "#67e8f9" });
      }
      return;
    }
    if (weaponId === "flamer") {
      // 超夸张龙息巨浪喷火特效！绑定角色枪口 360° 实时跟随，松手瞬间收焰！
      spawnVfx("flamer_inferno", x, y, {
        rotation: ang,
        flipX: false,
        flipY,
        scale: 1.65,
        attachOwnerId: ownerId,
        attachRadialDist: 24,
        replaceSlot: ownerId ? `muzzle:${ownerId}` : "",
        maxDurationSec: 0.19
      });
      return;
    }
    const muzzleKey = w.muzzleVfx || "muzzle_pistol";
    const scale = weaponId === "shotgun" ? 1.38 : (weaponId === "minigun" ? 1.15 : 1.05);
    const maxDur = weaponId === "shotgun" ? 0.25 : undefined;
    spawnVfx(muzzleKey, x, y, {
      rotation: ang,
      flipX: false,
      flipY,
      localOffsetY: 22,
      scale,
      attachOwnerId: ownerId,
      attachRadialDist: 22,
      replaceSlot: ownerId ? `muzzle:${ownerId}` : "",
      maxDurationSec: maxDur
    });
    if (weaponId === "pistol" || weaponId === "smg" || weaponId === "minigun" || weaponId === "shotgun") {
      spawnShellCasing(x, y, dir);
    }
  }

  function spawnPlatformDebris(x, y, w, material) {
    const colors = material === "ice"
      ? ["#e0f2fe", "#7dd3fc", "#38bdf8"]
      : (material === "glass"
        ? ["#e0f2fe", "#67e8f9", "#f0abfc"]
        : (material === "metal"
          ? ["#94a3b8", "#f59e0b", "#475569"]
          : ["#fde68a", "#b45309", "#78350f"]));
    const count = clamp(Math.round(w / 22), 10, 22);
    for (let i = 0; i < count; i++) {
      const ox = x + (Math.random() - 0.5) * w * 0.9;
      pushParticle({
        kind: "spark",
        x: ox,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 320,
        vy: -120 - Math.random() * 240,
        gravity: 780,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 4 + (i % 3) * 2,
        color: colors[i % colors.length]
      });
    }
  }

  function processServerEvents(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    const now = performance.now();
    for (const ev of events) {
      if (!ev || !ev.id || state.seenEventIds.has(ev.id)) continue;
      state.seenEventIds.add(ev.id);

      if (ev.kind === "shot") {
        if (ev.ownerId === state.selfUserId && state.local) continue;
        const a = getAnim(ev.ownerId);
        a.recoil = 1;
        a.shootFaceUntil = now + 200;
        const shotAng = Number.isFinite(ev.angle) ? ev.angle : (ev.dir < 0 ? Math.PI : 0);
        spawnWeaponMuzzle(ev.weaponId, ev.x, ev.y, shotAng, ev.endX, ev.endY, ev.ownerId);
        sfx.shot(ev.weaponId, ev.ownerId === state.selfUserId);
      } else if (ev.kind === "round_fight") {
        triggerRoundFightCue(now);
      } else if (ev.kind === "traps_activate") {
        const pts = Array.isArray(ev.points) ? ev.points : [];
        for (const pt of pts) {
          const vkey = pt.kind === "emp" ? "trap_emp" : "trap_unlock";
          const yOff = vkey === "trap_unlock" ? 38 : 0;
          spawnVfx(vkey, pt.x, pt.y + yOff, { scale: vkey === "trap_emp" ? 1.45 : 1.15 });
          spawnSparkBurst(pt.x, pt.y, vkey === "trap_emp" ? "#67e8f9" : "#fbbf24", 16, 0);
        }
        addTrauma(0.55);
        sfx.trapUnlock();
      } else if (ev.kind === "hit") {
        const a = getAnim(ev.targetId);
        a.flashUntil = now + (ev.mega ? 130 : 85);
        a.pctPopAt = now;
        a.scaleX = ev.mega ? 1.48 : (ev.heavy ? 1.32 : 1.18);
        a.scaleY = ev.mega ? 0.64 : (ev.heavy ? 0.74 : 0.86);
        if (ev.heavy || ev.mega) {
          a.spinVel = (ev.dir || 1) * (ev.mega ? 16 : 11);
        }
        if (ev.shielded) {
          spawnVfx("hit_shield", ev.x, ev.y + 18, {
            flipX: ev.dir < 0,
            scale: 1.0,
            attachOwnerId: ev.targetId,
            attachOffsetX: 0,
            attachOffsetY: 38,
            replaceSlot: `shield:${ev.targetId}`
          });
          sfx.hit(false, true);
        } else {
          if (ev.hitKind === "zap") {
            spawnVfx("hit_zap", ev.x, ev.y, { flipX: ev.dir < 0, scale: 1.25 });
            spawnSparkBurst(ev.x, ev.y, "#67e8f9", 14, ev.dir);
            sfx.zap();
            if (ev.targetId === state.selfUserId || ev.ownerId === state.selfUserId) {
              addTrauma(0.38);
              punchCamera((ev.dir || 1) * 10, -4);
              triggerHitstop(22);
            }
          } else if (ev.hitKind === "frost") {
            spawnVfx("shatter_ice", ev.x, ev.y + 18, { scale: 0.95 });
            spawnSparkBurst(ev.x, ev.y, "#bae6fd", 14, ev.dir);
            sfx.shatter("ice");
            spawnPopText(ev.x, ev.y - 36, "❄️ 冰冻减速!", "#7dd3fc", false);
          } else if (ev.hitKind === "pow" || ev.mega) {
            spawnVfx("hit_crit", ev.x, ev.y + 24, { flipX: ev.dir < 0, scale: 1.35 });
            spawnVfx("hit_pow", ev.x, ev.y - 10, { scale: ev.hitKind === "pow" ? 1.05 : 0.88 });
            spawnVfx("hit_knockback", ev.x, ev.y + 20, { flipX: ev.dir < 0, scale: 1.35 });
            spawnSparkBurst(ev.x, ev.y, "#fde047", 18, ev.dir);
            sfx.hit(true, false);
            if (ev.targetId === state.selfUserId || ev.ownerId === state.selfUserId) {
              addTrauma(0.68);
              punchCamera((ev.dir || 1) * 18, -8);
              triggerHitstop(44);
            }
          } else if (ev.heavy) {
            spawnVfx("hit_crit", ev.x, ev.y + 22, { flipX: ev.dir < 0, scale: 1.1 });
            spawnVfx("hit_knockback", ev.x, ev.y + 20, { flipX: ev.dir < 0, scale: 1.18 });
            spawnSparkBurst(ev.x, ev.y, "#fde047", 13, ev.dir);
            sfx.hit(true, false);
            if (ev.targetId === state.selfUserId || ev.ownerId === state.selfUserId) {
              addTrauma(0.48);
              punchCamera((ev.dir || 1) * 12, -5);
              triggerHitstop(28);
            }
          } else {
            spawnVfx("hit_spark", ev.x, ev.y + 18, { flipX: ev.dir < 0, scale: 1.05 });
            spawnSparkBurst(ev.x, ev.y, ev.hitKind === "burn" ? "#fb923c" : "#fde047", 8, ev.dir);
            sfx.hit(false, false);
          }
        }
      } else if (ev.kind === "plat_hit") {
        if (ev.platId) state.platShake.set(ev.platId, 1);
        const col = (ev.material === "ice" || ev.material === "glass") ? "#7dd3fc" : "#f59e0b";
        spawnSparkBurst(ev.x, ev.y, col, 6, 0);
      } else if (ev.kind === "plat_break") {
        const isIce = ev.material === "ice" || ev.material === "glass";
        const key = isIce ? "shatter_ice" : "shatter_wood";
        const span = Math.max(120, ev.w || 220);
        const count = span >= 420 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const ox = count === 2 ? ev.x + (i === 0 ? -span * 0.24 : span * 0.24) : ev.x;
          spawnVfx(key, ox, ev.y + (isIce ? 12 : 4), { scale: isIce ? 1.35 : 1.3 });
        }
        spawnPlatformDebris(ev.x, ev.y, span, ev.material);
        addTrauma(0.45);
        sfx.shatter(ev.material);
        spawnPopText(ev.x, ev.y - 26, isIce ? "💎 碎裂!" : "🧱 崩塌!", isIce ? "#67e8f9" : "#fbbf24", false);
      } else if (ev.kind === "wall_slam") {
        spawnVfx("wall_slam", ev.x, ev.y + 12, { scale: 0.95 });
        spawnSparkBurst(ev.x, ev.y, "#fde047", 14, 0);
        addTrauma(0.5);
        punchCamera(0, 14);
        sfx.slam();
        spawnPopText(ev.x, ev.y - 42, "💥 砸台弹飞!", "#fb923c", false);
      } else if (ev.kind === "body_slam") {
        spawnVfx("hit_pow", ev.x, ev.y - 8, { scale: 1.1 });
        spawnSparkBurst(ev.x, ev.y, "#fde047", 16, 0);
        addTrauma(0.56);
        triggerHitstop(38);
        sfx.slam();
        spawnPopText(ev.x, ev.y - 46, "🎳 连环撞飞!", "#fde047", true);
      } else if (ev.kind === "hazard_hit") {
        const labelMap = {
          pendulum:   ["⛓️ 巨锤暴扣!", "#facc15", "hit_pow"],
          sawblade:   ["🪚 寒冰锯飞!", "#67e8f9", "hit_crit"],
          crusher:    ["🔨 液压碾飞!", "#fb923c", "hit_pow"],
          geyser:     ["🌋 熔岩冲天!", "#fb923c", "blast_rocket"],
          laser:      ["⚡ 死光横扫!", "#f0abfc", "hit_zap"],
          spikes:     ["🔺 钢刺穿心!", "#fb7185", "hit_crit"],
          bumper:     ["🌟 弹珠暴弹!", "#f472b6", "hit_pow"],
          tesla:      ["⚡ 高压电爆!", "#67e8f9", "hit_zap"],
          flame_vent: ["🔥 烈焰喷飞!", "#fb923c", "blast_rocket"]
        };
        const [txt, col, vkey] = labelMap[ev.hazardType] || ["💥 机关暴击!", "#facc15", "hit_pow"];
        spawnVfx(vkey, ev.x, ev.y, { flipX: vkey === "hit_pow" ? false : (ev.dir || 1) < 0, scale: vkey === "blast_rocket" ? 0.92 : 1.18 });
        spawnSparkBurst(ev.x, ev.y, col, 18, ev.dir || 0);
        addTrauma(0.65);
        punchCamera((ev.dir || 1) * 18, -10);
        triggerHitstop(42);
        if (ev.hazardType === "laser") sfx.zap();
        else sfx.slam();
        spawnPopText(ev.x, ev.y - 48, txt, col, true);
      } else if (ev.kind === "crusher_slam") {
        spawnVfx("wall_slam", ev.x, ev.y + 8, { scale: 1.05 });
        spawnSparkBurst(ev.x, ev.y, "#facc15", 16, 0);
        addTrauma(0.42);
        punchCamera(0, 12);
        sfx.slam();
      } else if (ev.kind === "chain_arc") {
        pushParticle({ kind: "rail", x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, life: 0.24, maxLife: 0.24, color: "#67e8f9" });
        spawnVfx("hit_zap", ev.x2, ev.y2, { scale: 1.1 });
        spawnSparkBurst(ev.x2, ev.y2, "#67e8f9", 12, 0);
        spawnPopText(ev.x2, ev.y2 - 42, "⚡ 连锁电弧!", "#67e8f9", false);
      } else if (ev.kind === "ricochet") {
        spawnVfx("hit_ricochet", ev.x, ev.y + 14, { flipX: ev.dir < 0, scale: 0.85 });
      } else if (ev.kind === "blast") {
        const keyMap = {
          grenade: "blast_grenade",
          rocket: "blast_rocket",
          plasma: "blast_plasma",
          nuke: "blast_nuke",
          smoke: "blast_smoke",
          barrel: "blast_barrel",
          frost: "blast_frost",
          thunder: "blast_thunder",
          void: "blast_void",
          arcane: "blast_arcane"
        };
        const sheetKey = keyMap[ev.kindTag] || "blast_grenade";
        const scaleMap = {
          nuke: 1.48, barrel: 1.35, void: 1.42, rocket: 1.28, plasma: 1.25,
          frost: 1.25, thunder: 1.28, arcane: 1.12
        };
        const scale = scaleMap[ev.kindTag] || 1.15;
        const yOff = (ev.kindTag === "plasma" || ev.kindTag === "void" || ev.kindTag === "arcane") ? 0 : 18;
        spawnVfx(sheetKey, ev.x, ev.y + yOff, { scale });
        if (ev.kindTag !== "smoke") {
          const sparkCol = ev.kindTag === "frost"
            ? "#bae6fd"
            : (ev.kindTag === "thunder"
              ? "#67e8f9"
              : ((ev.kindTag === "plasma" || ev.kindTag === "void" || ev.kindTag === "arcane") ? "#c084fc" : "#fb923c"));
          const big = ev.kindTag === "nuke" || ev.kindTag === "barrel" || ev.kindTag === "void";
          spawnSparkBurst(ev.x, ev.y, sparkCol, big ? 28 : 16);
          addTrauma(ev.kindTag === "nuke" ? 1.0 : (ev.kindTag === "void" ? 0.92 : (ev.kindTag === "barrel" ? 0.85 : 0.62)));
          if (ev.kindTag === "nuke") triggerHitstop(60);
          else if (ev.kindTag === "void") {
            triggerHitstop(54);
            spawnPopText(ev.x, ev.y - 58, "🌀 虚空坍缩!", "#e879f9", true);
          } else if (ev.kindTag === "thunder") {
            triggerHitstop(34);
            spawnPopText(ev.x, ev.y - 52, "⚡ 雷暴轰击!", "#67e8f9", true);
          } else if (ev.kindTag === "barrel") {
            triggerHitstop(45);
            spawnPopText(ev.x, ev.y - 54, "🛢️ BOOM!", "#facc15", true);
          }
          sfx.blast(ev.kindTag);
        }
      } else if (ev.kind === "ko") {
        let rot = 0;
        if (ev.edge === "left") rot = Math.PI / 2;
        else if (ev.edge === "top") rot = Math.PI;
        else if (ev.edge === "right") rot = -Math.PI / 2;
        spawnVfx("ko_beam", ev.x, ev.y, { rotation: rot, scale: 1.65 });
        addTrauma(ev.finalKo ? 1.0 : 0.88);
        triggerHitstop(ev.finalKo ? 58 : 52);
        if (ev.finalKo) {
          state.slowMoUntil = now + 720;
          state.impactFrame = { elapsed: 0, dur: 0.24 };
          sfx.finalKo();
          spawnPopText(WORLD.width / 2, 280, "⚡ FINAL K.O.!!", "#fde047", true);
        } else {
          sfx.ko();
        }
        const streak = Number(ev.streak || 0);
        if (streak >= 2 && ev.killerName) {
          const banner = streak === 2
            ? `🔥 ${ev.killerName} 双杀 DOUBLE KO!`
            : (streak === 3 ? `⚡ ${ev.killerName} 三杀 TRIPLE KO!` : `👑 ${ev.killerName} 超神 RAMPAGE!`);
          const bCol = streak === 2 ? "#fb923c" : (streak === 3 ? "#fde047" : "#f472b6");
          spawnPopText(WORLD.width / 2, 218, banner, bCol, true);
        }
        const tag = ev.eliminated ? `💥 ${ev.victimName} 出局!` : `K.O.! ${ev.victimName}`;
        spawnPopText(clamp(ev.x, 140, WORLD.width - 140), clamp(ev.y - 68, 90, WORLD.height - 96), tag, ev.eliminated ? "#fb7185" : "#fde047", true);
      } else if (ev.kind === "respawn") {
        spawnVfx("respawn_beam", ev.x, ev.y, { scale: 1.15, layer: "back" });
      } else if (ev.kind === "crate_pickup") {
        spawnVfx("loot_flash", ev.x, ev.y, { scale: 1.2 });
        spawnPopText(ev.x, ev.y - 48, `+ ${ev.label}`, ev.crateKind === "buff" ? "#fde047" : "#67e8f9", false);
        if (ev.userId === state.selfUserId) {
          sfx.pickup();
          showLootToast(`拾取：${ev.label}`);
        } else {
          showOtherLootEvent(ev);
        }
      } else if (ev.kind === "portal_warp") {
        spawnVfx("loot_flash", ev.fromX, ev.fromY, { scale: 1.05 });
        spawnVfx("respawn_beam", ev.toX, ev.toY + 26, { scale: 0.95, layer: "back" });
        spawnSparkBurst(ev.fromX, ev.fromY, "#e879f9", 12, 0);
        spawnSparkBurst(ev.toX, ev.toY, "#67e8f9", 14, 0);
        if (ev.userId !== state.selfUserId) sfx.portal();
      } else if (ev.kind === "doublejump") {
        if (ev.userId !== state.selfUserId) {
          spawnVfx("move_doublejump", ev.x, ev.y, { scale: 1.0, layer: "back" });
        }
      } else if (ev.kind === "bounce") {
        if (ev.padId) state.padCompress.set(ev.padId, 1);
        if (ev.userId !== state.selfUserId) {
          spawnVfx("move_doublejump", ev.x, ev.y, { scale: 1.25, layer: "back" });
          sfx.bounce();
        }
      } else if (ev.kind === "round_win") {
        sfx.fanfare(false);
        spawnSparkBurst(WORLD.width / 2, 220, "#facc15", 26, 0);
      } else if (ev.kind === "match_mvp") {
        sfx.fanfare(true);
        const colors = ["#facc15", "#38bdf8", "#fb7185", "#4ade80", "#c084fc"];
        for (let i = 0; i < 5; i++) {
          spawnSparkBurst(260 + i * 270, 170 + (i % 2) * 90, colors[i], 18, 0);
        }
      }
    }
    if (state.seenEventIds.size > 160) {
      state.seenEventIds = new Set(Array.from(state.seenEventIds).slice(-80));
    }
  }

  /* ========================================================================
   * 8. 本地零延迟输入步进 & 服务端权威同步（无回拉、零黏滞）
   * ======================================================================== */
  function syncLocalAimAngle() {
    const loc = state.local;
    if (!loc || !loc.alive || loc.eliminated) return;
    if (state.pointer.active) {
      const sx = loc.x + loc.w / 2;
      const sy = loc.y + 20;
      const dx = state.pointer.x - sx;
      const dy = state.pointer.y - sy;
      if (dx * dx + dy * dy > 4) {
        loc.aimAngle = Math.atan2(dy, dx);
        loc.facing = Math.cos(loc.aimAngle) >= 0 ? 1 : -1;
      }
    } else {
      loc.aimAngle = loc.facing >= 0 ? 0 : Math.PI;
    }
  }

  function updatePointerFromEvent(ev) {
    if (!ev || ev.pointerType === "touch") return;
    const rect = canvas.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const targetAspect = WORLD.width / WORLD.height;
    const boxAspect = rect.width / rect.height;
    let drawW = rect.width;
    let drawH = rect.height;
    let offX = 0;
    let offY = 0;
    if (boxAspect > targetAspect + 0.001) {
      drawW = rect.height * targetAspect;
      offX = (rect.width - drawW) * 0.5;
    } else if (boxAspect < targetAspect - 0.001) {
      drawH = rect.width / targetAspect;
      offY = (rect.height - drawH) * 0.5;
    }
    const lx = ((ev.clientX - rect.left - offX) / Math.max(1, drawW)) * WORLD.width;
    const ly = ((ev.clientY - rect.top - offY) / Math.max(1, drawH)) * WORLD.height;
    state.pointer.x = clamp(lx, 0, WORLD.width);
    state.pointer.y = clamp(ly, 0, WORLD.height);
    state.pointer.active = true;
    syncLocalAimAngle();
  }

  function syncLocalFromServer(srv) {
    if (!srv) {
      state.local = null;
      return;
    }
    if (!state.local || srv.forcePosSeq !== state.local.forcePosSeq) {
      state.local = {
        ...srv,
        aimAngle: Number.isFinite(srv.aimAngle) ? srv.aimAngle : (srv.facing >= 0 ? 0 : Math.PI),
        coyoteMs: srv.grounded ? PHYSICS.coyoteMs : 0,
        jumpBufferMs: 0,
        dropThroughMs: 0,
        prevJumpHeld: state.input.jump,
        prevDownHeld: state.input.down,
        bounceImmune: false,
        knockAckSeq: srv.knockSeq || 0,
        smokeBuffActive: !!srv.smokeActive
      };
      syncLocalAimAngle();
      return;
    }

    // 同步权威状态字段（命数、回合淘汰、锦标赛积分、武器、炸弹、护盾、增益）而不覆盖丝滑本地位置
    const loc = state.local;
    loc.alive = srv.alive;
    loc.eliminated = srv.eliminated;
    loc.waitingNextRound = !!srv.waitingNextRound;
    loc.lives = srv.lives;
    loc.maxLives = srv.maxLives;
    const prevPct = loc.damagePct || 0;
    loc.damagePct = Math.round(srv.damagePct || 0);
    if (loc.damagePct > prevPct) {
      getAnim(loc.userId).pctPopAt = performance.now();
    }
    loc.isMvp = !!srv.isMvp;
    loc.koCount = srv.koCount;
    loc.totalKo = srv.totalKo;
    loc.roundKo = srv.roundKo;
    loc.matchPoints = srv.matchPoints;
    loc.roundWins = srv.roundWins;
    loc.deaths = srv.deaths;
    loc.weaponId = srv.weaponId;
    loc.ammo = srv.ammo;
    loc.maxAmmo = srv.maxAmmo;
    loc.grenades = srv.grenades;
    loc.grenadeRegenInMs = srv.grenadeRegenInMs;
    loc.isInvincible = srv.isInvincible;
    loc.starActive = srv.starActive;
    loc.powerActive = srv.powerActive;
    loc.smokeActive = srv.smokeActive;
    loc.smokeBuffActive = !!srv.smokeActive;
    loc.burnActive = !!srv.burnActive;
    loc.zapActive = !!srv.zapActive;
    loc.freezeActive = !!srv.freezeActive;
    loc.shieldCharges = srv.shieldCharges;
    loc.respawnInMs = srv.respawnInMs;
    loc.hat = srv.hat;
    loc.paletteIdx = srv.paletteIdx;
    loc.color = srv.color;

    // 应用服务端击飞脉冲（只加动量，不瞬移坐标，手感极致顺滑！）
    if ((srv.knockSeq || 0) > (loc.knockAckSeq || 0) && srv.lastKnock) {
      const lk = srv.lastKnock;
      loc.knockAckSeq = srv.knockSeq;
      loc.kvx = clamp((loc.kvx || 0) * 0.52 + lk.kx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
      loc.vy = Math.min(loc.vy || 0, lk.ky);
      if (lk.ky < -55) loc.grounded = false;
      loc.stunMs = Math.max(loc.stunMs || 0, lk.stunMs || 0);
      const a = getAnim(loc.userId);
      a.scaleX = lk.mega ? 1.48 : 1.28;
      a.scaleY = lk.mega ? 0.64 : 0.76;
      a.flashUntil = performance.now() + (lk.mega ? 120 : 80);
      if (lk.heavy || lk.mega) {
        a.spinVel = Math.sign(lk.kx || 1) * (lk.mega ? 15 : 10);
      }
    }
  }

  function getIntroRemainingMs(snap, now) {
    if (!snap || snap.status !== "running") return 0;
    const base = Number(snap.introRemainingMs) || 0;
    if (base <= 0) return 0;
    return Math.max(0, base - clamp(now - state.snapshotReceivedAt, 0, 140));
  }

  function triggerRoundFightCue(now) {
    if (now < state.fightBannerUntil - 300) return; // 防重入
    state.fightBannerUntil = now + 780;
    state.selfLocatorUntil = now + (PHYSICS.selfMarkerPostMs || 1600);
    state.introWasActive = false;
    state.lastIntroStage = 0;
    sfx.roundFight();
    addTrauma(0.28);
    if (state.local && state.local.alive && !state.local.eliminated) {
      spawnSparkBurst(state.local.x + state.local.w / 2, state.local.y + state.local.h / 2, "#fde047", 14, 0);
    }
  }

  function tryLocalInstantFire(now) {
    const loc = state.local;
    if (!loc || !loc.alive || loc.eliminated || !state.input.shoot) return;
    if (state.snapshot?.status !== "running") return;
    if (getIntroRemainingMs(state.snapshot, now) > 0) return;
    if (now < state.localFireCooldownUntil) return;
    const w = getWeapon(loc.weaponId);
    state.localFireCooldownUntil = now + w.cooldownMs;

    syncLocalAimAngle();
    const ang = Number.isFinite(loc.aimAngle) ? loc.aimAngle : (loc.facing >= 0 ? 0 : Math.PI);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const mx = loc.x + loc.w / 2 + cosA * 22;
    const my = loc.y + 20 + sinA * 22;

    // 瞬间 360° 反向冲击力（朝下开火可凌空起飞！）+ 枪口焰 + 准星扩跳 + 音效 + 震屏！
    apply2DRecoil(loc, ang, w.recoil);
    state.pointer.kick = clamp(state.pointer.kick + (w.recoil >= 260 ? 1.0 : 0.55), 0, 1.35);
    const a = getAnim(loc.userId);
    a.recoil = 1;
    a.shootFaceUntil = now + 220;
    const isRay = w.kind === "hitscan" || w.kind === "chain_lightning";
    const endX = isRay ? clamp(mx + cosA * w.range, -40, WORLD.width + 40) : undefined;
    const endY = isRay ? clamp(my + sinA * w.range, -40, WORLD.height + 40) : undefined;
    spawnWeaponMuzzle(w.id, mx, my, ang, endX, endY, loc.userId);
    sfx.shot(w.id, true);
    addTrauma(w.shake || 0.14);
    if (w.recoil >= 240) punchCamera(-cosA * 10, -sinA * 10);
    if (w.hitstopMs && isRay) triggerHitstop(28);
  }

  function stepLocalPrediction(dt, now) {
    const loc = state.local;
    if (!loc || !loc.alive || loc.eliminated || state.snapshot?.status !== "running") return;
    const map = getMap(state.snapshot?.mapId);
    const ct = state.contraptions || getCurrentContraptions(now);
    const introRemMs = getIntroRemainingMs(state.snapshot, now);
    const a = getAnim(loc.userId);

    // 1.8s 开场聚光灯定位期：允许空降落台、360°预瞄准与原地小幅蓄势晃动，禁止移动离台或提前开火！
    if (introRemMs > 0) {
      const ev = stepFighterPhysics(loc, { left: false, right: false, down: false, jump: false }, map, dt, state.brokenPlatSet, ct);
      if (ev.landed) {
        a.scaleX = 1.28;
        a.scaleY = 0.74;
        spawnVfx("move_land", loc.x + loc.w / 2, loc.y + loc.h, { scale: 0.85, layer: "back" });
      }
      const hypeDir = (state.input.right ? 1 : 0) - (state.input.left ? 1 : 0);
      if (hypeDir !== 0 && loc.grounded) {
        a.walkPhase += dt * 16;
        a.tilt = hypeDir * 0.18;
      }
      if (loc._localJumpEdge && loc.grounded) {
        a.scaleX = 1.26;
        a.scaleY = 0.76;
        spawnSparkBurst(loc.x + loc.w / 2, loc.y + loc.h, "#fde047", 5, 0);
      }
      loc._localJumpEdge = false;
      loc._localDownEdge = false;
      syncLocalAimAngle();
      return;
    }

    const frameInput = {
      left: state.input.left,
      right: state.input.right,
      down: state.input.down,
      jump: state.input.jump,
      jumpPressed: state.pendingJumpTap,
      downPressed: state.pendingDownTap
    };
    // 立即消费本地边缘触发，并传入当前已破碎平台集合 + 动态机关（支持丝滑乘坐移动云梯/缆车！）
    const ev = stepFighterPhysics(loc, { ...frameInput, jumpPressed: loc._localJumpEdge, downPressed: loc._localDownEdge }, map, dt, state.brokenPlatSet, ct);
    loc._localJumpEdge = false;
    loc._localDownEdge = false;
    syncLocalAimAngle();

    if (ev.jumped) {
      a.scaleX = 0.8;
      a.scaleY = 1.24;
      sfx.jump(false);
    } else if (ev.doubleJumped) {
      a.scaleX = 0.76;
      a.scaleY = 1.28;
      state.pendingDoubleJumped = true;
      spawnVfx("move_doublejump", loc.x + loc.w / 2, loc.y + loc.h, { scale: 0.95, layer: "back" });
      sfx.jump(true);
    }
    if (ev.slammed) {
      a.scaleX = 1.42;
      a.scaleY = 0.62;
      a.spinVel = Math.sign(loc.kvx || 1) * 12;
      state.pendingSlammed = ev.slammed;
      spawnVfx("wall_slam", ev.slammed.x, ev.slammed.y + 10, { scale: 0.9 });
      addTrauma(0.45);
      punchCamera(0, 12);
      sfx.slam();
    } else if (ev.landed) {
      a.scaleX = 1.26;
      a.scaleY = 0.76;
      if (ev.landImpactVy > 340) {
        spawnVfx("move_land", loc.x + loc.w / 2, loc.y + loc.h, { scale: 0.85, layer: "back" });
      }
    }
    if (ev.bounced) {
      a.scaleX = 0.74;
      a.scaleY = 1.32;
      state.pendingBounced = ev.bounced;
      state.padCompress.set(ev.bounced, 1);
      spawnVfx("move_doublejump", loc.x + loc.w / 2, loc.y + loc.h, { scale: 1.2, layer: "back" });
      sfx.bounce();
    }
    if (ev.teleported) {
      state.pendingTeleported = ev.teleported;
      spawnVfx("loot_flash", ev.teleported.fromX, ev.teleported.fromY, { scale: 1.05 });
      spawnVfx("respawn_beam", ev.teleported.toX, ev.teleported.toY + 26, { scale: 0.95, layer: "back" });
      spawnSparkBurst(ev.teleported.fromX, ev.teleported.fromY, "#e879f9", 12, 0);
      spawnSparkBurst(ev.teleported.toX, ev.teleported.toY, "#67e8f9", 14, 0);
      sfx.portal();
    }

    tryLocalInstantFire(now);
  }

  function publishInput() {
    if (!state.isOpen || !state.joined || !hasOpenSocket()) return;
    if (state.snapshot?.status !== "running") return;
    state.inputSeq += 1;
    const loc = state.local;
    const payload = {
      roomId: ARENA_ROOM_ID,
      controlToken: state.controlToken,
      seq: state.inputSeq,
      left: state.input.left,
      right: state.input.right,
      down: state.input.down,
      jump: state.input.jump,
      shoot: state.input.shoot,
      jumpTap: state.pendingJumpTap,
      downTap: state.pendingDownTap,
      facing: loc ? loc.facing : undefined,
      aimAngle: loc && Number.isFinite(loc.aimAngle) ? Math.round(loc.aimAngle * 1000) / 1000 : undefined
    };
    if (loc && loc.alive && !loc.eliminated) {
      payload.clientPos = {
        x: Math.round(loc.x * 10) / 10,
        y: Math.round(loc.y * 10) / 10,
        vx: Math.round(loc.vx),
        vy: Math.round(loc.vy),
        kvx: Math.round(loc.kvx),
        grounded: !!loc.grounded,
        airJumpsLeft: loc.airJumpsLeft || 0,
        forcePosSeq: loc.forcePosSeq || 0,
        knockAckSeq: loc.knockAckSeq || 0,
        doubleJumped: state.pendingDoubleJumped,
        bounced: state.pendingBounced,
        teleported: state.pendingTeleported,
        slammed: state.pendingSlammed
      };
    }
    if (state.localPlaytest) {
      state.pendingJumpTap = false;
      state.pendingDownTap = false;
      state.pendingDoubleJumped = false;
      state.pendingBounced = false;
      state.pendingTeleported = null;
      state.pendingSlammed = null;
      return;
    }
    if (sendMessage("arena_input", payload)) {
      state.inputSendCount += 1;
      state.pendingJumpTap = false;
      state.pendingDownTap = false;
      state.pendingDoubleJumped = false;
      state.pendingBounced = false;
      state.pendingTeleported = null;
      state.pendingSlammed = null;
    }
  }

  /* ========================================================================
   * 9. 主渲染循环（60/120Hz，零内存抖动，支持顿帧与震屏）
   * ======================================================================== */
  function stepVfxAndParticles(dt) {
    if (state.vfxInstances.length > 0) {
      let write = 0;
      for (let i = 0; i < state.vfxInstances.length; i++) {
        const it = state.vfxInstances[i];
        it.elapsed += dt;
        if (it.elapsed < it.duration) state.vfxInstances[write++] = it;
      }
      state.vfxInstances.length = write;
    }

    if (state.particles.length > 0) {
      let write = 0;
      for (let i = 0; i < state.particles.length; i++) {
        const pt = state.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) continue;
        if (pt.kind !== "rail") {
          pt.vy += (pt.gravity || 0) * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
        }
        state.particles[write++] = pt;
      }
      state.particles.length = write;
    }

    if (state.popTexts.length > 0) {
      let write = 0;
      for (let i = 0; i < state.popTexts.length; i++) {
        const t = state.popTexts[i];
        t.life -= dt;
        if (t.life <= 0) continue;
        t.y += t.vy * dt;
        state.popTexts[write++] = t;
      }
      state.popTexts.length = write;
    }
  }

  function drawVfxLayer(layer) {
    for (let i = 0; i < state.vfxInstances.length; i++) {
      const it = state.vfxInstances[i];
      if (it.layer !== layer) continue;
      const def = GM_VFX_DEFS[it.key];
      if (!def) continue;
      let drawX = it.x;
      let drawY = it.y;
      let drawFlipX = it.flipX;
      let drawFlipY = it.flipY;
      let drawRot = it.rotation;
      if (it.attachOwnerId) {
        const owner = getFighterLiveCoords(it.attachOwnerId);
        if (!owner || !owner.alive || owner.eliminated) continue;
        if (it.attachRadialDist) {
          const ang = Number.isFinite(owner.aimAngle) ? owner.aimAngle : (owner.facing >= 0 ? 0 : Math.PI);
          drawX = owner.x + owner.w / 2 + Math.cos(ang) * it.attachRadialDist;
          drawY = owner.y + 20 + Math.sin(ang) * it.attachRadialDist;
          drawRot = ang;
          drawFlipX = false;
          drawFlipY = Math.cos(ang) < 0;
        } else {
          const dir = owner.facing >= 0 ? 1 : -1;
          drawX = owner.x + owner.w / 2 + dir * it.attachOffsetX;
          drawY = owner.y + it.attachOffsetY;
          if (it.attachOffsetX !== 0) drawFlipX = dir < 0;
        }
      }
      const fi = Math.min(def.frames - 1, Math.floor(it.elapsed * def.fps));
      drawSheetFrame(it.key, fi, drawX, drawY, { ...it, rotation: drawRot, flipX: drawFlipX, flipY: drawFlipY });
    }
  }

  function drawParticles() {
    if (state.particles.length === 0) return;
    ctx.save();
    for (let i = 0; i < state.particles.length; i++) {
      const pt = state.particles[i];
      const ratio = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = ratio;
      if (pt.kind === "rail") {
        ctx.strokeStyle = pt.color;
        ctx.globalAlpha = ratio * 0.35;
        ctx.lineWidth = Math.max(6, Math.round(18 * ratio));
        ctx.beginPath();
        ctx.moveTo(pt.x1, pt.y1);
        ctx.lineTo(pt.x2, pt.y2);
        ctx.stroke();
        ctx.globalAlpha = ratio;
        ctx.lineWidth = Math.max(3, Math.round(10 * ratio));
        ctx.stroke();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(2, Math.round(4.5 * ratio));
        ctx.stroke();
      } else if (pt.kind === "casing") {
        ctx.fillStyle = "#b45309";
        ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 1), 4, 2);
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 1);
      } else {
        const sz = pt.size || 2;
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), sz, sz);
      }
    }
    ctx.restore();
  }

  function drawPopTexts() {
    if (state.popTexts.length === 0) return;
    ctx.save();
    ctx.textAlign = "center";
    for (let i = 0; i < state.popTexts.length; i++) {
      const t = state.popTexts[i];
      ctx.globalAlpha = clamp(t.life / t.maxLife * 1.3, 0, 1);
      ctx.font = t.big
        ? '900 22px "Bahnschrift", "Microsoft YaHei", sans-serif'
        : '800 13px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = "#0f172a";
      ctx.fillText(t.text, Math.round(t.x + 2), Math.round(t.y + 2));
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
    }
    ctx.restore();
  }

  function drawCanvasNotice(title, subtitle) {
    ctx.save();
    ctx.fillStyle = "rgba(9, 13, 31, 0.56)";
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    const w = 440;
    const x = (WORLD.width - w) / 2;
    const y = WORLD.height * 0.4;
    ctx.fillStyle = "rgba(15, 23, 42, 0.92)";
    ctx.fillRect(x, y, w, 108);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, 108);
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8fafc";
    ctx.font = '900 26px "Microsoft YaHei", sans-serif';
    ctx.fillText(title, WORLD.width / 2, y + 48);
    if (subtitle) {
      ctx.fillStyle = "#cbd5e1";
      ctx.font = '600 14px "Microsoft YaHei", sans-serif';
      ctx.fillText(subtitle, WORLD.width / 2, y + 80);
    }
    ctx.restore();
  }

  function captureCanvasSnapshot() {
    try {
      if (!state.transitionHoldCanvas) {
        const c = document.createElement("canvas");
        c.width = WORLD.width;
        c.height = WORLD.height;
        state.transitionHoldCanvas = c;
      }
      const hctx = state.transitionHoldCanvas.getContext("2d");
      if (hctx) hctx.drawImage(canvas, 0, 0);
      return state.transitionHoldCanvas;
    } catch (_) {
      return null;
    }
  }

  function startPixelTransition(mode, opts = {}) {
    const key = opts.key === "trans_shatter" ? "trans_shatter" : "trans_slash";
    const def = GM_VFX_DEFS[key];
    const swapFrame = key === "trans_shatter" ? 13 : 11;
    state.transition = {
      mode, // "closing" | "hold" | "opening" | "full"
      key,
      frame: mode === "opening" ? swapFrame : 0,
      swapFrame,
      totalFrames: def ? def.frames : 25,
      fps: def ? def.fps : 20,
      nextRound: opts.nextRound || 1,
      totalRounds: opts.totalRounds || PHYSICS.totalRounds || 5,
      nextBadge: opts.nextBadge || "",
      nextDesc: opts.nextDesc || "",
      holdOldCanvas: opts.holdOldCanvas || null,
      swapped: mode === "opening"
    };
    sfx.transition(key === "trans_shatter" ? (mode === "opening" ? "shatter_open" : "shatter_close") : (mode === "opening" ? "slash_open" : "slash_close"));
  }

  /* ========================================================================
   * 9B. 动态 MVP 黄金皇冠 · 任天堂大乱斗底部百分比卡槽 · 回合胜者放大头像聚光灯！
   * ======================================================================== */
  function drawMvpCrown(g, cx, cy, now, scale = 1) {
    g.save();
    g.translate(Math.round(cx), Math.round(cy));
    if (scale !== 1) g.scale(scale, scale);

    // 柔和金色光环，一眼锁定全场 MVP！
    const glow = 0.24 + Math.sin(now / 190) * 0.10;
    g.fillStyle = `rgba(250, 204, 21, ${glow.toFixed(3)})`;
    g.beginPath();
    g.arc(0, 0, 15, 0, Math.PI * 2);
    g.fill();

    // 像素三尖皇冠本体
    g.fillStyle = "#facc15";
    g.beginPath();
    g.moveTo(-11, 7);
    g.lineTo(-12, -5);
    g.lineTo(-5, 0);
    g.lineTo(0, -9);
    g.lineTo(5, 0);
    g.lineTo(12, -5);
    g.lineTo(11, 7);
    g.closePath();
    g.fill();

    // 高光边与深色描边
    g.fillStyle = "#fef08a";
    g.fillRect(-9, 3, 18, 2);
    g.strokeStyle = "#78350f";
    g.lineWidth = 2;
    g.stroke();

    // 三颗彩色皇冠宝石（中红宝石 + 侧蓝宝石）
    g.fillStyle = "#ef4444";
    g.fillRect(-2, 0, 4, 4);
    g.fillStyle = "#38bdf8";
    g.fillRect(-8, 1, 3, 3);
    g.fillRect(5, 1, 3, 3);

    // 皇冠顶闪耀星点
    if (!state.reducedMotion) {
      const tw = Math.sin(now / 140) > 0 ? 1 : 0;
      g.fillStyle = "#ffffff";
      g.fillRect(-14, -7 + tw, 2, 2);
      g.fillRect(12, -8 - tw, 2, 2);
      if (Math.floor(now / 260) % 2 === 0) {
        g.fillRect(-1, -12, 2, 2);
      }
    }
    g.restore();
  }

  /**
   * 绘制放大版方块英雄胜利头像（复用实机帽子与武器造型，表情切换为超开心/眨眼胜利笑脸！）
   */
  function drawChampionBlockyHero(hatId, paletteIdx, weaponId, now, scale = 4.2, showWeapon = true) {
    const pal = BODY_PALETTES[(Number(paletteIdx) || 0) % BODY_PALETTES.length] || BODY_PALETTES[0];
    const bounce = Math.abs(Math.sin(now / 240)) * 2.4;
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(0, 18 - bounce);

    // 1. 躯干
    ctx.fillStyle = pal.body;
    ctx.fillRect(-11, -21, 22, 16);
    ctx.fillStyle = pal.shade;
    ctx.fillRect(-11, -10, 22, 5);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-11, -12, 22, 2);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-2, -12, 4, 2);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -21, 22, 16);

    // 2. 大号方块头
    ctx.fillStyle = pal.head;
    ctx.fillRect(-11, -35, 22, 17);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -35, 22, 17);

    // 3. 胜利开心大笑表情（弯眼笑 + 粉红腮红 + 灿烂大嘴！）
    ctx.fillStyle = "#fda4af";
    ctx.fillRect(-8, -24, 3, 2);
    ctx.fillRect(5, -24, 3, 2);

    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    // 左弯笑眼 ^
    ctx.moveTo(-7, -27); ctx.lineTo(-4, -30); ctx.lineTo(-1, -27);
    // 右弯笑眼 ^
    ctx.moveTo(2, -27); ctx.lineTo(5, -30); ctx.lineTo(8, -27);
    ctx.stroke();

    // 灿烂开心咧嘴
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-3, -24, 7, 4);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-2, -24, 5, 2);

    // 4. 穿戴该玩家一模一样的个性帽子！
    drawBlockyHat(hatId || "cowboy", 1, pal, now, 180);

    // 5. 高举获胜武器！
    if (showWeapon) {
      drawBlockyWeapon(weaponId || "pistol", -0.35 + Math.sin(now / 260) * 0.08, 0);
    }
    ctx.restore();
  }

  /**
   * 每局获胜者超醒目「放大头像聚光灯特效」（弹跳 Zoom-In + 旋转黄金射线 + 4.3× 放大动态像素头像 + 彩带飘落！）
   */
  function drawRoundWinnerSpotlight(snap, now) {
    if (!snap || snap.status !== "round_end" || !state.joined) return;
    const w = snap.winner;
    const elapsed = Math.max(0, (now - (state.roundWinShowAt || now)) / 1000);
    // easeOutBack 弹跳放大入场 (0.42s)
    const p = clamp(elapsed / 0.42, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const zoom = state.reducedMotion ? 1 : (1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2));
    const idlePulse = 1 + Math.sin(now / 220) * 0.022;

    const cx = WORLD.width / 2;
    const cy = WORLD.height * 0.43;

    // 1. 轻暗背景幕布 + 战场上胜者坐标聚光束
    ctx.save();
    ctx.fillStyle = `rgba(6, 10, 24, ${(0.44 * clamp(elapsed / 0.25, 0, 1)).toFixed(3)})`;
    ctx.fillRect(0, 0, WORLD.width, WORLD.height);

    if (w && Number.isFinite(w.x) && Number.isFinite(w.y)) {
      const beamGrad = ctx.createLinearGradient(w.x, 0, w.x, WORLD.height);
      beamGrad.addColorStop(0, "rgba(250, 204, 21, 0.34)");
      beamGrad.addColorStop(0.65, "rgba(250, 204, 21, 0.14)");
      beamGrad.addColorStop(1, "rgba(250, 204, 21, 0)");
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(w.x - 42, 0);
      ctx.lineTo(w.x + 42, 0);
      ctx.lineTo(w.x + 115, WORLD.height);
      ctx.lineTo(w.x - 115, WORLD.height);
      ctx.closePath();
      ctx.fill();
    }

    // 2. 飘舞像素胜利彩纸
    if (!state.reducedMotion && state.roundWinConfetti.length > 0) {
      for (const cf of state.roundWinConfetti) {
        const py = (cf.y + elapsed * cf.vy) % (WORLD.height + 60) - 30;
        const px = cf.x + Math.sin(elapsed * cf.wobble + cf.phase) * 32;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(elapsed * cf.rot + cf.phase);
        ctx.fillStyle = cf.color;
        ctx.fillRect(-cf.sz / 2, -cf.sz / 2, cf.sz, cf.sz * 0.65);
        ctx.restore();
      }
    }

    ctx.translate(cx, cy);
    ctx.scale(zoom * idlePulse, zoom * idlePulse);

    if (!w) {
      // 平局兜底牌
      ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 4;
      ctx.fillRect(-290, -64, 580, 128);
      ctx.strokeRect(-290, -64, 580, 128);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fde047";
      ctx.font = '900 38px "Microsoft YaHei", sans-serif';
      ctx.fillText(`第 ${snap.round}/${snap.totalRounds || 5} 回合平局！`, 0, 2);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = '700 20px "Microsoft YaHei", sans-serif';
      ctx.fillText(`下一张地图：${snap.nextMapBadge || snap.nextMapName || "新战场"}`, 0, 42);
      ctx.restore();
      return;
    }

    const pal = BODY_PALETTES[(Number(w.paletteIdx) || 0) % BODY_PALETTES.length] || BODY_PALETTES[0];
    const radius = 148;

    // 3. 背后旋转黄金胜利光束射线（12道漫画星芒！）
    ctx.save();
    ctx.rotate(now / 1500);
    const rays = 12;
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + (Math.PI / rays) * 0.72;
      ctx.fillStyle = i % 2 === 0 ? "rgba(250, 204, 21, 0.24)" : "rgba(254, 240, 138, 0.14)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius + 165, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 4. 外环辉光 + 冠军头像圆形勋章框
    ctx.fillStyle = "rgba(250, 204, 21, 0.28)";
    ctx.beginPath();
    ctx.arc(0, 0, radius + 22, 0, Math.PI * 2);
    ctx.fill();

    // 勋章内部背景（以胜者专属主题色渲染径向炫光）
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.clip();
    const bgGrad = ctx.createRadialGradient(0, -24, 18, 0, 0, radius);
    bgGrad.addColorStop(0, "#fef9c3");
    bgGrad.addColorStop(0.38, pal.body);
    bgGrad.addColorStop(1, "#0f172a");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);

    // 内部斜纹动感底纹
    ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
    for (let sx = -radius * 2; sx < radius * 2; sx += 32) {
      ctx.beginPath();
      ctx.moveTo(sx, -radius);
      ctx.lineTo(sx + 14, -radius);
      ctx.lineTo(sx - 46, radius);
      ctx.lineTo(sx - 60, radius);
      ctx.closePath();
      ctx.fill();
    }

    // 5. 超大 4.4× 放大动态方块获胜者头像！
    ctx.save();
    ctx.translate(0, 24);
    drawChampionBlockyHero(w.hat, w.paletteIdx, w.weaponId, now, 4.4, true);
    ctx.restore();
    ctx.restore();

    // 三重黄金冠军边框
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 2, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#fef9c3";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius - 5, 0, Math.PI * 2);
    ctx.stroke();

    // 勋章正上方大号黄金皇冠 + 四角闪星
    drawMvpCrown(ctx, 0, -radius - 16 + Math.sin(now / 150) * 4, now, 2.25);

    // 6. 下方超醒目漫画斜切冠军铭牌横幅
    const ribbonY = radius + 22;
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-360, ribbonY - 32);
    ctx.lineTo(382, ribbonY - 32);
    ctx.lineTo(358, ribbonY + 86);
    ctx.lineTo(-382, ribbonY + 86);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 顶部红色/金色「本局胜者」角标
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(-130, ribbonY - 48, 260, 28);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3;
    ctx.strokeRect(-130, ribbonY - 48, 260, 28);
    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = '900 16px "Bahnschrift", "Microsoft YaHei", sans-serif';
    ctx.fillText(`🏆 第 ${snap.round} / ${snap.totalRounds || 5} 回合胜者 🏆`, 0, ribbonY - 28);

    // 超大粗体胜者名字！
    ctx.font = '900 44px "Microsoft YaHei", sans-serif';
    ctx.strokeStyle = "#020617";
    ctx.lineWidth = 7;
    const winTitle = `${w.username} 获胜！`;
    ctx.strokeText(winTitle, 0, ribbonY + 28);
    ctx.fillStyle = "#fef08a";
    ctx.fillText(winTitle, 0, ribbonY + 28);

    // 战绩与下一图预告
    ctx.fillStyle = "#e2e8f0";
    ctx.font = '700 18px "Microsoft YaHei", sans-serif';
    ctx.fillText(
      `+3 积分 · 本局 ${w.roundKo || 0} 击飞 · 累计 ${w.matchPoints || 0} 分  |  下一图：${snap.nextMapBadge || snap.nextMapName || "新战场"}`,
      0,
      ribbonY + 64
    );

    ctx.restore();
  }

  /**
   * 任天堂明星大乱斗风格：画布底部居中的实时百分比状态槽（位于所有平台下方的深渊区，零遮挡！）
   */
  function drawSmashPctDock(snap, now) {
    if (!snap || snap.status !== "running" || !state.joined) return;
    const list = (snap.players || []).filter((p) => !p.waitingNextRound);
    if (list.length === 0) return;

    const count = Math.min(list.length, 8);
    const cardW = count <= 4 ? 178 : (count <= 6 ? 152 : 132);
    const cardH = 62;
    const gap = 12;
    const totalW = count * cardW + (count - 1) * gap;
    const startX = Math.round((WORLD.width - totalW) / 2);
    const y = WORLD.height - cardH - 12;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const srvP = list[i];
      const p = (srvP.userId === state.selfUserId && state.local) ? state.local : srvP;
      const x = startX + i * (cardW + gap);
      const pal = BODY_PALETTES[(Number(p.paletteIdx) || 0) % BODY_PALETTES.length] || BODY_PALETTES[0];
      const isSelf = p.userId === state.selfUserId;
      const isMvp = Boolean(p.isMvp || (snap.currentMvpId && snap.currentMvpId === p.userId));
      const pct = Math.max(0, Math.round(Number(p.damagePct) || 0));
      const anim = getAnim(p.userId);
      const popAge = now - (anim.pctPopAt || 0);
      const shaking = popAge >= 0 && popAge < 180;
      const jx = shaking ? Math.round((Math.random() - 0.5) * 6) : 0;
      const jy = shaking ? Math.round((Math.random() - 0.5) * 4) : 0;

      ctx.save();
      ctx.translate(x + jx, y + jy);
      if (p.eliminated) ctx.globalAlpha = 0.44;

      // 卡片底板
      ctx.fillStyle = isSelf ? "rgba(15, 23, 42, 0.88)" : "rgba(15, 23, 42, 0.76)";
      ctx.fillRect(0, 0, cardW, cardH);
      // 左侧主题色竖条
      ctx.fillStyle = pal.body;
      ctx.fillRect(0, 0, 6, cardH);
      // 边框（自己金边 / MVP 亮金边）
      ctx.strokeStyle = isMvp ? "#facc15" : (isSelf ? "#38bdf8" : "rgba(148, 163, 184, 0.35)");
      ctx.lineWidth = isMvp || isSelf ? 2.5 : 1.5;
      ctx.strokeRect(0, 0, cardW, cardH);

      // 左侧迷你方块头像
      ctx.save();
      ctx.translate(28, 42);
      ctx.scale(0.82, 0.82);
      ctx.fillStyle = pal.body;
      ctx.fillRect(-10, -14, 20, 14);
      ctx.fillStyle = pal.head;
      ctx.fillRect(-10, -30, 20, 16);
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 2;
      ctx.strokeRect(-10, -30, 20, 16);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-4, -25, 3, 4);
      ctx.fillRect(3, -25, 3, 4);
      drawBlockyHat(p.hat, 1, pal, now, 0);
      ctx.restore();

      // MVP 皇冠徽标
      if (isMvp) {
        drawMvpCrown(ctx, 28, 10, now, 0.72);
      }

      // 名字
      ctx.textAlign = "left";
      ctx.font = '800 12px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = isSelf ? "#fde047" : "#e2e8f0";
      ctx.fillText(String(p.username || "枪手").slice(0, cardW < 145 ? 5 : 7), 50, 20);

      // 大号任天堂大乱斗百分比！
      ctx.textAlign = "right";
      if (p.eliminated) {
        ctx.font = '900 20px "Bahnschrift", sans-serif';
        ctx.fillStyle = "#94a3b8";
        ctx.fillText("K.O.", cardW - 10, 50);
      } else {
        const popScale = popAge >= 0 && popAge < 240 ? (1 + (1 - popAge / 240) * 0.28) : 1;
        const pctCol = pct >= 175 && Math.floor(now / 110) % 2 === 0 ? "#ffffff" : getSmashPctColor(pct);
        ctx.save();
        ctx.translate(cardW - 10, 50);
        if (popScale > 1.01) ctx.scale(popScale, popScale);
        ctx.font = 'italic 900 28px "Bahnschrift", "Microsoft YaHei", sans-serif';
        ctx.strokeStyle = "#020617";
        ctx.lineWidth = 5;
        ctx.strokeText(`${pct}%`, 0, 0);
        ctx.fillStyle = pctCol;
        ctx.fillText(`${pct}%`, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawPixelTransition(rawDt) {
    const tr = state.transition;
    if (!tr) return;
    const def = GM_VFX_DEFS[tr.key];
    const sheet = state.vfxSheets.get(tr.key);
    const speed = tr.fps || 20;

    if (tr.mode === "closing") {
      tr.frame = Math.min(tr.swapFrame, tr.frame + rawDt * speed);
      if (tr.frame >= tr.swapFrame) tr.mode = "hold";
    } else if (tr.mode === "opening") {
      tr.frame += rawDt * speed;
      if (tr.frame >= tr.totalFrames) {
        state.transition = null;
        return;
      }
    } else if (tr.mode === "full") {
      const prevF = tr.frame;
      tr.frame += rawDt * speed;
      if (prevF < tr.swapFrame && tr.frame >= tr.swapFrame) {
        tr.swapped = true;
        state.mapIntroAt = performance.now();
        sfx.transition(tr.key === "trans_shatter" ? "shatter_open" : "slash_open");
      }
      if (tr.frame >= tr.totalFrames) {
        state.transition = null;
        return;
      }
    }

    // 在 full 模式切换帧前，先覆盖绘制上一张地图的定格快照，做到真正的无缝切屏！
    if (tr.mode === "full" && !tr.swapped && tr.holdOldCanvas) {
      ctx.drawImage(tr.holdOldCanvas, 0, 0, WORLD.width, WORLD.height);
    }

    const fi = clamp(Math.floor(tr.frame), 0, (def?.frames || 1) - 1);
    const src = sheet?.bitmap || sheet?.img;
    if (def && sheet?.loaded && src) {
      const [fw, fh] = def.frameSize;
      const sx = (fi % def.columns) * fw;
      const sy = Math.floor(fi / def.columns) * fh;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, sx, sy, fw, fh, 0, 0, WORLD.width, WORLD.height);
      ctx.restore();
    } else {
      // 精灵表降级极简幕布
      const alpha = tr.mode === "hold" ? 1 : clamp(1 - Math.abs(tr.frame - tr.swapFrame) / Math.max(1, tr.swapFrame), 0, 1);
      ctx.fillStyle = `rgba(9, 13, 24, ${alpha})`;
      ctx.fillRect(0, 0, WORLD.width, WORLD.height);
    }

    // 全屏遮盖中段印出火柴人大乱斗风「下回合地图名 + 大型机关」标题牌！
    const nearSwap = Math.abs(tr.frame - tr.swapFrame) <= 3.8 || tr.mode === "hold";
    if (nearSwap && tr.nextBadge) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.fillStyle = "#facc15";
      ctx.font = '900 22px "Bahnschrift", "Microsoft YaHei", sans-serif';
      ctx.fillText(`ROUND ${tr.nextRound} / ${tr.totalRounds}`, WORLD.width / 2, WORLD.height / 2 - 44);
      ctx.fillStyle = "#ffffff";
      ctx.font = '900 54px "Microsoft YaHei", sans-serif';
      ctx.fillText(tr.nextBadge, WORLD.width / 2, WORLD.height / 2 + 16);
      if (tr.nextDesc) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = '700 20px "Microsoft YaHei", sans-serif';
        ctx.fillText(tr.nextDesc, WORLD.width / 2, WORLD.height / 2 + 60);
      }
      ctx.restore();
    }
  }

  // 陷阱开局延迟 10s 静默倒计时与激活（已按需求移除所有陷阱文字横幅提示，保留机关自身视觉充能发光与破锁粒子！）

  function drawRoundIntroOverlay(snap, now) {
    if (!snap || snap.status !== "running" || !state.joined) return;
    const introRemMs = getIntroRemainingMs(snap, now);
    const introTotalMs = Math.max(1, Number(snap.introTotalMs || PHYSICS.roundIntroMs || 1800));
    const loc = state.local;
    const selfAlive = Boolean(loc && loc.alive && !loc.eliminated);

    // 若恰好跨过 1.8s 倒计时归零，客户端兜底触发 FIGHT! 演出（绝不漏播）
    if (introRemMs > 0) {
      state.introWasActive = true;
    } else if (state.introWasActive) {
      triggerRoundFightCue(now);
    }

    // 1. 开场 1.8 秒：专属聚光灯收缩聚焦 + 雷达波纹 + 「▼ 你在这里 ▼」大箭头 + READY/GET SET 街机横幅
    if (introRemMs > 0) {
      const progress = clamp(1 - introRemMs / introTotalMs, 0, 1);
      if (state.lastIntroStage < 1 && progress >= 0.08) {
        state.lastIntroStage = 1;
        sfx.introReady(1);
      } else if (state.lastIntroStage < 2 && progress >= 0.60) {
        state.lastIntroStage = 2;
        sfx.introReady(2);
      }

      if (selfAlive) {
        const sx = Math.round(loc.x + loc.w / 2);
        const sy = Math.round(loc.y + loc.h / 2);
        const focusT = clamp(progress / 0.45, 0, 1);
        const ease = 1 - Math.pow(1 - focusT, 3);
        const fadeOut = clamp((progress - 0.86) / 0.14, 0, 1);
        const dimAlpha = 0.56 * (1 - fadeOut);

        // (a) 柔光聚光灯暗角：0.2秒把眼球直接吸到自己角色身上！
        if (!state.reducedMotion && dimAlpha > 0.02) {
          const innerR = Math.max(58, 410 - 322 * ease + Math.sin(now / 85) * 4);
          const outerR = innerR + 195;
          ctx.save();
          const grad = ctx.createRadialGradient(sx, sy, innerR, sx, sy, outerR);
          grad.addColorStop(0, "rgba(5, 8, 22, 0)");
          grad.addColorStop(0.55, `rgba(5, 8, 22, ${(dimAlpha * 0.72).toFixed(3)})`);
          grad.addColorStop(1, `rgba(5, 8, 22, ${dimAlpha.toFixed(3)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, WORLD.width, WORLD.height);
          ctx.restore();
        }

        // (b) 屏幕中心 -> 自己角色的短暂视线引导线（前 0.9s，角落出生也能秒定位！）
        if (progress < 0.58) {
          const gAlpha = clamp((1 - progress / 0.58) * 0.65, 0, 0.65);
          const cx0 = WORLD.width / 2;
          const cy0 = WORLD.height * 0.46;
          if (Math.hypot(sx - cx0, sy - cy0) > 120) {
            ctx.save();
            ctx.strokeStyle = `rgba(250, 204, 21, ${gAlpha.toFixed(3)})`;
            ctx.lineWidth = 3;
            ctx.setLineDash([10, 10]);
            ctx.beginPath();
            ctx.moveTo(cx0, cy0);
            ctx.lineTo(sx, sy);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }

        // (c) 金色收缩定位旋转环 + 扩散雷达脉冲波纹
        ctx.save();
        const lockR = 48 + (1 - ease) * 96;
        ctx.translate(sx, sy);
        ctx.rotate(now / 360);
        ctx.strokeStyle = `rgba(250, 204, 21, ${(0.95 * (1 - fadeOut * 0.6)).toFixed(3)})`;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([18, 12]);
        ctx.beginPath();
        ctx.arc(0, 0, lockR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 扩散脉冲波纹
        for (let k = 0; k < 2; k++) {
          const wave = ((now / 720) + k * 0.5) % 1;
          const wr = 34 + wave * 110;
          ctx.save();
          ctx.strokeStyle = `rgba(253, 224, 71, ${((1 - wave) * 0.65 * (1 - fadeOut)).toFixed(3)})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(sx, sy, wr, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // (d) 头顶巨型跳动「▼ 你在这里 ▼」金色大箭头标牌
        const bob = Math.sin(now / 70) * 7;
        const tagX = clamp(sx, 96, WORLD.width - 96);
        const tagY = clamp(Math.round(loc.y - 68 + bob), 96, WORLD.height - 96);
        ctx.save();
        ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 3;
        ctx.fillRect(tagX - 66, tagY - 28, 132, 28);
        ctx.strokeRect(tagX - 66, tagY - 28, 132, 28);
        ctx.fillStyle = "#fde047";
        ctx.font = '900 15px "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("▼ 你在这里 ▼", tagX, tagY - 8);
        // 下指金色实心三角箭头
        ctx.beginPath();
        ctx.moveTo(sx - 11, tagY + 4);
        ctx.lineTo(sx + 11, tagY + 4);
        ctx.lineTo(sx, tagY + 18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // (e) 智能避让街机战备横幅：若玩家出生在顶部中央平台，自动切到中下部空域，绝不遮挡自己！
      const selfInTopCenter = selfAlive && (loc.y < 290) && Math.abs((loc.x + loc.w / 2) - WORLD.width / 2) < 340;
      const bannerY = selfInTopCenter ? 465 : 148;
      const isSet = progress >= 0.60;
      const map = getMap(snap.mapId);
      const pop = isSet
        ? (1 + Math.sin(now / 55) * 0.05)
        : (0.86 + clamp(progress / 0.16, 0, 1) * 0.14);
      ctx.save();
      ctx.translate(WORLD.width / 2, bannerY);
      ctx.scale(pop, pop);
      const bw = isSet ? 340 : 420;
      const bh = isSet ? 64 : 74;
      ctx.fillStyle = isSet ? "rgba(180, 83, 9, 0.94)" : "rgba(15, 23, 42, 0.92)";
      ctx.strokeStyle = isSet ? "#fef08a" : "#facc15";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-bw / 2 + 12, -bh / 2);
      ctx.lineTo(bw / 2, -bh / 2);
      ctx.lineTo(bw / 2 - 12, bh / 2);
      ctx.lineTo(-bw / 2, bh / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = isSet ? "#ffffff" : "#fde047";
      ctx.font = isSet
        ? '900 32px "Bahnschrift", "Microsoft YaHei", sans-serif'
        : '900 28px "Bahnschrift", "Microsoft YaHei", sans-serif';
      ctx.fillText(isSet ? "⚡ GET SET!" : `ROUND ${snap.round || 1}/${snap.totalRounds || 5} · READY!`, 0, isSet ? 6 : -3);
      ctx.fillStyle = isSet ? "#fef08a" : "#cbd5e1";
      ctx.font = '700 13px "Microsoft YaHei", sans-serif';
      ctx.fillText(isSet ? "瞄准目标 · 马上开火！" : `${map.badge} · 移动鼠标 360° 预瞄准`, 0, isSet ? 25 : 24);
      ctx.restore();
      return;
    }

    // 2. FIGHT!! 爆发冲锋横幅（780ms 快速弹出并淡出，同样自动避让顶部出生玩家！）
    if (now < state.fightBannerUntil) {
      const selfInTopCenter = selfAlive && (loc.y < 290) && Math.abs((loc.x + loc.w / 2) - WORLD.width / 2) < 340;
      const fightY = selfInTopCenter ? 465 : 158;
      const rem = (state.fightBannerUntil - now) / 780;
      const alpha = clamp(rem * 2.2, 0, 1);
      const scale = rem > 0.78 ? (1.42 - (1 - rem) * 1.6) : (1.0 + (1 - rem) * 0.14);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(WORLD.width / 2, fightY);
      ctx.scale(scale, scale);
      ctx.textAlign = "center";
      ctx.font = '900 56px "Bahnschrift", "Microsoft YaHei", sans-serif';
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 10;
      ctx.strokeText("💥 FIGHT!!", 0, 16);
      ctx.fillStyle = "#fde047";
      ctx.fillText("💥 FIGHT!!", 0, 16);
      ctx.restore();
    }

    // 3. FIGHT! 后额外 1.6 秒轻量化「▼ 我」跟头金色小箭头（平滑淡出，防止混战开头跟丢！）
    if (selfAlive && now < state.selfLocatorUntil) {
      const remMs = state.selfLocatorUntil - now;
      const alpha = clamp(remMs / 480, 0, 1);
      const sx = Math.round(loc.x + loc.w / 2);
      const bob = Math.sin(now / 80) * 4;
      const ay = Math.round(loc.y - 56 + bob);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.fillRect(sx - 24, ay - 18, 48, 18);
      ctx.strokeRect(sx - 24, ay - 18, 48, 18);
      ctx.fillStyle = "#fde047";
      ctx.font = '900 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("▼ 我", sx, ay - 5);
      ctx.restore();
    }
  }

  function drawTacticalCrosshair(snap, now, rawDt) {
    state.pointer.kick = Math.max(0, state.pointer.kick - rawDt * 7.5);
    const activeAim = Boolean(state.joined && snap?.status === "running" && state.pointer.active);
    const wantCursor = activeAim ? "none" : "";
    if (canvas.style.cursor !== wantCursor) canvas.style.cursor = wantCursor;
    if (!activeAim) return;

    const loc = state.local;
    const cx = Math.round(state.pointer.x);
    const cy = Math.round(state.pointer.y);
    const alive = Boolean(loc && loc.alive && !loc.eliminated);

    ctx.save();
    // 1. 从角色枪口到鼠标准星的轻量虚线弹道辅助线
    if (alive) {
      const sx = loc.x + loc.w / 2;
      const sy = loc.y + 20;
      const dx = cx - sx;
      const dy = cy - sy;
      const dist = Math.hypot(dx, dy);
      if (dist > 56) {
        const ux = dx / dist;
        const uy = dy / dist;
        ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 9]);
        ctx.beginPath();
        ctx.moveTo(sx + ux * 32, sy + uy * 32);
        ctx.lineTo(cx - ux * 24, cy - uy * 24);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // 2. 环形实时弹药弧 + 开火后坐力扩跳四角标尺 + 冷却中心点
    const w = getWeapon(loc?.weaponId || "pistol");
    const isInf = w.id === "pistol";
    const ammoRatio = isInf ? 1 : clamp((loc?.ammo || 0) / Math.max(1, w.maxAmmo || 1), 0, 1);
    const lowAmmo = !isInf && ammoRatio <= 0.25;
    const cooling = now < state.localFireCooldownUntil;
    const r = 17 + state.pointer.kick * 8;

    ctx.strokeStyle = "rgba(15, 23, 42, 0.72)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    const ringColor = lowAmmo
      ? (Math.floor(now / 110) % 2 === 0 ? "#ef4444" : "#fef08a")
      : (isInf ? "#fde047" : (w.color || "#38bdf8"));
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ammoRatio);
    ctx.stroke();

    // 四向像素战术刻度
    const gap = r + 3;
    const tick = 7;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - gap - tick, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + tick, cy);
    ctx.moveTo(cx, cy - gap - tick); ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + tick);
    ctx.stroke();

    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - gap - tick, cy); ctx.lineTo(cx - gap, cy);
    ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + tick, cy);
    ctx.moveTo(cx, cy - gap - tick); ctx.lineTo(cx, cy - gap);
    ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + tick);
    ctx.stroke();

    // 准星中心点（就绪亮白青 / 冷却中琥珀色）
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(cx - 3, cy - 3, 6, 6);
    ctx.fillStyle = cooling ? "#f59e0b" : "#67e8f9";
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.restore();
  }

  function renderFrame(now) {
    state.renderFrameId = null;
    if (!state.isOpen) return;
    state.renderFrameId = window.requestAnimationFrame(renderFrame);
    state.renderCount += 1;
    const t0 = performance.now();

    const rawDt = state.lastFrameAt ? clamp((now - state.lastFrameAt) / 1000, 0, 0.04) : 1 / 60;
    state.lastFrameAt = now;
    const frozen = now < state.hitstopUntil;
    const slowMoActive = !frozen && now < state.slowMoUntil;
    const dt = frozen ? 0 : (slowMoActive ? rawDt * 0.24 : rawDt);

    const snap = state.snapshot;
    const mapId = snap?.mapId || MAP_ORDER[0];
    if (snap?.customMap && snap.customMap.id) registerCustomMap(snap.customMap);
    const map = getMap(mapId, snap?.customMap || null);
    const bg = getMapBackground(mapId, map);

    // 0. 确定性同步计算本帧所有大型动态机关位置（60Hz 丝滑运行！）
    const contraptions = getCurrentContraptions(now);

    // 若本回合进入最后 900ms 倒计时，自动拉起火柴人大乱斗全屏像素转场幕布！
    if (snap && snap.status === "round_end" && state.joined && !state.transition) {
      const remMs = Math.max(0, (Number(snap.restartInMs) || 0) - (now - state.snapshotReceivedAt));
      if (remMs <= 920) {
        startPixelTransition("closing", {
          key: (Number(snap.round || 1) % 2 === 1) ? "trans_slash" : "trans_shatter",
          nextRound: Math.min(Number(snap.totalRounds || 5), Number(snap.round || 1) + 1),
          totalRounds: Number(snap.totalRounds || 5),
          nextBadge: snap.nextMapBadge || snap.nextMapName || "",
          nextDesc: snap.nextMapDesc || ""
        });
      }
    }

    // 1. 本地零延迟物理预测 & 特效步进
    if (dt > 0) {
      stepLocalPrediction(dt, now);
      stepVfxAndParticles(dt);
    }

    // 2. 相机创伤震屏 + 方向性受击冲撞偏移
    let shakeX = 0;
    let shakeY = 0;
    if (!state.reducedMotion) {
      if (state.trauma > 0) {
        state.trauma = Math.max(0, state.trauma - 2.4 * rawDt);
        state.shakeTime += rawDt * 62;
        const mag = state.trauma * state.trauma * 20;
        shakeX += Math.round(mag * Math.sin(state.shakeTime * 1.9));
        shakeY += Math.round(mag * Math.cos(state.shakeTime * 2.5));
      }
      if (Math.abs(state.cameraKickX) > 0.2 || Math.abs(state.cameraKickY) > 0.2) {
        shakeX += Math.round(state.cameraKickX);
        shakeY += Math.round(state.cameraKickY);
        const kickDecay = Math.exp(-16 * rawDt);
        state.cameraKickX *= kickDecay;
        state.cameraKickY *= kickDecay;
      }
    }

    // 新地图开场 420ms 平台弹性降落动画 (easeOutBack)
    let introDropY = 0;
    if (state.mapIntroAt > 0 && !state.reducedMotion) {
      const p = clamp((now - state.mapIntroAt) / 420, 0, 1);
      if (p >= 1) state.mapIntroAt = 0;
      else {
        const c1 = 1.70158;
        const c3 = c1 + 1;
        const ease = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
        introDropY = Math.round((1 - ease) * -110);
      }
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    if (bg) ctx.drawImage(bg, 0, 0);

    // 极地冰台轻量飘雪
    if (map.theme === "frost" && !state.reducedMotion) {
      ctx.fillStyle = "rgba(241, 245, 249, 0.65)";
      for (let i = 0; i < state.snowflakes.length; i++) {
        const fl = state.snowflakes[i];
        fl.x = (fl.x + fl.vx * dt + WORLD.width) % WORLD.width;
        fl.y = (fl.y + fl.vy * dt) % WORLD.height;
        ctx.fillRect(Math.round(fl.x), Math.round(fl.y), fl.sz, fl.sz);
      }
    }

    if (introDropY !== 0) {
      ctx.save();
      ctx.translate(0, introDropY);
    }
    drawDestructiblePlatforms(map, dt);
    drawBouncePads(map, dt);
    drawCustomMapExtras(ctx, map, now);
    drawContraptions(map, contraptions, now);
    if (introDropY !== 0) ctx.restore();

    if (!snap) {
      drawCanvasNotice("混乱大枪战", "正在连接悬空战场...");
      ctx.restore();
      recordRenderMs(t0);
      return;
    }

    // 狂暴加时边框脉冲
    if (snap.suddenDeath && snap.status === "running") {
      const pulse = 0.22 + Math.sin(now / 120) * 0.12;
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, WORLD.width - 10, WORLD.height - 10);
    }

    drawVfxLayer("back");

    // 3. 空投箱
    const snapAgeSec = clamp((now - state.snapshotReceivedAt) / 1000, 0, 0.12);
    for (const cr of snap.crates || []) {
      drawCrate({ ...cr, ageMs: (cr.ageMs || 0) + snapAgeSec * 1000 }, now);
    }

    // 4. 弹道与火箭/手雷（平滑外推 1 帧，消除 30Hz 步进感）
    for (const pr of snap.projectiles || []) {
      const ex = pr.x + (pr.vx || 0) * snapAgeSec;
      const prGrav = pr.kind === "grenade" ? PHYSICS.grenadeGravity : (pr.kind === "fireball" ? 760 : (pr.kind === "sawdisc" ? 160 : 0));
      const ey = pr.y + (pr.vy || 0) * snapAgeSec + (prGrav ? 0.5 * prGrav * snapAgeSec * snapAgeSec : 0);
      drawProjectile({ ...pr, x: ex, y: ey }, now);
    }
    for (const b of snap.bullets || []) {
      drawBullet({ ...b, x: b.x + (b.vx || 0) * snapAgeSec, y: b.y + (b.vy || 0) * snapAgeSec }, now);
    }

    // 5. 所有角色（自己用本地 0ms 副本，远端/AI 用平滑指数插值含 360° 瞄准角插值）
    const blend = 1 - Math.exp(-20 * rawDt);
    for (const srvP of snap.players || []) {
      if (srvP.userId === state.selfUserId && state.local) {
        drawFighter(state.local, now, dt);
      } else {
        const srvAng = Number.isFinite(srvP.aimAngle) ? srvP.aimAngle : (srvP.facing >= 0 ? 0 : Math.PI);
        let rm = state.remoteLerp.get(srvP.userId);
        if (!rm || Math.hypot(srvP.x - rm.x, srvP.y - rm.y) > 220) {
          rm = { x: srvP.x, y: srvP.y, vx: srvP.vx, vy: srvP.vy, kvx: srvP.kvx, aimAngle: srvAng };
          state.remoteLerp.set(srvP.userId, rm);
        } else {
          const targetX = srvP.x + ((srvP.vx || 0) + (srvP.kvx || 0)) * Math.min(0.035, snapAgeSec);
          const targetY = srvP.y + (srvP.vy || 0) * Math.min(0.035, snapAgeSec);
          rm.x += (targetX - rm.x) * blend;
          rm.y += (targetY - rm.y) * blend;
          rm.vx = srvP.vx;
          rm.vy = srvP.vy;
          rm.kvx = srvP.kvx;
          const angDiff = Math.atan2(Math.sin(srvAng - rm.aimAngle), Math.cos(srvAng - rm.aimAngle));
          rm.aimAngle += angDiff * blend;
        }
        drawFighter({ ...srvP, x: rm.x, y: rm.y, aimAngle: rm.aimAngle }, now, dt);
      }
    }

    drawVfxLayer("front");
    drawParticles();
    drawPopTexts();

    ctx.restore();

    // 任天堂大乱斗底部百分比状态槽 + 回合获胜者放大头像聚光灯！
    drawSmashPctDock(snap, now);
    drawRoundWinnerSpotlight(snap, now);

    // 6. 最后一击慢动作暗角 + 动漫黑白冲击帧 (ko_impact)
    if (slowMoActive && !state.reducedMotion) {
      ctx.save();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, WORLD.width - 14, WORLD.height - 14);
      ctx.restore();
    }
    if (state.impactFrame && !state.reducedMotion) {
      state.impactFrame.elapsed += rawDt;
      if (state.impactFrame.elapsed >= state.impactFrame.dur) {
        state.impactFrame = null;
      } else {
        const def = GM_VFX_DEFS.ko_impact;
        const sheet = state.vfxSheets.get("ko_impact");
        const src = sheet?.bitmap || sheet?.img;
        const fade = clamp(1 - (state.impactFrame.elapsed / state.impactFrame.dur) * 0.45, 0.25, 0.72);
        if (def && sheet?.loaded && src) {
          const fi = clamp(Math.floor(state.impactFrame.elapsed * def.fps), 0, def.frames - 1);
          const [fw, fh] = def.frameSize;
          const sx = (fi % def.columns) * fw;
          const sy = Math.floor(fi / def.columns) * fh;
          ctx.save();
          ctx.imageSmoothingEnabled = false;
          ctx.globalAlpha = fade;
          ctx.drawImage(src, sx, sy, fw, fh, 0, 0, WORLD.width, WORLD.height);
          ctx.restore();
        }
      }
    }

    drawRoundIntroOverlay(snap, now);
    drawTacticalCrosshair(snap, now, rawDt);
    drawPixelTransition(rawDt);
    recordRenderMs(t0);
  }

  function recordRenderMs(t0) {
    const ms = Math.max(0, performance.now() - t0);
    state.renderDurationSamples.push(ms);
    if (state.renderDurationSamples.length > 240) {
      state.renderDurationSamples.splice(0, state.renderDurationSamples.length - 240);
    }
  }

  /* ========================================================================
   * 10. HUD、排行榜、结算、切换地图/换装/AI 交互
   * ======================================================================== */
  function showLootToast(msg) {
    if (!ui.lootToast) return;
    if (state.lootToastTimer) clearTimeout(state.lootToastTimer);
    ui.lootToast.textContent = msg;
    ui.lootToast.classList.add("is-visible");
    state.lootToastTimer = window.setTimeout(() => {
      state.lootToastTimer = null;
      ui.lootToast.classList.remove("is-visible");
    }, 1800);
  }

  function showOtherLootEvent(ev) {
    if (!ui.lootFeed) return;
    const div = document.createElement("div");
    div.className = "arena-loot-feed-entry";
    const u = document.createElement("b");
    u.textContent = ev.username || "枪手";
    const w = document.createElement("b");
    w.textContent = ev.label || "空投";
    div.appendChild(u);
    div.appendChild(document.createTextNode(" 抢到 "));
    div.appendChild(w);
    ui.lootFeed.appendChild(div);
    while (ui.lootFeed.children.length > 2) ui.lootFeed.firstElementChild?.remove();
    window.setTimeout(() => div.remove(), 2000);
  }

  function formatClock(ms) {
    const s = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateEntryOverlay() {
    if (!ui.entryOverlay) return;
    const showEntry = state.isOpen && !state.joined;
    ui.entryOverlay.style.display = showEntry ? "flex" : "none";
    if (!showEntry) return;

    const ready = state.assetsReady;
    if (ui.loadingView) ui.loadingView.style.display = ready ? "none" : "flex";
    if (ui.startView) ui.startView.style.display = ready ? "flex" : "none";
    if (!ready) return;

    const snap = state.snapshot;
    const unavailable = isArenaUnavailable();
    const socketReady = hasOpenSocket();
    const humans = Number(snap?.humanCount ?? (snap?.players || []).filter((p) => !p.isBot).length);
    const isLive = snap && snap.status !== "waiting" && humans > 0;

    if (ui.lobbyStatus) {
      ui.lobbyStatus.classList.toggle("is-live", Boolean(isLive));
      if (unavailable) {
        setText(ui.lobbyStatus, "🔒 管理员老师已暂停混乱大枪战");
      } else if (!socketReady) {
        setText(ui.lobbyStatus, "⏳ 正在连接聊天室服务器...");
      } else if (isLive) {
        setText(ui.lobbyStatus, `🔥 战局运行中 · ${humans} 位同学正在第 ${snap.round || 1}/${snap.totalRounds || 5} 回合激战`);
      } else {
        setText(ui.lobbyStatus, "🟢 美术资源加载完成 · 当前战场空闲，点击开始即刻开战");
      }
    }

    const hatObj = HATS.find((h) => h.id === state.myHat) || HATS[0];
    if (ui.startHatBtn) {
      setText(ui.startHatBtn, `${hatObj.badge} ${hatObj.name} · 切换造型`);
    }
    if (ui.startPlayBtn) {
      ui.startPlayBtn.disabled = !ready || unavailable || !socketReady || state.joining;
      setText(ui.startPlayBtn, state.joining ? "正在进入..." : (isLive ? "⚔️ 加入当前战局" : "🚀 开始游戏"));
    }
  }

  function updateHud() {
    const snap = state.snapshot;
    const players = snap?.players || [];
    const self = state.local || players.find((p) => p.userId === state.selfUserId) || null;
    const unavailable = isArenaUnavailable();
    const socketReady = hasOpenSocket();
    stage.classList.toggle("is-joined", state.joined);

    const totalRounds = Math.max(1, Number(snap?.totalRounds || PHYSICS.totalRounds || 5));
    const curRound = Math.max(1, Number(snap?.round || 1));
    const activeContenders = players.filter((p) => !p.waitingNextRound);
    const aliveFighters = activeContenders.filter((p) => !p.eliminated);

    setText(ui.alivePill, `第${curRound}/${totalRounds}回合 · 存活 ${aliveFighters.length}/${activeContenders.length}`);
    setText(ui.scorePill, self ? `💥 ${Math.round(self.damagePct || 0)}% · 总分 ${self.matchPoints || 0}` : `💥 0% · 总分 0`);
    setText(ui.compactScore, self ? `💥${Math.round(self.damagePct || 0)}% · ${self.matchPoints || 0}分` : "5 回合制");

    if (snap?.status === "running") {
      setText(ui.timePill, snap.suddenDeath ? `🔥${formatClock(snap.timeLeftMs)}` : formatClock(snap.timeLeftMs));
      ui.timePill?.classList.toggle("is-urgent", !!snap.suddenDeath || Number(snap.timeLeftMs) <= 20000);
    } else if (snap?.status === "round_end") {
      setText(ui.timePill, `第${curRound}回合胜`);
      ui.timePill?.classList.remove("is-urgent");
    } else if (snap?.status === "match_end") {
      setText(ui.timePill, "🏆 MVP颁奖");
      ui.timePill?.classList.remove("is-urgent");
    } else {
      setText(ui.timePill, "01:15");
      ui.timePill?.classList.remove("is-urgent");
    }

    const map = getMap(snap?.mapId, snap?.customMap || null);
    setText(ui.roundLabel, state.localPlaytest ? `🛠️ 试玩 · ${map.badge}` : `第 ${curRound}/${totalRounds} 回合 · ${map.badge}`);
    setText(ui.rankGoal, state.localPlaytest ? "自制地图单人试玩" : "一条命一张图 · 5图决MVP");
    if (ui.mapBtn) setText(ui.mapBtn, `🗺️ ${map.name}`);
    if (ui.botsBtn) setText(ui.botsBtn, snap?.botsEnabled === false ? "🤖 补满4人:关" : "🤖 补满4人:开");
    const hatObj = HATS.find((h) => h.id === state.myHat) || HATS[0];
    if (ui.hatBtn) setText(ui.hatBtn, `${hatObj.badge} 换装`);

    // 武器与增益 HUD（手雷已转为可拾取武器，底栏清晰展示 360° 瞄准与实时状态）
    const w = getWeapon(self?.weaponId || "pistol");
    const ammoText = w.id === "pistol" ? "无限弹药" : `${Math.max(0, self?.ammo || 0)} / ${w.maxAmmo}`;
    const ratio = w.id === "pistol" ? 100 : Math.round(clamp((self?.ammo || 0) / Math.max(1, w.maxAmmo), 0, 1) * 100);
    const buffKey = `${self?.starActive ? 1 : 0}${self?.powerActive ? 1 : 0}${self?.shieldCharges || 0}${self?.freezeActive ? 1 : 0}`;
    const wSig = `${w.id}|${ammoText}|${ratio}|${buffKey}`;
    if (wSig !== state.lastWeaponSig) {
      state.lastWeaponSig = wSig;
      setText(ui.weaponName, w.label);
      setText(ui.weaponAmmo, ammoText);
      if (ui.weaponTimerFill) ui.weaponTimerFill.style.width = `${ratio}%`;
      if (ui.weaponHud) ui.weaponHud.dataset.weapon = w.id;
      if (ui.grenadePips) {
        const buffs = [];
        if (self?.starActive) buffs.push("⭐无敌");
        if (self?.powerActive) buffs.push("🔥击飞+");
        if (self?.shieldCharges > 0) buffs.push(`🛡️×${self.shieldCharges}`);
        if (self?.freezeActive) buffs.push("❄️冰冻");
        setText(ui.grenadePips, buffs.length > 0 ? `${buffs.join(" ")} · 🎯360°` : "🎯 鼠标360°瞄准 · 左键开火");
      }
    }

    // 状态提示条
    let role = "准备开火";
    if (unavailable) role = "老师已锁定";
    else if (!socketReady) role = "重连中";
    else if (!state.joined) role = "旁观";
    else if (snap?.status === "match_end") role = snap.mvp ? `👑 全场 MVP：${snap.mvp.username}` : "5 回合总决赛结束";
    else if (snap?.status === "round_end") role = snap.winner ? `🏆 第${curRound}回合胜者：${snap.winner.username}` : "本回合结束";
    else if (self?.waitingNextRound) role = "👀 观战中 · 下回合自动上场";
    else if (self?.eliminated) role = `👀 已淘汰 · 观战剩余 ${aliveFighters.length} 人决胜`;
    else if (self && !self.alive) role = `${(Math.max(0, self.respawnInMs || 0) / 1000).toFixed(1)}s 空降复活`;
    else if (snap?.status === "running" && Number(snap.introRemainingMs) > 0) role = "✨ 锁定你的位置 · 移动鼠标 360° 预瞄准！";
    else if (snap?.suddenDeath) role = "🔥 狂暴加时 · 1.6×击飞!";
    else role = "WASD移跳 · S穿台 · 鼠标360°瞄准左键开火";

    if (role !== state.lastPromptKey) {
      state.lastPromptKey = role;
      setText(ui.promptRole, role);
    }

    // 无遮挡观战悬浮条（本回合淘汰或中途入场时显示，清晰看同学操作！）
    if (ui.spectatorBanner) {
      const spectatingRound = Boolean(state.joined && snap?.status === "running" && self && self.eliminated);
      ui.spectatorBanner.style.display = spectatingRound ? "inline-flex" : "none";
      if (spectatingRound) {
        const msg = self.waitingNextRound
          ? `👀 第 ${curRound}/${totalRounds} 回合激战中 · 你将在下一回合自动上场！`
          : `👀 本回合已淘汰 · 正在观战剩余 ${aliveFighters.length} 位同学决出第 ${curRound}/${totalRounds} 回合胜者`;
        setText(ui.spectatorText, msg);
      }
    }

    // 加入/退出按钮（未参战时需等资源加载完成；参战中点击可退出回开始界面）
    let jLabel = "开始游戏";
    let jDis = false;
    if (state.joined) { jLabel = "退出本局"; jDis = false; }
    else if (state.joining) { jLabel = "进入中..."; jDis = true; }
    else if (!state.assetsReady) { jLabel = "加载资源中"; jDis = true; }
    else if (unavailable) { jLabel = "暂停加入"; jDis = true; }
    else if (!socketReady) { jLabel = "连接中"; jDis = true; }
    const jKey = `${jLabel}|${jDis}|${state.joined ? 1 : 0}`;
    if (jKey !== state.lastJoinKey) {
      state.lastJoinKey = jKey;
      setText(ui.joinBtn, jLabel);
      if (ui.joinBtn) ui.joinBtn.disabled = jDis;
    }
    updateEntryOverlay();

    // 复活遮罩（仅在本回合还有剩余命数时短暂显示，淘汰出局后绝不遮挡观战画面！）
    if (ui.respawnOverlay) {
      const showRespawn = state.joined && snap?.status === "running" && self && !self.alive && !self.eliminated;
      ui.respawnOverlay.style.display = showRespawn ? "flex" : "none";
      if (showRespawn) {
        setText(ui.respawnTitle, `剩余 ${self.lives} 命 · 准备空降`);
        setText(ui.respawnCountdown, `${Math.max(0, (self.respawnInMs || 0) / 1000).toFixed(1)} 秒后传送归队`);
      }
    }

    // 排行榜（同时显示当前 MVP 皇冠、百分比伤害与 5 回合累计积分）
    if (ui.leaderboard && snap) {
      const rows = snap.leaderboard || [];
      const curMvpId = snap.currentMvpId || "";
      const sig = `${curMvpId}#` + rows.map((r) => `${r.userId}:${r.lives}:${Math.round(r.damagePct || 0)}:${r.matchPoints || 0}:${r.roundWins || 0}:${r.eliminated ? 1 : 0}:${r.waitingNextRound ? 1 : 0}`).join("|");
      if (sig !== state.lastLeaderboardSig) {
        state.lastLeaderboardSig = sig;
        ui.leaderboard.textContent = "";
        if (rows.length === 0) {
          const e = document.createElement("div");
          e.className = "arena-scoreboard-empty";
          e.textContent = "点击「加入混战」开打";
          ui.leaderboard.appendChild(e);
        } else {
          rows.slice(0, 8).forEach((r, idx) => {
            const row = document.createElement("div");
            row.className = "arena-rank-row";
            if (r.userId === state.selfUserId) row.classList.add("is-self");
            if (r.eliminated) row.style.opacity = "0.52";
            const isMvpRow = Boolean(r.isMvp || (curMvpId && r.userId === curMvpId));
            const num = document.createElement("span");
            num.className = "arena-rank-number";
            num.textContent = isMvpRow ? "👑" : String(idx + 1).padStart(2, "0");
            const name = document.createElement("span");
            name.className = "arena-rank-name";
            const hatB = HATS.find((h) => h.id === r.hat)?.badge || "";
            name.textContent = `${hatB}${r.username}`;
            const score = document.createElement("span");
            score.className = "arena-rank-score";
            const isFin = snap.status === "match_end" || snap.status === "round_end";
            const stateTag = isFin
              ? `${r.roundWins || 0}胜`
              : (r.waitingNextRound ? "待命" : (r.eliminated ? "观战" : `${Math.round(r.damagePct || 0)}%`));
            score.textContent = `${stateTag} · ${r.matchPoints || 0}分`;
            row.appendChild(num);
            row.appendChild(name);
            row.appendChild(score);
            ui.leaderboard.appendChild(row);
          });
        }
      }
    }

    // 击飞播报
    if (ui.killFeed && snap) {
      const items = (snap.killFeed || []).slice(0, 3);
      const sig = items.map((k) => `${k.at}:${k.killerName}:${k.victimName}:${k.livesLeft}`).join("|");
      if (sig !== state.lastKillFeedSig) {
        state.lastKillFeedSig = sig;
        ui.killFeed.textContent = "";
        items.forEach((k) => {
          const div = document.createElement("div");
          div.className = "arena-kill-entry";
          if (k.killerName) {
            const kb = document.createElement("b");
            kb.textContent = k.killerName;
            div.appendChild(kb);
            div.appendChild(document.createTextNode(" 轰飞了 "));
          }
          const vb = document.createElement("b");
          vb.textContent = k.victimName;
          div.appendChild(vb);
          div.appendChild(document.createTextNode(k.eliminated ? "（本回合淘汰 · 进入观战）" : `（剩 ${k.livesLeft} 命）`));
          ui.killFeed.appendChild(div);
        });
      }
    }

    // 第 5 回合总决赛 MVP 颁奖遮罩（普通 1~4 回合改用画布丝滑像素刀光/碎玻璃转场，不再弹窗打断！）
    if (ui.roundOverlay && snap) {
      const isMatchEnd = snap.status === "match_end";
      const showEnd = state.joined && isMatchEnd;
      ui.roundOverlay.style.display = showEnd ? "flex" : "none";
      ui.roundOverlay.classList.toggle("is-mvp-finale", isMatchEnd);
      if (showEnd) {
        const lb = (snap.leaderboard || []).slice(0, 8);
        const rSig = `${snap.status}:${snap.round}:${snap.winner?.userId || ""}:${snap.mvp?.userId || ""}:${lb.map((r) => `${r.userId}:${r.matchPoints}:${r.roundWins}:${r.totalKo}`).join("|")}`;
        if (rSig !== state.lastRoundSig) {
          state.lastRoundSig = rSig;
          if (isMatchEnd) {
            setText(ui.roundKicker, `🏆 第 ${snap.matchNumber || 1} 届 · 5 回合总决赛落幕`);
            setText(ui.roundTitle, snap.mvp ? `👑 全场 MVP：${snap.mvp.username}` : "5 回合总决赛结束");
            if (ui.mvpHero) {
              if (snap.mvp) {
                const hatB = HATS.find((h) => h.id === snap.mvp.hat)?.badge || "👑";
                ui.mvpHero.style.display = "flex";
                ui.mvpHero.textContent = "";
                const badge = document.createElement("span");
                badge.className = "arena-mvp-crown";
                badge.textContent = hatB;
                const info = document.createElement("div");
                info.className = "arena-mvp-meta";
                const nm = document.createElement("b");
                nm.textContent = snap.mvp.username;
                const st = document.createElement("span");
                st.textContent = `总积分 ${snap.mvp.matchPoints} · ${snap.mvp.roundWins} 回合胜 · ${snap.mvp.totalKo} 击飞`;
                info.appendChild(nm);
                info.appendChild(st);
                ui.mvpHero.appendChild(badge);
                ui.mvpHero.appendChild(info);
              } else {
                ui.mvpHero.style.display = "none";
              }
            }
            if (ui.mvpAwards) {
              const awards = Array.isArray(snap.matchAwards) ? snap.matchAwards : [];
              ui.mvpAwards.style.display = awards.length > 0 ? "flex" : "none";
              ui.mvpAwards.textContent = "";
              awards.forEach((aw) => {
                const pill = document.createElement("div");
                pill.className = "arena-mvp-award-pill";
                const b = document.createElement("strong");
                b.textContent = aw.badge;
                const s = document.createElement("span");
                s.textContent = `${aw.username} (${aw.detail})`;
                pill.appendChild(b);
                pill.appendChild(s);
                ui.mvpAwards.appendChild(pill);
              });
            }
          } else {
            setText(ui.roundKicker, `第 ${curRound} / ${totalRounds} 回合决出胜者 · ${map.name}`);
            setText(ui.roundTitle, snap.winner ? `🏆 ${snap.winner.username} 赢得本回合！（+3 分）` : "本回合平局结束");
            if (ui.mvpHero) ui.mvpHero.style.display = "none";
            if (ui.mvpAwards) ui.mvpAwards.style.display = "none";
          }

          ui.roundScoreboard.textContent = "";
          lb.forEach((r, i) => {
            const row = document.createElement("div");
            row.className = "arena-round-row";
            const highlightId = isMatchEnd ? snap.mvp?.userId : snap.winner?.userId;
            if (highlightId === r.userId) row.classList.add("is-winner");
            const n = document.createElement("span");
            n.className = "arena-rank-number";
            n.textContent = isMatchEnd && i === 0 ? "👑" : String(i + 1).padStart(2, "0");
            const nm = document.createElement("strong");
            const hatB = HATS.find((h) => h.id === r.hat)?.badge || "";
            nm.textContent = `${hatB} ${r.username}`;
            const sc = document.createElement("span");
            sc.className = "arena-rank-score";
            sc.textContent = `${r.matchPoints || 0}分 · ${r.roundWins || 0}胜 · ${r.totalKo || 0}KO`;
            row.appendChild(n);
            row.appendChild(nm);
            row.appendChild(sc);
            ui.roundScoreboard.appendChild(row);
          });
        }
        const sec = Math.max(0, Math.ceil((Number(snap.restartInMs) || 0) / 1000));
        setText(
          ui.restartTip,
          isMatchEnd
            ? `${sec} 秒后开启新一轮 5 回合总决战`
            : `${sec} 秒后开始第 ${Math.min(totalRounds, curRound + 1)}/${totalRounds} 回合（地图：${snap.nextMapName || "下一浮岛"}）`
        );
      } else {
        state.lastRoundSig = "";
      }
    }
  }

  /* ========================================================================
   * 11. 生命周期、键盘/鼠标/触屏事件绑定与 WebSocket 通信
   * ======================================================================== */
  function setEntryActive(active) {
    [ui.railBtn, ui.headerBtn, ui.toolbarBtn].forEach((b) => {
      if (!b) return;
      b.classList.toggle("game-stage-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (ui.channelCard) ui.channelCard.classList.toggle("active", active);
  }

  function resetHeldInput(sendNow = false) {
    state.input.left = false;
    state.input.right = false;
    state.input.down = false;
    state.input.jump = false;
    state.input.shoot = false;
    state.shootSources.clear();
    Object.values(state.touchPointers).forEach((s) => s.clear());
    document.querySelectorAll(".arena-touch-btn.is-pressed").forEach((b) => b.classList.remove("is-pressed"));
    if (sendNow) publishInput();
  }

  function clearJoinWatchdog() {
    if (state.joinWatchdog !== null) {
      clearTimeout(state.joinWatchdog);
      state.joinWatchdog = null;
    }
  }

  function joinArena() {
    if (!state.assetsReady) {
      if (typeof showToast === "function") showToast("美术资源还在加载中，请稍候片刻！", "info", 1800);
      return;
    }
    if (!hasOpenSocket()) {
      if (typeof showToast === "function") showToast("聊天室连接中，请稍候。", "info", 2200);
      return;
    }
    if (isArenaUnavailable()) {
      if (typeof showToast === "function") showToast("混乱大枪战已由管理员老师暂停。", "info", 2600);
      return;
    }
    if (state.joined || state.joining) return;
    state.joining = true;
    state.wantsJoin = true;
    updateHud();
    sendMessage("arena_join", {
      roomId: ARENA_ROOM_ID,
      controlToken: state.controlToken,
      hat: state.myHat,
      paletteIdx: state.myPaletteIdx,
      ...(state.pendingJoinMapId ? { mapId: state.pendingJoinMapId } : {})
    });
    state.pendingJoinMapId = "";
    clearJoinWatchdog();
    state.joinWatchdog = window.setTimeout(() => {
      state.joinWatchdog = null;
      if (!state.joined && state.isOpen) {
        state.joining = false;
        updateHud();
      }
    }, 2600);
  }

  function leaveArenaToLobby() {
    if (state.localPlaytest) {
      stopArenaLocalPlaytest(true);
      return;
    }
    if (!state.joined && !state.joining) return;
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    state.local = null;
    state.pointer.active = false;
    canvas.style.cursor = "";
    clearJoinWatchdog();
    resetHeldInput(false);
    resetVisualEffects();
    if (ui.respawnOverlay) ui.respawnOverlay.style.display = "none";
    if (ui.roundOverlay) ui.roundOverlay.style.display = "none";
    if (ui.spectatorBanner) ui.spectatorBanner.style.display = "none";
    if (hasOpenSocket()) {
      sendMessage("arena_leave", { roomId: ARENA_ROOM_ID, controlToken: state.controlToken });
    }
    updateHud();
  }

  function openArenaStage() {
    if (!stage) return;
    const activeEl = document.activeElement;
    if (activeEl && activeEl !== document.body && !stage.contains(activeEl)) {
      state.returnFocusElement = activeEl;
    }
    if (typeof closeGameStage === "function") closeGameStage();
    if (typeof closeSnakeStage === "function") closeSnakeStage();
    if (typeof window.closeFps3dStage === "function") window.closeFps3dStage();
    if (typeof window.closeMagePkStage === "function") window.closeMagePkStage();

    if (!state.isOpen) {
      state.snapshot = null;
      state.local = null;
      resetVisualEffects();
    }
    stage.style.display = "flex";
    state.isOpen = true;
    setEntryActive(true);
    preloadVfxSheets();
    if (!state.renderFrameId) state.renderFrameId = window.requestAnimationFrame(renderFrame);
    if (!state.inputTimer) state.inputTimer = window.setInterval(publishInput, INPUT_SEND_MS);
    updateHud();

    // 仅同步房间状态展示在开始界面，等美术资源加载完毕并由玩家点击「开始游戏」才启动/加入！
    sendMessage("arena_sync", { roomId: ARENA_ROOM_ID });
  }

  function closeArenaStage() {
    if (!stage) return;
    if (state.localPlaytest) stopArenaLocalPlaytest(false);
    const wasOpen = state.isOpen;
    if (typeof window.exitGameFullscreen === "function") window.exitGameFullscreen(stage);
    state.isOpen = false;
    state.joined = false;
    state.wantsJoin = false;
    state.joining = false;
    state.local = null;
    state.pointer.active = false;
    canvas.style.cursor = "";
    clearJoinWatchdog();
    resetHeldInput(false);
    resetVisualEffects();
    if (state.inputTimer) { clearInterval(state.inputTimer); state.inputTimer = null; }
    if (state.renderFrameId) { cancelAnimationFrame(state.renderFrameId); state.renderFrameId = null; }
    stage.style.display = "none";
    setEntryActive(false);
    if (ui.respawnOverlay) ui.respawnOverlay.style.display = "none";
    if (ui.roundOverlay) ui.roundOverlay.style.display = "none";
    if (ui.spectatorBanner) ui.spectatorBanner.style.display = "none";
    if (ui.entryOverlay) ui.entryOverlay.style.display = "none";
    if (wasOpen && hasOpenSocket()) {
      sendMessage("arena_leave", { roomId: ARENA_ROOM_ID, controlToken: state.controlToken });
      sendMessage("arena_unwatch", { roomId: ARENA_ROOM_ID });
    }
    updateHud();
    if (state.returnFocusElement?.isConnected) {
      try { state.returnFocusElement.focus({ preventScroll: true }); } catch (_) {}
      state.returnFocusElement = null;
    }
    if (wasOpen && typeof window.AppRouter?.onStageClosed === "function") {
      window.AppRouter.onStageClosed("arena");
    }
  }

  function toggleArenaStage() {
    if (state.isOpen) closeArenaStage();
    else openArenaStage();
  }

  function setShootSource(src, held) {
    if (held) state.shootSources.add(src);
    else state.shootSources.delete(src);
    const next = state.shootSources.size > 0;
    if (state.input.shoot !== next) {
      state.input.shoot = next;
      if (next) tryLocalInstantFire(performance.now());
      publishInput();
    }
  }

  function handleKeyDown(e) {
    if (!state.isOpen || !state.joined) return;
    if (isTypingTarget(e.target)) return;
    const code = e.code;
    const key = String(e.key || "").toLowerCase();
    if (code === "Escape" && state.localPlaytest) {
      e.preventDefault();
      stopArenaLocalPlaytest(true);
      return;
    }
    let handled = true;

    if (code === "KeyA" || code === "ArrowLeft" || key === "a") {
      state.input.left = true;
    } else if (code === "KeyD" || code === "ArrowRight" || key === "d") {
      state.input.right = true;
    } else if (code === "KeyS" || code === "ArrowDown" || key === "s") {
      if (!state.input.down) {
        state.pendingDownTap = true;
        if (state.local) state.local._localDownEdge = true;
      }
      state.input.down = true;
    } else if (code === "KeyW" || code === "ArrowUp" || code === "Space" || key === "w") {
      if (!state.input.jump) {
        state.pendingJumpTap = true;
        if (state.local) state.local._localJumpEdge = true;
      }
      state.input.jump = true;
    } else if (code === "KeyJ" || code === "KeyZ" || key === "j") {
      setShootSource("kb", true);
    } else {
      handled = false;
    }
    if (handled) {
      e.preventDefault();
      if (!e.repeat) publishInput();
    }
  }

  function handleKeyUp(e) {
    if (!state.isOpen) return;
    const code = e.code;
    const key = String(e.key || "").toLowerCase();
    let handled = true;
    if (code === "KeyA" || code === "ArrowLeft" || key === "a") state.input.left = false;
    else if (code === "KeyD" || code === "ArrowRight" || key === "d") state.input.right = false;
    else if (code === "KeyS" || code === "ArrowDown" || key === "s") state.input.down = false;
    else if (code === "KeyW" || code === "ArrowUp" || code === "Space" || key === "w") state.input.jump = false;
    else if (code === "KeyJ" || code === "KeyZ" || key === "j") setShootSource("kb", false);
    else handled = false;
    if (handled) {
      e.preventDefault();
      publishInput();
    }
  }

  function bindTouch(btn, kind) {
    if (!btn) return;
    const set = state.touchPointers[kind];
    if (!set) return;
    const release = (ev) => {
      if (ev && set.has(ev.pointerId)) set.delete(ev.pointerId);
      else if (!ev) set.clear();
      const held = set.size > 0;
      btn.classList.toggle("is-pressed", held);
      if (kind === "fire") setShootSource("touch", held);
      else {
        state.input[kind] = held;
        publishInput();
      }
    };
    btn.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      set.add(ev.pointerId);
      btn.classList.add("is-pressed");
      if (kind === "fire") setShootSource("touch", true);
      else {
        if (kind === "jump" && !state.input.jump) {
          state.pendingJumpTap = true;
          if (state.local) state.local._localJumpEdge = true;
        }
        if (kind === "down" && !state.input.down) {
          state.pendingDownTap = true;
          if (state.local) state.local._localDownEdge = true;
        }
        state.input[kind] = true;
        publishInput();
      }
      try { btn.setPointerCapture(ev.pointerId); } catch (_) {}
    });
    btn.addEventListener("pointerup", release);
    btn.addEventListener("pointercancel", release);
    btn.addEventListener("lostpointercapture", release);
  }

  function applySnapshot(payload) {
    if (!payload || payload.roomId !== ARENA_ROOM_ID || !state.isOpen) return;
    if (state.snapshot && Number(payload.seq) <= Number(state.snapshot.seq || 0) && Number(payload.round) === Number(state.snapshot.round)) {
      return;
    }
    if (payload.customMap && payload.customMap.id) {
      registerCustomMap(payload.customMap);
    }
    const prevSnap = state.snapshot;
    const roundChanged = prevSnap && (
      Number(prevSnap.round) !== Number(payload.round) ||
      Number(prevSnap.matchNumber || 0) !== Number(payload.matchNumber || 0)
    );
    const mapChanged = prevSnap && prevSnap.mapId && payload.mapId && prevSnap.mapId !== payload.mapId;
    const enteringRunning = prevSnap && prevSnap.status !== "running" && payload.status === "running";
    let capturedBeforeSwap = null;
    if (state.joined && (mapChanged || (roundChanged && payload.status === "running")) && !state.transition) {
      capturedBeforeSwap = captureCanvasSnapshot();
    }

    if (payload.leaderboard === undefined && prevSnap?.leaderboard) {
      payload.leaderboard = prevSnap.leaderboard;
    }
    if (payload.killFeed === undefined && prevSnap?.killFeed) {
      payload.killFeed = prevSnap.killFeed;
    }
    state.snapshot = payload;
    state.snapshotReceivedAt = performance.now();
    state.snapshotCount += 1;

    // 同步可破坏平台实时状态（碎裂集合 + 裂纹血量）
    state.brokenPlatSet = new Set(Array.isArray(payload.brokenPlats) ? payload.brokenPlats : []);
    state.damagedPlatMap.clear();
    if (Array.isArray(payload.damagedPlats)) {
      for (const pair of payload.damagedPlats) {
        if (Array.isArray(pair) && pair.length >= 2) {
          state.damagedPlatMap.set(pair[0], Number(pair[1]));
        }
      }
    }

    if (roundChanged) {
      resetVisualEffects();
      state.local = null;
    }

    // 回合结束时触发「放大获胜者头像聚光灯」入场计时与庆祝彩纸！
    if (payload.status === "round_end" && prevSnap?.status !== "round_end") {
      state.roundWinShowAt = performance.now();
      const colors = ["#facc15", "#38bdf8", "#fb7185", "#4ade80", "#c084fc", "#fb923c"];
      state.roundWinConfetti = Array.from({ length: 42 }, (_, i) => ({
        x: (i * 193 + 60) % WORLD.width,
        y: -((i * 79) % 420),
        vy: 145 + (i % 5) * 38,
        wobble: 2.2 + (i % 4) * 0.7,
        rot: (i % 2 === 0 ? 1 : -1) * (3 + (i % 4)),
        phase: i * 0.7,
        sz: 8 + (i % 3) * 4,
        color: colors[i % colors.length]
      }));
    } else if (payload.status !== "round_end") {
      state.roundWinConfetti = [];
    }

    // 动态 MVP 皇冠易主时在新 MVP 头顶爆出一簇金色闪星！
    const nextMvpId = String(payload.currentMvpId || "");
    if (nextMvpId && nextMvpId !== state.lastMvpId) {
      state.lastMvpId = nextMvpId;
      const mvpTarget = (payload.players || []).find((p) => p.userId === nextMvpId);
      if (mvpTarget && mvpTarget.alive && !mvpTarget.eliminated) {
        spawnSparkBurst(mvpTarget.x + (mvpTarget.w || 32) / 2, mvpTarget.y - 30, "#facc15", 14, 0);
      }
    } else if (!nextMvpId) {
      state.lastMvpId = "";
    }

    // 丝滑衔接火柴人大乱斗像素转场动画 + 首局开场幕布拉开！
    if (state.joined && payload.status === "running") {
      const curMap = getMap(payload.mapId);
      const fromLobby = !prevSnap || prevSnap.status === "waiting" || state.pendingOpeningCurtain;
      if (state.transition && (state.transition.mode === "closing" || state.transition.mode === "hold")) {
        state.transition.mode = "opening";
        state.transition.frame = state.transition.swapFrame;
        state.transition.swapped = true;
        state.transition.nextRound = payload.round || 1;
        state.transition.nextBadge = curMap.badge;
        state.transition.nextDesc = curMap.desc;
        state.mapIntroAt = performance.now();
        state.pendingOpeningCurtain = false;
        sfx.transition(state.transition.key === "trans_shatter" ? "shatter_open" : "slash_open");
      } else if (fromLobby && !state.transition) {
        state.pendingOpeningCurtain = false;
        state.mapIntroAt = performance.now();
        startPixelTransition("opening", {
          key: "trans_slash",
          nextRound: payload.round || 1,
          totalRounds: payload.totalRounds || PHYSICS.totalRounds || 5,
          nextBadge: curMap.badge,
          nextDesc: curMap.desc
        });
      } else if (mapChanged || (roundChanged && enteringRunning)) {
        state.pendingOpeningCurtain = false;
        startPixelTransition("full", {
          key: (Number(payload.round || 1) % 2 === 0) ? "trans_shatter" : "trans_slash",
          nextRound: payload.round || 1,
          totalRounds: payload.totalRounds || PHYSICS.totalRounds || 5,
          nextBadge: curMap.badge,
          nextDesc: curMap.desc,
          holdOldCanvas: capturedBeforeSwap
        });
      }
    } else if (payload.status === "waiting" || payload.status === "match_end") {
      state.transition = null;
      state.pendingOpeningCurtain = false;
    }

    const selfSrv = (payload.players || []).find((p) => p.userId === state.selfUserId) || null;
    syncLocalFromServer(selfSrv);
    processServerEvents(payload.events);
    updateHud();
  }

  function handleArenaMessage(data) {
    if (!data || typeof data.type !== "string") return;
    if (data.type === "arena_joined_ack") {
      if (!state.isOpen) {
        sendMessage("arena_leave", { roomId: ARENA_ROOM_ID, controlToken: data.payload?.controlToken || state.controlToken });
        return;
      }
      rememberToken(data.payload?.controlToken);
      state.joined = true;
      state.wantsJoin = true;
      state.joining = false;
      state.pendingOpeningCurtain = true;
      state.selfUserId = String(data.payload?.selfUserId || (typeof myIdentity !== "undefined" ? myIdentity.userId : "") || "");
      clearJoinWatchdog();
      updateHud();
      try { canvas.focus({ preventScroll: true }); } catch (_) { canvas.focus(); }
      return;
    }
    if (data.type === "arena_join_rejected") {
      if (!state.isOpen) return;
      state.joined = false;
      state.wantsJoin = false;
      state.joining = false;
      clearJoinWatchdog();
      updateHud();
      if (typeof showToast === "function") showToast(String(data.payload?.message || "无法加入混乱大枪战"), "info", 2800);
      return;
    }
    if (data.type === "arena_tick") {
      if (state.localPlaytest) return;
      applySnapshot(data.payload);
    }
  }

  function handleArenaAuthAck() {
    if (!state.isOpen) return;
    sendMessage("arena_sync", { roomId: ARENA_ROOM_ID });
    if (state.wantsJoin && state.assetsReady && !isArenaUnavailable()) joinArena();
  }

  function handleArenaDisconnect() {
    if (!state.isOpen) return;
    state.joined = false;
    state.joining = false;
    clearJoinWatchdog();
    resetHeldInput(false);
    updateHud();
  }

  // 事件绑定
  if (ui.railBtn) ui.railBtn.addEventListener("click", toggleArenaStage);
  if (ui.headerBtn) ui.headerBtn.addEventListener("click", toggleArenaStage);
  if (ui.toolbarBtn) ui.toolbarBtn.addEventListener("click", toggleArenaStage);
  if (ui.closeBtn) ui.closeBtn.addEventListener("click", closeArenaStage);
  if (ui.joinBtn) {
    ui.joinBtn.addEventListener("click", () => {
      if (state.joined) leaveArenaToLobby();
      else joinArena();
    });
  }
  if (ui.startPlayBtn) {
    ui.startPlayBtn.addEventListener("click", () => {
      joinArena();
    });
  }
  function cycleMyLook() {
    const curH = Math.max(0, HATS.findIndex((h) => h.id === state.myHat));
    state.myHat = HATS[(curH + 1) % HATS.length].id;
    state.myPaletteIdx = (state.myPaletteIdx + 1) % BODY_PALETTES.length;
    saveLook(state.myHat, state.myPaletteIdx);
    if (state.local) {
      state.local.hat = state.myHat;
      state.local.paletteIdx = state.myPaletteIdx;
    }
    if (state.joined) {
      sendMessage("arena_customize", { roomId: ARENA_ROOM_ID, hat: state.myHat, paletteIdx: state.myPaletteIdx });
    }
    updateHud();
  }
  if (ui.startHatBtn) ui.startHatBtn.addEventListener("click", cycleMyLook);

    if (ui.mapBtn) {
      ui.mapBtn.addEventListener("click", () => {
        if (typeof window.openGmMapGallery === "function") {
          window.openGmMapGallery();
          return;
        }
        const curIdx = Math.max(0, MAP_ORDER.indexOf(state.snapshot?.mapId || MAP_ORDER[0]));
        const nextId = MAP_ORDER[(curIdx + 1) % MAP_ORDER.length];
        sendMessage("arena_select_map", { roomId: ARENA_ROOM_ID, mapId: nextId });
        canvas.focus();
      });
    }
    if (ui.studioBtn) {
      ui.studioBtn.addEventListener("click", () => {
        if (typeof window.openGmMapStudio === "function") window.openGmMapStudio();
      });
    }
    if (ui.startStudioBtn) {
      ui.startStudioBtn.addEventListener("click", () => {
        if (typeof window.openGmMapStudio === "function") window.openGmMapStudio();
      });
    }
    if (ui.startGalleryBtn) {
      ui.startGalleryBtn.addEventListener("click", () => {
        if (typeof window.openGmMapGallery === "function") window.openGmMapGallery();
      });
    }
    if (ui.playtestBackBtn) {
      ui.playtestBackBtn.addEventListener("click", () => {
        stopArenaLocalPlaytest(true);
      });
    }
  if (ui.hatBtn) {
    ui.hatBtn.addEventListener("click", () => {
      cycleMyLook();
      canvas.focus();
    });
  }
  if (ui.botsBtn) {
    ui.botsBtn.addEventListener("click", () => {
      sendMessage("arena_toggle_bots", { roomId: ARENA_ROOM_ID });
      canvas.focus();
    });
  }
  if (ui.muteBtn) {
    ui.muteBtn.addEventListener("click", () => {
      const m = sfx.toggleMute();
      setText(ui.muteBtn, m ? "🔇" : "🔊");
      canvas.focus();
    });
  }

  if (ui.channelCard) {
    const openFromCard = () => {
      if (typeof switchSession === "function") switchSession("group", ARENA_ROOM_ID, "混乱大枪战", "爆", "");
      openArenaStage();
      if (typeof closeSidebar === "function") closeSidebar();
    };
    ui.channelCard.addEventListener("click", openFromCard);
    ui.channelCard.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openFromCard(); }
    });
  }

  // 鼠标 360° 实时瞄准 + 左键任意方向开火（隐藏系统光标改用像素战术准星）
  canvas.addEventListener("pointermove", (ev) => {
    if (!state.isOpen) return;
    updatePointerFromEvent(ev);
  });
  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
    if (canvas.style.cursor) canvas.style.cursor = "";
  });
  canvas.addEventListener("pointerdown", (ev) => {
    ev.preventDefault();
    try { canvas.focus({ preventScroll: true }); } catch (_) {}
    updatePointerFromEvent(ev);
    if (!state.joined || state.snapshot?.status !== "running") return;
    if (ev.button === 0 && ev.pointerType !== "touch") {
      setShootSource("mouse", true);
    }
  });
  canvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
  window.addEventListener("pointerup", () => { if (state.shootSources.has("mouse")) setShootSource("mouse", false); });
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", () => resetHeldInput(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) resetHeldInput(true); });

  bindTouch(ui.touchLeft, "left");
  bindTouch(ui.touchRight, "right");
  bindTouch(ui.touchDown, "down");
  bindTouch(ui.touchJump, "jump");
  bindTouch(ui.touchFire, "fire");

  setEntryActive(false);
  updateHud();

  /* ========================================================================
   * 12. 零服务器负担 · 自制地图单人本地试玩沙盒 + 班级自制图联机切换 + 共享渲染导出
   * ======================================================================== */
  function stopArenaLocalPlaytest(reopenStudio = false) {
    const pt = state.localPlaytest;
    if (!pt) return;
    if (pt.timer) clearInterval(pt.timer);
    const onExit = pt.onExit;
    state.localPlaytest = null;
    state.joined = false;
    state.local = null;
    state.snapshot = null;
    state.pointer.active = false;
    canvas.style.cursor = "";
    resetHeldInput(false);
    resetVisualEffects();
    if (ui.playtestBar) ui.playtestBar.style.display = "none";
    if (hasOpenSocket()) sendMessage("arena_sync", { roomId: ARENA_ROOM_ID });
    updateHud();
    if (reopenStudio && typeof onExit === "function") onExit();
  }

  function startArenaLocalPlaytest(rawMap, onExit = null) {
    const check = Shared.sanitizeCustomMap(rawMap, { forceId: rawMap?.id || "custom_playtest" });
    if (!check.ok || !check.map) {
      if (typeof showToast === "function") showToast(check.errors[0] || "地图校验未通过", "error", 2400);
      return false;
    }
    const map = check.map;
    registerCustomMap(map);
    state.bgCache.clear();
    preloadAllMapProps();
    if (map.bgFile) loadBgImage(map.bgFile);

    if (state.joined && !state.localPlaytest) leaveArenaToLobby();
    if (state.localPlaytest) stopArenaLocalPlaytest(false);
    if (!state.isOpen) openArenaStage();

    const selfId = (typeof myIdentity !== "undefined" && myIdentity?.userId) ? myIdentity.userId : "local_me";
    const selfName = (typeof myIdentity !== "undefined" && myIdentity?.username) ? myIdentity.username : "设计师";

    const dropWeapons = Object.values(WEAPONS).filter((w) => w.weight > 0);
    const pt = {
      map,
      onExit,
      selfId,
      seq: 1,
      eventId: 1,
      startedAt: performance.now(),
      introEndsAt: performance.now() + 1400,
      introDone: false,
      openingCratesSpawned: false,
      trapsActivated: false,
      platHp: new Map(),
      brokenPlatIds: new Set(),
      bullets: [],
      projectiles: [],
      crates: [],
      nextCrateAt: performance.now() + 1400 + (PHYSICS.crateDelayMs || 5000),
      players: [],
      events: [],
      timer: null
    };

    const botDefs = [
      { userId: "pt_bot_1", username: "试玩牛仔AI", hat: "cowboy", paletteIdx: 1 },
      { userId: "pt_bot_2", username: "试玩忍者AI", hat: "ninja",  paletteIdx: 2 },
      { userId: "pt_bot_3", username: "试玩维京AI", hat: "viking", paletteIdx: 4 }
    ];

    function initPlaytestRound() {
      const now = performance.now();
      pt.startedAt = now;
      pt.introEndsAt = now + 1400;
      pt.introDone = false;
      pt.openingCratesSpawned = false;
      pt.trapsActivated = false;
      pt.platHp.clear();
      pt.brokenPlatIds.clear();
      for (const pl of map.platforms) {
        if (pl.destructible && pl.id) pt.platHp.set(pl.id, pl.maxHp || 60);
      }
      pt.bullets = [];
      pt.projectiles = [];
      pt.crates = [];
      pt.events = [];
      pt.nextCrateAt = pt.introEndsAt + (PHYSICS.crateDelayMs || 5000);

      const roster = [
        { userId: selfId, username: selfName, hat: state.myHat, paletteIdx: state.myPaletteIdx, isBot: false },
        ...botDefs.map((b) => ({ ...b, isBot: true }))
      ];
      pt.players = roster.map((r, i) => {
        const sp = map.spawns[i % map.spawns.length] || { x: 400 + i * 240, y: 260 };
        const pal = BODY_PALETTES[r.paletteIdx % BODY_PALETTES.length];
        return {
          ...r,
          color: pal.body,
          x: sp.x, y: sp.y, w: PHYSICS.playerW, h: PHYSICS.playerH,
          vx: 0, vy: 0, kvx: 0, facing: sp.x < WORLD.width / 2 ? 1 : -1,
          aimAngle: sp.x < WORLD.width / 2 ? 0 : Math.PI,
          grounded: false, onIce: false, coyoteMs: 0, jumpBufferMs: 0, dropThroughMs: 0, portalCdMs: 0,
          airJumpsLeft: PHYSICS.maxAirJumps, prevJumpHeld: false, prevDownHeld: false, bounceImmune: false, stunMs: 0,
          alive: true, eliminated: false, waitingNextRound: false, lives: 1, maxLives: 1, damagePct: 0,
          weaponId: "pistol", ammo: -1, maxAmmo: -1, fireCd: 0, aiThink: 0,
          forcePosSeq: pt.seq, knockSeq: 0, lastKnock: null, respawnAt: 0
        };
      });
      state.local = null;
      resetVisualEffects();
      state.pendingOpeningCurtain = true;
    }

    function pushPtEvent(ev) {
      pt.events.push({ id: pt.eventId++, ...ev });
      if (pt.events.length > 24) pt.events.shift();
    }

    function spawnPtCrate() {
      if (pt.crates.length >= 3 || !map.crateAnchors.length) return;
      const a = map.crateAnchors[Math.floor(Math.random() * map.crateAnchors.length)];
      const w = dropWeapons[Math.floor(Math.random() * dropWeapons.length)] || WEAPONS.smg;
      pt.crates.push({
        id: `pt_cr_${pt.eventId++}`,
        crateKind: "weapon",
        itemId: w.id,
        x: a.x, targetY: a.y,
        spawnedAt: performance.now(),
        landAt: performance.now() + 680,
        expiresAt: performance.now() + 18000
      });
    }

    function ptFire(shooter, now) {
      if (!shooter.alive || now < shooter.fireCd) return;
      const w = getWeapon(shooter.weaponId);
      shooter.fireCd = now + w.cooldownMs;
      if (w.id !== "pistol") {
        shooter.ammo = Math.max(0, shooter.ammo - 1);
        if (shooter.ammo === 0) { shooter.weaponId = "pistol"; shooter.ammo = -1; shooter.maxAmmo = -1; }
      }
      const ang = Number.isFinite(shooter.aimAngle) ? shooter.aimAngle : 0;
      const cosA = Math.cos(ang), sinA = Math.sin(ang);
      const mx = shooter.x + shooter.w / 2 + cosA * 22;
      const my = shooter.y + 20 + sinA * 22;
      apply2DRecoil(shooter, ang, w.recoil);
      if (shooter.userId !== selfId) {
        pushPtEvent({ kind: "shot", ownerId: shooter.userId, weaponId: w.id, x: Math.round(mx), y: Math.round(my), dir: cosA >= 0 ? 1 : -1, angle: ang });
      }
      const pellets = w.pellets || 1;
      for (let i = 0; i < pellets; i++) {
        const sp = pellets > 1 ? ((i / (pellets - 1)) - 0.5) * (w.spread || 0.2) : 0;
        const spd = w.speed || 1200;
        pt.bullets.push({
          id: `pt_b_${pt.eventId++}`, ownerId: shooter.userId, weaponId: w.id, kind: w.kind,
          color: w.color, x: mx, y: my, vx: Math.cos(ang + sp) * spd, vy: Math.sin(ang + sp) * spd,
          radius: w.bulletRadius || (w.kind === "flame" ? 28 : 14),
          knockX: w.knockX || 520, knockY: w.knockY || -240, platDmg: w.platDmg || 20, expiresAt: now + (w.lifetimeMs || 2200)
        });
      }
    }

    function tickPlaytest() {
      if (!state.localPlaytest) return;
      const now = performance.now();
      const dt = 0.033;
      pt.events = [];
      const introRem = Math.max(0, pt.introEndsAt - now);
      if (introRem <= 0 && !pt.introDone) {
        pt.introDone = true;
        pushPtEvent({ kind: "round_fight", round: 1, mapId: map.id });
        pt.openingCratesSpawned = false;
        pt.nextCrateAt = now + (PHYSICS.crateDelayMs || 5000);
      }
      const combatElapsed = introRem > 0 ? 0 : Math.max(0, now - pt.introEndsAt);
      const ct = computeMapContraptions(map, combatElapsed, combatElapsed >= 40000);

      // 同步本地预测位置给自我角色
      const me = pt.players[0];
      if (me && state.local && me.alive && introRem <= 0) {
        me.x = state.local.x;
        me.y = state.local.y;
        me.vx = state.local.vx;
        me.vy = state.local.vy;
        me.kvx = state.local.kvx;
        me.grounded = state.local.grounded;
        me.aimAngle = state.local.aimAngle;
        me.facing = state.local.facing;
        if (state.input.shoot) ptFire(me, now);
      }

      // 步进 AI 机器人与全体出界复活（试玩模式 1.2s 自动复活永不中断！）
      for (const p of pt.players) {
        if (!p.alive) {
          if (now >= p.respawnAt) {
            const sp = map.spawns[Math.floor(Math.random() * map.spawns.length)] || { x: WORLD.width / 2, y: 280 };
            p.x = sp.x; p.y = sp.y; p.vx = 0; p.vy = 0; p.kvx = 0; p.alive = true; p.damagePct = 0; p.weaponId = "pistol"; p.ammo = -1; p.forcePosSeq++;
            pushPtEvent({ kind: "respawn", userId: p.userId, x: sp.x + 16, y: sp.y + 48 });
          }
          continue;
        }
        if (p.isBot) {
          if (introRem > 0) {
            stepFighterPhysics(p, { left: false, right: false, down: false, jump: false }, map, dt, pt.brokenPlatIds, ct);
          } else {
            const inp = { left: false, right: false, down: false, jump: false };
            const tgt = pt.players.find((o) => o.userId !== p.userId && o.alive) || me;
            if (p.x < 180) { inp.right = true; if (!p.grounded && p.vy > 20) inp.jump = true; }
            else if (p.x > WORLD.width - 180) { inp.left = true; if (!p.grounded && p.vy > 20) inp.jump = true; }
            else if (tgt && tgt.alive) {
              const dx = tgt.x - p.x, dy = tgt.y - p.y;
              if (Math.abs(dx) > 280) { if (dx > 0) inp.right = true; else inp.left = true; }
              if (dy < -90 && p.grounded && Math.random() < 0.08) inp.jump = true;
              p.aimAngle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.22;
              p.facing = dx >= 0 ? 1 : -1;
              if (Math.hypot(dx, dy) < 760 && Math.random() < 0.14) ptFire(p, now);
            }
            const ev = stepFighterPhysics(p, inp, map, dt, pt.brokenPlatIds, ct);
            if (ev.teleported) pushPtEvent({ kind: "portal_warp", userId: p.userId, ...ev.teleported });
          }
        }
        const oob = detectOutOfBounds(p);
        if (oob) {
          p.alive = false;
          p.respawnAt = now + 1200;
          pushPtEvent({ kind: "ko", victimId: p.userId, victimName: p.username, edge: oob.edge, x: Math.round(oob.x), y: Math.round(oob.y), livesLeft: 1, eliminated: false });
        }
      }

      // 简明子弹命中与可破坏平台碎裂
      if (introRem <= 0) {
        const keepB = [];
        for (const b of pt.bullets) {
          if (now >= b.expiresAt) continue;
          const x1 = b.x, y1 = b.y;
          b.x += b.vx * dt; b.y += b.vy * dt;
          const pad = Number(b.radius) || (b.kind === "flame" ? 28 : 14);
          const segMinX = Math.min(x1, b.x) - pad;
          const segMaxX = Math.max(x1, b.x) + pad;
          const segMinY = Math.min(y1, b.y) - pad;
          const segMaxY = Math.max(y1, b.y) + pad;
          let hit = false;
          for (const p of pt.players) {
            if (p.userId === b.ownerId || !p.alive) continue;
            if (segMaxX >= p.x && segMinX <= p.x + p.w && segMaxY >= p.y && segMinY <= p.y + p.h) {
              const spd = Math.max(1, Math.hypot(b.vx, b.vy));
              const wDef = getWeapon(b.weaponId);
              const pctGain = Number(wDef?.damagePct || 10);
              p.damagePct = clamp(Math.round((p.damagePct || 0) + pctGain), 0, PHYSICS.maxDamagePct || 999);
              const mult = computeSmashKnockbackMult(p.damagePct);
              const kx = clamp((b.vx / spd) * b.knockX * mult, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
              const ky = clamp(((b.vy / spd) * b.knockX * 0.5 + b.knockY * 0.7) * Math.min(2.0, mult), PHYSICS.maxKnockUpVy || -1050, 320);
              p.kvx = clamp(p.kvx * 0.5 + kx, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
              p.vy = Math.min(p.vy, ky);
              p.grounded = false;
              p.knockSeq++;
              p.lastKnock = { seq: p.knockSeq, kx: Math.round(kx), ky: Math.round(ky), damagePct: p.damagePct, stunMs: 180, heavy: Math.abs(kx) >= 540 };
              pushPtEvent({ kind: "hit", targetId: p.userId, ownerId: b.ownerId, weaponId: b.weaponId, damagePct: p.damagePct, pctGain, x: Math.round(b.x), y: Math.round(b.y), dir: kx >= 0 ? 1 : -1, heavy: Math.abs(kx) >= 540 });
              hit = true;
              break;
            }
          }
          if (!hit) {
            for (const pl of map.platforms) {
              if (!pl.destructible || pt.brokenPlatIds.has(pl.id)) continue;
              if (b.x >= pl.x && b.x <= pl.x + pl.w && b.y >= pl.y && b.y <= pl.y + pl.h) {
                const hp = Math.max(0, (pt.platHp.get(pl.id) ?? (pl.maxHp || 60)) - b.platDmg);
                pt.platHp.set(pl.id, hp);
                if (hp <= 0) {
                  pt.brokenPlatIds.add(pl.id);
                  pushPtEvent({ kind: "plat_break", platId: pl.id, material: pl.material || "wood", x: Math.round(pl.x + pl.w / 2), y: Math.round(pl.y), w: pl.w });
                } else {
                  pushPtEvent({ kind: "plat_hit", platId: pl.id, x: Math.round(b.x), y: Math.round(b.y), material: pl.material || "wood" });
                }
                hit = true;
                break;
              }
            }
          }
          if (!hit && b.x > -40 && b.x < WORLD.width + 40 && b.y > -40 && b.y < WORLD.height + 40) keepB.push(b);
        }
        pt.bullets = keepB;

        // 10s 大型机关解锁与命中
        if (ct.trapsActive) {
          if (!pt.trapsActivated) {
            pt.trapsActivated = true;
            const pts = [];
            for (const pd of ct.pendulums) pts.push({ x: Math.round(pd.bx), y: Math.round(pd.by), kind: "unlock" });
            for (const sw of ct.sawblades) pts.push({ x: Math.round(sw.x), y: Math.round(sw.y), kind: "emp" });
            for (const ls of ct.lasers) pts.push({ x: Math.round(ls.cx), y: Math.round(ls.cy), kind: "emp" });
            for (const sp of (ct.spikes || [])) pts.push({ x: Math.round(sp.x + sp.w / 2), y: Math.round(sp.y), kind: "unlock" });
            for (const bm of (ct.bumpers || [])) pts.push({ x: Math.round(bm.x), y: Math.round(bm.y), kind: "emp" });
            for (const tc of (ct.teslaCoils || [])) pts.push({ x: Math.round(tc.x), y: Math.round(tc.y - 28), kind: "emp" });
            for (const fv of (ct.flameVents || [])) pts.push({ x: Math.round(fv.x), y: Math.round(fv.y), kind: "unlock" });
            pushPtEvent({ kind: "traps_activate", mapId: map.id, points: pts.slice(0, 14) });
          }
          if (!pt.trapHitCd) pt.trapHitCd = new Map();
          const ptCanHit = (uid, tid, cd = 440) => {
            const k = `${uid}|${tid}`;
            if ((pt.trapHitCd.get(k) || 0) > now) return false;
            pt.trapHitCd.set(k, now + cd);
            return true;
          };
          for (const p of pt.players) {
            if (!p.alive) continue;
            const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
            const blastP = (kx, ky, type, ex, ey) => {
              p.damagePct = clamp(Math.round((p.damagePct || 0) + 22), 0, PHYSICS.maxDamagePct || 999);
              const mult = computeSmashKnockbackMult(p.damagePct);
              const fkx = clamp(kx * mult, -PHYSICS.maxKnockSpeed, PHYSICS.maxKnockSpeed);
              const fky = clamp(ky * Math.min(1.8, mult), PHYSICS.maxKnockUpVy || -1050, 300);
              p.kvx = fkx;
              p.vy = fky; p.grounded = false; p.knockSeq++;
              p.lastKnock = { seq: p.knockSeq, kx: Math.round(fkx), ky: Math.round(fky), damagePct: p.damagePct, stunMs: 280, heavy: true, mega: true };
              pushPtEvent({ kind: "hazard_hit", hazardType: type, x: Math.round(ex), y: Math.round(ey), dir: fkx >= 0 ? 1 : -1 });
            };
            for (const pd of ct.pendulums) {
              if (Math.hypot(cx - pd.bx, cy - pd.by) <= pd.radius + 16 && ptCanHit(p.userId, pd.id)) {
                blastP((cx >= pd.bx ? 1 : -1) * 1350, -520, "pendulum", cx, cy);
              }
            }
            for (const sw of ct.sawblades) {
              if (Math.hypot(cx - sw.x, cy - sw.y) <= sw.radius + 15 && ptCanHit(p.userId, sw.id)) {
                blastP((cx >= sw.x ? 1 : -1) * 1240, -540, "sawblade", cx, cy);
              }
            }
            for (const sp of (ct.spikes || [])) {
              if (p.x + p.w >= sp.x + 4 && p.x <= sp.x + sp.w - 4 && p.y + p.h >= sp.y - 2 && p.y <= sp.y + sp.h + 4 && ptCanHit(p.userId, sp.id)) {
                blastP((cx >= sp.x + sp.w / 2 ? 1 : -1) * 680, -820, "spikes", cx, sp.y);
              }
            }
            for (const bm of (ct.bumpers || [])) {
              const dx = cx - bm.x, dy = cy - bm.y, d = Math.hypot(dx, dy);
              if (d <= bm.radius + 20 && ptCanHit(p.userId, bm.id, 320)) {
                const a = d > 1 ? Math.atan2(dy, dx) : -Math.PI / 2;
                blastP(Math.cos(a) * bm.power, Math.min(-360, Math.sin(a) * bm.power * 0.85), "bumper", bm.x, bm.y);
              }
            }
            for (const tc of (ct.teslaCoils || [])) {
              if (tc.active && Math.hypot(cx - tc.x, cy - (tc.y - 34)) <= tc.radius + 14 && ptCanHit(p.userId, tc.id, 600)) {
                blastP((cx >= tc.x ? 1 : -1) * 1120, -480, "tesla", cx, cy);
              }
            }
            for (const fv of (ct.flameVents || [])) {
              if (!fv.active || fv.curLen < 28) continue;
              const hitVent = fv.dir === "left"
                ? (p.x + p.w >= fv.x - fv.curLen && p.x <= fv.x && p.y + p.h >= fv.y - 24 && p.y <= fv.y + 24)
                : (fv.dir === "up"
                  ? (p.x + p.w >= fv.x - 24 && p.x <= fv.x + 24 && p.y + p.h >= fv.y - fv.curLen && p.y <= fv.y)
                  : (p.x + p.w >= fv.x && p.x <= fv.x + fv.curLen && p.y + p.h >= fv.y - 24 && p.y <= fv.y + 24));
              if (hitVent && ptCanHit(p.userId, fv.id)) {
                const kx = fv.dir === "left" ? -1080 : (fv.dir === "up" ? (cx >= fv.x ? 480 : -480) : 1080);
                blastP(kx, fv.dir === "up" ? -920 : -360, "flame_vent", cx, cy);
              }
            }
          }
        }

        // 空投武器拾取（开局 5s 静默首批双箱，之后定时刷新）
        if (now >= pt.nextCrateAt) {
          if (!pt.openingCratesSpawned) {
            pt.openingCratesSpawned = true;
            spawnPtCrate();
            spawnPtCrate();
          } else {
            spawnPtCrate();
          }
          pt.nextCrateAt = now + 4800;
        }
        pt.crates = pt.crates.filter((cr) => {
          if (now >= cr.expiresAt) return false;
          if (now < cr.landAt) return true;
          for (const p of pt.players) {
            if (!p.alive) continue;
            if (Math.hypot(p.x + p.w / 2 - cr.x, p.y + p.h / 2 - (cr.targetY - 14)) <= 44) {
              const w = getWeapon(cr.itemId);
              p.weaponId = w.id; p.ammo = w.ammo; p.maxAmmo = w.maxAmmo;
              pushPtEvent({ kind: "crate_pickup", userId: p.userId, username: p.username, crateKind: "weapon", itemId: w.id, label: w.label, x: cr.x, y: cr.targetY });
              return false;
            }
          }
          return true;
        });
      }

      pt.seq++;
      const damagedPlats = [];
      for (const pl of map.platforms) {
        if (pl.destructible && !pt.brokenPlatIds.has(pl.id)) {
          const cur = pt.platHp.get(pl.id);
          if (cur !== undefined && cur < (pl.maxHp || 60)) damagedPlats.push([pl.id, cur]);
        }
      }
      applySnapshot({
        mode: "gun_mayhem",
        roomId: ARENA_ROOM_ID,
        status: "running",
        humanCount: 1,
        matchNumber: 1,
        round: 1,
        totalRounds: 1,
        mapId: map.id,
        mapName: map.name,
        customMap: map,
        botsEnabled: true,
        suddenDeath: combatElapsed >= 40000,
        seq: pt.seq,
        serverNowMs: Date.now(),
        introRemainingMs: introRem,
        introTotalMs: 1400,
        roundElapsedMs: combatElapsed,
        timeLeftMs: Math.max(0, 90000 - combatElapsed),
        brokenPlats: Array.from(pt.brokenPlatIds),
        damagedPlats,
        barrels: [],
        players: pt.players.map((p) => ({ ...p, respawnInMs: p.alive ? 0 : Math.max(0, p.respawnAt - now) })),
        bullets: pt.bullets.map((b) => ({ id: b.id, ownerId: b.ownerId, weaponId: b.weaponId, kind: b.kind, color: b.color, x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), r: Math.round(b.radius || 14) })),
        projectiles: [],
        crates: pt.crates.map((cr) => ({ id: cr.id, crateKind: cr.crateKind, itemId: cr.itemId, x: cr.x, targetY: cr.targetY, ageMs: Math.max(0, now - cr.spawnedAt), fallMs: 680, expiresInMs: Math.max(0, cr.expiresAt - now) })),
        events: pt.events,
        leaderboard: pt.players.map((p) => ({ userId: p.userId, username: p.username, hat: p.hat, lives: p.lives, damagePct: p.damagePct || 0, matchPoints: 0, roundWins: 0, eliminated: false })),
        killFeed: []
      });
    }

    state.localPlaytest = pt;
    state.joined = true;
    state.selfUserId = selfId;
    initPlaytestRound();
    if (ui.playtestBar) ui.playtestBar.style.display = "inline-flex";
    setText(ui.playtestTitle, `🛠️ 试玩中：${map.badge}`);
    tickPlaytest();
    pt.timer = window.setInterval(tickPlaytest, 33);
    try { canvas.focus({ preventScroll: true }); } catch (_) {}
    return true;
  }

  function playClassCustomMapOnline(mapId, customMapData = null) {
    if (customMapData && customMapData.id) {
      registerCustomMap(customMapData);
      if (customMapData.bgFile) loadBgImage(customMapData.bgFile);
      preloadAllMapProps();
    }
    if (state.localPlaytest) stopArenaLocalPlaytest(false);
    if (!state.isOpen) openArenaStage();
    if (state.joined) {
      sendMessage("arena_select_map", { roomId: ARENA_ROOM_ID, mapId });
      try { canvas.focus({ preventScroll: true }); } catch (_) {}
    } else {
      state.pendingJoinMapId = mapId;
      if (state.assetsReady) joinArena();
    }
  }

  window.startArenaLocalPlaytest = startArenaLocalPlaytest;
  window.stopArenaLocalPlaytest = stopArenaLocalPlaytest;
  window.playClassCustomMapOnline = playClassCustomMapOnline;
  window.GunMayhemRenderer = {
    drawSinglePlatform,
    renderMapBackdropTo,
    drawCustomMapExtras,
    drawExtendedTrapsTo,
    drawAssetPreview,
    drawMapPropSprite,
    loadBgImage,
    loadMapPropSheet,
    preloadAllMapProps
  };

  window.openArenaStage = openArenaStage;
  window.closeArenaStage = closeArenaStage;
  window.handleArenaMessage = handleArenaMessage;
  window.handleArenaAuthAck = handleArenaAuthAck;
  window.handleArenaDisconnect = handleArenaDisconnect;
  window.__arenaDebug = {
    get isOpen() { return state.isOpen; },
    get joined() { return state.joined; },
    get localPlaytestActive() { return Boolean(state.localPlaytest); },
    get renderCount() { return state.renderCount; },
    get selfUserId() { return state.selfUserId; },
    get snapshot() { return state.snapshot; },
    get local() { return state.local; },
    get currentMvpId() { return state.snapshot?.currentMvpId || ""; },
    get damagePct() { return state.local ? (state.local.damagePct || 0) : 0; },
    get aimAngle() { return state.local ? state.local.aimAngle : 0; },
    get pointer() { return { ...state.pointer }; },
    get trapPhase() { return state.contraptions ? state.contraptions.trapPhase : "dormant"; },
    get introRemainingMs() { return getIntroRemainingMs(state.snapshot, performance.now()); },
    get introActive() { return getIntroRemainingMs(state.snapshot, performance.now()) > 0; },
    get fightBannerActive() { return performance.now() < state.fightBannerUntil; },
    get slowMoActive() { return performance.now() < state.slowMoUntil; },
    get inputSendCount() { return state.inputSendCount; },
    get snapshotCount() { return state.snapshotCount; },
    get vfxCount() { return state.vfxInstances.length; },
    get vfxKeys() { return state.vfxInstances.map((v) => v.key); },
    get particleCount() { return state.particles.length; },
    get vfxSheetsLoaded() {
      let c = 0;
      state.vfxSheets.forEach((e) => { if (e?.loaded) c += 1; });
      return c;
    },
    get vfxDefKeys() { return Object.keys(GM_VFX_DEFS); },
    get assetsReady() { return state.assetsReady; },
    get assetsDone() { return state.assetsDone; },
    get assetsTotal() { return state.assetsTotal; },
    get transitionActive() { return Boolean(state.transition); },
    get transitionInfo() { return state.transition ? { mode: state.transition.mode, key: state.transition.key, frame: Math.floor(state.transition.frame) } : null; },
    get contraptions() { return state.contraptions; },
    get renderDurations() { return state.renderDurationSamples.slice(); },
    get input() { return { ...state.input }; },
    playShotSfx(weaponId, isSelf = true) { sfx.shot(weaponId, isSelf); }
  };
})();

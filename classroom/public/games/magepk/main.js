// 贵族魔法 PK 场客户端 v6.0（零拷贝 GPU 渲染管线 + 60/120Hz 客户端本地预测与平滑纠偏 + 远端实体/弹道插值 + 稳态镜头）
import { createFrame, clearFrame, painterFor, createFx, hex, clamp, lerp, TAU, ease } from "./pixelfx-core/index.js";
import {
  ELEMENT_THEMES,
  computeFighterPose,
  drawFighterMage,
  drawFighterStaffCharge,
  drawFighterNobleAuraBack,
  drawFighterNobleAuraFront,
} from "./mage-rig.js?v=8";
import {
  WORLD,
  ELEMENT_SPECS,
  ELEMENT_LIST,
  getSpellSpec,
  loadSpellModule,
  preloadElementSpells,
} from "./spell-registry.js";
import { createPalaceMapRenderer } from "./map-renderer.js?v=6";

const SIM = window.MAGEPK_SIM;
const VIEW_W = 720, VIEW_H = 380;
const canvas = document.getElementById("arena-canvas");
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext("2d");

// fxFrame 固定视口离屏缓冲 + 零拷贝双通道 GPU 合成（彻底移除每帧 getImageData 管线阻塞与 27 万像素 JS 循环！）
const fxFrame = createFrame(VIEW_W, VIEW_H, 0, 0);
const fxColorCv = document.createElement("canvas");
fxColorCv.width = VIEW_W; fxColorCv.height = VIEW_H;
const fxColorCtx = fxColorCv.getContext("2d");
const fxColorImg = new ImageData(new Uint8ClampedArray(fxFrame.color.buffer), VIEW_W, VIEW_H);

const fxLightCv = document.createElement("canvas");
fxLightCv.width = VIEW_W; fxLightCv.height = VIEW_H;
const fxLightCtx = fxLightCv.getContext("2d");
const fxLightImg = new ImageData(new Uint8ClampedArray(fxFrame.light.buffer), VIEW_W, VIEW_H);

const mapRenderer = createPalaceMapRenderer(SIM);

// 智能稳态平滑镜头（含缓动朝向前瞻，转身绝不拉扯画面）
const cam = { x: 0, y: WORLD.height - VIEW_H, lookAhead: 36 };

// ---- 轻量 WebAudio 合成音效
let audioCtx = null;
let muted = false;
function playTone(freq, dur, type = "triangle", vol = 0.08, slideTo = null) {
  if (muted) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + dur);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    osc.connect(gain); gain.connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + dur);
  } catch (_) {}
}

// ---- 运行状态
let myUser = { userId: "local_guest", username: "贵族法师", role: "student" };
const isEmbeddedInChatroom = window.parent && window.parent !== window;
let gameMode = "practice"; // practice | online
let userChosePractice = false;
let isLocked = false;
let isActive = true;
let aiEnabled = false;
let clock = 0;
let shakeTimer = 0;
let shakeAmp = 0;

// 视觉队列：pixelfx 区域大招、撞击爆裂、全路径闪电、二段跳/传送阵星环、飘字、瞬步残影
const activeZoneFx = [];
const activeBursts = [];
const activeBeams = [];
const activeRings = []; // [{ x, y, color, maxR, age, life }]
const floatingTexts = [];
const afterImages = [];

function addFloatText(x, y, text, color = "#ffe8a3", size = 13) {
  floatingTexts.push({ x, y, text, color, size, age: 0, life: 0.95 });
}

let bannerTimer = null;
function showBanner(text, ms = 1800) {
  const el = document.getElementById("banner-toast");
  if (!el) return;
  el.textContent = text;
  el.classList.add("show");
  if (bannerTimer) clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove("show"), ms);
}

async function spawnZonePixelfx(zoneId, spellKey, x, y, flip, tier) {
  try {
    const mod = await loadSpellModule(spellKey);
    const fx = createFx(mod, { x, y, flip, seed: Math.floor(clock * 100) + 1 });
    activeZoneFx.push({ zoneId, fx, tier, x, y, flip });
    // 多人大战场同屏特效上限 4 个，确保学校老机房电脑始终满帧流畅
    while (activeZoneFx.length > 4) activeZoneFx.shift();
    playTone(tier >= 4 ? 135 : tier === 3 ? 200 : 290, tier >= 3 ? 0.34 : 0.2, tier >= 3 ? "sawtooth" : "triangle", 0.08, tier >= 3 ? 62 : 160);
    if (tier >= 3) { shakeTimer = 0.28; shakeAmp = tier >= 4 ? 4.5 : 3.0; }
  } catch (err) {
    console.warn("spawnZonePixelfx failed:", spellKey, err);
  }
}

function handleBattleEvent(ev) {
  if (!ev) return;
  if (ev.kind === "proj_spawn") {
    playTone(ev.tier >= 2 ? 320 : 480, 0.14, "triangle", 0.06, ev.tier >= 2 ? 180 : 260);
  } else if (ev.kind === "proj_explode") {
    activeBursts.push({
      x: ev.x, y: ev.y, element: ev.element,
      radius: Math.max(22, (ev.blastRadius || 36) * 0.85),
      age: 0, life: ev.tier >= 2 ? 0.42 : 0.28, tier: ev.tier || 1
    });
    if (ev.hitPillar) addFloatText(ev.x, ev.y - 12, "石盾挡下!", "#9ad8ff", 11);
    playTone(ev.tier >= 2 ? 150 : 210, ev.tier >= 2 ? 0.22 : 0.12, "square", 0.06, 65);
    if (ev.hitTarget) { shakeTimer = Math.max(shakeTimer, 0.14); shakeAmp = Math.max(shakeAmp, ev.tier >= 2 ? 3.2 : 1.8); }
  } else if (ev.kind === "beam_cast") {
    activeBeams.push({ x0: ev.x0, x1: ev.x1, y: ev.y, element: ev.element || "lightning", age: 0, life: 0.28 });
    playTone(760, 0.16, "sawtooth", 0.08, 190);
    shakeTimer = Math.max(shakeTimer, 0.12); shakeAmp = Math.max(shakeAmp, 2.0);
  } else if (ev.kind === "zone_spawn") {
    spawnZonePixelfx(ev.zoneId, ev.spellKey, ev.x, ev.y, !!ev.flip, ev.tier);
  } else if (ev.kind === "double_jump") {
    if (gameMode === "online" && ev.targetId === myUser.userId) return;
    const theme = ELEMENT_THEMES[ev.element] || ELEMENT_THEMES.fire;
    activeRings.push({ x: ev.x, y: ev.y, color: theme.ring, maxR: 20, age: 0, life: 0.28 });
    playTone(460, 0.09, "sine", 0.05, 720);
  } else if (ev.kind === "portal") {
    const col = hex(ev.color || "#67e8f9");
    activeRings.push({ x: ev.fromX, y: ev.fromY - 20, color: col, maxR: 32, age: 0, life: 0.36 });
    activeRings.push({ x: ev.toX, y: ev.toY - 20, color: col, maxR: 36, age: 0, life: 0.36 });
    addFloatText(ev.toX, ev.toY - 46, "✨ 星门闪现!", ev.color || "#67e8f9", 12);
    playTone(420, 0.18, "sine", 0.08, 980);
  } else if (ev.kind === "orb_spawn") {
    showBanner(ev.text || "💎 中路高台刷新魔力宝珠！", 2000);
    playTone(540, 0.22, "triangle", 0.07, 880);
  } else if (ev.kind === "orb_pickup") {
    activeRings.push({ x: ev.x, y: ev.y, color: hex("#ffe87a"), maxR: 38, age: 0, life: 0.38 });
    playTone(640, 0.20, "triangle", 0.08, 1080);
  } else if (ev.kind === "clash") {
    activeBursts.push({ x: ev.x, y: ev.y, element: "cosmic", radius: 24, age: 0, life: 0.26, tier: 1 });
    addFloatText(ev.x, ev.y - 14, ev.text || "法术抵消!", "#fff3b8", 12);
    playTone(620, 0.12, "triangle", 0.07, 320);
  } else if (ev.kind === "hit" || ev.kind === "dot_hit" || ev.kind === "interrupt") {
    const isInt = ev.kind === "interrupt";
    const isDot = ev.kind === "dot_hit";
    const col = isInt ? "#ff78c8" : ev.element === "fire" && isDot ? "#ff8844" : ev.element === "ice" ? "#9eeeff" : "#ffcb6b";
    let label = ev.absorbed > 0 && ev.dmg === 0 ? `🛡 格挡(${ev.absorbed})` : `-${ev.dmg}`;
    if (ev.bonusLabel) label = `${ev.bonusLabel} ${label}`;
    if (isInt) label = `打断吟唱! ${label}`;
    addFloatText(ev.x + (Math.random() - 0.5) * 14, ev.y, label, col, isInt || ev.bonusLabel ? 14 : (isDot ? 11 : 13));
    if (!isDot) playTone(135, 0.12, "square", 0.055, 65);
  } else if (ev.kind === "dodge") {
    addFloatText(ev.x, ev.y, "瞬步闪避!", "#7dd3fc", 12);
    playTone(580, 0.10, "sine", 0.05, 840);
  } else if (ev.kind === "heal") {
    addFloatText(ev.x, ev.y, ev.text || `+${ev.amount}`, ev.color || "#9dffbe", 12);
    playTone(520, 0.16, "sine", 0.05, 720);
  } else if (ev.kind === "status") {
    addFloatText(ev.x, ev.y, ev.text, ev.color || "#ffe8a3", 12);
  } else if (ev.kind === "bf_kill" || ev.kind === "respawn") {
    showBanner(ev.text || "战场播报", 2000);
    if (ev.kind === "bf_kill") playTone(460, 0.22, "triangle", 0.08, 740);
  } else if (ev.kind === "fight_start" || ev.kind === "ko") {
    showBanner(ev.text || "决斗更新", 2800);
    playTone(ev.kind === "ko" ? 520 : 390, 0.25, "triangle", 0.09, ev.kind === "ko" ? 780 : 620);
  }
}

// ---- 演武场单机状态（1280×480 大露台）
let p1Local = SIM.createFighter({ userId: "p1", username: "贵族法师" }, 1, "fire");
let p2Local = SIM.createFighter({ userId: "p2", username: "宫廷演武靶" }, 2, "ice");
// 单人演武默认站于两座符文石盾掩体(426/834)外侧，一眼看清掩体与中路高台！
p1Local.x = 376;
p2Local.x = 904;
let localBattle = SIM.createBattleState(p1Local, p2Local);
let aiThinkTimer = 0.7;
let aiHoldTier2Timer = 0;

let onlineRoom = null;
let myOnlineSide = 0;

// ---- 联机 60/120Hz 零延迟本地移动 + 本地即刻蓄力/瞬发反馈 + 服务端强制位移同步
let predMe = null;
const predErr = { x: 0, y: 0 };
let lastForcePosSeq = -1;
let localInputSeq = 0;
let lastSentMoveSig = -1;
let localChargeStartAt = 0;
let chargeSoundAcc = 0;
let wasMaxCharged = false;
const remoteSmooth = new Map(); // userId -> { x, y, tx, ty, vx, vy }
const projSmooth = new Map();   // projId -> { x, y, tx, ty, vx }

function resetOnlineSmoothing() {
  predMe = null;
  predErr.x = 0;
  predErr.y = 0;
  lastForcePosSeq = -1;
  lastSentMoveSig = -1;
  localChargeStartAt = 0;
  chargeSoundAcc = 0;
  wasMaxCharged = false;
  remoteSmooth.clear();
  projSmooth.clear();
}

// ---- 输入状态（新增 S 穿台下落 + E 传送阵 + W 二段跳边沿锁存）
const keys = { left: false, right: false, jump: false, down: false, holdTier2: false };
let queuedJumpTap = false;
let queuedDash = false;
let queuedInteract = false;
let queuedCastTier = 0;

function requestCast(tier) {
  if (isLocked) return;
  if (tier === 4 && gameMode === "practice" && p1Local.ult < 100) {
    showBanner("超位奥义需攒满 100%（演武场可点右下角「满奥义」或抢中路蓝晶！）", 1600);
    return;
  }
  queuedCastTier = tier;
}
function requestDash() { if (!isLocked) queuedDash = true; }
function requestInteract() { if (!isLocked) queuedInteract = true; }

function stepPractice(dt) {
  const inp1 = {
    left: keys.left,
    right: keys.right,
    jump: keys.jump,
    down: keys.down,
    interact: queuedInteract,
    dash: queuedDash,
    holdTier2: keys.holdTier2,
    castTier: queuedCastTier,
  };
  queuedDash = false;
  queuedInteract = false;
  queuedCastTier = 0;

  // 智能 AI 陪练（会主动抢中路魔力宝珠、跳台追击与 2 阶蓄力！）
  const inp2 = { left: false, right: false, jump: false, down: false, interact: false, dash: false, holdTier2: false, castTier: 0 };
  if (aiEnabled) {
    const targetX = localBattle.orb ? localBattle.orb.x : p1Local.x;
    const targetY = localBattle.orb ? localBattle.orb.y + 30 : p1Local.y;
    const dx = targetX - p2Local.x;
    const distP1 = Math.abs(p1Local.x - p2Local.x);
    if (aiHoldTier2Timer > 0) {
      aiHoldTier2Timer -= dt;
      inp2.holdTier2 = aiHoldTier2Timer > 0;
    } else {
      if (localBattle.orb && Math.abs(dx) > 22) {
        inp2.left = dx < 0; inp2.right = dx > 0;
        if (targetY < p2Local.y - 30 && p2Local.onGround && Math.random() < 0.08) inp2.jump = true;
      } else {
        const pdx = p1Local.x - p2Local.x;
        if (distP1 > 340) { inp2.left = pdx < 0; inp2.right = pdx > 0; }
        else if (distP1 < 120) { inp2.left = pdx > 0; inp2.right = pdx < 0; }
        if (p1Local.y < p2Local.y - 45 && p2Local.onGround && Math.random() < 0.06) inp2.jump = true;
        if (p1Local.y > p2Local.y + 45 && p2Local.onGround && Math.random() < 0.06) inp2.down = true;
      }
      aiThinkTimer -= dt;
      if (aiThinkTimer <= 0) {
        aiThinkTimer = 0.95 + Math.random() * 0.85;
        if (p2Local.ult >= 100 && distP1 < 420) inp2.castTier = 4;
        else if (p2Local.mp >= 55 && p2Local.cds[3] <= 0 && distP1 < 380 && Math.random() < 0.35) inp2.castTier = 3;
        else if (p2Local.mp >= 28 && p2Local.cds[2] <= 0 && distP1 < 540 && Math.random() < 0.55) {
          inp2.holdTier2 = true;
          aiHoldTier2Timer = 0.40 + Math.random() * 0.80;
        } else if (p2Local.mp >= 14 && p2Local.cds[1] <= 0 && distP1 < 460) {
          inp2.castTier = 1;
        }
      }
    }
  } else {
    p2Local.facing = p1Local.x < p2Local.x ? -1 : 1;
  }

  SIM.stepBattle(localBattle, inp1, inp2, dt);

  for (const f of [p1Local, p2Local]) {
    if (f.dashTimer > 0 && Math.floor(clock * 45) % 2 === 0) {
      afterImages.push({ x: f.x, y: f.y, facing: f.facing, element: f.element, costume: f.costume, pose: computeFighterPose(f, clock), age: 0, life: 0.22 });
    }
  }
  for (const ev of localBattle.events) handleBattleEvent(ev);
  localBattle.events.length = 0;

  for (const f of [p1Local, p2Local]) {
    if (f.hp <= 0) {
      addFloatText(f.x, f.y - 56, "演武重置满血!", "#93ffbe", 12);
      f.hp = f.maxHp; f.burnStacks = 0; f.freezeTimer = 0; f.stunTimer = 0; f.frostMeter = 0;
    }
  }
}

// ---- 联机通信
function sendWs(type, payload = {}) {
  if (window.parent && window.parent !== window) {
    window.parent.postMessage({ type: "MAGEPK_WS_SEND", wsType: type, payload }, window.location.origin);
  }
}

let inputSendAcc = 0;
function stepOnlineInput(dt) {
  if (gameMode !== "online" || !onlineRoom) return;

  // 1) 远端玩家与飞行弹道按 60/120Hz 平滑插值，告别 20Hz 跳格！
  const rLerpX = 1 - Math.exp(-18 * dt);
  const rLerpY = 1 - Math.exp(-22 * dt);
  for (const sm of remoteSmooth.values()) {
    sm.tx = clamp(sm.tx + sm.vx * dt * 0.55, WORLD.minX, WORLD.maxX);
    sm.x = lerp(sm.x, sm.tx, rLerpX);
    sm.y = lerp(sm.y, sm.ty, rLerpY);
  }
  const pLerp = 1 - Math.exp(-22 * dt);
  for (const ps of projSmooth.values()) {
    ps.tx += ps.vx * dt;
    ps.x = lerp(ps.x, ps.tx, pLerp);
    ps.y = lerp(ps.y, ps.ty, pLerp);
  }

  if (onlineRoom.status !== "fighting") return;
  const isMyFighter = onlineRoom.mode === "battlefield"
    ? (onlineRoom.fighters || []).some((f) => f.userId === myUser.userId)
    : !!myOnlineSide;
  if (!isMyFighter) return;

  const curInp = {
    left: keys.left,
    right: keys.right,
    jump: keys.jump,
    jumpTap: queuedJumpTap,
    down: keys.down,
    interact: queuedInteract,
    dash: queuedDash,
    holdTier2: keys.holdTier2,
    castTier: queuedCastTier,
  };

  // 2) 本地 60/120Hz 零延迟立即移动 + 瞬发1阶/2阶蓄力视觉零延迟响应！
  if (predMe && predMe.state !== "ko") {
    const prevJumps = predMe.jumpsLeft;
    const prevGround = predMe.onGround;
    const canAct = predMe.freezeTimer <= 0 && predMe.stunTimer <= 0 && predMe.hitTimer <= 0;

    // 1阶全系空中/跑动即时挥杖+星爆反馈（零等待服务端回包）
    if (curInp.castTier === 1 && canAct && predMe.state !== "cast") {
      const sp1 = getSpellSpec(predMe.element, 1);
      if (predMe.mp >= sp1.mp && (predMe.cds?.[1] || 0) <= 0.05) {
        predMe.quickCastTimer = 0.22;
        predMe.quickCastTier = 1;
        predMe.releasePulse = 1.0;
        playTone(540, 0.09, "triangle", 0.055, 290);
      }
    }

    // 2阶长按蓄力零延迟起手 + 60Hz 丝滑涨蓄力条（允许边跳边走边蓄力！）
    if (curInp.holdTier2 && canAct && predMe.state !== "cast") {
      const sp2 = getSpellSpec(predMe.element, 2);
      if (predMe.mp >= sp2.mp && (predMe.cds?.[2] || 0) <= 0.05) {
        predMe.state = "cast";
        predMe.castTier = 2;
        predMe.castCharging = true;
        predMe.castReleased = false;
        predMe.castElapsed = 0;
        predMe.chargeRatio = 0.05;
        localChargeStartAt = performance.now();
      }
    }
    if (predMe.state === "cast" && predMe.castCharging) {
      predMe.castElapsed = (predMe.castElapsed || 0) + dt;
      predMe.chargeRatio = clamp((predMe.castElapsed - SIM.CONST.CHARGE_MIN) / (SIM.CONST.CHARGE_MAX - SIM.CONST.CHARGE_MIN), 0, 1);
      const sp2 = getSpellSpec(predMe.element, 2);
      const dist = sp2.rangeMax ? lerp(sp2.rangeMin, sp2.rangeMax, predMe.chargeRatio) : 240;
      predMe.aimX = clamp(predMe.x + (predMe.facing || 1) * dist, WORLD.minX + 36, WORLD.maxX - 36);
      predMe.aimY = SIM.findSurfaceY(predMe.aimX, predMe.y);
      if ((!curInp.holdTier2 && predMe.castElapsed >= SIM.CONST.CHARGE_MIN) || predMe.castElapsed >= SIM.CONST.CHARGE_AUTO_RELEASE) {
        predMe.castCharging = false;
        predMe.castReleased = true;
        predMe.releasePulse = 1.0;
      }
    }

    SIM.predictFighterMovement(predMe, curInp, dt);
    if (!prevGround && predMe.jumpsLeft < prevJumps) {
      const theme = ELEMENT_THEMES[predMe.element] || ELEMENT_THEMES.fire;
      activeRings.push({ x: Math.round(predMe.x), y: Math.round(predMe.y), color: theme.ring, maxR: 20, age: 0, life: 0.28 });
      playTone(460, 0.09, "sine", 0.05, 720);
    }

    const decay = Math.exp(-16 * dt);
    predErr.x *= decay;
    predErr.y *= decay;
    if (Math.abs(predErr.x) < 0.12) predErr.x = 0;
    if (Math.abs(predErr.y) < 0.12) predErr.y = 0;
  }

  // 3) 按键变化立即发包 + 每 33ms 同步本地精准坐标给服务端（施法/撞击/星门 100% 对齐当前站位）
  inputSendAcc += dt;
  const moveSig = (keys.left ? 1 : 0) | (keys.right ? 2 : 0) | (keys.jump ? 4 : 0) | (keys.down ? 8 : 0) | (keys.holdTier2 ? 16 : 0);
  const needImmediateSend = moveSig !== lastSentMoveSig || queuedJumpTap || queuedDash || queuedInteract || queuedCastTier;
  if (needImmediateSend || inputSendAcc >= 0.033) {
    inputSendAcc = 0;
    lastSentMoveSig = moveSig;
    localInputSeq += 1;
    const posFields = predMe ? {
      cx: Math.round(predMe.x * 10) / 10,
      cy: Math.round(predMe.y * 10) / 10,
      cvx: Math.round(predMe.vx || 0),
      cvy: Math.round(predMe.vy || 0),
      cfacing: predMe.facing || 1,
      conGround: !!predMe.onGround,
    } : {};
    sendWs("magepk_input", { ...curInp, ...posFields, seq: localInputSeq });
  }

  queuedJumpTap = false;
  queuedDash = false;
  queuedInteract = false;
  queuedCastTier = 0;
}

function reconcileOnlineSnapshot(payload) {
  const fighters = payload.mode === "battlefield"
    ? (payload.fighters || [])
    : [payload.p1, payload.p2].filter(Boolean);
  const serverMe = fighters.find((f) => f && f.userId === myUser.userId) || null;

  // 1) 自己：战斗数值（血量/蓝量/CD/异常/施法）100% 以服务端权威为准；
  //    常规走位跳跃全程本地 60/120Hz 零延迟，绝不被网络延迟拉回；
  //    仅在服务端触发强制位移（星门传送/击退/挑空/黑洞牵引/冰冻眩晕/复活）或超大脱节时平滑纠偏！
  if (!serverMe) {
    predMe = null;
    predErr.x = predErr.y = 0;
    lastForcePosSeq = -1;
  } else if (!predMe || predMe.userId !== serverMe.userId || serverMe.state === "ko" || payload.status !== "fighting" || lastForcePosSeq < 0) {
    predMe = { ...serverMe, jumpWasHeld: keys.jump };
    predErr.x = predErr.y = 0;
    lastForcePosSeq = serverMe.forcePosSeq || 0;
  } else {
    const serverForce = serverMe.forcePosSeq || 0;
    const dist = Math.hypot(serverMe.x - predMe.x, serverMe.y - predMe.y);
    const forced = serverForce > lastForcePosSeq || serverMe.freezeTimer > 0 || serverMe.stunTimer > 0 || serverMe.hitTimer > 0 || dist > 220;

    if (forced) {
      const oldVisX = predMe.x + predErr.x;
      const oldVisY = predMe.y + predErr.y;
      lastForcePosSeq = Math.max(lastForcePosSeq, serverForce);
      predMe.x = serverMe.x;
      predMe.y = serverMe.y;
      predMe.vx = serverMe.vx;
      predMe.vy = serverMe.vy;
      predMe.onGround = serverMe.onGround;
      predMe.jumpsLeft = serverMe.jumpsLeft;
      if (dist > 95) {
        // 星门传送 / 复活：直接精准闪现到位
        predErr.x = 0;
        predErr.y = 0;
      } else {
        // 击退 / 挑空 / 黑洞吸引：柔和过渡，不生硬跳变
        predErr.x = clamp(oldVisX - serverMe.x, -48, 48);
        predErr.y = clamp(oldVisY - serverMe.y, -48, 48);
      }
    }

    // 同步全部权威战斗状态与数值（绝不覆盖本地顺畅走位的坐标和面向）
    predMe.username = serverMe.username;
    predMe.element = serverMe.element;
    predMe.costume = serverMe.costume;
    predMe.ready = serverMe.ready;
    predMe.kills = serverMe.kills;
    predMe.deaths = serverMe.deaths;
    predMe.respawnTimer = serverMe.respawnTimer;
    predMe.invulnTimer = serverMe.invulnTimer;
    predMe.hp = serverMe.hp;
    predMe.maxHp = serverMe.maxHp;
    predMe.mp = serverMe.mp;
    predMe.maxMp = serverMe.maxMp;
    predMe.shield = serverMe.shield;
    predMe.ult = serverMe.ult;
    const localFreshCharge = predMe.castCharging && keys.holdTier2 && (performance.now() - localChargeStartAt < 240);
    if (!localFreshCharge) {
      predMe.castTier = serverMe.castTier;
      predMe.castCharging = serverMe.castCharging;
      if (serverMe.castCharging) {
        predMe.chargeRatio = Math.max(predMe.chargeRatio || 0, serverMe.chargeRatio || 0);
      } else {
        predMe.chargeRatio = serverMe.chargeRatio;
      }
      predMe.aimX = serverMe.aimX;
      predMe.aimY = serverMe.aimY;
      predMe.castProgress = serverMe.castProgress;
      predMe.castReleased = serverMe.castReleased;
    }
    predMe.powerBuffTimer = serverMe.powerBuffTimer;
    predMe.portalCd = serverMe.portalCd;
    predMe.releasePulse = Math.max(predMe.releasePulse || 0, serverMe.releasePulse || 0);
    predMe.quickCastTimer = Math.max(predMe.quickCastTimer || 0, serverMe.quickCastTimer || 0);
    predMe.quickCastTier = serverMe.quickCastTier || predMe.quickCastTier || 0;
    predMe.hitTimer = serverMe.hitTimer;
    predMe.dashCd = serverMe.dashCd;
    predMe.burnStacks = serverMe.burnStacks;
    predMe.frostMeter = serverMe.frostMeter;
    predMe.freezeTimer = serverMe.freezeTimer;
    predMe.stunTimer = serverMe.stunTimer;
    predMe.shockTimer = serverMe.shockTimer;
    predMe.soakedTimer = serverMe.soakedTimer;
    predMe.slowTimer = serverMe.slowTimer;
    predMe.cds = serverMe.cds;

    // 仅当服务端处于施法/受击/KO 时接管动画状态；常规走位/跳跃与刚起手的本地蓄力保留零延迟动作
    if (serverMe.state === "cast" || serverMe.state === "hit" || serverMe.state === "ko") {
      predMe.state = serverMe.state;
    } else if (!localFreshCharge && (predMe.state === "cast" || predMe.state === "hit" || predMe.state === "ko")) {
      predMe.state = !predMe.onGround ? "jump" : (Math.abs(predMe.vx) > 8 ? "move" : "idle");
    }
  }

  // 2) 其他玩家：更新平滑插值目标
  const aliveRemoteIds = new Set();
  for (const f of fighters) {
    if (!f || f.userId === myUser.userId) continue;
    aliveRemoteIds.add(f.userId);
    const prev = remoteSmooth.get(f.userId);
    if (!prev || Math.hypot(f.x - prev.x, f.y - prev.y) > 120) {
      remoteSmooth.set(f.userId, { x: f.x, y: f.y, tx: f.x, ty: f.y, vx: f.vx || 0, vy: f.vy || 0 });
    } else {
      prev.tx = f.x;
      prev.ty = f.y;
      prev.vx = f.vx || 0;
      prev.vy = f.vy || 0;
    }
  }
  for (const uid of remoteSmooth.keys()) {
    if (!aliveRemoteIds.has(uid)) remoteSmooth.delete(uid);
  }

  // 3) 飞行弹道：平滑推进插值
  const aliveProjIds = new Set();
  for (const pr of (payload.projectiles || [])) {
    aliveProjIds.add(pr.id);
    const prev = projSmooth.get(pr.id);
    if (!prev || Math.abs(pr.x - prev.x) > 140) {
      projSmooth.set(pr.id, { x: pr.x, y: pr.y, tx: pr.x, ty: pr.y, vx: pr.vx || 0 });
    } else {
      prev.tx = pr.x;
      prev.ty = pr.y;
      prev.vx = pr.vx || 0;
    }
  }
  for (const pid of projSmooth.keys()) {
    if (!aliveProjIds.has(pid)) projSmooth.delete(pid);
  }
}

function handleServerWsMessage(msg) {
  const { type, payload } = msg || {};
  if (type === "magepk_locked") { setLocked(!!payload?.locked, payload?.message); return; }
  if (type === "magepk_error") { showBanner(payload?.message || "操作失败", 2200); return; }
  if (type === "magepk_lobby_state") { renderLobbyModal(payload); return; }
  if (type === "magepk_room_left") { onlineRoom = null; myOnlineSide = 0; resetOnlineSmoothing(); gameMode = "practice"; syncModeButtons(); syncRoomBanner(); return; }
  if (type === "magepk_room_state") {
    const switchedRoom = !onlineRoom || onlineRoom.roomId !== payload.roomId;
    if (switchedRoom) resetOnlineSmoothing();
    if (!switchedRoom && payload.scores === undefined && onlineRoom?.scores) {
      payload.scores = onlineRoom.scores;
    }
    onlineRoom = payload;
    gameMode = "online";
    if (payload.mode === "battlefield") {
      myOnlineSide = (payload.fighters || []).some((f) => f.userId === myUser.userId) ? 1 : 0;
      for (const f of (payload.fighters || [])) {
        if (f?.element) preloadElementSpells(f.element);
      }
    } else {
      if (payload.p1?.userId === myUser.userId) myOnlineSide = 1;
      else if (payload.p2?.userId === myUser.userId) myOnlineSide = 2;
      else myOnlineSide = 0;
      if (payload.p1?.element) preloadElementSpells(payload.p1.element);
      if (payload.p2?.element) preloadElementSpells(payload.p2.element);
    }
    reconcileOnlineSnapshot(payload);
    document.getElementById("lobby-modal").classList.remove("open");
    syncModeButtons();
    syncRoomBanner();
    return;
  }
  if (type === "magepk_event") {
    if (!onlineRoom || payload.roomId !== onlineRoom.roomId) return;
    handleBattleEvent(payload);
  }
}

function setLocked(locked, msg) {
  isLocked = locked;
  if (msg) document.getElementById("lock-msg").textContent = msg;
  document.getElementById("lock-overlay").classList.toggle("open", locked);
  if (locked) {
    keys.left = keys.right = keys.jump = keys.down = keys.holdTier2 = false;
    queuedJumpTap = false;
    onlineRoom = null; myOnlineSide = 0;
    resetOnlineSmoothing();
  }
  syncRenderLoop();
}

function autoEnterBattlefieldIfReady() {
  if (!isEmbeddedInChatroom || !isActive || isLocked || userChosePractice) return;
  if (!myUser?.userId || myUser.userId === "local_guest") return;
  if (gameMode === "online" && onlineRoom) return;
  sendWs("magepk_bf_join", { element: p1Local.element });
}

window.addEventListener("message", (event) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data || {};
  if (data.type === "MAGEPK_INIT" && data.user) {
    myUser = data.user;
    p1Local.username = myUser.username || "贵族法师";
    sendWs("magepk_lobby_sub", {});
    autoEnterBattlefieldIfReady();
  } else if (data.type === "MAGEPK_WS_EVENT" && data.message) {
    handleServerWsMessage(data.message);
  } else if (data.type === "MAGEPK_GAME_LOCKED") {
    setLocked(!!data.locked, data.locked ? "老师已暂停【贵族魔法PK场】，当前对战已冻结。" : "");
    if (!data.locked) autoEnterBattlefieldIfReady();
  } else if (data.type === "MAGEPK_SET_ACTIVE") {
    isActive = !!data.active;
    if (isActive && !isLocked) {
      userChosePractice = false;
      sendWs("magepk_lobby_sub", {});
      autoEnterBattlefieldIfReady();
    } else if (!isActive) {
      keys.left = keys.right = keys.jump = keys.down = keys.holdTier2 = false;
      queuedJumpTap = false;
      onlineRoom = null;
      myOnlineSide = 0;
      resetOnlineSmoothing();
      userChosePractice = false;
    }
    syncRenderLoop();
  } else if (data.type === "MAGEPK_SET_MUTE") {
    muted = !!data.muted;
  }
});

// ---- 弹道 / 雷电光束 / 撞击爆裂 / 星环 / 异常状态绘制（全部直接用世界坐标！）
function drawProjectile(p, pr) {
  const theme = ELEMENT_THEMES[pr.element] || ELEMENT_THEMES.fire;
  const C = theme.c;
  const x = Math.round(pr.x), y = Math.round(pr.y);
  const f = pr.facing || 1;
  const r = (pr.tier >= 2 ? 7.5 : 4.8) + (pr.chargeRatio || 0) * 4.2;

  p.place(x, y, false);
  p.glow(0, 0, r * 3.4, C[3], pr.tier >= 2 ? 0.65 : 0.45);

  if (pr.element === "fire") {
    for (let k = 1; k <= 4; k++) {
      const tx = -f * k * (r * 0.72), ty = Math.sin(clock * 24 + k * 2) * 1.8;
      p.circle(tx, ty, Math.max(1.5, r * (1 - k * 0.2)), k < 3 ? C[2] : C[1], 0.85);
    }
    p.circle(0, 0, r, C[2], 1);
    p.circle(f * 1.2, -0.5, r * 0.68, C[3], 1);
    p.circle(f * 1.6, -0.8, r * 0.38, C[5], 1);
  } else if (pr.element === "ice") {
    const len = 14 + r;
    p.tri(f * len * 0.6, 0, -f * len * 0.55, -r * 0.65, -f * len * 0.55, r * 0.65, C[2], 1);
    p.tri(f * len * 0.48, 0, -f * len * 0.35, -r * 0.36, -f * len * 0.35, r * 0.36, C[4], 1);
    p.line(-f * len * 0.9, 0, f * len * 0.55, 0, C[5], 0.95);
  } else if (pr.element === "lightning") {
    p.circle(0, 0, r * 1.05, C[2], 0.95);
    p.circle(0, 0, r * 0.68, C[4], 1);
    p.circle(0, 0, r * 0.36, C[5], 1);
    for (let i = 0; i < 5; i++) {
      const ang = clock * 14 + i * (TAU / 5);
      const lx = Math.cos(ang) * (r * 1.85), ly = Math.sin(ang) * (r * 1.85);
      p.line(0, 0, lx * 0.55 + Math.sin(clock * 30 + i) * 3, ly * 0.55, C[4], 0.9);
      p.line(lx * 0.55, ly * 0.55, lx, ly, C[5], 0.85);
    }
  } else if (pr.element === "earth") {
    p.circle(0, 0, r * 1.05, C[0], 1);
    p.circle(-0.6, -0.6, r * 0.82, C[2], 1);
    p.circle(-1.2, -1.2, r * 0.45, C[3], 1);
    p.dot(-f * r * 1.5, 1, C[1], 0.8);
    p.dot(-f * r * 2.2, -1, C[2], 0.65);
  } else if (pr.element === "wind") {
    const arcR = r * 1.65;
    const a0 = f > 0 ? -1.15 : Math.PI - 1.15, a1 = f > 0 ? 1.15 : Math.PI + 1.15;
    p.arc(-f * r * 0.5, 0, arcR, 3.2, a0, a1, C[2], 0.95);
    p.arc(-f * r * 0.4, 0, arcR, 1.8, a0 + 0.15, a1 - 0.15, C[4], 1);
    p.arc(-f * r * 0.3, 0, arcR, 0.9, a0 + 0.35, a1 - 0.35, C[5], 1);
  } else if (pr.element === "water") {
    p.circle(-f * r * 0.9, 0, r * 0.72, C[1], 0.85);
    p.circle(0, 0, r, C[2], 1);
    p.circle(f * 1, -1, r * 0.58, C[3], 1);
    p.circle(f * 1.5, -1.6, r * 0.28, C[5], 1);
  } else if (pr.element === "holy") {
    const len = 18;
    p.line(-f * len, 0, f * len * 0.75, 0, C[3], 1);
    p.line(-f * len * 0.8, -1, f * len * 0.6, 0, C[5], 1);
    p.line(-f * len * 0.8, 1, f * len * 0.6, 0, C[5], 1);
    p.tri(f * len * 0.85, 0, f * 4, -4, f * 4, 4, C[4], 1);
    p.line(-f * len * 0.9, -4, -f * len * 0.4, 0, C[4], 0.9);
    p.line(-f * len * 0.9, 4, -f * len * 0.4, 0, C[4], 0.9);
  } else {
    p.circle(-f * r * 0.9, Math.sin(clock * 18) * 1.5, r * 0.7, C[1], 0.8);
    p.circle(0, 0, r * 1.05, C[2], 1);
    p.circle(0, 0, r * 0.58, C[0], 1);
    p.arc(0, 0, r * 1.2, 1.2, clock * 10, clock * 10 + 3.2, C[4], 0.9);
  }
}

function drawBeam(p, b) {
  const u = clamp(b.age / b.life, 0, 1);
  const fade = 1 - u;
  const C = (ELEMENT_THEMES[b.element] || ELEMENT_THEMES.lightning).c;
  p.place(0, 0, false);
  const steps = 16;
  let px = b.x0, py = b.y;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const nx = lerp(b.x0, b.x1, t);
    const ny = b.y + (i === steps ? 0 : Math.sin(clock * 70 + i * 3.7) * 9 * (1 - u * 0.5));
    p.beam(px, py, nx, ny, 4.5 * fade + 1, C[2], 0.9 * fade);
    p.beam(px, py, nx, ny, 2.2 * fade + 0.6, C[4], fade);
    p.line(px, py, nx, ny, C[5], fade);
    if (i % 3 === 0) {
      p.glow(nx, ny, 22, C[3], 0.45 * fade);
      p.line(nx, ny, nx + (i % 2 ? 10 : -10), ny + (i % 2 ? -12 : 12), C[4], 0.7 * fade);
    }
    px = nx; py = ny;
  }
  p.circle(b.x1, b.y, 8 * fade, C[4], fade);
  p.circle(b.x1, b.y, 4 * fade, C[5], fade);
}

function drawBurst(p, b) {
  const u = clamp(b.age / b.life, 0, 1);
  const fade = 1 - u;
  const C = (ELEMENT_THEMES[b.element] || ELEMENT_THEMES.fire).c;
  const r = b.radius * ease.outCubic(u);
  p.place(b.x, b.y, false);
  p.glow(0, 0, r * 1.9, C[3], 0.55 * fade);
  if (u < 0.42) {
    const cr = b.radius * 0.55 * (1 - u * 1.6);
    if (cr > 1) { p.circle(0, 0, cr, C[3], 0.95); p.circle(0, 0, cr * 0.55, C[5], 1); }
  }
  p.ring(0, 0, r, Math.max(1.2, 3.2 * fade), C[3], 0.9 * fade);
  if (b.tier >= 2) p.ring(0, 0, r * 0.68, Math.max(1, 2.2 * fade), C[4], 0.85 * fade);
  const sparks = b.tier >= 2 ? 12 : 8;
  for (let i = 0; i < sparks; i++) {
    const ang = (i / sparks) * TAU + (i % 2 ? 0.25 : 0);
    const d = r * (0.65 + (i % 3) * 0.22);
    p.circle(Math.cos(ang) * d, Math.sin(ang) * d, (b.tier >= 2 ? 1.8 : 1.3) * fade, i % 2 ? C[4] : C[2], fade);
  }
}

function drawFighterOverlays(p, f) {
  if (!f || f.state === "ko") return;
  const fx = Math.round(f.x), fy = Math.round(f.y);

  // 拾取中路狂暴星核光环
  if (f.powerBuffTimer > 0) {
    p.place(fx, fy - 24, false);
    p.glow(0, 0, 26, hex("#d580ff"), 0.32);
    p.arc(0, 0, 23, 1.2, -clock * 3.2, -clock * 3.2 + 2.4, hex("#ffe28a"), 0.82);
  }
  if (f.shield > 0) {
    p.place(fx, fy - 24, false);
    const col = f.element === "holy" ? hex("#ffe680") : hex("#e8b954");
    p.arc(0, 0, 20, 1.4, clock * 1.8, clock * 1.8 + 2.2, col, 0.74);
    p.arc(0, 0, 20, 1.4, clock * 1.8 + Math.PI, clock * 1.8 + Math.PI + 2.2, col, 0.74);
  }
  if (f.freezeTimer > 0) {
    p.place(fx, fy, false);
    p.glow(0, -24, 30, hex("#7ae2ff"), 0.42);
    p.tri(-14, 0, 14, 0, 0, -48, hex("#4cb5eb"), 0.42);
    p.line(-13, -1, -7, -40, hex("#dbf7ff"), 0.9);
    p.line(13, -1, 7, -40, hex("#dbf7ff"), 0.9);
    p.line(-7, -40, 0, -49, hex("#ffffff"), 0.95);
    p.line(7, -40, 0, -49, hex("#ffffff"), 0.95);
  } else if (f.frostMeter > 15) {
    p.place(fx, fy, false);
    p.ellipse(0, 0, 14 * (f.frostMeter / 100), 3.6, hex("#8ce8ff"), 0.55);
  }
  if (f.burnStacks > 0) {
    p.place(fx, fy, false);
    for (let i = 0; i < f.burnStacks + 2; i++) {
      const phase = (clock * 3.2 + i * 0.37) % 1;
      p.circle(Math.sin(clock * 8 + i * 2.1) * 9, -8 - phase * 32, 1.6 * (1 - phase * 0.5), phase < 0.4 ? hex("#fff09c") : hex("#ff6224"), 0.88);
    }
  }
  if (f.shockTimer > 0 || f.stunTimer > 0) {
    p.place(fx, fy - 24, false);
    for (let i = 0; i < 3; i++) {
      const a = clock * 12 + i * 2.1;
      p.line(Math.cos(a) * 10, Math.sin(a) * 14, Math.cos(a + 0.5) * 15, Math.sin(a + 0.5) * 16, hex("#a8e6ff"), 0.85);
    }
  }
  if (f.slowTimer > 0 && f.freezeTimer <= 0) {
    p.place(fx, fy, false);
    p.ellipse(0, 0, 15, 3.8, hex("#9b4dff"), 0.45);
  }
  if (f.soakedTimer > 0) {
    p.place(fx, fy, false);
    const dy = (clock * 24) % 24;
    p.dot(-6, -34 + dy, hex("#67d0ff"), 0.85);
    p.dot(7, -26 + ((dy + 12) % 24), hex("#67d0ff"), 0.85);
  }

  // 2 阶蓄力进度条 + 立体落点准星环（自动吸附到目标所在平台或主地面！）
  if (f.state === "cast" && f.castCharging) {
    const spec = getSpellSpec(f.element, 2);
    const C = (ELEMENT_THEMES[f.element] || ELEMENT_THEMES.fire).c;
    const u = clamp(f.chargeRatio || 0, 0, 1);

    p.place(fx, fy - 56, false);
    p.rect(-14, -2, 28, 4, hex("#121726"), 0.9);
    p.rect(-13, -1, Math.max(1, Math.round(26 * u)), 2, u >= 0.95 ? hex("#fff2a6") : C[3], 1);

    if (spec.behavior === "zone") {
      const ax = Math.round(f.aimX || (f.x + f.facing * 160));
      const ay = Math.round(f.aimY || WORLD.groundY);
      const rx = Math.round(lerp(spec.radius || 54, spec.radiusMax || 80, u) * 0.55);
      p.place(ax, ay, false);
      p.glow(0, -1, rx * 1.2, C[3], 0.28 + u * 0.25);
      for (let i = 0; i < 20; i++) {
        const a0 = (i / 20) * TAU + clock * 2.4, a1 = ((i + 0.55) / 20) * TAU + clock * 2.4;
        p.line(Math.cos(a0) * rx, Math.sin(a0) * (rx * 0.28), Math.cos(a1) * rx, Math.sin(a1) * (rx * 0.28), u >= 0.95 ? C[5] : C[4], 0.9);
      }
      p.line(0, -14, 0, -2, C[4], 0.85);
    } else {
      const tipX = f.x + f.facing * 26;
      const maxD = lerp(spec.rangeMin || 260, spec.rangeMax || 640, u);
      const endX = clamp(tipX + f.facing * maxD, WORLD.minX, WORLD.maxX);
      p.place(0, 0, false);
      for (let i = 0; i < 12; i++) {
        p.dot(lerp(tipX, endX, i / 12), f.y - 38, u >= 0.95 ? C[5] : C[3], 0.65);
      }
      p.circle(endX, f.y - 38, 3.2, C[4], 0.85);
    }
  }
}

// ---- 智能稳态镜头更新（跟踪 60/120Hz 预测渲染坐标 + 平滑前瞻，彻底告别抽搐拉扯！）
function updateCamera(fighters, dt) {
  const me = fighters.find((f) => f && f.userId === myUser.userId) || getControlledFighter() || fighters[0];
  if (!me) return;
  const lookSmooth = 1 - Math.exp(-5.5 * dt);
  cam.lookAhead = lerp(cam.lookAhead, (me.facing || 1) * 36, lookSmooth);
  let targetCx = me.x + cam.lookAhead;
  let targetCy = me.y - 54;

  // 仅 1v1 / 演武双人且在同框距离内时居中兼顾双方；多人大战场丝滑锁定自己
  if ((!onlineRoom || onlineRoom.mode !== "battlefield") && fighters.length === 2) {
    const other = fighters[0] === me ? fighters[1] : fighters[0];
    if (other && Math.abs(other.x - me.x) <= 520) {
      targetCx = (me.x + other.x) * 0.5;
      targetCy = (me.y + other.y) * 0.5 - 54;
    }
  }

  const desiredX = clamp(targetCx - VIEW_W * 0.5, 0, WORLD.width - VIEW_W);
  const desiredY = clamp(targetCy - VIEW_H * 0.52, 0, WORLD.height - VIEW_H);
  const smooth = 1 - Math.exp(-10.5 * dt);
  cam.x = lerp(cam.x, desiredX, smooth);
  cam.y = lerp(cam.y, desiredY, smooth);
}

// ---- UI 绑定
function buildElementBar() {
  const bar = document.getElementById("element-bar");
  bar.innerHTML = "";
  ELEMENT_LIST.forEach((el) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "el-btn";
    btn.dataset.el = el.id;
    btn.title = `${el.name}（${el.title}）：${el.trait}`;
    btn.innerHTML = `<span class="el-dot" style="background:${el.color}"></span>${el.badge}`;
    btn.onclick = () => selectMyElement(el.id);
    bar.appendChild(btn);
  });
}

function getControlledFighter() {
  if (gameMode === "online" && onlineRoom) {
    if (onlineRoom.mode === "battlefield") {
      const list = onlineRoom.fighters || [];
      return list.find((f) => f.userId === myUser.userId) || list[0] || null;
    }
    if (myOnlineSide === 1) return onlineRoom.p1;
    if (myOnlineSide === 2) return onlineRoom.p2;
    return onlineRoom.p1;
  }
  return p1Local;
}

function selectMyElement(elId) {
  preloadElementSpells(elId);
  const spec = ELEMENT_SPECS[elId];
  if (gameMode === "online" && onlineRoom) {
    if (onlineRoom.mode !== "battlefield" && (onlineRoom.status === "fighting" || onlineRoom.status === "countdown")) {
      showBanner("1v1 对局进行中无法更换主属性", 1200);
      return;
    }
    sendWs("magepk_select_element", { element: elId });
    showBanner(`已切换主属性：${spec.name} · ${spec.title}`, 1400);
  } else {
    p1Local.element = elId;
    showBanner(`${spec.name} · ${spec.title}｜${spec.trait}`, 1900);
  }
  refreshSkillBar();
}

function refreshSkillBar() {
  const f = getControlledFighter();
  if (!f) return;
  const spec = ELEMENT_SPECS[f.element] || ELEMENT_SPECS.fire;
  document.querySelectorAll(".el-btn").forEach((b) => b.classList.toggle("active", b.dataset.el === spec.id));
  document.getElementById("sk-1-name").textContent = spec.spells[1].name;
  document.getElementById("sk-1").title = spec.spells[1].hint;
  document.getElementById("sk-2-name").textContent = spec.spells[2].name;
  document.getElementById("sk-2").title = spec.spells[2].hint;
  document.getElementById("sk-3-name").textContent = spec.spells[3].name;
  document.getElementById("sk-3").title = spec.spells[3].hint;
  const traitEl = document.getElementById("my-trait-chip");
  if (traitEl) traitEl.textContent = `${spec.badge}特性：${spec.trait}`;

  for (const t of [1, 2, 3, 4]) {
    const btn = document.getElementById(`sk-${t}`);
    const cdEl = document.getElementById(`sk-${t}-cd`);
    const cd = f.cds?.[t] || 0;
    btn.classList.toggle("on-cd", cd > 0.05);
    cdEl.textContent = cd > 0.05 ? `${cd.toFixed(1)}s` : "";
    if (t === 4) btn.classList.toggle("ready", (f.ult || 0) >= 100 && cd <= 0.05);
  }
  const dashBtn = document.getElementById("sk-dash");
  const dashCdEl = document.getElementById("sk-dash-cd");
  const dcd = f.dashCd || 0;
  dashBtn.classList.toggle("on-cd", dcd > 0.05);
  dashCdEl.textContent = dcd > 0.05 ? `${dcd.toFixed(1)}s` : "";

  const ptBtn = document.getElementById("sk-portal");
  const ptCdEl = document.getElementById("sk-portal-cd");
  if (ptBtn && ptCdEl) {
    const pcd = f.portalCd || 0;
    ptBtn.classList.toggle("on-cd", pcd > 0.05);
    ptCdEl.textContent = pcd > 0.05 ? `${pcd.toFixed(1)}s` : "";
  }
}

function updateFighterHud(prefix, f) {
  const statusEl = document.getElementById(`${prefix}-status-tags`);
  if (!f) {
    const isBf = gameMode === "online" && onlineRoom?.mode === "battlefield";
    const badge = document.getElementById(`${prefix}-el-badge`);
    if (badge) { badge.textContent = isBf ? "待命" : "空位"; badge.style.background = "#475569"; }
    document.getElementById(`${prefix}-name`).textContent = isBf ? "等待更多同学加入战场..." : "等待加入...";
    document.getElementById(`${prefix}-hp-bar`).style.width = "0%";
    document.getElementById(`${prefix}-hp-text`).textContent = "-";
    document.getElementById(`${prefix}-mp-bar`).style.width = "0%";
    document.getElementById(`${prefix}-mp-text`).textContent = "MP -";
    const ultBar = document.getElementById(`${prefix}-ult-bar`);
    ultBar.style.width = "0%";
    ultBar.classList.remove("ready");
    document.getElementById(`${prefix}-ult-text`).textContent = "奥义 -";
    if (statusEl) statusEl.innerHTML = "";
    return;
  }
  const spec = ELEMENT_SPECS[f.element] || ELEMENT_SPECS.fire;
  const badge = document.getElementById(`${prefix}-el-badge`);
  badge.textContent = `${spec.badge} · ${spec.title}`;
  badge.style.background = spec.color;
  document.getElementById(`${prefix}-name`).textContent = f.username + (f.ready && gameMode === "online" && onlineRoom?.status === "waiting" ? " ✓已准备" : "");

  const maxHp = f.maxHp || 200;
  document.getElementById(`${prefix}-hp-bar`).style.width = `${clamp((f.hp / maxHp) * 100, 0, 100)}%`;
  document.getElementById(`${prefix}-hp-text`).textContent = f.shield > 0
    ? `${Math.round(f.hp)} (+${Math.round(f.shield)}盾) / ${maxHp}`
    : `${Math.round(f.hp)} / ${maxHp}`;
  document.getElementById(`${prefix}-mp-bar`).style.width = `${clamp((f.mp / (f.maxMp || 100)) * 100, 0, 100)}%`;
  document.getElementById(`${prefix}-mp-text`).textContent = `MP ${Math.round(f.mp)}`;
  const ultPct = clamp(f.ult || 0, 0, 100);
  const ultBar = document.getElementById(`${prefix}-ult-bar`);
  ultBar.style.width = `${ultPct}%`;
  ultBar.classList.toggle("ready", ultPct >= 100);
  document.getElementById(`${prefix}-ult-text`).textContent = `奥义 ${Math.round(ultPct)}%`;

  if (statusEl) {
    const tags = [];
    if (f.powerBuffTimer > 0) tags.push(`<span class="st-tag" style="color:#e5a3ff;">🟣 狂暴 ${f.powerBuffTimer.toFixed(1)}s</span>`);
    if (f.shield > 0) tags.push(`<span class="st-tag" style="color:#ffe28a;">🛡 护盾 ${Math.round(f.shield)}</span>`);
    if (f.burnStacks > 0) tags.push(`<span class="st-tag" style="color:#ff864c;">🔥 灼烧×${f.burnStacks}</span>`);
    if (f.freezeTimer > 0) tags.push(`<span class="st-tag" style="color:#8ce8ff;">❄ 冰冻 ${f.freezeTimer.toFixed(1)}s</span>`);
    else if (f.frostMeter > 10) tags.push(`<span class="st-tag" style="color:#8ce8ff;">❄ 寒霜 ${Math.round(f.frostMeter)}%</span>`);
    if (f.stunTimer > 0) tags.push(`<span class="st-tag" style="color:#ffe07d;">⚡ 眩晕</span>`);
    if (f.shockTimer > 0) tags.push(`<span class="st-tag" style="color:#a8b4ff;">⚡ 感电</span>`);
    if (f.soakedTimer > 0) tags.push(`<span class="st-tag" style="color:#6ad4ff;">💧 潮湿</span>`);
    if (f.slowTimer > 0 && f.freezeTimer <= 0) tags.push(`<span class="st-tag" style="color:#c792ff;">🌑 减速</span>`);
    statusEl.innerHTML = tags.join("");
  }
}

function syncModeButtons() {
  const isBf = gameMode === "online" && onlineRoom?.mode === "battlefield";
  const isDuel = gameMode === "online" && onlineRoom?.mode !== "battlefield";
  document.getElementById("btn-mode-practice").classList.toggle("active", gameMode === "practice");
  document.getElementById("btn-join-bf")?.classList.toggle("active", isBf);
  document.getElementById("btn-open-lobby").classList.toggle("active", isDuel);
  document.getElementById("practice-tools").style.display = gameMode === "practice" ? "flex" : "none";
}

function syncRoomBanner() {
  const banner = document.getElementById("room-banner");
  const txt = document.getElementById("room-banner-text");
  const readyBtn = document.getElementById("btn-room-ready");
  if (gameMode !== "online" || !onlineRoom || onlineRoom.mode === "battlefield" || onlineRoom.status === "fighting") {
    banner.classList.remove("show");
    return;
  }
  banner.classList.add("show");
  const r = onlineRoom;
  if (r.status === "waiting") {
    const me = myOnlineSide === 1 ? r.p1 : myOnlineSide === 2 ? r.p2 : null;
    txt.textContent = !r.p2
      ? `房间【${r.title}】等待对手加入（可先切换主属性）`
      : `房间【${r.title}】双方已就位，点「准备决斗」开战！`;
    readyBtn.style.display = me ? "inline-block" : "none";
    readyBtn.textContent = me?.ready ? "取消准备" : "准备决斗";
  } else if (r.status === "countdown") {
    txt.textContent = `⚔️ 决斗倒计时：${r.countdown} ...`;
    readyBtn.style.display = "none";
  } else if (r.status === "finished") {
    txt.textContent = `👑 本局胜者：${r.winnerName || "平局"}`;
    readyBtn.style.display = myOnlineSide ? "inline-block" : "none";
    readyBtn.textContent = "再来一局";
  }
}

function renderLobbyModal(snap) {
  const bf = snap?.battlefield;
  const bfBtn = document.getElementById("btn-join-bf");
  if (bfBtn && bf) bfBtn.textContent = bf.count > 0 ? `⚔️ 多人大战场(${bf.count}/${bf.maxPlayers})` : "⚔️ 多人大战场";
  const bfMeta = document.getElementById("bf-lobby-meta");
  if (bfMeta && bf) {
    bfMeta.textContent = `当前 ${bf.count} / ${bf.maxPlayers} 人激战中 · 观战 ${bf.spectatorCount} · 3秒自动复活 · 随时换主属性`;
  }
  const listEl = document.getElementById("room-list");
  const rankEl = document.getElementById("rank-list");
  const rooms = snap?.rooms || [];
  if (!rooms.length) {
    listEl.innerHTML = '<div style="font-size:13px;color:#7d8cad;padding:12px 0;">暂无进行中的 1v1 擂台，可先点上方加入多人大战场，或右上角创建单挑！</div>';
  } else {
    listEl.innerHTML = "";
    rooms.forEach((r) => {
      const row = document.createElement("div");
      row.className = "room-row";
      const stLabel = r.status === "fighting" ? "🔥 对决中" : r.status === "countdown" ? "⏱ 倒计时" : r.status === "finished" ? "🏁 已结束" : "⏳ 等待中";
      const p1Txt = r.p1 ? `${r.p1.username}(${ELEMENT_SPECS[r.p1.element]?.badge || "火"})` : "空位";
      const p2Txt = r.p2 ? `${r.p2.username}(${ELEMENT_SPECS[r.p2.element]?.badge || "冰"})` : "空位";
      row.innerHTML = `<div class="room-info"><div class="r-title">${r.title}</div><div class="r-meta">${stLabel} · ${p1Txt} VS ${p2Txt} · 观战 ${r.spectatorCount}</div></div>`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill-btn " + (!r.p2 ? "active" : "");
      btn.textContent = !r.p2 ? "加入决斗" : "实时观战";
      btn.onclick = () => sendWs("magepk_room_join", { roomId: r.roomId, element: p1Local.element, spectate: !!r.p2 });
      row.appendChild(btn);
      listEl.appendChild(row);
    });
  }
  const ranks = snap?.leaderboard || [];
  rankEl.innerHTML = !ranks.length
    ? '<div style="font-size:12px;color:#7d8cad;padding:8px 0;">等待首场真人对决诞生胜者...</div>'
    : ranks.map((r, i) => `<div class="rank-row"><span>#${i + 1} ${r.username} (${ELEMENT_SPECS[r.element]?.badge || "火"})</span><span style="color:#f2cb61;font-weight:700;">${r.kills || 0}杀 · ${r.wins}胜</span></div>`).join("");
}

function joinBattlefield() {
  if (!isEmbeddedInChatroom) {
    showBanner("多人大战场请从聊天室大厅「贵族魔法 PK 场」进入联机！", 2200);
    return;
  }
  userChosePractice = false;
  sendWs("magepk_bf_join", { element: p1Local.element });
  document.getElementById("lobby-modal").classList.remove("open");
}

function switchToPractice(manual = false) {
  if (manual) userChosePractice = true;
  if (gameMode === "online" && onlineRoom) {
    sendWs(onlineRoom.mode === "battlefield" ? "magepk_bf_leave" : "magepk_room_leave", {});
    onlineRoom = null; myOnlineSide = 0;
    resetOnlineSmoothing();
  }
  gameMode = "practice";
  syncModeButtons();
  syncRoomBanner();
}

buildElementBar();
syncModeButtons();
document.getElementById("btn-mode-practice").onclick = () => switchToPractice(true);
document.getElementById("btn-join-bf")?.addEventListener("click", joinBattlefield);
document.getElementById("btn-modal-join-bf")?.addEventListener("click", joinBattlefield);
document.getElementById("btn-open-lobby").onclick = () => {
  sendWs("magepk_lobby_sub", {});
  document.getElementById("lobby-modal").classList.add("open");
};
document.getElementById("btn-close-lobby").onclick = () => document.getElementById("lobby-modal").classList.remove("open");
document.getElementById("btn-create-room").onclick = () => sendWs("magepk_room_create", { element: p1Local.element });
document.getElementById("btn-room-ready").onclick = () => {
  if (onlineRoom?.status === "finished") sendWs("magepk_rematch", {});
  else sendWs("magepk_ready", {});
};
document.getElementById("btn-room-leave").onclick = switchToPractice;

document.getElementById("btn-toggle-ai").onclick = (e) => {
  aiEnabled = !aiEnabled;
  e.currentTarget.classList.toggle("active", aiEnabled);
  e.currentTarget.textContent = aiEnabled ? "AI对打中" : "木桩靶";
  p2Local.username = aiEnabled ? "宫廷 AI 陪练" : "宫廷演武靶";
  showBanner(aiEnabled ? "AI 贵族法师已激活（会跳台抢宝珠+蓄力！），开始切磋！" : "已切换为站桩演武靶", 1500);
};
document.getElementById("btn-fill-ult").onclick = () => {
  p1Local.ult = 100; p1Local.mp = 100; p1Local.cds = { 1: 0, 2: 0, 3: 0, 4: 0 };
  showBanner("魔力与超位奥义已充满！按 U / 4 释放苍穹星陨断罪", 1500);
};

document.getElementById("sk-1").onclick = () => requestCast(1);
document.getElementById("sk-3").onclick = () => requestCast(3);
document.getElementById("sk-4").onclick = () => requestCast(4);
document.getElementById("sk-dash").onclick = requestDash;
document.getElementById("sk-portal")?.addEventListener("click", requestInteract);

const sk2Btn = document.getElementById("sk-2");
sk2Btn.addEventListener("pointerdown", (e) => { e.preventDefault(); keys.holdTier2 = true; });
const releaseSk2 = () => { keys.holdTier2 = false; };
sk2Btn.addEventListener("pointerup", releaseSk2);
sk2Btn.addEventListener("pointerleave", releaseSk2);
sk2Btn.addEventListener("pointercancel", releaseSk2);

function bindHold(id, prop, onPress) {
  const el = document.getElementById(id);
  if (!el) return;
  const down = (e) => { e.preventDefault(); keys[prop] = true; if (onPress) onPress(); };
  const up = (e) => { e.preventDefault(); keys[prop] = false; };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointerleave", up);
  el.addEventListener("pointercancel", up);
}
bindHold("pad-left", "left");
bindHold("pad-right", "right");
bindHold("pad-jump", "jump", () => { queuedJumpTap = true; });
bindHold("pad-down", "down");

window.addEventListener("keydown", (e) => {
  if (isLocked) return;
  const code = e.code;
  if (code === "KeyA" || code === "ArrowLeft") keys.left = true;
  else if (code === "KeyD" || code === "ArrowRight") keys.right = true;
  else if (code === "KeyW" || code === "ArrowUp") {
    if (!e.repeat && !keys.jump) queuedJumpTap = true;
    keys.jump = true;
  }
  else if (code === "KeyS" || code === "ArrowDown") keys.down = true;
  else if (code === "ShiftLeft" || code === "ShiftRight" || code === "Space") { e.preventDefault(); if (!e.repeat) requestDash(); }
  else if (code === "KeyE") { if (!e.repeat) requestInteract(); }
  else if (code === "KeyK" || code === "Digit2") { keys.holdTier2 = true; }
  else if (!e.repeat) {
    if (code === "KeyJ" || code === "Digit1") requestCast(1);
    else if (code === "KeyL" || code === "Digit3") requestCast(3);
    else if (code === "KeyU" || code === "Digit4") requestCast(4);
  }
});
window.addEventListener("keyup", (e) => {
  const code = e.code;
  if (code === "KeyA" || code === "ArrowLeft") keys.left = false;
  else if (code === "KeyD" || code === "ArrowRight") keys.right = false;
  else if (code === "KeyW" || code === "ArrowUp") keys.jump = false;
  else if (code === "KeyS" || code === "ArrowDown") keys.down = false;
  else if (code === "KeyK" || code === "Digit2") keys.holdTier2 = false;
});
window.addEventListener("blur", () => { keys.left = keys.right = keys.jump = keys.down = keys.holdTier2 = false; });

// ---- 主渲染循环（支持大地图世界坐标裁剪 + 视差背景 + 机关 + 迷你小地图）
function drawFighterToFrame(p, f, seed) {
  if (!f) return;
  const pose = computeFighterPose(f, clock);
  const flip = f.facing < 0;
  // 投影贴在脚下最近的支撑平台/地面上
  const shadowY = SIM.findSurfaceY(f.x, f.y);
  const heightAbove = Math.max(0, shadowY - f.y);
  p.place(Math.round(f.x), Math.round(shadowY), false);
  const shadowRx = Math.max(4.5, 10.5 - heightAbove * 0.055);
  p.ellipse(0, 0, shadowRx, 2.4, hex("#0a0814"), Math.max(0.15, 0.42 - heightAbove * 0.002));

  p.place(Math.round(f.x), Math.round(f.y), flip);
  drawFighterNobleAuraBack(p, pose, f.element, seed);
  drawFighterMage(p, pose, f.element, f.costume || (f.side === 1 ? "royal" : "crimson"), 1);
  drawFighterNobleAuraFront(p, pose, f.element, seed);
  drawFighterStaffCharge(p, pose, f.element, seed);
  drawFighterOverlays(p, f);
}

let lastTs = 0;
let rafId = 0;

function shouldRunLoop() {
  return isActive && !isLocked && !document.hidden;
}

function stopRenderLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

function syncRenderLoop() {
  if (shouldRunLoop()) {
    if (!rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(loop);
    }
  } else {
    stopRenderLoop();
  }
}

document.addEventListener("visibilitychange", syncRenderLoop);

function loop(ts) {
  rafId = 0;
  if (!shouldRunLoop()) return;
  if (!lastTs) lastTs = ts;
  const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
  lastTs = ts;

  if (isActive && !isLocked) {
    clock += dt;
    if (gameMode === "practice") stepPractice(dt);
    else stepOnlineInput(dt);

    const isBf = gameMode === "online" && onlineRoom?.mode === "battlefield";
    const rawFighters = gameMode === "online"
      ? (isBf ? (onlineRoom?.fighters || []) : [onlineRoom?.p1, onlineRoom?.p2].filter(Boolean))
      : [p1Local, p2Local];
    const fighters = gameMode === "online"
      ? rawFighters.map((ft) => {
          if (!ft) return ft;
          if (ft.userId === myUser.userId && predMe) {
            return { ...predMe, x: predMe.x + predErr.x, y: predMe.y + predErr.y };
          }
          const sm = remoteSmooth.get(ft.userId);
          return sm ? { ...ft, x: sm.x, y: sm.y } : ft;
        })
      : rawFighters;
    const activeZones = gameMode === "online" ? (onlineRoom?.zones || []) : localBattle.zones;
    const rawProjs = gameMode === "online" ? (onlineRoom?.projectiles || []) : localBattle.projectiles;
    const activeProjs = gameMode === "online"
      ? rawProjs.map((pr) => {
          const ps = projSmooth.get(pr.id);
          return ps ? { ...pr, x: ps.x, y: ps.y } : pr;
        })
      : rawProjs;
    const activeOrb = gameMode === "online" ? (onlineRoom?.orb || null) : localBattle.orb;
    const orbTimer = gameMode === "online" ? 0 : localBattle.orbTimer;

    // 联机模式也补齐瞬步残影
    if (gameMode === "online") {
      for (const ft of fighters) {
        if (ft && ft.dashTimer > 0 && Math.floor(clock * 45) % 2 === 0) {
          afterImages.push({ x: ft.x, y: ft.y, facing: ft.facing, element: ft.element, costume: ft.costume, pose: computeFighterPose(ft, clock), age: 0, life: 0.20 });
        }
      }
    }

    updateCamera(fighters, dt);

    for (let i = activeZoneFx.length - 1; i >= 0; i--) {
      const zf = activeZoneFx[i];
      const liveZ = activeZones.find((z) => z.id === zf.zoneId);
      if (liveZ) { zf.fx.options.x = Math.round(liveZ.x); zf.fx.options.y = Math.round(liveZ.y); }
      zf.fx.update(dt);
      if (zf.fx.done()) activeZoneFx.splice(i, 1);
    }
    for (let i = activeBursts.length - 1; i >= 0; i--) {
      activeBursts[i].age += dt;
      if (activeBursts[i].age >= activeBursts[i].life) activeBursts.splice(i, 1);
    }
    for (let i = activeBeams.length - 1; i >= 0; i--) {
      activeBeams[i].age += dt;
      if (activeBeams[i].age >= activeBeams[i].life) activeBeams.splice(i, 1);
    }
    for (let i = activeRings.length - 1; i >= 0; i--) {
      activeRings[i].age += dt;
      if (activeRings[i].age >= activeRings[i].life) activeRings.splice(i, 1);
    }
    for (let i = afterImages.length - 1; i >= 0; i--) {
      afterImages[i].age += dt;
      if (afterImages[i].age >= afterImages[i].life) afterImages.splice(i, 1);
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      floatingTexts[i].age += dt;
      floatingTexts[i].y -= 24 * dt;
      if (floatingTexts[i].age >= floatingTexts[i].life) floatingTexts.splice(i, 1);
    }
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    // 同步 pixelfx 离屏窗口原点到当前镜头坐标！
    const cx = Math.round(cam.x), cy = Math.round(cam.y);
    fxFrame.ox = cx;
    fxFrame.oy = cy;
    clearFrame(fxFrame);
    const p = painterFor(fxFrame);

    // 1) 动态大地图机关（火盆、上升气流、星界传送阵、中路魔力宝珠）
    mapRenderer.drawDynamicMapElements(p, clock, activeOrb, orbTimer, fighters);

    // 2) 瞬步残影 & 二段跳/传送阵星环
    for (const g of afterImages) {
      const a = 0.42 * (1 - g.age / g.life);
      p.place(Math.round(g.x), Math.round(g.y), g.facing < 0);
      drawFighterMage(p, g.pose, g.element, g.costume, a);
    }
    for (const rg of activeRings) {
      const u = clamp(rg.age / rg.life, 0, 1);
      const r = rg.maxR * ease.outCubic(u);
      p.place(rg.x, rg.y, false);
      p.ellipse(0, 0, r, r * 0.32, rg.color, 0.9 * (1 - u));
      p.glow(0, 0, r * 1.4, rg.color, 0.35 * (1 - u));
    }

    // 3) 全部贵族魔法师（支持 1v1 与最多 8 人大战场！）
    fighters.forEach((ft, idx) => drawFighterToFrame(p, ft, 11 + idx * 17));

    // 4) 实时飞行弹道 + 雷电光束 + 撞击爆裂 + 25套原版 pixelfx 区域大招
    for (const pr of activeProjs) drawProjectile(p, pr);
    for (const bm of activeBeams) drawBeam(p, bm);
    for (const bs of activeBursts) drawBurst(p, bs);
    for (const zf of activeZoneFx) zf.fx.draw(fxFrame);

    // 5) 纯 GPU 三层视差背景 + 零拷贝双通道硬件合成（零 getImageData 停顿，满帧 60/120 FPS！）
    mapRenderer.drawBackgroundToContext(ctx, cx, cy, VIEW_W, VIEW_H);
    fxColorCtx.putImageData(fxColorImg, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(fxColorCv, 0, 0);
    fxLightCtx.putImageData(fxLightImg, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(fxLightCv, 0, 0);
    ctx.restore();

    if (shakeTimer > 0) {
      canvas.style.transform = `translate(${((Math.random() - 0.5) * shakeAmp * 2).toFixed(1)}px, ${((Math.random() - 0.5) * shakeAmp * 2).toFixed(1)}px)`;
    } else if (canvas.style.transform) {
      canvas.style.transform = "";
    }

    // 6) 场景内清晰中文标注（蓄力音频渐强+满蓄力提示条、传送阵按键提示、中路宝珠名、伤害飘字）
    const me = fighters.find((f) => f && f.userId === myUser.userId) || getControlledFighter();
    if (me && me.castCharging && me.state !== "ko") {
      chargeSoundAcc += dt;
      if (chargeSoundAcc >= 0.16) {
        chargeSoundAcc = 0;
        const f0 = lerp(270, 620, me.chargeRatio || 0);
        playTone(f0, 0.11, "sine", 0.042, f0 * 1.14);
      }
      if ((me.chargeRatio || 0) >= 0.94 && !wasMaxCharged) {
        wasMaxCharged = true;
        playTone(880, 0.16, "triangle", 0.08, 1320);
        addFloatText(me.x, me.y - 68, "⚡ 满蓄力!", "#fff3a8", 13);
        shakeTimer = Math.max(shakeTimer, 0.08);
        shakeAmp = Math.max(shakeAmp, 1.4);
      }
    } else {
      chargeSoundAcc = 0;
      wasMaxCharged = false;
    }
    // 任意蓄力中的法师头顶显示直观魔导蓄力条（满蓄力金白闪光！）
    for (const ft of fighters) {
      if (!ft || !ft.castCharging || ft.state === "ko") continue;
      const sx = ft.x - cx, sy = ft.y - cy - (isBf ? 68 : 60);
      if (sx < -40 || sx > VIEW_W + 40) continue;
      const pct = clamp(ft.chargeRatio || 0, 0, 1);
      const maxd = pct >= 0.94;
      const bw = 44, bh = 5;
      ctx.save();
      ctx.fillStyle = "rgba(9,13,24,0.88)";
      ctx.fillRect(sx - bw / 2 - 1, sy - 1, bw + 2, bh + 2);
      ctx.fillStyle = maxd ? ((Math.floor(clock * 20) & 1) ? "#ffffff" : "#ffe066") : (ELEMENT_SPECS[ft.element]?.color || "#ffae33");
      ctx.fillRect(sx - bw / 2, sy, Math.round(bw * pct), bh);
      if (maxd) {
        ctx.font = 'bold 9px "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.lineWidth = 2.5; ctx.strokeStyle = "#090c14";
        ctx.strokeText("MAX!", sx, sy - 3);
        ctx.fillStyle = "#fff5b8";
        ctx.fillText("MAX!", sx, sy - 3);
      }
      ctx.restore();
    }
    if (me && me.state !== "ko") {
      for (const pt of SIM.PORTALS) {
        if (Math.abs(me.x - pt.x) <= 28 && Math.abs(me.y - pt.y) <= 26) {
          const sx = pt.x - cx, sy = pt.y - cy - 48;
          ctx.save();
          ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
          ctx.textAlign = "center";
          ctx.lineWidth = 3; ctx.strokeStyle = "#090c14";
          const txt = me.portalCd > 0 ? `冷却 ${me.portalCd.toFixed(1)}s` : "[E] 闪现传送";
          ctx.strokeText(txt, sx, sy);
          ctx.fillStyle = pt.color;
          ctx.fillText(txt, sx, sy);
          ctx.restore();
        }
      }
    }
    if (activeOrb) {
      const sx = activeOrb.x - cx, sy = activeOrb.y - cy - 16;
      if (sx > -40 && sx < VIEW_W + 40) {
        ctx.save();
        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.lineWidth = 3; ctx.strokeStyle = "#090c14";
        ctx.strokeText(activeOrb.name, sx, sy);
        ctx.fillStyle = activeOrb.color;
        ctx.fillText(activeOrb.name, sx, sy);
        ctx.restore();
      }
    }
    for (const ft of floatingTexts) {
      const sx = ft.x - cx, sy = ft.y - cy;
      if (sx < -60 || sx > VIEW_W + 60) continue;
      ctx.save();
      ctx.globalAlpha = clamp(1 - ft.age / ft.life, 0, 1);
      ctx.font = `bold ${ft.size}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3; ctx.strokeStyle = "#090c14";
      ctx.strokeText(ft.text, sx, sy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, sx, sy);
      ctx.restore();
    }

    // 6.5) 多人大战场：为每位场上贵族法师画清晰头顶昵称 + 微型血条 + 复活提示
    if (isBf) {
      for (const ft of fighters) {
        if (!ft) continue;
        const sx = ft.x - cx, sy = ft.y - cy - 58;
        if (sx < -40 || sx > VIEW_W + 40) continue;
        const isMe = ft.userId === myUser.userId;
        ctx.save();
        ctx.font = 'bold 10px "Microsoft YaHei", sans-serif';
        ctx.textAlign = "center";
        ctx.lineWidth = 2.5; ctx.strokeStyle = "#090c14";
        const label = ft.state === "ko"
          ? `${ft.username} (${ft.respawnTimer.toFixed(0)}s复活)`
          : `${ft.username} · ${ft.kills || 0}杀`;
        ctx.strokeText(label, sx, sy);
        ctx.fillStyle = isMe ? "#ffe87a" : "#dbe8ff";
        ctx.fillText(label, sx, sy);
        if (ft.state !== "ko") {
          const bw = 34, bh = 4;
          ctx.fillStyle = "rgba(9,13,24,0.8)";
          ctx.fillRect(sx - bw / 2, sy + 3, bw, bh);
          ctx.fillStyle = isMe ? "#5eead4" : "#ff6296";
          ctx.fillRect(sx - bw / 2, sy + 3, Math.round(bw * clamp(ft.hp / (ft.maxHp || 200), 0, 1)), bh);
        }
        ctx.restore();
      }
      // 左侧实时战场击杀榜（Top 5）
      const scores = (onlineRoom?.scores || []).slice(0, 5);
      if (scores.length) {
        ctx.save();
        ctx.fillStyle = "rgba(9,13,24,0.68)";
        ctx.fillRect(10, 38, 152, 18 + scores.length * 15);
        ctx.font = 'bold 10px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = "#f2cb61";
        ctx.fillText("⚔️ 大战场击杀榜", 16, 51);
        scores.forEach((s, i) => {
          ctx.fillStyle = s.userId === myUser.userId ? "#ffe87a" : "#cfdcf5";
          ctx.fillText(`${i + 1}. ${s.username.slice(0, 7)}  ${s.kills}杀`, 16, 66 + i * 15);
        });
        ctx.restore();
      }
    }

    // 7) 左上地图名微标 + 右上迷你小地图
    ctx.save();
    ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = "rgba(9,13,24,0.68)";
    ctx.fillRect(10, 10, 248, 22);
    ctx.fillStyle = "#f2cb61";
    ctx.fillText("🏰 星穹皇宫大露台 · W×2二段跳 S穿台 E传送", 16, 25);
    ctx.restore();

    mapRenderer.drawMiniMap(ctx, VIEW_W, cx, cy, VIEW_W, VIEW_H, fighters, myUser.userId, activeOrb);

    // 8) 刷新 HUD（多人大战场时左栏显示自己，右栏显示战场头名！）
    if (isBf) {
      const myF = getControlledFighter();
      const topOther = fighters.find((x) => x && x.userId !== myF?.userId) || null;
      updateFighterHud("p1", myF);
      updateFighterHud("p2", topOther);
    } else {
      updateFighterHud("p1", fighters[0]);
      updateFighterHud("p2", fighters[1]);
    }
    refreshSkillBar();
    const timerEl = document.getElementById("timer-text");
    if (gameMode === "practice") timerEl.textContent = aiEnabled ? "AI 切磋" : "星穹大露台";
    else if (isBf) timerEl.textContent = `大战场 ${fighters.length}/8`;
    else if (onlineRoom) {
      timerEl.textContent = onlineRoom.status === "fighting"
        ? `${onlineRoom.timeLeft}s`
        : onlineRoom.status === "countdown"
          ? `倒计时 ${onlineRoom.countdown}`
          : onlineRoom.status === "finished"
            ? "决斗结束"
            : "准备中";
    }
  }
  if (shouldRunLoop()) {
    rafId = requestAnimationFrame(loop);
  }
}

preloadElementSpells("fire");
preloadElementSpells("ice");
refreshSkillBar();
if (window.parent && window.parent !== window) {
  window.parent.postMessage({ type: "MAGEPK_READY" }, window.location.origin);
}
syncRenderLoop();

/* 《脑力守护者：知识卡牌对决》炉石风格实体抽卡动画 & 4x2 翻面爆光序列帧 VFX 引擎
 * 严格遵循动画制作规范：
 * - 牌库蓄力抽出 → 弧线飞起 → 空中 3D 旋转 90° 翻面叠加 4×2 (8帧 @ 20 FPS) 爆光序列帧 → 亮面展示 → 落入手牌槽
 * - Screen / Additive 混合模式自动去黑底，一套序列帧按四档稀有度精准染色：
 *   Common #FFF8E7 (38%) / Rare #5BB8FF / Epic #B97BFF / Legendary #FFD86B (1.2x 缩放)
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  const COLS = 4;
  const ROWS = 2;
  const TOTAL_FRAMES = 8;
  const VFX_FPS = 20;
  const FRAME_MS = 1000 / VFX_FPS; // 50ms / frame => 400ms total burst

  const RARITY_TINT = {
    common: { hex: '#FFF8E7', rgb: [255, 248, 231], alpha: 0.38, scale: 0.96, glow: 'rgba(255, 248, 231, 0.55)' },
    rare: { hex: '#5BB8FF', rgb: [91, 184, 255], alpha: 0.92, scale: 1.06, glow: 'rgba(91, 184, 255, 0.78)' },
    epic: { hex: '#B97BFF', rgb: [185, 123, 255], alpha: 0.96, scale: 1.12, glow: 'rgba(185, 123, 255, 0.85)' },
    legendary: { hex: '#FFD86B', rgb: [255, 216, 107], alpha: 1.0, scale: 1.20, glow: 'rgba(255, 216, 107, 0.95)' }
  };

  let spriteImg = null;
  let spriteReady = false;
  const tintedSheets = {};

  let layerEl = null;
  let vfxCanvas = null;
  let vfxCtx = null;

  let activeAnim = null;
  let rafId = null;
  let pendingHideUids = [];
  let drawQueue = [];
  let lastPlayedInfo = null;

  function ensureLayers() {
    if (!layerEl) {
      layerEl = document.getElementById('draw-anim-layer');
      if (!layerEl) {
        layerEl = document.createElement('div');
        layerEl.id = 'draw-anim-layer';
        layerEl.className = 'draw-anim-layer';
        document.body.appendChild(layerEl);
      }
    }
    if (!vfxCanvas) {
      vfxCanvas = document.getElementById('draw-vfx-canvas');
      if (!vfxCanvas) {
        vfxCanvas = document.createElement('canvas');
        vfxCanvas.id = 'draw-vfx-canvas';
        vfxCanvas.className = 'draw-vfx-canvas';
        layerEl.appendChild(vfxCanvas);
      }
      vfxCtx = vfxCanvas.getContext('2d');
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (vfxCanvas.width !== Math.floor(w * dpr) || vfxCanvas.height !== Math.floor(h * dpr)) {
      vfxCanvas.width = Math.floor(w * dpr);
      vfxCanvas.height = Math.floor(h * dpr);
      vfxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function bakeTintedSheets(img) {
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    if (!sw || !sh) return;

    // 读取原图灰度亮度，为全部 4 档稀有度一次性预烘焙【纯透明底（亮度→Alpha）+ 精准稀有度染色】序列帧！
    // 彻底杜绝透明 <canvas> 上出现黑底/灰框，无论任何背景色都呈现通透璀璨的星芒光效！
    let srcData = null;
    try {
      const tmp = document.createElement('canvas');
      tmp.width = sw;
      tmp.height = sh;
      const tctx = tmp.getContext('2d');
      tctx.drawImage(img, 0, 0);
      srcData = tctx.getImageData(0, 0, sw, sh);
    } catch (_e) {
      ['common', 'rare', 'epic', 'legendary'].forEach((r) => { tintedSheets[r] = img; });
      return;
    }

    ['common', 'rare', 'epic', 'legendary'].forEach((rar) => {
      const spec = RARITY_TINT[rar];
      const out = document.createElement('canvas');
      out.width = sw;
      out.height = sh;
      const octx = out.getContext('2d');
      const imgData = octx.createImageData(sw, sh);
      const src = srcData.data;
      const dst = imgData.data;
      const tr = spec.rgb[0];
      const tg = spec.rgb[1];
      const tb = spec.rgb[2];

      for (let i = 0; i < src.length; i += 4) {
        const sr = src[i];
        const sg = src[i + 1];
        const sb = src[i + 2];
        const maxC = Math.max(sr, sg, sb);
        const lum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
        // 阈值平滑去黑底：暗部完全透明 (alpha=0)，亮部按能量平滑过渡至不透明高光
        if (maxC < 14) {
          dst[i] = 0;
          dst[i + 1] = 0;
          dst[i + 2] = 0;
          dst[i + 3] = 0;
        } else {
          const norm = Math.min(1, (maxC - 14) / 215);
          const alpha = Math.min(255, Math.round(Math.pow(norm, 0.78) * 255));
          if (rar === 'legendary') {
            // 传说级保留原版暖金与翠绿新叶的原汁原味色彩，并提亮星芒核心
            const boost = 1.15;
            dst[i] = Math.min(255, Math.round(sr * boost));
            dst[i + 1] = Math.min(255, Math.round(sg * boost));
            dst[i + 2] = Math.min(255, Math.round(sb * boost));
          } else {
            const lNorm = Math.min(1, lum / 225);
            const coreWhite = lNorm > 0.72 ? (lNorm - 0.72) * 2.1 : 0;
            dst[i] = Math.min(255, Math.round(tr * (0.55 + 0.45 * lNorm) + 255 * coreWhite));
            dst[i + 1] = Math.min(255, Math.round(tg * (0.55 + 0.45 * lNorm) + 255 * coreWhite));
            dst[i + 2] = Math.min(255, Math.round(tb * (0.55 + 0.45 * lNorm) + 255 * coreWhite));
          }
          dst[i + 3] = alpha;
        }
      }
      octx.putImageData(imgData, 0, 0);
      tintedSheets[rar] = out;
    });
  }

  function preloadAssets() {
    if (spriteImg) return;
    const DATA = KD.DATA;
    const url = DATA ? DATA.safeAsset('assets/vfx_card_flip_sheet.jpg') : 'assets/vfx_card_flip_sheet.jpg';
    spriteImg = new Image();
    spriteImg.decoding = 'async';
    spriteImg.onload = () => {
      spriteReady = true;
      bakeTintedSheets(spriteImg);
    };
    spriteImg.src = url;

    // 同步预加载木质抽卡堆底座与炉石法力水晶能量条贴图，进战斗即刻零闪烁显示
    ['assets/deck_box.jpg', 'assets/ui_mana_bar_sheet.png'].forEach((p) => {
      const pre = new Image();
      pre.decoding = 'async';
      pre.src = DATA ? DATA.safeAsset(p) : p;
    });
  }

  // 与木质抽卡堆底座 100% 同款的温馨手绘卡背（奶白羊皮纸 + 鼠尾草绿藤蔓框 + 翻开书本徽章）
  function renderCardBackHtml() {
    return `
      <div class="draw-card-back-art">
        <div class="dcb-sage-frame">
          <div class="dcb-gold-inner">
            <div class="dcb-medallion">
              <svg viewBox="0 0 80 80" class="dcb-book-svg" aria-hidden="true">
                <circle cx="40" cy="40" r="34" fill="#7f9f70" stroke="#c89b44" stroke-width="3.5" />
                <circle cx="40" cy="40" r="28" fill="#f7eed7" stroke="#2b2118" stroke-width="1.8" />
                <circle cx="40" cy="23" r="6.5" fill="#6ab4d8" stroke="#2b2118" stroke-width="1.4" />
                <path d="M36 21 C38 19, 42 20, 44 23 C41 25, 38 25, 36 21 Z" fill="#63a85c" />
                <path d="M21 48 L39 42 L39 58 L21 55 Z" fill="#fffaf0" stroke="#2b2118" stroke-width="1.8" stroke-linejoin="round" />
                <path d="M59 48 L41 42 L41 58 L59 55 Z" fill="#f5e6c8" stroke="#2b2118" stroke-width="1.8" stroke-linejoin="round" />
                <path d="M39 42 L41 42 L41 58 L39 58 Z" fill="#c89b44" />
                <path d="M28 41 C27 34, 33 33, 35 39" fill="none" stroke="#4f8245" stroke-width="2" stroke-linecap="round" />
                <path d="M52 41 C53 34, 47 33, 45 39" fill="none" stroke="#4f8245" stroke-width="2" stroke-linecap="round" />
              </svg>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function revealHiddenSlot(uid, withBounce) {
    if (!uid) return;
    const el = document.querySelector(`.duel-card[data-card-uid="${CSS.escape ? CSS.escape(uid) : uid}"]`);
    if (el) {
      el.classList.remove('is-draw-pending');
      if (withBounce) {
        el.classList.remove('just-landed');
        void el.offsetWidth;
        el.classList.add('just-landed');
      }
    }
  }

  function cancelActive() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    drawQueue = [];
    if (pendingHideUids.length > 0) {
      pendingHideUids.forEach((uid) => revealHiddenSlot(uid, false));
      pendingHideUids = [];
    }
    if (activeAnim && activeAnim.cardEl && activeAnim.cardEl.parentNode) {
      activeAnim.cardEl.parentNode.removeChild(activeAnim.cardEl);
    }
    activeAnim = null;
    if (vfxCtx && vfxCanvas) {
      vfxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function quadBezier(p0, p1, p2, t) {
    const u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  }

  function playDrawAnimation(drawInfo) {
    if (!drawInfo) return;
    const cardsList = Array.isArray(drawInfo.cards) && drawInfo.cards.length > 0
      ? drawInfo.cards.filter(Boolean)
      : (drawInfo.card ? [drawInfo.card] : []);
    if (cardsList.length === 0) return;

    preloadAssets();
    ensureLayers();
    cancelActive();

    // 连抽多张时，先把所有待落位的手牌槽统一隐藏，依次从左侧牌库逐张抽出翻面落位！
    cardsList.forEach((c) => {
      const sel = `.duel-card[data-card-uid="${CSS.escape ? CSS.escape(c.uid) : c.uid}"]`;
      const el = document.querySelector(sel);
      if (el) {
        el.classList.add('is-draw-pending');
        pendingHideUids.push(c.uid);
      }
    });

    drawQueue = cardsList.map((c, idx) => ({
      card: c,
      seq: drawInfo.seq || 0,
      isMulti: cardsList.length > 1,
      batchTotal: cardsList.length,
      batchIndex: idx
    }));
    runNextQueuedDraw();
  }

  function runNextQueuedDraw() {
    if (drawQueue.length === 0) return;
    const DATA = KD.DATA;
    if (!DATA) return;

    const item = drawQueue.shift();
    const card = item.card;
    const rarId = (card.rarity && RARITY_TINT[card.rarity]) ? card.rarity : 'common';
    const rarSpec = RARITY_TINT[rarId];

    const deckEl = document.getElementById('player-deck-box');
    const slotSelector = `.duel-card[data-card-uid="${CSS.escape ? CSS.escape(card.uid) : card.uid}"]`;
    const slotEl = document.querySelector(slotSelector);

    // 抽卡堆底座弹簧反冲动效
    if (deckEl) {
      deckEl.classList.remove('deck-box-pop');
      void deckEl.offsetWidth;
      deckEl.classList.add('deck-box-pop');
    }

    const deckRect = deckEl
      ? deckEl.getBoundingClientRect()
      : { left: 22, top: window.innerHeight - 165, width: 118, height: 136 };
    const slotRect = slotEl
      ? slotEl.getBoundingClientRect()
      : { left: window.innerWidth * 0.5 - 78, top: window.innerHeight - 230, width: 156, height: 224 };

    const startX = deckRect.left + deckRect.width * 0.5;
    const startY = deckRect.top + deckRect.height * 0.42;
    const fromLeft = startX < window.innerWidth * 0.5;
    const endX = slotRect.left + slotRect.width * 0.5;
    const endY = slotRect.top + slotRect.height * 0.5;

    // 展示顶点：屏幕中央偏下，高于手牌区，保证从左侧牌库向右上方优雅划出弧线！
    const midX = window.innerWidth * 0.5;
    const midY = Math.max(190, Math.min(window.innerHeight * 0.48, endY - 195));
    const ctrlX = fromLeft
      ? Math.max(80, Math.min(midX - 110, startX + 95))
      : Math.min(window.innerWidth - 90, Math.max(startX - 40, midX + 110));
    const ctrlY = Math.min(startY - 175, midY - 95);

    const cardW = Math.max(148, Math.min(168, slotRect.width || 156));
    const cardH = Math.max(212, Math.min(228, slotRect.height || 224));

    // 构建 3D 翻面飞行卡牌代理节点
    const flyWrap = document.createElement('div');
    flyWrap.className = `draw-fly-card rarity-${rarId}`;
    flyWrap.style.width = `${cardW}px`;
    flyWrap.style.height = `${cardH}px`;
    flyWrap.innerHTML = `
      <div class="draw-fly-inner">
        <div class="draw-fly-face draw-fly-back">
          ${renderCardBackHtml()}
        </div>
        <div class="draw-fly-face draw-fly-front" style="--rar-glow:${rarSpec.glow};">
          ${DATA.renderUnifiedCardHtml(card, { variant: 'hand' })}
        </div>
      </div>
    `;
    layerEl.appendChild(flyWrap);

    const innerEl = flyWrap.querySelector('.draw-fly-inner');
    const frontFaceEl = flyWrap.querySelector('.draw-fly-front');

    if (KD.Audio && KD.Audio.playSfx) {
      KD.Audio.playSfx('cardDeal');
    }

    const totalMs = item.isMulti ? 820 : 1020;
    const t0 = performance.now();
    let burstStartedAt = 0;
    let burstTriggered = false;
    let maxFrameIdxSeen = -1;
    const trailPts = [];

    activeAnim = { cardEl: flyWrap, uid: card.uid };

    function step(now) {
      if (!activeAnim || activeAnim.cardEl !== flyWrap) return;
      const elapsed = now - t0;
      const p = Math.min(1, elapsed / totalMs);

      vfxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      let cx = midX;
      let cy = midY;
      let scale = 1.08;
      let rotZ = 0;
      let rotY = 0;
      let rotX = 0;

      if (p < 0.34) {
        // 阶段 1（0%~34%）：从左侧木质抽卡堆蓄力抽出 → 划出向右上方跃起的自然弧线
        const u = easeOutCubic(p / 0.34);
        cx = quadBezier(startX, ctrlX, midX, u);
        cy = quadBezier(startY, ctrlY, midY, u);
        scale = 0.44 + 0.62 * u;
        rotZ = fromLeft
          ? (16 * (1 - u) - Math.sin(u * Math.PI) * 6)
          : (-16 * (1 - u) + Math.sin(u * Math.PI) * 7);
        rotX = 14 * (1 - u);
        rotY = 0;

        trailPts.push({ x: cx, y: cy, life: 1 });
      } else if (p < 0.68) {
        // 阶段 2（34%~68%）：空中 3D 旋转翻面（0° → 90°爆光 → 180°亮面展示）
        const u = easeInOutQuad((p - 0.34) / 0.34);
        cx = midX;
        cy = midY - Math.sin(u * Math.PI) * 14;
        scale = 1.06 + Math.sin(u * Math.PI) * 0.12;
        rotZ = Math.sin(u * Math.PI) * (fromLeft ? -3 : 3);
        rotY = 180 * u;
        rotX = Math.sin(u * Math.PI) * 8;

        // 精准在翻至 90° 瞬间触发 4×2 爆光序列帧！
        if (!burstTriggered && rotY >= 86) {
          burstTriggered = true;
          burstStartedAt = now;
          if (frontFaceEl) frontFaceEl.classList.add('is-rim-lit');
          if (KD.Audio && KD.Audio.playSfx) {
            const flipSfx = rarId === 'legendary' ? 'cardHoverLegendary'
              : (rarId === 'epic' ? 'cardHoverEpic'
                : (rarId === 'rare' ? 'cardFlipRare' : 'cardFlipCommon'));
            KD.Audio.playSfx(flipSfx);
          }
        }
      } else if (p < 0.78) {
        // 阶段 3（68%~78%）：亮面悬停展示
        const u = (p - 0.68) / 0.10;
        cx = midX;
        cy = midY - 4 * (1 - u);
        scale = 1.10 - 0.02 * u;
        rotY = 180;
        rotZ = 0;
        rotX = 0;
      } else {
        // 阶段 4（78%~100%）：平滑飞落至手牌目标槽位
        const u = easeOutCubic((p - 0.78) / 0.22);
        const liveSlot = document.querySelector(slotSelector);
        const liveEndX = liveSlot ? (liveSlot.getBoundingClientRect().left + liveSlot.getBoundingClientRect().width * 0.5) : endX;
        const liveEndY = liveSlot ? (liveSlot.getBoundingClientRect().top + liveSlot.getBoundingClientRect().height * 0.5) : endY;
        cx = midX + (liveEndX - midX) * u;
        cy = midY + (liveEndY - midY) * u - Math.sin(u * Math.PI) * 28;
        scale = 1.08 - 0.08 * u;
        rotY = 180;
        rotZ = (1 - u) * (fromLeft ? -2 : 2);
        rotX = 0;
      }

      // 绘制阶段 1 纸张飞行弧线残影
      if (trailPts.length > 1) {
        vfxCtx.save();
        for (let i = trailPts.length - 1; i >= 0; i -= 1) {
          trailPts[i].life -= 0.065;
          if (trailPts[i].life <= 0) trailPts.splice(i, 1);
        }
        if (trailPts.length > 1) {
          vfxCtx.lineCap = 'round';
          for (let i = 1; i < trailPts.length; i += 1) {
            const a = trailPts[i - 1];
            const b = trailPts[i];
            vfxCtx.strokeStyle = `rgba(255, 232, 168, ${(b.life * 0.42).toFixed(3)})`;
            vfxCtx.lineWidth = Math.max(1.5, b.life * 14);
            vfxCtx.beginPath();
            vfxCtx.moveTo(a.x, a.y);
            vfxCtx.lineTo(b.x, b.y);
            vfxCtx.stroke();
          }
        }
        vfxCtx.restore();
      }

      flyWrap.style.transform = `translate3d(${(cx - cardW * 0.5).toFixed(1)}px, ${(cy - cardH * 0.5).toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotateZ(${rotZ.toFixed(2)}deg)`;
      if (innerEl) {
        innerEl.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      }

      // 绘制 4×2 (8帧 @ 20 FPS) 翻面爆光序列帧（纯透明底 + Screen 混合 + 四档稀有度染色）
      if (burstTriggered && burstStartedAt > 0) {
        const vfxElapsed = now - burstStartedAt;
        const frameIdx = Math.floor(vfxElapsed / FRAME_MS);
        if (frameIdx >= 0 && frameIdx < TOTAL_FRAMES) {
          if (frameIdx > maxFrameIdxSeen) maxFrameIdxSeen = frameIdx;
          const sheet = tintedSheets[rarId] || spriteImg;
          if (sheet && spriteReady) {
            const sw = sheet.naturalWidth || sheet.width;
            const sh = sheet.naturalHeight || sheet.height;
            const fw = sw / COLS;
            const fh = sh / ROWS;
            const col = frameIdx % COLS;
            const row = Math.floor(frameIdx / COLS);

            const drawSize = 330 * rarSpec.scale;
            const drawH = drawSize * (fh / fw);

            vfxCtx.save();
            vfxCtx.globalCompositeOperation = 'source-over';
            vfxCtx.globalAlpha = rarSpec.alpha;
            vfxCtx.drawImage(
              sheet,
              col * fw, row * fh, fw, fh,
              cx - drawSize * 0.5, cy - drawH * 0.5, drawSize, drawH
            );
            if (rarId === 'epic' || rarId === 'legendary') {
              vfxCtx.globalCompositeOperation = 'lighter';
              vfxCtx.globalAlpha = rarId === 'legendary' ? 0.55 : 0.32;
              vfxCtx.drawImage(
                sheet,
                col * fw, row * fh, fw, fh,
                cx - drawSize * 0.5, cy - drawH * 0.5, drawSize, drawH
              );
            }
            vfxCtx.restore();
          }
        }
      }

      if (p < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        if (flyWrap.parentNode) flyWrap.parentNode.removeChild(flyWrap);
        activeAnim = null;
        rafId = null;
        vfxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

        const idxInPending = pendingHideUids.indexOf(card.uid);
        if (idxInPending !== -1) pendingHideUids.splice(idxInPending, 1);
        revealHiddenSlot(card.uid, true);

        lastPlayedInfo = {
          seq: item.seq || 0,
          cardId: card.card_id,
          cardName: card.card_name,
          rarity: rarId,
          tintHex: rarSpec.hex,
          scale: rarSpec.scale,
          fromLeft,
          startX: Math.round(startX),
          batchTotal: item.batchTotal,
          batchIndex: item.batchIndex,
          usedSpriteSheet: spriteReady,
          framesPlayed: maxFrameIdxSeen + 1,
          timestamp: Date.now()
        };

        if (drawQueue.length > 0) {
          runNextQueuedDraw();
        }
      }
    }

    rafId = requestAnimationFrame(step);
  }

  // 页面加载即预热序列帧贴图，保证首回合抽卡 0 延迟
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preloadAssets);
  } else {
    preloadAssets();
  }

  KD.DrawAnim = {
    preloadAssets,
    playDrawAnimation,
    cancelActive,
    isSpriteReady: () => spriteReady,
    getLastPlayed: () => lastPlayedInfo,
    RARITY_TINT
  };
})();

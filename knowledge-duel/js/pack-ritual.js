/* 《脑力守护者：知识卡牌对决》炉石风 8 阶段手绘开包仪式系统 (Pack Opening Ritual)
 * 完整还原：
 * - 烛光学院开包暗室（左侧磨损皮袋囤包区 + 中央粉笔魔法仪式阵 + 右下角手绘纸质返回按钮）
 * - 8 阶段完整交互与音画编排：
 *   ① 拖拽/点击卡包入阵 -> ② 剧烈震动蓄力 -> ③ 徽章放射发光 -> ④ Riiip!/撕啦! 封条撕裂
 *   -> ⑤ 学识漩涡大爆发（飞舞数字/字母/诗词）-> ⑥ 卡牌放射飞出成扇形 -> ⑦ 玩家逐张 3D 翻牌（学科光柱 + 史诗/传说宣呼）
 *   -> ⑧ 恭喜获得卡牌手绘卷轴 + 礼花彩带
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  let rootEl = null;
  let canvas = null;
  let cctx = null;
  let rafId = null;
  let lastTs = 0;

  let isOpen = false;
  let phase = 'idle'; // 'idle' | 'animating' | 'fan' | 'complete'
  let timers = [];
  let onCloseCallback = null;
  let onOpenMarketCallback = null;
  let onOpenCollectionCallback = null;
  let onInspectCardCallback = null;

  // 当前开启的一包结果与翻牌进度
  let currentResult = null;
  let flippedSet = new Set();

  // 拖拽状态
  let drag = null;
  let isHoveringAltar = false;
  let lastRustleAt = 0;

  // 画布手绘粒子 & 光效数组
  const particles = [];
  const rings = [];
  const glyphs = [];
  const ambientMotes = [];
  let starburst = null; // { x, y, life, maxLife, color, rays }

  const KNOWLEDGE_GLYPHS = ['1', '2', '3', '7', '+', '-', '×', '÷', 'A', 'B', 'E', '诗', '词', '韵', '★', '✦'];

  function packTintClass(packId) {
    if (packId === 'pack_g12' || packId === 'pack_en_foshan') return 'tint-green';
    if (packId === 'pack_g56') return 'tint-purple';
    return '';
  }

  function clearAllTimers() {
    timers.forEach((t) => clearTimeout(t));
    timers = [];
  }

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      timers = timers.filter((x) => x !== id);
      if (isOpen) fn();
    }, ms);
    timers.push(id);
    return id;
  }

  function resizeCanvas() {
    if (!canvas || !rootEl) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = rootEl.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * dpr));
    canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    if (cctx) cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function getAltarCenter() {
    const zone = rootEl && rootEl.querySelector('#ritual-altar-zone');
    if (zone) {
      const r = zone.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, radius: Math.min(r.width, r.height) * 0.48 };
    }
    return { x: window.innerWidth * 0.61, y: window.innerHeight * 0.56, radius: 150 };
  }

  // ===== Canvas 手绘水彩 / 粉笔特效发射器 =====
  function spawnDust(x, y, count, palette, spread, speedMin, speedMax, sizeMin, sizeMax, gravity) {
    const cols = palette || ['#e7b85a', '#6997c4', '#faf1dc'];
    for (let i = 0; i < count; i += 1) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      particles.push({
        x: x + (Math.random() - 0.5) * (spread || 20),
        y: y + (Math.random() - 0.5) * (spread || 20),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (gravity ? 40 : 0),
        size: sizeMin + Math.random() * (sizeMax - sizeMin),
        color: cols[i % cols.length],
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        gravity: gravity || 0,
        shape: Math.random() < 0.35 ? 'star' : (Math.random() < 0.5 ? 'shard' : 'dot'),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 8
      });
    }
  }

  function spawnRing(x, y, maxR, color, width, maxLife, dashed) {
    rings.push({
      x, y, r: 16, maxR: maxR || 220, color: color || '#e7b85a',
      width: width || 5, life: 0, maxLife: maxLife || 0.6, dashed: !!dashed
    });
  }

  function spawnKnowledgeVortex(x, y) {
    const palette = ['#456f9e', '#c84b36', '#4a8048', '#d9a03b', '#faf1dc'];
    for (let i = 0; i < 34; i += 1) {
      const ang = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.25;
      const spd = 160 + Math.random() * 280;
      glyphs.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        swirl: (Math.random() < 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.4),
        char: KNOWLEDGE_GLYPHS[i % KNOWLEDGE_GLYPHS.length],
        color: palette[i % palette.length],
        size: 18 + Math.random() * 16,
        rot: (Math.random() - 0.5) * 0.7,
        vrot: (Math.random() - 0.5) * 5,
        life: 0,
        maxLife: 0.95 + Math.random() * 0.55
      });
    }
    spawnRing(x, y, 320, '#f2ca6b', 7, 0.72, false);
    spawnRing(x, y, 260, '#5484b5', 5, 0.64, true);
    spawnRing(x, y, 210, '#c84b36', 4, 0.56, false);
    spawnDust(x, y, 65, palette, 36, 90, 420, 4, 11, 140);
  }

  function spawnPaperShreds(x, y) {
    const cols = ['#f6ebd3', '#e2c997', '#4e7ca8', '#c85038', '#f5cb69'];
    for (let i = 0; i < 36; i += 1) {
      const ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.4;
      const spd = 120 + Math.random() * 260;
      particles.push({
        x: x + (Math.random() - 0.5) * 90,
        y: y - 36 + (Math.random() - 0.5) * 24,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 6 + Math.random() * 8,
        color: cols[i % cols.length],
        life: 0,
        maxLife: 0.75 + Math.random() * 0.5,
        gravity: 340,
        shape: 'paper',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14
      });
    }
  }

  function spawnCardDealTrail(fromX, fromY, toX, toY) {
    const steps = 10;
    for (let i = 0; i < steps; i += 1) {
      const t = i / steps;
      const px = fromX + (toX - fromX) * t + (Math.random() - 0.5) * 18;
      const py = fromY + (toY - fromY) * t + (Math.random() - 0.5) * 18;
      particles.push({
        x: px, y: py,
        vx: (Math.random() - 0.5) * 35,
        vy: (Math.random() - 0.5) * 35 - 15,
        size: 4 + (1 - t) * 5,
        color: i % 2 === 0 ? '#f4cb6e' : '#faf2dc',
        life: 0,
        maxLife: 0.35 + t * 0.25,
        gravity: 0,
        shape: 'star',
        rot: Math.random() * Math.PI,
        vrot: 4
      });
    }
  }

  function spawnFlipBurst(x, y, subject, rarity) {
    const subjPalette = {
      Math: ['#4c82b8', '#89b4de', '#f2e6c8'],
      Chinese: ['#c44530', '#e38552', '#2b2118'],
      English: ['#478548', '#8fc47a', '#f2da7d']
    }[subject] || ['#d99b38', '#f5e7c2'];

    const rarePalette = {
      common: ['#f2e4c4', '#c9b082'],
      rare: ['#4b86c9', '#99c4f0', '#f7f1de'],
      epic: ['#8c46b8', '#d28df2', '#f5cb62'],
      legendary: ['#f2b632', '#ffdf78', '#d9542b', '#fff8e2']
    }[rarity] || subjPalette;

    const count = rarity === 'legendary' ? 72 : (rarity === 'epic' ? 48 : (rarity === 'rare' ? 30 : 18));
    const maxR = rarity === 'legendary' ? 240 : (rarity === 'epic' ? 190 : 140);
    spawnRing(x, y, maxR, rarePalette[0], rarity === 'legendary' ? 7 : 4, 0.58, rarity === 'rare');
    spawnRing(x, y, maxR * 0.72, subjPalette[0], 4, 0.46, true);
    spawnDust(x, y, count, subjPalette.concat(rarePalette), 28, 70, rarity === 'legendary' ? 340 : 220, 4, 10, 120);

    // 学科专属飞舞墨迹符号
    const subjChars = subject === 'Math'
      ? ['+', '−', '×', '2ⁿ', '1', '7']
      : (subject === 'Chinese' ? ['诗', '月', '墨', '剑', '风', '韵'] : ['A', 'B', 'W', '★', 'E', 'Z']);
    const gCount = rarity === 'legendary' ? 14 : (rarity === 'epic' ? 10 : 6);
    for (let i = 0; i < gCount; i += 1) {
      const ang = (Math.PI * 2 * i) / gCount + (Math.random() - 0.5) * 0.3;
      const spd = 95 + Math.random() * 145;
      glyphs.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 30,
        swirl: 0.4,
        char: subjChars[i % subjChars.length],
        color: subjPalette[i % subjPalette.length],
        size: 16 + Math.random() * 11,
        rot: (Math.random() - 0.5) * 0.5,
        vrot: (Math.random() - 0.5) * 4,
        life: 0,
        maxLife: 0.8 + Math.random() * 0.35
      });
    }

    if (rarity === 'epic' || rarity === 'legendary') {
      starburst = {
        x, y, life: 0,
        maxLife: rarity === 'legendary' ? 0.95 : 0.65,
        color: rarity === 'legendary' ? '#f5c249' : '#a254d4',
        rays: rarity === 'legendary' ? 22 : 16
      };
    }
  }

  function spawnCelebrationConfetti() {
    const w = window.innerWidth;
    const cols = ['#e8b647', '#cc4832', '#4c7fb0', '#548c52', '#faf1db'];
    for (let i = 0; i < 70; i += 1) {
      particles.push({
        x: w * 0.12 + Math.random() * (w * 0.76),
        y: -12 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 90,
        vy: 80 + Math.random() * 140,
        size: 6 + Math.random() * 6,
        color: cols[i % cols.length],
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4,
        gravity: 85,
        shape: i % 4 === 0 ? 'star' : 'paper',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 10
      });
    }
  }

  function initAmbientMotes() {
    ambientMotes.length = 0;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = 0; i < 28; i += 1) {
      ambientMotes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 1.5 + Math.random() * 2.6,
        vy: -10 - Math.random() * 18,
        vx: (Math.random() - 0.5) * 12,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function drawStar(c, x, y, r, rot) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const rr = i % 2 === 0 ? r : r * 0.36;
      const a = (i * Math.PI) / 4;
      if (i === 0) c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
    c.lineWidth = 1.2;
    c.strokeStyle = '#2b2118';
    c.stroke();
    c.restore();
  }

  function vfxLoop(ts) {
    if (!isOpen || !cctx || !canvas) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    cctx.clearRect(0, 0, w, h);

    // 1. 烛光漂浮尘埃粒子
    for (let i = 0; i < ambientMotes.length; i += 1) {
      const m = ambientMotes[i];
      m.y += m.vy * dt;
      m.x += (m.vx + Math.sin(ts * 0.0014 + m.phase) * 9) * dt;
      if (m.y < -10) { m.y = h + 10; m.x = Math.random() * w; }
      const alpha = 0.22 + 0.32 * (0.5 + 0.5 * Math.sin(ts * 0.0028 + m.phase));
      cctx.fillStyle = `rgba(248, 214, 134, ${alpha.toFixed(3)})`;
      cctx.beginPath();
      cctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      cctx.fill();
    }

    // 2. 悬停仪式阵时的魔力汇聚粒子
    if (isHoveringAltar && phase === 'idle') {
      const c = getAltarCenter();
      if (Math.random() < 0.55) {
        const ang = Math.random() * Math.PI * 2;
        const rad = c.radius * (0.85 + Math.random() * 0.35);
        particles.push({
          x: c.x + Math.cos(ang) * rad,
          y: c.y + Math.sin(ang) * rad * 0.65,
          vx: -Math.cos(ang) * 75,
          vy: -Math.sin(ang) * 55 - 12,
          size: 3 + Math.random() * 4,
          color: Math.random() < 0.5 ? '#f4cb6e' : '#7eb0e0',
          life: 0, maxLife: 0.55, gravity: 0, shape: 'star', rot: 0, vrot: 5
        });
      }
    }

    // 3. 手绘放射线光爆（帧③ & 史诗/传说翻牌）
    if (starburst) {
      starburst.life += dt;
      const t = starburst.life / starburst.maxLife;
      if (t >= 1) {
        starburst = null;
      } else {
        const alpha = (1 - t) * 0.78;
        cctx.save();
        cctx.translate(starburst.x, starburst.y);
        cctx.rotate(t * 0.45);
        for (let i = 0; i < starburst.rays; i += 1) {
          const ang = (Math.PI * 2 * i) / starburst.rays;
          const r0 = 26 + t * 48;
          const r1 = (i % 2 === 0 ? 340 : 230) * (0.35 + t * 0.95);
          cctx.beginPath();
          cctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
          cctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          cctx.strokeStyle = starburst.color;
          cctx.globalAlpha = alpha;
          cctx.lineWidth = i % 2 === 0 ? 5.5 : 2.8;
          cctx.lineCap = 'round';
          cctx.stroke();
        }
        cctx.restore();
        cctx.globalAlpha = 1;
      }
    }

    // 4. 扩散圆环
    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const rg = rings[i];
      rg.life += dt;
      const t = rg.life / rg.maxLife;
      if (t >= 1) { rings.splice(i, 1); continue; }
      const ease = 1 - Math.pow(1 - t, 3);
      const curR = 14 + (rg.maxR - 14) * ease;
      cctx.save();
      cctx.globalAlpha = (1 - t) * 0.85;
      cctx.beginPath();
      if (rg.dashed) cctx.setLineDash([12, 8]);
      cctx.arc(rg.x, rg.y, curR, 0, Math.PI * 2);
      cctx.strokeStyle = '#2b2118';
      cctx.lineWidth = rg.width + 2.5;
      cctx.stroke();
      cctx.strokeStyle = rg.color;
      cctx.lineWidth = rg.width;
      cctx.stroke();
      cctx.restore();
    }

    // 5. 颗粒 / 星芒 / 碎纸片
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) { particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.985;
      p.rot += p.vrot * dt;

      cctx.save();
      cctx.globalAlpha = Math.max(0, 1 - t * t);
      cctx.fillStyle = p.color;
      if (p.shape === 'star') {
        drawStar(cctx, p.x, p.y, p.size, p.rot);
      } else if (p.shape === 'paper') {
        cctx.translate(p.x, p.y);
        cctx.rotate(p.rot);
        cctx.fillRect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9);
        cctx.strokeStyle = '#2b2118';
        cctx.lineWidth = 1.2;
        cctx.strokeRect(-p.size * 0.7, -p.size * 0.45, p.size * 1.4, p.size * 0.9);
      } else {
        cctx.beginPath();
        cctx.arc(p.x, p.y, p.size * (1 - t * 0.35), 0, Math.PI * 2);
        cctx.fill();
        cctx.lineWidth = 1;
        cctx.strokeStyle = '#2b2118';
        cctx.stroke();
      }
      cctx.restore();
    }

    // 6. 学识漩涡手绘数字/字母/诗词字符
    for (let i = glyphs.length - 1; i >= 0; i -= 1) {
      const g = glyphs[i];
      g.life += dt;
      const t = g.life / g.maxLife;
      if (t >= 1) { glyphs.splice(i, 1); continue; }
      // 轻微漩涡切向弯曲
      const ox = g.vx;
      const oy = g.vy;
      const ang = g.swirl * dt;
      g.vx = (ox * Math.cos(ang) - oy * Math.sin(ang)) * 0.97;
      g.vy = (ox * Math.sin(ang) + oy * Math.cos(ang)) * 0.97;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.rot += g.vrot * dt;

      cctx.save();
      cctx.globalAlpha = Math.sin(Math.min(1, t * 4) * Math.PI * 0.5) * (1 - t);
      cctx.translate(g.x, g.y);
      cctx.rotate(g.rot);
      cctx.font = `900 ${Math.round(g.size)}px "KaiTi","STKaiti","PingFang SC",serif`;
      cctx.textAlign = 'center';
      cctx.textBaseline = 'middle';
      cctx.lineWidth = 3.5;
      cctx.strokeStyle = '#2b2118';
      cctx.strokeText(g.char, 0, 0);
      cctx.fillStyle = g.color;
      cctx.fillText(g.char, 0, 0);
      cctx.restore();
    }

    rafId = requestAnimationFrame(vfxLoop);
  }

  function triggerShake(heavy) {
    if (!rootEl) return;
    const cls = heavy ? 'ritual-shake-lg' : 'ritual-shake-sm';
    rootEl.classList.remove('ritual-shake-sm', 'ritual-shake-lg');
    void rootEl.offsetWidth;
    rootEl.classList.add(cls);
    schedule(() => { if (rootEl) rootEl.classList.remove(cls); }, heavy ? 420 : 280);
  }

  // ===== 渲染左侧皮袋囤包区（支持老师特权无限开启全年级卡包！） =====
  function renderBagPanel() {
    if (!rootEl) return;
    const DATA = KD.DATA;
    const { esc, safeAsset } = DATA;
    const isTeacher = KD.Profile.isTeacher();
    const bag = KD.Profile.getOwnedPacks();
    const total = KD.Profile.getTotalOwnedPacks();

    const coinEl = rootEl.querySelector('#ritual-coin-val');
    if (coinEl) {
      coinEl.textContent = isTeacher ? '👩‍🏫 老师特权 · 💰 ∞' : `💰 ${KD.Profile.formatCoins()}`;
    }

    const totalEl = rootEl.querySelector('#ritual-bag-count');
    if (totalEl) totalEl.textContent = isTeacher ? '∞ 无限' : `${total} 包`;

    const listEl = rootEl.querySelector('#ritual-bag-list');
    if (!listEl) return;

    // 老师特权：全年级 5 种卡包永久无限堆叠在皮袋中供随时拖拽开包测试！
    const ownedList = isTeacher
      ? DATA.CARD_PACKS
      : DATA.CARD_PACKS.filter((pk) => (bag[pk.id] || 0) > 0);
    if (ownedList.length === 0) {
      listEl.innerHTML = `
        <div class="ritual-bag-empty">
          <div style="font-size:14px;font-weight:900;color:#2b2118;margin-bottom:4px;">🎒 皮袋暂时空了</div>
          <div style="font-size:11.5px;color:#5c4836;margin-bottom:8px;">可直接在此快速买包，拖上魔法阵立拆！</div>
          <div class="ritual-quick-buy-list">
            ${DATA.CARD_PACKS.map((pk) => `
              <button type="button" class="ritual-quick-buy-btn" data-quick-buy="${esc(pk.id)}">
                <span>${pk.badge} ${esc(pk.name.replace(/ \(.*\)/, ''))}</span>
                <strong>${pk.price}💰</strong>
              </button>
            `).join('')}
          </div>
        </div>
      `;
      listEl.querySelectorAll('[data-quick-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const res = KD.Profile.purchasePackToBag(btn.dataset.quickBuy, 1);
          if (!res.ok) {
            KD.Audio.playSfx('wrong');
            showRitualToast(res.error);
            return;
          }
          KD.Audio.playSfx('packGrab');
          showRitualToast(`已购入 1 包【${res.pack.name}】放入皮袋！`);
          renderBagPanel();
        });
      });
      return;
    }

    listEl.innerHTML = ownedList.map((pk) => {
      const cnt = isTeacher ? 99 : (bag[pk.id] || 0);
      const tint = packTintClass(pk.id);
      const shortName = pk.name.replace('卡包 ', '').replace('全派系', '');
      return `
        <div class="ritual-pack-stack ${phase !== 'idle' ? 'is-locked' : ''}" data-pack-id="${esc(pk.id)}" title="拖动至中央魔法仪式阵，或单击直接投入开包">
          <div class="ritual-pack-visual ${tint}">
            ${cnt >= 3 ? `<img class="stack-ghost g2" src="${safeAsset(pk.art)}" alt="" aria-hidden="true" />` : ''}
            ${cnt >= 2 ? `<img class="stack-ghost g1" src="${safeAsset(pk.art)}" alt="" aria-hidden="true" />` : ''}
            <img class="stack-top" src="${safeAsset(pk.art)}" alt="${esc(pk.name)}" draggable="false" />
            <span class="ritual-pack-qty">${isTeacher ? '∞' : `×${cnt}`}</span>
          </div>
          <div class="ritual-pack-meta">
            <div class="ritual-pack-name">${pk.badge} ${esc(shortName)}</div>
            <div class="ritual-pack-sub">${pk.count} 张 · ${isTeacher ? '老师无限免费拆' : '拖/点入阵'}</div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.ritual-pack-stack').forEach((item) => {
      item.addEventListener('pointerenter', () => {
        if (phase === 'idle') KD.Audio.playSfx('packHoverVoice');
      });
      item.addEventListener('pointerdown', (e) => onPackPointerDown(e, item.dataset.packId, item));
    });
  }

  function showRitualToast(msg) {
    const el = rootEl && rootEl.querySelector('#ritual-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    schedule(() => { if (el) el.classList.remove('show'); }, 2200);
  }

  // ===== 帧① 拖拽 & 点击投入魔法阵 =====
  function onPackPointerDown(e, packId, sourceEl) {
    if (phase !== 'idle') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();

    const DATA = KD.DATA;
    const pk = DATA.CARD_PACKS.find((x) => x.id === packId);
    if (!pk) return;

    KD.Audio.unlock();
    KD.Audio.playSfx('packGrab');

    const imgEl = sourceEl.querySelector('.stack-top');
    const r = imgEl ? imgEl.getBoundingClientRect() : sourceEl.getBoundingClientRect();

    // 创建跟手拖拽幽灵包体（带手绘虚线微光与轻微按压形变）
    const ghost = document.createElement('div');
    ghost.className = `ritual-drag-ghost ${packTintClass(packId)}`;
    ghost.innerHTML = `<img src="${DATA.safeAsset(pk.art)}" alt="" draggable="false" />`;
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    rootEl.appendChild(ghost);

    // 在起点撒一撮蓝色/暖金魔力小尘埃
    spawnDust(r.left + r.width / 2, r.top + r.height / 2, 14, ['#6a98c4', '#e7b85a', '#faf1dc'], 30, 30, 110, 3, 7, 0);

    drag = {
      packId,
      pack: pk,
      ghost,
      startX: e.clientX,
      startY: e.clientY,
      moved: false
    };

    const altar = rootEl.querySelector('#ritual-altar-zone');
    if (altar) altar.classList.add('is-dragging');

    window.addEventListener('pointermove', onPackPointerMove);
    window.addEventListener('pointerup', onPackPointerUp);
    window.addEventListener('pointercancel', onPackPointerUp);
  }

  function isPointInAltar(x, y) {
    const c = getAltarCenter();
    const dx = x - c.x;
    const dy = y - c.y;
    return Math.hypot(dx, dy) <= Math.max(155, c.radius * 1.25);
  }

  function onPackPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 10) drag.moved = true;

    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
    const tilt = Math.max(-14, Math.min(14, dx * 0.06));
    drag.ghost.style.transform = `translate(-50%, -50%) rotate(${tilt.toFixed(1)}deg) scale(1.06, 0.96)`;

    // 拖拽轨迹蓝金尘埃 + 轻微纸包摩擦沙沙声
    if (Math.random() < 0.45) {
      spawnDust(e.clientX, e.clientY + 26, 2, ['#78a6d1', '#f0c66c'], 16, 10, 45, 2.5, 5, 0);
    }
    const now = Date.now();
    if (drag.moved && now - lastRustleAt > 360) {
      lastRustleAt = now;
      KD.Audio.playSfx('packRustle');
    }

    const over = isPointInAltar(e.clientX, e.clientY);
    if (over !== isHoveringAltar) {
      isHoveringAltar = over;
      const altar = rootEl && rootEl.querySelector('#ritual-altar-zone');
      if (altar) altar.classList.toggle('is-hover', over);
      KD.Audio.setAltarHum(over);
    }
  }

  function cleanupDrag() {
    window.removeEventListener('pointermove', onPackPointerMove);
    window.removeEventListener('pointerup', onPackPointerUp);
    window.removeEventListener('pointercancel', onPackPointerUp);
    if (drag && drag.ghost && drag.ghost.parentNode) {
      drag.ghost.parentNode.removeChild(drag.ghost);
    }
    const altar = rootEl && rootEl.querySelector('#ritual-altar-zone');
    if (altar) altar.classList.remove('is-dragging', 'is-hover');
    isHoveringAltar = false;
    KD.Audio.setAltarHum(false);
    drag = null;
  }

  function onPackPointerUp(e) {
    if (!drag) return;
    const { packId, moved } = drag;
    const droppedOnAltar = isPointInAltar(e.clientX, e.clientY);
    const startPos = { x: e.clientX, y: e.clientY };
    cleanupDrag();

    // 拖入仪式阵 OR 直接单击卡包，均触发 8 阶段开包仪式！
    if (droppedOnAltar || !moved) {
      beginOpenPack(packId, startPos);
    }
  }

  // ===== 完整 8 阶段开包动效序列 (0.0s -> 3.5s+) =====
  function beginOpenPack(packId, startPos) {
    if (phase !== 'idle') return;
    const res = KD.Profile.openOwnedPack(packId);
    if (!res.ok) {
      KD.Audio.playSfx('wrong');
      showRitualToast(res.error);
      renderBagPanel();
      return;
    }

    currentResult = res;
    flippedSet = new Set();
    phase = 'animating';
    renderBagPanel();

    const DATA = KD.DATA;
    const { esc, safeAsset } = DATA;
    const altar = rootEl.querySelector('#ritual-altar-zone');
    const stageLayer = rootEl.querySelector('#ritual-center-stage');
    const hintEl = rootEl.querySelector('#ritual-altar-hint');
    if (hintEl) hintEl.classList.add('hidden');
    if (altar) altar.classList.add('is-active');

    const c = getAltarCenter();
    const tint = packTintClass(packId);
    const packImgUrl = safeAsset(res.pack.art);

    // 渲染可分离撕裂的卡包结构（顶部封条 + 主体 + 发光核心 + 漫画字效 Riiip!）
    stageLayer.innerHTML = `
      <div class="ritual-active-pack stage-enter ${tint}" id="ritual-active-pack">
        <div class="ritual-pack-aura"></div>
        <div class="ritual-pack-shell">
          <div class="ritual-pack-top-strip">
            <img src="${packImgUrl}" alt="" draggable="false" />
          </div>
          <div class="ritual-pack-body-half">
            <img src="${packImgUrl}" alt="${esc(res.pack.name)}" draggable="false" />
          </div>
          <div class="ritual-tear-seam"></div>
          <div class="ritual-emblem-flare"></div>
        </div>
        <div class="ritual-rip-callout" id="ritual-rip-callout">撕啦! Riiip!</div>
      </div>
    `;

    const packEl = stageLayer.querySelector('#ritual-active-pack');
    // 帧① (0.0 - 0.5s)：从点击/拖放点飞入法阵中心 + 蓝色魔力尘埃汇聚
    if (startPos && packEl) {
      const dx = startPos.x - c.x;
      const dy = startPos.y - c.y;
      packEl.style.setProperty('--enter-x', `${dx.toFixed(0)}px`);
      packEl.style.setProperty('--enter-y', `${dy.toFixed(0)}px`);
    }
    spawnDust(c.x, c.y + 34, 24, ['#6a98c4', '#9ec5e8', '#f2cf7e'], 65, 25, 95, 3, 7, 0);

    // 帧② (0.5 - 1.2s)：卡包剧烈震动 + 震动动线 + 黄蓝魔力火星
    schedule(() => {
      if (!packEl) return;
      packEl.classList.remove('stage-enter');
      packEl.classList.add('stage-shake');
      KD.Audio.playSfx('packShake');
      const sparkBurst = () => {
        if (phase !== 'animating') return;
        const ac = getAltarCenter();
        spawnDust(ac.x, ac.y, 12, ['#f4c652', '#6498cc', '#fff2cf'], 54, 90, 220, 3, 7, 60);
      };
      sparkBurst();
      schedule(sparkBurst, 220);
      schedule(sparkBurst, 440);
    }, 480);

    // 帧③ (1.2 - 1.8s)：徽章猛烈闪耀 + 屏幕中央大面积手绘放射线 + 魔力星芒
    schedule(() => {
      if (!packEl) return;
      packEl.classList.add('stage-glow');
      KD.Audio.playSfx('packGlow');
      const ac = getAltarCenter();
      starburst = { x: ac.x, y: ac.y, life: 0, maxLife: 0.72, color: '#f5c75c', rays: 20 };
      spawnRing(ac.x, ac.y, 210, '#f7d16c', 5, 0.58, true);
      spawnDust(ac.x, ac.y, 32, ['#ffe28a', '#7ab0e0', '#ffffff'], 42, 110, 260, 4, 8, 0);
    }, 1180);

    // 帧④ (1.8 - 2.2s)：撕开封条 + Riiip!/撕啦! 漫画字效 + 碎纸屑炸裂
    schedule(() => {
      if (!packEl) return;
      packEl.classList.remove('stage-shake');
      packEl.classList.add('stage-rip');
      KD.Audio.playSfx('packRip');
      triggerShake(false);
      const ac = getAltarCenter();
      spawnPaperShreds(ac.x, ac.y);
      spawnRing(ac.x, ac.y - 34, 175, '#fff6df', 6, 0.36, false);
    }, 1780);

    // 帧⑤ (2.2 - 2.8s)：卡包解体消散 -> 五彩「学识漩涡」大爆发（飞舞 1,2,3,A,B,+,-）
    schedule(() => {
      if (!packEl) return;
      packEl.classList.add('stage-explode');
      KD.Audio.playSfx('packBurst');
      triggerShake(true);
      const ac = getAltarCenter();
      spawnKnowledgeVortex(ac.x, ac.y);
    }, 2200);

    // 帧⑥ (2.8 - 3.5s)：卡牌放射飞出呈炉石圆弧扇形排开（卡背朝上等待玩家翻牌）
    schedule(() => {
      if (altar) altar.classList.remove('is-active');
      enterFanStage();
    }, 2780);
  }

  // ===== 帧⑥ & ⑦ 扇形排布 + 悬停稀有度光晕 + 手动 3D 翻牌 =====
  function enterFanStage() {
    if (!currentResult || !rootEl) return;
    phase = 'fan';
    const DATA = KD.DATA;
    const { esc, safeAsset } = DATA;
    const pulls = currentResult.pulls || [];
    const n = pulls.length;
    const stageLayer = rootEl.querySelector('#ritual-center-stage');
    const cardBackUrl = safeAsset('assets/card_back_handdrawn.png');

    // 计算圆弧扇形排布（3 张或 5 张都完美舒展居中）
    const cardsHtml = pulls.map((item, idx) => {
      const c = item.card;
      const subj = DATA.SUBJECTS[c.subject] || DATA.SUBJECTS.Math;
      const grade = DATA.GRADES[c.grade] || DATA.GRADES.g12;
      const rar = DATA.RARITIES[c.rarity] || DATA.RARITIES.common;
      const mid = (n - 1) / 2;
      const rel = idx - mid;
      const arcRot = rel * (n >= 5 ? 5.5 : 7);
      const arcLift = Math.abs(rel) * Math.abs(rel) * (n >= 5 ? 8 : 11);

      return `
        <div class="ritual-card-slot is-dealing rarity-${esc(c.rarity)}"
             data-slot-idx="${idx}"
             style="--arc-rot:${arcRot.toFixed(1)}deg; --arc-y:${arcLift.toFixed(0)}px; --deal-delay:${idx * 125}ms;">
          <div class="ritual-flip-inner">
            <!-- 卡背面（悬停有稀有度魔力光晕 + 星芒） -->
            <div class="ritual-card-face ritual-card-back">
              <div class="ritual-rarity-glow"></div>
              <img class="ritual-card-back-img" src="${cardBackUrl}" alt="点击翻开知识卡牌" draggable="false" />
              <span class="ritual-tap-hint">点击翻开</span>
            </div>

            <!-- 卡正面（完整手绘水彩卡面 + NEW/金币返还 + 考纲详情） -->
            <div class="ritual-card-face ritual-card-front ${subj.borderClass}">
              ${item.isNew ? '<span class="new-ribbon">NEW!</span>' : ''}
              ${item.convertedCoins > 0 ? `<span class="ritual-refund-ribbon">+${item.convertedCoins}💰</span>` : ''}
              <div class="ritual-front-header">
                <span class="ritual-front-cost">${c.cost}</span>
                <span class="ritual-front-subj">${subj.icon} ${esc(subj.name)}</span>
                <span class="ritual-front-grade" style="color:${grade.color}">${esc(grade.short)}</span>
              </div>
              <div class="ritual-front-art">
                <img src="${safeAsset(c.art)}" alt="${esc(c.card_name)}" draggable="false" />
                <button type="button" class="ritual-info-btn" data-inspect-cid="${esc(c.card_id)}" title="查看内含考纲/单词/古诗">i</button>
              </div>
              <div class="ritual-front-title">${esc(c.card_name)}</div>
              <div class="ritual-front-rarity rarity-pill-${esc(c.rarity)}" style="color:${rar.color};background:${rar.gemBg};border-color:${rar.border};">
                ${esc(rar.badge)} · ${esc(DATA.describeCardEffect(c))}
              </div>
              <div class="ritual-front-scope">${esc(c.scope_label || c.topic_hint)}</div>
            </div>
          </div>
          <div class="ritual-drop-ribbon" id="ritual-ribbon-${idx}">${esc(c.card_name)}</div>
        </div>
      `;
    }).join('');

    stageLayer.innerHTML = `
      <div class="ritual-fan-container" id="ritual-fan-container">
        <div class="ritual-scroll-banner hidden" id="ritual-scroll-banner"></div>
        <div class="ritual-shout-layer" id="ritual-shout-layer"></div>
        <div class="ritual-fan-row count-${n}">${cardsHtml}</div>
        <div class="ritual-fan-actions" id="ritual-fan-actions">
          <span class="ritual-flip-tip" id="ritual-flip-tip">✨ 逐张点击翻开知识卡牌（已翻 0/${n}）</span>
          <button type="button" class="ritual-paper-btn primary" id="btn-ritual-flip-all">⚡ 全部翻开</button>
        </div>
      </div>
    `;

    // 帧⑥：逐张飞出音效 + 尾焰粒子轨迹
    const ac = getAltarCenter();
    const slots = Array.from(stageLayer.querySelectorAll('.ritual-card-slot'));
    slots.forEach((slotEl, idx) => {
      schedule(() => {
        slotEl.classList.remove('is-dealing');
        slotEl.classList.add('is-landed');
        KD.Audio.playSfx('cardDeal');
        const sr = slotEl.getBoundingClientRect();
        spawnCardDealTrail(ac.x, ac.y, sr.left + sr.width / 2, sr.top + sr.height / 2);
      }, 90 + idx * 130);

      // 悬停卡背星芒粒子 + 稀有度轻敲嗡鸣
      slotEl.addEventListener('pointerenter', () => {
        if (flippedSet.has(idx) || phase !== 'fan') return;
        const rar = pulls[idx].card.rarity;
        const sr = slotEl.getBoundingClientRect();
        const cx = sr.left + sr.width / 2;
        const cy = sr.top + sr.height / 2;
        const col = rar === 'legendary' ? ['#f5c547', '#fff2b0']
          : (rar === 'epic' ? ['#b26de0', '#f0c766']
            : (rar === 'rare' ? ['#5c98d4', '#cfe4fa'] : ['#f2e4c4', '#d4b882']));
        spawnDust(cx, cy - 20, rar === 'legendary' ? 10 : 5, col, 70, 15, 65, 3, 6.5, -18);
        if (rar === 'legendary') KD.Audio.playSfx('cardHoverLegendary');
        else if (rar === 'epic') KD.Audio.playSfx('cardHoverEpic');
        else if (rar === 'rare') KD.Audio.playSfx('cardHoverRare');
        else KD.Audio.playSfx('cardHoverTap');
      });

      // 点击翻牌！
      slotEl.addEventListener('click', (e) => {
        if (e.target.closest('.ritual-info-btn')) return;
        flipCardAt(idx);
      });
    });

    // 详情图鉴按钮
    stageLayer.querySelectorAll('.ritual-info-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (onInspectCardCallback) onInspectCardCallback(btn.dataset.inspectCid);
      });
    });

    // 一键全部翻开按钮
    const flipAllBtn = stageLayer.querySelector('#btn-ritual-flip-all');
    if (flipAllBtn) {
      flipAllBtn.addEventListener('click', () => {
        let delay = 0;
        for (let i = 0; i < pulls.length; i += 1) {
          if (!flippedSet.has(i)) {
            ((idxCopy, d) => schedule(() => flipCardAt(idxCopy), d))(i, delay);
            delay += 170;
          }
        }
      });
    }
  }

  function showShoutBanner(text, rarity) {
    const layer = rootEl && rootEl.querySelector('#ritual-shout-layer');
    if (!layer) return;
    const el = document.createElement('div');
    el.className = `ritual-shout-callout rarity-${rarity}`;
    el.textContent = text;
    layer.appendChild(el);
    schedule(() => {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 1500);
  }

  function flipCardAt(idx) {
    if (!currentResult || flippedSet.has(idx) || (phase !== 'fan' && phase !== 'complete')) return;
    const pulls = currentResult.pulls || [];
    const item = pulls[idx];
    if (!item) return;

    flippedSet.add(idx);
    const card = item.card;
    const slotEl = rootEl.querySelector(`.ritual-card-slot[data-slot-idx="${idx}"]`);
    if (!slotEl) return;

    slotEl.classList.add('is-flipping');
    KD.Audio.playSfx('cardHoverTap');

    const sr = slotEl.getBoundingClientRect();
    const cx = sr.left + sr.width / 2;
    const cy = sr.top + sr.height / 2;

    // 50% 旋转时刻：学科光柱 + 稀有度震撼音效 + 爆发特效
    schedule(() => {
      slotEl.classList.add('is-flipped');
      spawnFlipBurst(cx, cy, card.subject, card.rarity);

      if (card.rarity === 'legendary') {
        KD.Audio.playSfx('cardFlipLegendary');
        triggerShake(true);
        showShoutBanner('👑 哇哦——！金！色！传！说！！！', 'legendary');
        spawnCelebrationConfetti();
      } else if (card.rarity === 'epic') {
        KD.Audio.playSfx('cardFlipEpic');
        triggerShake(false);
        showShoutBanner('✦ 哇——！史！诗！！', 'epic');
      } else if (card.rarity === 'rare') {
        KD.Audio.playSfx('cardFlipRare');
        showShoutBanner('◆ 稀有佳作！', 'rare');
      } else {
        KD.Audio.playSfx('cardFlipCommon');
      }

      // 弹出手绘卡名飘带
      const rib = rootEl && rootEl.querySelector(`#ritual-ribbon-${idx}`);
      if (rib) rib.classList.add('show');
    }, 180);

    const tipEl = rootEl.querySelector('#ritual-flip-tip');
    if (tipEl) {
      tipEl.textContent = `✨ 已翻开 ${flippedSet.size}/${pulls.length} 张（点击卡牌右上角 i 可查单词/古诗）`;
    }

    // 帧⑧：当所有卡牌均已翻开 -> 弹出“恭喜获得卡牌！”手绘卷轴与礼花！
    if (flippedSet.size >= pulls.length) {
      const flipAllBtn = rootEl.querySelector('#btn-ritual-flip-all');
      if (flipAllBtn) flipAllBtn.classList.add('hidden');
      schedule(() => enterCompleteStage(), 620);
    }
  }

  function enterCompleteStage() {
    if (!currentResult || !rootEl || phase === 'complete') return;
    phase = 'complete';
    KD.Audio.playSfx('packComplete');
    spawnCelebrationConfetti();
    renderBagPanel();

    const pulls = currentResult.pulls || [];
    const newCnt = pulls.filter((x) => x.isNew).length;
    const refund = currentResult.totalRefund || 0;
    const totalLeft = KD.Profile.getTotalOwnedPacks();

    const scrollBanner = rootEl.querySelector('#ritual-scroll-banner');
    if (scrollBanner) {
      scrollBanner.innerHTML = `
        <div class="ritual-scroll-title">🎉 恭喜获得卡牌！</div>
        <div class="ritual-scroll-sub">
          已收入收藏 · 新解锁 <strong>${newCnt}</strong> 张${refund > 0 ? ` · 满编重复返还 <strong>+${refund}💰</strong>` : ''}
        </div>
      `;
      scrollBanner.classList.remove('hidden');
    }

    const isTeacher = KD.Profile.isTeacher();
    const actions = rootEl.querySelector('#ritual-fan-actions');
    if (actions) {
      actions.innerHTML = `
        ${(isTeacher || totalLeft > 0)
          ? `<button type="button" class="ritual-paper-btn primary" id="btn-ritual-again">✨ 再开一包（${isTeacher ? '老师无限 ∞' : `剩余 ${totalLeft} 包`}）</button>`
          : `<button type="button" class="ritual-paper-btn primary" id="btn-ritual-buy-more">🛒 去集市买新卡包</button>`}
        <button type="button" class="ritual-paper-btn" id="btn-ritual-to-deck">🎴 编入 15 张卡组</button>
      `;

      const againBtn = actions.querySelector('#btn-ritual-again');
      if (againBtn) {
        againBtn.addEventListener('click', () => {
          KD.Audio.playSfx('click');
          resetToAltarIdle();
        });
      }
      const buyBtn = actions.querySelector('#btn-ritual-buy-more');
      if (buyBtn) {
        buyBtn.addEventListener('click', () => {
          KD.Audio.playSfx('click');
          close();
          if (onOpenMarketCallback) onOpenMarketCallback();
        });
      }
      const deckBtn = actions.querySelector('#btn-ritual-to-deck');
      if (deckBtn) {
        deckBtn.addEventListener('click', () => {
          KD.Audio.playSfx('click');
          close();
          if (onOpenCollectionCallback) onOpenCollectionCallback();
        });
      }
    }
  }

  function resetToAltarIdle() {
    clearAllTimers();
    currentResult = null;
    flippedSet = new Set();
    phase = 'idle';
    const stageLayer = rootEl && rootEl.querySelector('#ritual-center-stage');
    if (stageLayer) stageLayer.innerHTML = '';
    const hintEl = rootEl && rootEl.querySelector('#ritual-altar-hint');
    if (hintEl) hintEl.classList.remove('hidden');
    renderBagPanel();
  }

  // ===== 打开 / 关闭全屏炉石开包仪式室 =====
  function open(opts) {
    const o = opts || {};
    onCloseCallback = o.onClose || null;
    onOpenMarketCallback = o.onOpenMarket || null;
    onOpenCollectionCallback = o.onOpenCollection || null;
    onInspectCardCallback = o.onInspectCard || null;

    if (rootEl) close();

    isOpen = true;
    phase = 'idle';
    currentResult = null;
    flippedSet = new Set();
    particles.length = 0;
    rings.length = 0;
    glyphs.length = 0;
    starburst = null;

    const DATA = KD.DATA;
    const bgUrl = DATA.safeAsset('assets/bg_pack_room.jpg');

    rootEl = document.createElement('div');
    rootEl.id = 'pack-ritual-overlay';
    rootEl.className = 'pack-ritual-overlay';
    rootEl.style.backgroundImage = `url('${bgUrl}')`;

    rootEl.innerHTML = `
      <div class="ritual-candle-vignette"></div>
      <canvas id="ritual-vfx-canvas" class="ritual-vfx-canvas"></canvas>

      <!-- 顶部简洁羊皮纸条 -->
      <div class="ritual-top-bar">
        <div class="ritual-title-tag">🕯️ 魔法学院 · 炉石开包仪式室</div>
        <div class="ritual-top-tools">
          <span class="ritual-coin-pill" id="ritual-coin-val">${KD.Profile.isTeacher() ? '👩‍🏫 老师特权 · 💰 ∞' : `💰 ${KD.Profile.formatCoins()}`}</span>
          <button type="button" class="ritual-mini-btn" id="btn-ritual-bgm">
            ${KD.Audio.isBgmMuted() ? '🔇 酒馆乐关' : '🎵 酒馆乐开'}
          </button>
          <button type="button" class="ritual-mini-btn" id="btn-ritual-sfx">
            ${KD.Audio.isSfxMuted() ? '🔇 音效关' : '🔊 音效开'}
          </button>
        </div>
      </div>

      <!-- 左侧磨损皮袋囤包区 -->
      <aside class="ritual-bag-panel">
        <div class="ritual-bag-header">
          <span class="ritual-bag-title">🎒 卡包皮袋</span>
          <span class="ritual-bag-count-tag" id="ritual-bag-count">0 包</span>
        </div>
        <div class="ritual-bag-list" id="ritual-bag-list"></div>
      </aside>

      <!-- 中央（偏右对齐桌心）粉笔魔法仪式阵投放区 -->
      <div class="ritual-altar-zone" id="ritual-altar-zone">
        <div class="ritual-altar-ring"></div>
        <div class="ritual-altar-hint" id="ritual-altar-hint">
          <div class="ritual-hint-main">✨ 魔法仪式阵</div>
          <div class="ritual-hint-sub">拖动左侧卡包至此，或单击卡包开启仪式</div>
        </div>
      </div>

      <!-- 居中动效 & 扇形翻牌主舞台 -->
      <div class="ritual-center-stage" id="ritual-center-stage"></div>

      <!-- 右下角手绘有机纸质返回按钮 -->
      <div class="ritual-bottom-nav">
        <button type="button" class="ritual-paper-btn" id="btn-ritual-back-market">🛒 返回集市</button>
        <button type="button" class="ritual-paper-btn" id="btn-ritual-collection">📚 我的收藏</button>
      </div>

      <div class="ritual-toast" id="ritual-toast"></div>
    `;

    document.body.appendChild(rootEl);
    canvas = rootEl.querySelector('#ritual-vfx-canvas');
    cctx = canvas ? canvas.getContext('2d') : null;
    resizeCanvas();
    initAmbientMotes();
    window.addEventListener('resize', resizeCanvas);

    renderBagPanel();

    // 切换欢快凯尔特酒馆开包 BGM + 篝火环境音
    KD.Audio.unlock();
    KD.Audio.setBgmTheme('tavern');

    // 绑定顶部与右下角按钮
    rootEl.querySelector('#btn-ritual-bgm').addEventListener('click', (e) => {
      const muted = KD.Audio.toggleBgm();
      if (!muted) KD.Audio.startBgm();
      e.currentTarget.textContent = muted ? '🔇 酒馆乐关' : '🎵 酒馆乐开';
    });
    rootEl.querySelector('#btn-ritual-sfx').addEventListener('click', (e) => {
      const muted = KD.Audio.toggleSfx();
      e.currentTarget.textContent = muted ? '🔇 音效关' : '🔊 音效开';
    });
    rootEl.querySelector('#btn-ritual-back-market').addEventListener('click', () => {
      KD.Audio.playSfx('click');
      close();
      if (onOpenMarketCallback) onOpenMarketCallback();
    });
    rootEl.querySelector('#btn-ritual-collection').addEventListener('click', () => {
      KD.Audio.playSfx('click');
      close();
      if (onOpenCollectionCallback) onOpenCollectionCallback();
    });

    lastTs = 0;
    rafId = requestAnimationFrame(vfxLoop);

    // 若从集市点“购买并立即开包”，自动展示引导或立即启动该卡包！
    if (o.autoOpenPackId) {
      schedule(() => {
        if (isOpen && phase === 'idle') {
          const bagRect = rootEl.querySelector('.ritual-bag-panel')?.getBoundingClientRect();
          const startPos = bagRect
            ? { x: bagRect.left + bagRect.width * 0.55, y: bagRect.top + bagRect.height * 0.45 }
            : null;
          beginOpenPack(o.autoOpenPackId, startPos);
        }
      }, 260);
    }
  }

  function close() {
    clearAllTimers();
    cleanupDrag();
    isOpen = false;
    phase = 'idle';
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('resize', resizeCanvas);
    KD.Audio.setAltarHum(false);
    KD.Audio.setBgmTheme('academy');

    if (rootEl && rootEl.parentNode) {
      rootEl.parentNode.removeChild(rootEl);
    }
    rootEl = null;
    canvas = null;
    cctx = null;

    if (onCloseCallback) {
      const cb = onCloseCallback;
      onCloseCallback = null;
      cb();
    }
  }

  KD.PackRitual = {
    open,
    close,
    isOpen: () => isOpen,
    getPhase: () => phase,
    // 供自动化测试或快捷键触发当前阶段
    debugOpenPack: (packId) => beginOpenPack(packId, null),
    debugFlipAll: () => {
      const btn = rootEl && rootEl.querySelector('#btn-ritual-flip-all');
      if (btn) btn.click();
    }
  };
})();

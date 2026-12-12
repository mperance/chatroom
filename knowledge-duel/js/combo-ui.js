/* 《脑力守护者：知识卡牌对决》场景 A (20s限时连击 + 羊皮纸草稿纸Canvas)、
 * 场景 B (红蓝光束对撞实时抢答打断 + 碎屏漫画爆泡) 与 200英语/50成语/50古诗全量题库浏览器
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});

  let activeComboDuelKey = '';
  let scratchpadApi = null;
  let interruptCooldownUntil = 0;
  let globalComboKeyBound = false;

  function ensureGlobalComboKeyboard() {
    if (globalComboKeyBound) return;
    globalComboKeyBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const overlay = document.getElementById('duel-overlay');
      if (!overlay || overlay.classList.contains('hidden')) return;
      const inp = overlay.querySelector('#combo-num-input');
      if (!inp || inp.disabled) return;
      const ae = document.activeElement;
      if (ae === inp) return;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (inp.value.length < 7) inp.value += e.key;
        try { inp.focus(); } catch (_e) {}
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        inp.value = inp.value.slice(0, -1);
        try { inp.focus(); } catch (_e) {}
      } else if (e.key === 'Enter') {
        e.preventDefault();
        overlay.querySelector('#btn-combo-submit')?.click();
      }
    });
  }

  function calcLiveComboDmg(duel, caster) {
    const DATA = KD.DATA;
    const scored = Math.min(DATA.COMBO_MAX_HITS_CAP || 8, duel.comboCorrectCount || 0);
    let dmg = scored * (duel.comboBaseMult || 0);
    if (caster && caster.mathMulNext) dmg = Math.round(dmg * (DATA.MATH_MUL_COMBO_FACTOR || 1.4));
    if (duel.fierceActive) dmg = Math.round(dmg * (DATA.FIERCE_DMG_MULT || 1.6));
    return dmg;
  }

  // ==================== 羊皮纸自由手写草稿纸 <canvas> 控制器 ====================
  function mountScratchpad(canvas, toolbar) {
    if (!canvas) return null;
    const ctx = canvas.getContext('2d');
    let tool = 'pencil'; // 'pencil' | 'red' | 'eraser'
    let drawing = false;
    let strokes = []; // [{ tool, pts: [{x,y}] }]
    let curStroke = null;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const cw = Math.max(200, Math.floor(rect.width || 300));
      const ch = Math.max(200, Math.floor(rect.height || 300));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      redrawAll();
    }

    function drawPaperLines(w, h) {
      ctx.clearRect(0, 0, w, h);
      // 淡暖铅笔方格/横线草稿纸肌理
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 102, 70, 0.17)';
      ctx.lineWidth = 1;
      for (let y = 28; y < h; y += 26) {
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(w - 10, y);
        ctx.stroke();
      }
      // 左侧竖式红棕辅助边线
      ctx.strokeStyle = 'rgba(184, 72, 54, 0.24)';
      ctx.beginPath();
      ctx.moveTo(28, 8);
      ctx.lineTo(28, h - 8);
      ctx.stroke();
      // 右下角淡铅笔涂鸦提示水印
      if (strokes.length === 0) {
        ctx.fillStyle = 'rgba(110, 88, 64, 0.34)';
        ctx.font = '700 12px "KaiTi","STKaiti",serif';
        ctx.fillText('在此列竖式草稿（支持鼠标 / 触屏手写）', 36, 22);
      }
      ctx.restore();
    }

    function drawSingleStroke(st) {
      if (!st || !st.pts || st.pts.length === 0) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (st.tool === 'eraser') {
        ctx.strokeStyle = '#f6ebd2';
        ctx.lineWidth = 16;
      } else if (st.tool === 'red') {
        ctx.strokeStyle = 'rgba(182, 54, 38, 0.88)';
        ctx.lineWidth = 2.6;
      } else {
        // 真实石墨铅笔深炭灰笔触
        ctx.strokeStyle = 'rgba(48, 39, 31, 0.88)';
        ctx.lineWidth = 2.4;
      }
      ctx.beginPath();
      ctx.moveTo(st.pts[0].x, st.pts[0].y);
      if (st.pts.length === 1) {
        ctx.lineTo(st.pts[0].x + 0.5, st.pts[0].y + 0.5);
      } else {
        for (let i = 1; i < st.pts.length; i += 1) {
          ctx.lineTo(st.pts[i].x, st.pts[i].y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    function redrawAll() {
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      drawPaperLines(w, h);
      strokes.forEach(drawSingleStroke);
    }

    function getPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      drawing = true;
      const p = getPos(e);
      curStroke = { tool, pts: [p] };
      strokes.push(curStroke);
      if (strokes.length === 1) redrawAll();
      else drawSingleStroke(curStroke);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || !curStroke) return;
      e.preventDefault();
      const p = getPos(e);
      const prev = curStroke.pts[curStroke.pts.length - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) < 1.5) return;
      curStroke.pts.push(p);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = curStroke.tool === 'eraser' ? '#f6ebd2' : (curStroke.tool === 'red' ? 'rgba(182,54,38,0.88)' : 'rgba(48,39,31,0.88)');
      ctx.lineWidth = curStroke.tool === 'eraser' ? 16 : (curStroke.tool === 'red' ? 2.6 : 2.4);
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    });

    const endDraw = () => { drawing = false; curStroke = null; };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    if (toolbar) {
      toolbar.querySelectorAll('[data-sp-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          tool = btn.dataset.spTool;
          toolbar.querySelectorAll('[data-sp-tool]').forEach((b) => b.classList.toggle('active', b === btn));
        });
      });
      toolbar.querySelector('[data-sp-undo]')?.addEventListener('click', () => {
        strokes.pop();
        redrawAll();
      });
      toolbar.querySelector('[data-sp-clear]')?.addEventListener('click', () => {
        strokes = [];
        redrawAll();
      });
    }

    requestAnimationFrame(resize);
    return {
      resize,
      clear() { strokes = []; redrawAll(); },
      getStrokeCount: () => strokes.length
    };
  }

  // ==================== 场景 A & B：限时连击草稿纸 / 实时抢答打断界面 ====================
  function renderComboOverlay(duelOverlay, st, ctxInfo) {
    const DATA = KD.DATA;
    const { esc } = DATA;
    const duel = st.activeDuel;
    const card = duel.card;
    const q = duel.question;
    const caster = st.players[duel.casterIdx];
    const opp = st.players[1 - duel.casterIdx];
    const myIdx = ctxInfo.myIdx;
    const isCasterLocal = !caster.isAI && duel.casterIdx === myIdx;
    const isDefenderInterrupt = !isCasterLocal && !duel.answered;
    const res = st.phase === 'resolving' ? st.lastResolution : null;

    const duelKey = `${card.uid}_${duel.startedAt}_${isDefenderInterrupt ? 'def' : 'cast'}`;
    const existingShell = duelOverlay.querySelector('#combo-duel-shell');

    // 若为同一场连击的下一题，且未进入结算，则局部无损刷新题目（保留玩家草稿纸笔迹！）
    if (!res && existingShell && activeComboDuelKey === duelKey) {
      patchComboQuestion(duelOverlay, duel, isDefenderInterrupt, ctxInfo);
      return;
    }

    activeComboDuelKey = res ? '' : duelKey;
    const remMs = duel.answered ? 0 : Math.max(0, duel.endsAt - Date.now());
    const secLeft = Number((remMs / 1000).toFixed(remMs < 5000 ? 1 : 0));
    const pct = duel.answered ? 0 : Math.max(0, Math.min(100, (remMs / (duel.timeLimitSec * 1000)) * 100));
    const curDmg = calcLiveComboDmg(duel, caster);
    const eqText = q.equation || q.content;

    let feedbackHtml = '';
    if (res) {
      const isInt = !!res.interrupted;
      const notesHtml = (res.factionNotes && res.factionNotes.length > 0)
        ? `<div class="faction-notes-strip">${res.factionNotes.map((n) => `<span class="faction-note-chip">${esc(n)}</span>`).join('')}</div>`
        : '';
      feedbackHtml = `
        <div class="duel-feedback ${isInt ? 'fail is-interrupted' : (res.isCorrect ? 'ok' : 'fail')}">
          <div style="flex:1;">
            <div class="duel-feedback-title">
              ${isInt ? `💥 ${esc(res.effectText)}` : (res.isCorrect ? `⚡ ${esc(res.effectText)}` : `💨 ${esc(res.effectText)}`)}
            </div>
            <div class="duel-feedback-explain">
              ${!res.isCorrect && res.correctText ? `<strong>该题答案：${esc(res.correctText)}</strong> · ` : ''}
              ${esc(res.explain || '')}
            </div>
            ${notesHtml}
          </div>
          ${st.mode !== 'online' ? '<button type="button" class="secondary-btn" id="btn-duel-continue">继续</button>' : ''}
        </div>
      `;
    }

    const numpadDigits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'];
    const numpadHtml = !res ? `
      <div class="combo-input-row">
        <input type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" class="combo-num-input" id="combo-num-input"
          placeholder="${isDefenderInterrupt ? '直接算出数字抢答反打…' : '直接输入计算结果后回车…'}" />
        <button type="button" class="primary-btn combo-submit-btn ${isDefenderInterrupt ? 'is-interrupt-btn' : ''}" id="btn-combo-submit">
          ${isDefenderInterrupt ? '⚡ 抢答反打!' : '✓ 提交答案'}
        </button>
      </div>
      <div class="combo-numpad combo-numpad-pure">
        ${numpadDigits.map((d) => `<button type="button" class="numpad-key ${d === '✓' ? 'is-ok' : (d === '⌫' ? 'is-del' : '')}" data-numpad="${d}">${d === '✓' ? '✓ 提交' : d}</button>`).join('')}
      </div>
      <div class="combo-pure-hint">⌨️ 纯计算连击（无选择题）：可用键盘直接输数字按回车，或点数字键作答</div>
    ` : '';

    const interruptBannerHtml = res && res.interrupted ? `
      <div class="interrupt-jagged-bubble">⚡ 反打成功！卡牌失效！COUNTER!</div>
    ` : '';

    duelOverlay.classList.remove('hidden');
    duelOverlay.innerHTML = `
      <div class="combo-duel-shell ${isDefenderInterrupt ? 'is-clash-mode' : ''} ${res && res.interrupted ? 'is-shattered' : ''}" id="combo-duel-shell">
        ${interruptBannerHtml}

        <!-- 左侧主区：限时燃烧引信 + 红蓝对撞光束 + 算式连刷 -->
        <div class="combo-left-board">
          <div class="combo-top-header">
            <div>
              <div class="combo-badge-row">
                <span class="combo-mode-pill ${isDefenderInterrupt ? 'is-interrupt' : ''}">
                  ${isDefenderInterrupt ? '⚡ 实时反打 · 纯计算' : `🔥 ${duel.timeLimitSec}s 纯计算连击 · 草稿纸模式`}
                </span>
                <span class="combo-card-tag">【${esc(card.card_name)}】</span>
              </div>
              <div class="combo-sub-line">
                ${isDefenderInterrupt
                  ? `抢在 ${esc(caster.name)} 之前算出本题答案，立刻<strong>反打令其卡牌失效</strong>（能量不返还）！`
                  : `${esc(caster.name)} 连续心算/草稿计算 · 伤害 = 答对题数 × ${duel.comboBaseMult}${duel.fierceActive ? ' × 肃杀1.6' : ''}`}
              </div>
            </div>
            <div class="combo-hourglass-box">
              <span class="hourglass-ico">⏳</span>
              <span class="duel-timer-num ${remMs <= 5000 && !res ? 'urgent' : ''}" id="duel-timer-val">
                ${res ? (res.interrupted ? '💥' : (res.isCorrect ? '✓' : '✕')) : `${secLeft}s`}
              </span>
            </div>
          </div>

          <!-- 燃烧麻绳引信条（场景 A） -->
          <div class="combo-fuse-wrap">
            <span class="fuse-label">引信</span>
            <div class="combo-fuse-track">
              <div class="combo-fuse-fill" id="duel-progress-fill" style="width:${pct.toFixed(1)}%">
                <span class="fuse-spark-tip" aria-hidden="true">🔥</span>
              </div>
            </div>
            <span class="fuse-label">${duel.timeLimitSec}s</span>
          </div>

          <!-- 红蓝能量对撞光束条（场景 B） -->
          <div class="clash-beam-wrap">
            <span class="clash-side-label red">🔴 ${esc(st.players[0].name)}</span>
            <div class="clash-beam-track">
              <div class="clash-beam-red" id="clash-beam-red" style="width:50%"></div>
              <div class="clash-beam-spark" id="clash-beam-spark" style="left:50%">⚡</div>
              <div class="clash-beam-blue" id="clash-beam-blue" style="width:50%"></div>
            </div>
            <span class="clash-side-label blue">${esc(st.players[1].name)} 🔵</span>
          </div>

          <!-- 实时连击计分板 -->
          <div class="combo-score-strip">
            <div class="combo-counter-chip">
              <span>🔥 已连对</span>
              <strong id="combo-count-val">${duel.comboCorrectCount}</strong>
              <span>题</span>
            </div>
            <div class="combo-plus-flash" id="combo-plus-flash">+1 连击!</div>
            <div class="combo-power-chip">
              <span>当前累计伤害：</span>
              <strong id="combo-power-val">${res ? res.finalPower : curDmg}</strong>
            </div>
          </div>

          <!-- 悬浮手绘黑板算式框 -->
          <div class="combo-equation-box ${isDefenderInterrupt ? 'is-clash-eq' : ''}">
            <div class="combo-eq-tag" id="combo-eq-tag">第 ${duel.questionSeq} 题 · ${esc(card.topic_hint)}</div>
            <div class="combo-eq-text" id="combo-eq-text">${esc(eqText)}</div>
          </div>

          ${numpadHtml}

          ${feedbackHtml}
        </div>

        <!-- 右侧：磨损羊皮纸自由手写草稿纸 <canvas>（场景 A） -->
        <div class="combo-scratchpad-panel">
          <div class="scratchpad-header">
            <span class="scratchpad-title">📝 羊皮纸草稿纸</span>
            <div class="scratchpad-tools" id="scratchpad-tools">
              <button type="button" class="sp-tool-btn active" data-sp-tool="pencil" title="铅笔">✏️铅笔</button>
              <button type="button" class="sp-tool-btn" data-sp-tool="red" title="红笔标注">🖊️红笔</button>
              <button type="button" class="sp-tool-btn" data-sp-tool="eraser" title="橡皮擦">🧽擦</button>
              <button type="button" class="sp-tool-btn" data-sp-undo title="撤销一笔">↩</button>
              <button type="button" class="sp-tool-btn" data-sp-clear title="清空草稿纸">🧹清空</button>
            </div>
          </div>
          <div class="scratchpad-canvas-wrap">
            <canvas id="duel-scratchpad-canvas" class="scratchpad-canvas"></canvas>
          </div>
          <div class="scratchpad-foot">💡 竖式加减/乘除可直接在纸上书写，换题不清空笔迹！</div>
        </div>
      </div>
    `;

    // 挂载手写草稿纸 Canvas
    scratchpadApi = mountScratchpad(
      duelOverlay.querySelector('#duel-scratchpad-canvas'),
      duelOverlay.querySelector('#scratchpad-tools')
    );

    ensureGlobalComboKeyboard();
    bindComboInputs(duelOverlay, st, isDefenderInterrupt, ctxInfo);

    duelOverlay.querySelector('#btn-duel-continue')?.addEventListener('click', () => {
      KD.Engine.finishResolution();
    });

    const inp = duelOverlay.querySelector('#combo-num-input');
    if (inp && !res) {
      setTimeout(() => { try { inp.focus(); } catch (_e) {} }, 30);
    }
  }

  function bindComboInputs(duelOverlay, st, isDefenderInterrupt, ctxInfo) {
    const submitValue = (val) => {
      const curSt = ctxInfo.getActiveState();
      if (!curSt || !curSt.activeDuel || curSt.activeDuel.answered) return;
      const seq = curSt.activeDuel.questionSeq;
      if (isDefenderInterrupt) {
        if (Date.now() < interruptCooldownUntil) {
          ctxInfo.showToast('抢答失误冷却中，请稍候 1 秒再试！', 900);
          return;
        }
        ctxInfo.dispatchInterrupt(val, seq);
      } else {
        ctxInfo.dispatchComboSubmit(val, seq);
      }
    };

    const inp = duelOverlay.querySelector('#combo-num-input');
    const subBtn = duelOverlay.querySelector('#btn-combo-submit');
    const doInputSubmit = () => {
      if (!inp) return;
      const v = inp.value.trim();
      if (!v) return;
      inp.value = '';
      submitValue(v);
    };

    if (subBtn) subBtn.addEventListener('click', doInputSubmit);
    if (inp) {
      inp.addEventListener('input', () => {
        const digits = inp.value.replace(/[^\d]/g, '').slice(0, 7);
        if (inp.value !== digits) inp.value = digits;
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          doInputSubmit();
        }
      });
    }

    duelOverlay.querySelectorAll('[data-numpad]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!inp) return;
        const k = btn.dataset.numpad;
        KD.Audio.playSfx('click');
        if (k === '⌫') inp.value = inp.value.slice(0, -1);
        else if (k === '✓') doInputSubmit();
        else if (inp.value.length < 7) inp.value += k;
        inp.focus();
      });
    });
  }

  // 局部刷新下一题（完全保留右侧草稿纸笔迹！）
  function patchComboQuestion(duelOverlay, duel, isDefenderInterrupt, ctxInfo) {
    const q = duel.question;
    const caster = ctxInfo.getActiveState()?.players[duel.casterIdx];

    const tagEl = duelOverlay.querySelector('#combo-eq-tag');
    const eqEl = duelOverlay.querySelector('#combo-eq-text');
    const cntEl = duelOverlay.querySelector('#combo-count-val');
    const powEl = duelOverlay.querySelector('#combo-power-val');
    const flashEl = duelOverlay.querySelector('#combo-plus-flash');
    const inp = duelOverlay.querySelector('#combo-num-input');

    if (tagEl) tagEl.textContent = `第 ${duel.questionSeq} 题 · ${duel.card.topic_hint}`;
    if (eqEl) eqEl.textContent = q.equation || q.content;
    if (cntEl) cntEl.textContent = String(duel.comboCorrectCount);
    if (powEl) {
      powEl.textContent = String(calcLiveComboDmg(duel, caster));
    }

    if (flashEl && duel.comboCorrectCount > 0) {
      flashEl.textContent = `+1 连击！(×${duel.comboCorrectCount})`;
      flashEl.classList.remove('pop');
      void flashEl.offsetWidth;
      flashEl.classList.add('pop');
    }

    if (inp) {
      inp.value = '';
      try { inp.focus(); } catch (_e) {}
    }
  }

  function updateClashBeamVisual(tick) {
    const redBar = document.getElementById('clash-beam-red');
    const blueBar = document.getElementById('clash-beam-blue');
    const spark = document.getElementById('clash-beam-spark');
    if (!redBar || !blueBar || !spark) return;
    const aiRatio = Number(tick.aiClashRatio) || 0;
    let redPct = 50;
    if (tick.isAiCasting) {
      // 对手 AI 正在施法读题：蓝光逐步压迫红方，提醒玩家抢先答对反打！
      redPct = Math.max(14, Math.min(82, 76 - aiRatio * 58));
    } else if (tick.aiCounterActive) {
      // 玩家施法且 AI 企图反打：AI 读题越久蓝光越逼近
      redPct = Math.max(18, Math.min(84, 58 - aiRatio * 38 + (tick.comboCorrectCount || 0) * 3));
    } else {
      // 仅玩家施法 / 无 AI 反打压力或 PvP 对峙
      redPct = Math.max(24, Math.min(82, 54 + (tick.comboCorrectCount || 0) * 4));
    }
    const bluePct = 100 - redPct;
    redBar.style.width = `${redPct.toFixed(1)}%`;
    blueBar.style.width = `${bluePct.toFixed(1)}%`;
    spark.style.left = `${redPct.toFixed(1)}%`;
  }

  function markInterruptCooldown() {
    interruptCooldownUntil = Date.now() + 1400;
  }

  function resetComboKey() {
    activeComboDuelKey = '';
    scratchpadApi = null;
  }

  // ==================== 📚 200 情景英语 + 50 成语故事 + 50 古诗词全量题库浏览器 ====================
  let bankState = { tab: 'en', enTag: 'all', cnDiff: 0, query: '' };

  function openBankExplorerModal(modalRoot) {
    if (!modalRoot) return;
    const DATA = KD.DATA;
    const { esc } = DATA;
    modalRoot.classList.remove('hidden');

    const enAll = DATA.ENGLISH_200 || [];
    const idiomsAll = DATA.EXT_IDIOMS && DATA.EXT_IDIOMS.length ? DATA.EXT_IDIOMS : DATA.IDIOM_LIBRARY;
    const poemsAll = DATA.EXT_POEMS && DATA.EXT_POEMS.length ? DATA.EXT_POEMS : DATA.POEM_LIBRARY;
    const g7Vocab = DATA.VOCAB_G7_50 || [];
    const poemBlank = DATA.POETRY_BLANK_30 || [];

    let bodyHtml = '';
    const qLower = (bankState.query || '').trim().toLowerCase();

    if (bankState.tab === 'g7v') {
      const filtered = g7Vocab.filter((v) => {
        if (bankState.enTag !== 'all' && v.category !== bankState.enTag) return false;
        if (qLower && !v.word.toLowerCase().includes(qLower) && !v.translation.includes(qLower)) return false;
        return true;
      });
      bodyHtml = `
        <div class="bank-filter-row">
          <div class="pill-group">
            ${['all', '日常对话', '奇幻故事', '科学探索'].map((t) => `<button type="button" class="opt-pill ${bankState.enTag === t ? 'active' : ''}" data-bk-tag="${esc(t)}">${t === 'all' ? `全部 (${g7Vocab.length})` : esc(t)}</button>`).join('')}
          </div>
          <input type="text" class="text-input" id="bk-search-input" value="${esc(bankState.query)}" placeholder="搜索初一词汇…" style="max-width:210px;padding:5px 10px;font-size:12px;" />
        </div>
        <div class="bank-scroll-box">
          <table class="word-table">
            <thead><tr><th>单词</th><th>中文释义</th><th>时态选择题 (3错1对)</th><th>情景分类</th></tr></thead>
            <tbody>
              ${filtered.map((v) => `
                <tr>
                  <td><strong>${esc(v.word)}</strong></td>
                  <td>${esc(v.translation)}</td>
                  <td style="font-size:11.5px;">
                    <span style="color:#6b5239;font-weight:800;">${esc(v.tense_prompt)}：</span>
                    ${(v.tense_options || []).map((opt) => opt === v.correct_tense
                      ? `<strong style="color:#1e6b32;background:#d6ecd0;padding:1px 5px;border-radius:4px;margin-right:4px;">✓ ${esc(opt)}</strong>`
                      : `<span style="color:#6f5a46;margin-right:4px;">${esc(opt)}</span>`).join('')}
                  </td>
                  <td><span class="grade-tag">${esc(v.category)}</span></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (bankState.tab === 'pblank') {
      const filtered = poemBlank.filter((p) => {
        if (bankState.cnDiff > 0 && p.difficulty !== bankState.cnDiff) return false;
        if (qLower && !p.title.includes(qLower) && !p.author.includes(qLower) && !p.full_text.includes(qLower)) return false;
        return true;
      });
      bodyHtml = `
        <div class="bank-filter-row">
          <div class="pill-group">
            ${[0, 1, 2, 3].map((d) => `<button type="button" class="opt-pill ${bankState.cnDiff === d ? 'active' : ''}" data-bk-diff="${d}">${d === 0 ? `全部 (${poemBlank.length})` : `${d}级难度`}</button>`).join('')}
          </div>
          <input type="text" class="text-input" id="bk-search-input" value="${esc(bankState.query)}" placeholder="搜索必背古诗挖空…" style="max-width:210px;padding:5px 10px;font-size:12px;" />
        </div>
        <div class="bank-scroll-box">
          <div class="knowledge-grid">
            ${filtered.map((p) => `
              <div class="knowledge-item-box">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:14px;color:#8f2d18;">《${esc(p.title)}》· ${esc(p.author)}</strong>
                  <span class="grade-tag" style="color:#a85a10;">${p.difficulty}级</span>
                </div>
                <div style="margin-top:4px;font-weight:900;color:#2b2118;">挖空：${esc(p.question_blank)}</div>
                <div style="margin-top:3px;font-size:11.5px;color:#1e6b32;font-weight:900;">✓ 答案：${esc(p.correct_answer)}</div>
                <div style="margin-top:2px;font-size:11px;color:#7a4030;">易混项：${(p.wrong_answers || []).map((w) => esc(w)).join(' / ')}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else if (bankState.tab === 'en') {
      const filtered = enAll.filter((w) => {
        if (bankState.enTag !== 'all' && w.tag !== bankState.enTag) return false;
        if (qLower && !w.word.toLowerCase().includes(qLower) && !w.meaning.includes(qLower) && !w.context.toLowerCase().includes(qLower)) return false;
        return true;
      });
      const tags = [
        { id: 'all', label: `全部 (${enAll.length})` },
        { id: '日常对话', label: `💬 日常对话 (${(DATA.ENGLISH_BY_TAG['日常对话'] || []).length})` },
        { id: '奇幻故事', label: `✨ 奇幻故事 (${(DATA.ENGLISH_BY_TAG['奇幻故事'] || []).length})` },
        { id: '科学探索', label: `🔭 科学探索 (${(DATA.ENGLISH_BY_TAG['科学探索'] || []).length})` }
      ];
      bodyHtml = `
        <div class="bank-filter-row">
          <div class="pill-group">
            ${tags.map((t) => `<button type="button" class="opt-pill ${bankState.enTag === t.id ? 'active' : ''}" data-bk-tag="${esc(t.id)}">${esc(t.label)}</button>`).join('')}
          </div>
          <input type="text" class="text-input" id="bk-search-input" value="${esc(bankState.query)}" placeholder="搜索单词或中文释义…" style="max-width:210px;padding:5px 10px;font-size:12px;" />
        </div>
        <div class="bank-scroll-box">
          <table class="word-table">
            <thead><tr><th>单词</th><th>词义</th><th>过去式 / -ing</th><th>情景标签 & 例句</th><th>难度</th></tr></thead>
            <tbody>
              ${filtered.map((w) => `
                <tr>
                  <td><strong>${esc(w.word)}</strong></td>
                  <td>${esc(w.meaning)}</td>
                  <td><code>${esc(w.past)}</code> / <code>${esc(w.ing)}</code></td>
                  <td style="font-size:11.5px;">
                    <span class="grade-tag" style="margin-right:4px;">${esc(w.tag)}</span>${esc(w.context)}
                    <div style="color:#66503c;font-size:11px;">${esc(w.contextCn || '')}</div>
                  </td>
                  <td style="white-space:nowrap;color:#a85a10;font-weight:900;">${'★'.repeat(w.difficulty)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (bankState.tab === 'idioms') {
      const filtered = idiomsAll.filter((it) => {
        if (bankState.cnDiff > 0 && it.difficulty !== bankState.cnDiff) return false;
        if (qLower && !it.idiom.includes(qLower) && !(it.story || '').includes(qLower) && !it.meaning.includes(qLower)) return false;
        return true;
      });
      bodyHtml = `
        <div class="bank-filter-row">
          <div class="pill-group">
            ${[0, 1, 2, 3, 4, 5].map((d) => `<button type="button" class="opt-pill ${bankState.cnDiff === d ? 'active' : ''}" data-bk-diff="${d}">${d === 0 ? `全部 (${idiomsAll.length})` : `${d}级难度`}</button>`).join('')}
          </div>
          <input type="text" class="text-input" id="bk-search-input" value="${esc(bankState.query)}" placeholder="搜索成语或故事…" style="max-width:210px;padding:5px 10px;font-size:12px;" />
        </div>
        <div class="bank-scroll-box">
          <div class="knowledge-grid">
            ${filtered.map((it) => `
              <div class="knowledge-item-box">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:14px;color:#8f2d18;">${esc(it.idiom)}</strong>
                  <span class="grade-tag" style="color:#a85a10;">${it.difficulty || 1}级 · ${'★'.repeat(it.difficulty || 1)}</span>
                </div>
                <div style="font-size:11.5px;color:#2b598a;font-weight:800;margin-top:2px;">典故：${esc(it.hero)} · ${esc(it.meaning)}</div>
                <div style="font-size:11.5px;color:#4a3929;margin-top:4px;line-height:1.5;">${esc(it.story || '')}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } else {
      const filtered = poemsAll.filter((p) => {
        if (bankState.cnDiff > 0 && p.difficulty !== bankState.cnDiff) return false;
        if (qLower && !p.title.includes(qLower) && !p.author.includes(qLower) && !p.lines.join('').includes(qLower)) return false;
        return true;
      });
      bodyHtml = `
        <div class="bank-filter-row">
          <div class="pill-group">
            ${[0, 1, 2, 3, 4, 5].map((d) => `<button type="button" class="opt-pill ${bankState.cnDiff === d ? 'active' : ''}" data-bk-diff="${d}">${d === 0 ? `全部 (${poemsAll.length})` : `${d}级难度`}</button>`).join('')}
          </div>
          <input type="text" class="text-input" id="bk-search-input" value="${esc(bankState.query)}" placeholder="搜索诗名/诗人/诗句…" style="max-width:210px;padding:5px 10px;font-size:12px;" />
        </div>
        <div class="bank-scroll-box">
          <div class="knowledge-grid">
            ${filtered.map((p) => `
              <div class="knowledge-item-box">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:14px;color:#8f2d18;">《${esc(p.title)}》</strong>
                  <span class="grade-tag" style="color:#a85a10;">${p.difficulty || 1}级</span>
                </div>
                <div style="font-size:11px;color:#6b5239;font-weight:800;">[${esc(p.dynasty || '古')}] ${esc(p.author)} · ${p.stance === 'fierce' ? '⚔️肃杀' : '🪷空灵'}</div>
                <div style="margin-top:4px;line-height:1.55;">${p.lines.map((l) => esc(l)).join('<br/>')}</div>
                ${Array.isArray(p.fragments) && p.fragments.length > 0
                  ? `<div style="margin-top:5px;font-size:10.5px;color:#2e6b40;font-weight:800;">🧩 拼接碎片例：${p.fragments[0].map((f) => `[${esc(f)}]`).join(' ')}</div>`
                  : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    modalRoot.innerHTML = `
      <div class="modal-card is-wide">
        <div class="modal-title">
          <span>📚 魔法学院 · 海量扩展题库（200 情景英语 · 50 成语故事 · 50 古诗词）</span>
          <button type="button" class="secondary-btn" id="btn-close-bank" style="padding:5px 12px;">关闭</button>
        </div>
        <div class="pill-group" style="margin-bottom:10px;">
          <button type="button" class="opt-pill ${bankState.tab === 'en' ? 'active' : ''}" data-bk-tab="en">🌍 情景英语 (${enAll.length})</button>
          <button type="button" class="opt-pill ${bankState.tab === 'g7v' ? 'active' : ''}" data-bk-tab="g7v">⚡ 初一熔炉池 (${g7Vocab.length})</button>
          <button type="button" class="opt-pill ${bankState.tab === 'idioms' ? 'active' : ''}" data-bk-tab="idioms">📜 成语故事 (${idiomsAll.length})</button>
          <button type="button" class="opt-pill ${bankState.tab === 'poems' ? 'active' : ''}" data-bk-tab="poems">🏮 古诗碎片 (${poemsAll.length})</button>
          <button type="button" class="opt-pill ${bankState.tab === 'pblank' ? 'active' : ''}" data-bk-tab="pblank">🖋️ 古诗挖空 (${poemBlank.length})</button>
        </div>
        ${bodyHtml}
      </div>
    `;

    modalRoot.querySelector('#btn-close-bank')?.addEventListener('click', () => modalRoot.classList.add('hidden'));
    modalRoot.querySelectorAll('[data-bk-tab]').forEach((b) => {
      b.addEventListener('click', () => { bankState.tab = b.dataset.bkTab; bankState.query = ''; openBankExplorerModal(modalRoot); });
    });
    modalRoot.querySelectorAll('[data-bk-tag]').forEach((b) => {
      b.addEventListener('click', () => { bankState.enTag = b.dataset.bkTag; openBankExplorerModal(modalRoot); });
    });
    modalRoot.querySelectorAll('[data-bk-diff]').forEach((b) => {
      b.addEventListener('click', () => { bankState.cnDiff = Number(b.dataset.bkDiff); openBankExplorerModal(modalRoot); });
    });
    const searchEl = modalRoot.querySelector('#bk-search-input');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        bankState.query = searchEl.value;
        openBankExplorerModal(modalRoot);
        const again = modalRoot.querySelector('#bk-search-input');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
  }

  KD.ComboUI = {
    renderComboOverlay,
    updateClashBeamVisual,
    markInterruptCooldown,
    resetComboKey,
    openBankExplorerModal,
    getScratchpad: () => scratchpadApi
  };
})();

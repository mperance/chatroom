/* 《脑力守护者：知识卡牌对决》云课堂账号自动同步与云端存档模块
 * - 参照聊天室其他内置游戏（深渊尖塔 / 武器库等）：完全复用云课堂已登录账号，不弹任何额外登录窗！
 * - 自动识别聊天室账号角色：
 *   · 老师 / 超管账号 (role=teacher|super_admin / isAdmin=true / isSuperAdmin=true)：自动享 ∞ 无限金币、∞ 无限卡包、100 关直通
 *   · 学生账号 (role=student)：严格学生权限，金币/卡组/图鉴/100关星级全部持久化保存至云课堂服务端账号
 * - 若独立打开且无聊天室会话（如本地局域网调试或 file://）：直接以普通学生体验模式进入，零弹窗阻拦
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const CHATROOM_SESSION_KEY = 'chat_session_token';
  const PROFILE_API_URL = '/api/knowledge-duel/profile';
  const CAMPAIGN_CS_REWARD_API_URL = '/api/knowledge-duel/campaign-clear-reward';
  const EXCHANGE_API_URL = '/api/knowledge-duel/exchange';
  const CLASSROOM_INFO_API_URL = '/api/info';

  let currentUser = null;
  let chatSessionToken = '';
  let cloudSynced = false;
  let cloudReady = false; // 必须先完成首次服务端拉取后才允许回写，防止空档案覆盖旧云端存档
  let csRewardedStages = new Set();
  let csPointsBalance = 0;
  let teacherLocked = false;
  let lockPollTimer = null;
  let lockBc = null;
  let initialized = false;
  let saveTimer = null;
  let pendingSnapshot = null;
  let syncSeq = 0;

  function isHttpMode() {
    return location.protocol === 'http:' || location.protocol === 'https:';
  }

  function isSameOriginClassroom() {
    return isHttpMode() && location.pathname.startsWith('/knowledge-duel');
  }

  function readSharedChatSessionToken() {
    try {
      const own = sessionStorage.getItem(CHATROOM_SESSION_KEY) || '';
      if (own) return own;
    } catch (_e) {}
    try {
      if (window.parent && window.parent !== window) {
        const parentTok = window.parent.sessionStorage.getItem(CHATROOM_SESSION_KEY) || '';
        if (parentTok) return parentTok;
      }
    } catch (_e) {}
    return '';
  }

  function computeIsTeacher(u) {
    if (!u || typeof u !== 'object') return false;
    const role = String(u.role || '').toLowerCase();
    return (
      u.isTeacher === true ||
      u.isAdmin === true ||
      u.isSuperAdmin === true ||
      role === 'teacher' ||
      role === 'super_admin' ||
      role === 'admin'
    );
  }

  function normalizeUser(rawUser, sourceFallback) {
    if (!rawUser || typeof rawUser !== 'object') return null;
    const isTeacher = computeIsTeacher(rawUser);
    const uname = String(rawUser.username || rawUser.name || rawUser.account || '同学').slice(0, 16);
    return {
      userId: String(rawUser.userId || rawUser.id || rawUser.account || 'guest'),
      account: String(rawUser.account || ''),
      username: uname,
      name: uname,
      role: String(rawUser.role || (isTeacher ? 'teacher' : 'student')),
      isAdmin: isTeacher,
      isSuperAdmin: rawUser.isSuperAdmin === true || String(rawUser.role || '').toLowerCase() === 'super_admin',
      isTeacher,
      source: rawUser.source || sourceFallback || 'chatroom'
    };
  }

  function applyUser(rawUser, cloudProfile) {
    const normalized = normalizeUser(rawUser);
    if (!normalized) {
      currentUser = null;
      return null;
    }
    currentUser = normalized;

    if (KD.Profile && KD.Profile.setAccountIdentity) {
      KD.Profile.setAccountIdentity(currentUser, cloudProfile);
    }
    if (KD.MP && KD.MP.setIdentity) {
      KD.MP.setIdentity({ id: currentUser.userId, name: currentUser.username });
    }
    if (KD.UI && KD.UI.setDefaultIdentity) {
      KD.UI.setDefaultIdentity({ id: currentUser.userId, name: currentUser.username });
    }
    if (KD.UI && !KD.Engine?.getState()) {
      KD.UI.renderTitleScreen();
    }
    return currentUser;
  }

  async function syncFromChatroomAccount(token) {
    const tok = String(token || chatSessionToken || readSharedChatSessionToken() || '').trim();
    if (!isHttpMode()) return null;

    if (tok) chatSessionToken = tok;
    const mySeq = ++syncSeq;

    try {
      const headers = {};
      if (tok) headers.Authorization = `Bearer ${tok}`;
      const resp = await fetch(`${PROFILE_API_URL}?optional=1`, {
        method: 'GET',
        headers,
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (mySeq !== syncSeq) return null;
      const data = await resp.json().catch(() => null);
      if (data && typeof data.gameEnabled === 'boolean') {
        setTeacherLocked(data.gameEnabled === false);
      }
      if (!resp.ok || !data || data.status !== 'ok' || !data.self) {
        return null;
      }

      cloudSynced = true;
      cloudReady = false; // 先禁止加载期回写

      const serverProfile = data.profile && typeof data.profile === 'object' ? data.profile : null;
      if (Number.isFinite(Number(data.csPoints))) {
        csPointsBalance = Math.max(0, Math.floor(Number(data.csPoints)));
      }
      csRewardedStages = new Set(
        Array.isArray(serverProfile?.csRewardedStages)
          ? serverProfile.csRewardedStages.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1 && n <= 100)
          : []
      );
      const user = applyUser({ ...data.self, source: 'chatroom-account' }, serverProfile);

      cloudReady = true;

      // 若该聊天室账号服务端尚无存档，但本机浏览器已有历史进度，自动迁移保存一次到云课堂账号
      if (!serverProfile && KD.Profile && KD.Profile.serializeForCloud) {
        if (KD.Profile.hasNonDefaultLocalProgress && KD.Profile.hasNonDefaultLocalProgress()) {
          scheduleCloudSave(KD.Profile.serializeForCloud(), true);
        }
      }

      return user;
    } catch (_err) {
      return null;
    }
  }

  async function pushSnapshotToCloud(snapshot, useKeepalive) {
    if (!cloudSynced || !cloudReady || !snapshot || !isHttpMode()) return false;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (chatSessionToken) headers.Authorization = `Bearer ${chatSessionToken}`;
      const resp = await fetch(PROFILE_API_URL, {
        method: 'PUT',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ profile: snapshot }),
        keepalive: !!useKeepalive
      });
      return resp.ok;
    } catch (_err) {
      return false;
    }
  }

  function scheduleCloudSave(snapshot, immediate) {
    if (!cloudSynced || !cloudReady || !snapshot) return;
    pendingSnapshot = snapshot;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (immediate) {
      const toSend = pendingSnapshot;
      pendingSnapshot = null;
      pushSnapshotToCloud(toSend, false);
      return;
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (!pendingSnapshot) return;
      const toSend = pendingSnapshot;
      pendingSnapshot = null;
      pushSnapshotToCloud(toSend, false);
    }, 350);
  }

  function flushCloudSave(useKeepalive) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!pendingSnapshot) return;
    const toSend = pendingSnapshot;
    pendingSnapshot = null;
    pushSnapshotToCloud(toSend, useKeepalive !== false);
  }

  async function flushCloudSaveAsync() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!pendingSnapshot) return true;
    const toSend = pendingSnapshot;
    pendingSnapshot = null;
    return pushSnapshotToCloud(toSend, false);
  }

  function applyGuestFallback() {
    cloudSynced = false;
    cloudReady = false;
    chatSessionToken = '';
    csRewardedStages = new Set();
    csPointsBalance = 0;
    return applyUser({
      userId: 'guest_student',
      account: '',
      username: '同学',
      role: 'student',
      isTeacher: false,
      source: isHttpMode() ? 'guest' : 'offline'
    });
  }

  function adoptExternalUser(user, token) {
    const incomingTok = String(token || readSharedChatSessionToken() || '').trim();
    const prevUserId = currentUser ? currentUser.userId : '';
    const nextUserId = user ? String(user.userId || user.id || user.account || '') : '';

    // 切换账号前把上一账号未落盘的改动立即刷入服务端
    if (prevUserId && nextUserId && prevUserId !== nextUserId) {
      flushCloudSave(true);
    }

    cloudReady = false;
    if (incomingTok) chatSessionToken = incomingTok;

    // 立即先按父页面下发的聊天室身份渲染（零等待、零登录窗）
    const applied = applyUser(user);

    // 同步向云课堂服务端校验权威角色（超管/老师/学生）并拉取该聊天室账号的云端存档
    syncFromChatroomAccount(incomingTok);
    return applied;
  }

  function handleExternalLogout() {
    flushCloudSave(true);
    syncSeq += 1;
    chatSessionToken = '';
    cloudSynced = false;
    cloudReady = false;
    csRewardedStages = new Set();
    csPointsBalance = 0;
    currentUser = null;
    if (KD.Engine) KD.Engine.stopMatch();
    if (KD.Audio) KD.Audio.stopBgm();
    if (KD.Profile && KD.Profile.clearAccountIdentity) {
      KD.Profile.clearAccountIdentity();
    }
    applyGuestFallback();
  }

  function renderTeacherLockOverlay(locked) {
    const existing = document.getElementById('kd-teacher-lock-overlay');
    if (!locked) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    const overlay = document.createElement('div');
    overlay.id = 'kd-teacher-lock-overlay';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = [
      'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;',
      'background:rgba(16,12,9,0.86);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);'
    ].join('');
    overlay.innerHTML = `
      <div style="max-width:440px;width:100%;background:#faf1dc;border:3px solid #2b2118;border-radius:18px;padding:28px 24px;text-align:center;box-shadow:6px 8px 0 rgba(20,14,10,0.65);color:#2b2118;font-family:system-ui,-apple-system,sans-serif;">
        <div style="font-size:44px;line-height:1;margin-bottom:10px;">🔒</div>
        <h2 style="margin:0 0 10px;font-size:22px;font-weight:900;color:#8c281a;">老师已暂停《知识大乱斗》</h2>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#544232;font-weight:700;">
          当前课堂暂未开放游戏，请先回到云课堂聊天室认真听讲。<br/>
          待老师在课堂管控台重新开启后，本页面将自动解锁恢复！
        </p>
        <button type="button" id="kd-lock-return-chatroom" style="padding:10px 22px;border-radius:10px;background:linear-gradient(180deg,#e06d38 0%,#b84222 100%);color:#fffaf0;border:2.5px solid #2b2118;font-size:15px;font-weight:900;cursor:pointer;box-shadow:2px 3px 0 rgba(43,33,24,0.45);">
          返回云课堂聊天室
        </button>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#kd-lock-return-chatroom')?.addEventListener('click', () => {
      try { window.top.location.href = '/'; } catch (_e) { window.location.href = '/'; }
    });
  }

  function setTeacherLocked(locked) {
    const nextLocked = !!locked;
    const prevLocked = teacherLocked;
    teacherLocked = nextLocked;
    if (nextLocked) {
      flushCloudSave(true);
      if (KD.Engine && KD.Engine.stopMatch) KD.Engine.stopMatch();
      if (KD.ComboUI && KD.ComboUI.resetComboKey) KD.ComboUI.resetComboKey();
      if (KD.MP && KD.MP.leaveRoom) {
        try { KD.MP.leaveRoom(); } catch (_e) {}
      }
      if (KD.VFX && KD.VFX.pause) {
        try { KD.VFX.pause(); } catch (_e) {}
      }
      if (KD.Audio) {
        if (KD.Audio.stopBgm) KD.Audio.stopBgm();
        if (KD.Audio.setMute) KD.Audio.setMute(true, true);
        if (KD.Audio.setActive) KD.Audio.setActive(false);
      }
      document.getElementById('duel-overlay')?.classList.add('hidden');
      document.getElementById('modal-root')?.classList.add('hidden');
      renderTeacherLockOverlay(true);
      if (!prevLocked && KD.ChatBridge?.embedded && window.parent && window.parent !== window) {
        try { window.parent.postMessage({ type: 'DUEL_TEACHER_LOCKED' }, location.origin); } catch (_e) {}
      }
    } else if (prevLocked) {
      renderTeacherLockOverlay(false);
      if (KD.VFX && KD.VFX.resume && !KD.ChatBridge?.embedded) {
        try { KD.VFX.resume(); } catch (_e) {}
      }
      if (KD.UI && !KD.Engine?.getState()) {
        KD.UI.renderTitleScreen();
      }
      if (!KD.ChatBridge?.embedded && KD.Audio) {
        if (KD.Audio.setMute) KD.Audio.setMute(false, false);
        if (KD.Audio.setActive) KD.Audio.setActive(true);
      }
    }
  }

  async function pollClassroomGameConfig() {
    if (!isSameOriginClassroom()) return;
    try {
      const resp = await fetch(CLASSROOM_INFO_API_URL, { method: 'GET', cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json().catch(() => null);
      if (data && data.status === 'ok' && data.gameConfig && typeof data.gameConfig.knowledgeDuelEnabled === 'boolean') {
        setTeacherLocked(data.gameConfig.knowledgeDuelEnabled === false);
      }
    } catch (_e) {}
  }

  function startGameLockWatcher() {
    if (!isSameOriginClassroom()) return;
    if (!lockBc && typeof BroadcastChannel === 'function') {
      try {
        lockBc = new BroadcastChannel('qionglang_game_config');
        lockBc.onmessage = (ev) => {
          const d = ev && ev.data;
          if (d && d.type === 'GAME_CONFIG_SYNC' && d.gameConfig && typeof d.gameConfig.knowledgeDuelEnabled === 'boolean') {
            setTeacherLocked(d.gameConfig.knowledgeDuelEnabled === false);
          }
        };
      } catch (_e) {}
    }
    if (lockPollTimer) return;
    // 内嵌与独立标签页统一开启 2 秒轻量心跳检查，确保即便父页面未刷新或 WS 抖动也能立即暂停正在游玩的对局
    pollClassroomGameConfig();
    lockPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        pollClassroomGameConfig();
      }
    }, 2000);
  }

  async function restoreOrPrompt() {
    if (initialized) return;
    initialized = true;

    startGameLockWatcher();

    const tok = readSharedChatSessionToken();
    if (isHttpMode()) {
      // 无论是否拿到 sessionStorage token，都携同源 Cookie 向云课堂核验当前已登录账号（支持跨标签页直开 /knowledge-duel/）
      const synced = await syncFromChatroomAccount(tok);
      if (synced) return;
    }

    // 若未登录云课堂或处于本地离线模式，直接以普通学生体验进入，绝不弹额外登录窗
    if (!currentUser) {
      applyGuestFallback();
    }
  }

  window.addEventListener('pagehide', () => flushCloudSave(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushCloudSave(true);
    else pollClassroomGameConfig();
  });
  window.addEventListener('focus', () => pollClassroomGameConfig());

  function hasCsStageRewarded(stageId) {
    return csRewardedStages.has(Number(stageId));
  }

  async function claimCampaignCsReward(stageObj, stars) {
    if (!stageObj || !isHttpMode() || !cloudSynced || !currentUser) {
      return { ok: false, skipped: true, pointsAwarded: 0, message: '' };
    }
    if (currentUser.isTeacher) {
      return {
        ok: true,
        skipped: true,
        pointsAwarded: 0,
        message: '教师/超管账号在 CS 武器库已享 ∞ 无限积分'
      };
    }
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (chatSessionToken) headers.Authorization = `Bearer ${chatSessionToken}`;
      const resp = await fetch(CAMPAIGN_CS_REWARD_API_URL, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({
          stageId: Number(stageObj.id),
          stageName: String(stageObj.title || stageObj.name || '').slice(0, 28),
          stars: Math.max(1, Math.min(3, Number(stars) || 1))
        })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || data.status !== 'ok') {
        return {
          ok: false,
          pointsAwarded: 0,
          message: (data && data.message) || 'CS 武器库积分发放失败，请稍后重试'
        };
      }
      if (Array.isArray(data.csRewardedStages)) {
        csRewardedStages = new Set(data.csRewardedStages.map((n) => Number(n)));
      } else if (Number.isFinite(Number(stageObj.id))) {
        csRewardedStages.add(Number(stageObj.id));
      }
      return {
        ok: true,
        skipped: !!data.skipped,
        alreadyRewarded: !!data.alreadyRewarded,
        pointsAwarded: Number(data.pointsAwarded) || 0,
        pendingCount: Number(data.pendingCount) || 0,
        message: data.message || ''
      };
    } catch (_err) {
      return { ok: false, pointsAwarded: 0, message: '网络异常，未能发送 CS 武器库积分' };
    }
  }

  function openClassroomCases() {
    if (KD.ChatBridge && KD.ChatBridge.embedded && window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'DUEL_OPEN_CASES' }, location.origin);
        return;
      } catch (_e) {}
    }
    window.location.href = '/cases';
  }

  async function refreshCsPoints() {
    if (!isHttpMode() || !cloudSynced) return csPointsBalance;
    try {
      await flushCloudSaveAsync();
      const headers = {};
      if (chatSessionToken) headers.Authorization = `Bearer ${chatSessionToken}`;
      const resp = await fetch(`${PROFILE_API_URL}?optional=1`, {
        method: 'GET',
        headers,
        credentials: 'same-origin',
        cache: 'no-store'
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data && data.status === 'ok') {
        if (Number.isFinite(Number(data.csPoints))) {
          csPointsBalance = Math.max(0, Math.floor(Number(data.csPoints)));
        }
        if (data.profile && Number.isFinite(Number(data.profile.coins)) && KD.Profile && KD.Profile.setCoinsFromServer && !KD.Profile.isTeacher()) {
          KD.Profile.setCoinsFromServer(data.profile.coins);
        }
      }
    } catch (_e) {}
    return csPointsBalance;
  }

  async function exchangeCurrency(direction, pointsRaw) {
    if (!isHttpMode() || !cloudSynced || !currentUser) {
      return { ok: false, error: '请先从云课堂主站登录学生账号后再进行兑换' };
    }
    if (currentUser.isTeacher) {
      return { ok: false, error: '老师 / 超管账号已享 ∞ 无限资源，无需兑换' };
    }
    const points = Math.floor(Number(pointsRaw));
    if (!Number.isFinite(points) || points < 1 || points > 10000) {
      return { ok: false, error: '请输入 1 ~ 10000 之间的整数积分数量' };
    }
    try {
      await flushCloudSaveAsync();
      const headers = { 'Content-Type': 'application/json' };
      if (chatSessionToken) headers.Authorization = `Bearer ${chatSessionToken}`;
      const resp = await fetch(EXCHANGE_API_URL, {
        method: 'POST',
        headers,
        credentials: 'same-origin',
        body: JSON.stringify({ direction, points })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || data.status !== 'ok') {
        return { ok: false, error: (data && data.message) || '兑换失败，请核对余额后重试' };
      }
      if (Number.isFinite(Number(data.csPoints))) {
        csPointsBalance = Math.max(0, Math.floor(Number(data.csPoints)));
      }
      if (Number.isFinite(Number(data.kdCoins)) && KD.Profile && KD.Profile.setCoinsFromServer) {
        KD.Profile.setCoinsFromServer(data.kdCoins);
      }
      return {
        ok: true,
        direction: data.direction,
        pointsExchanged: data.pointsExchanged,
        coinsExchanged: data.coinsExchanged,
        csPoints: csPointsBalance,
        kdCoins: data.kdCoins,
        message: data.message || '兑换成功！'
      };
    } catch (_err) {
      return { ok: false, error: '网络异常，请稍后重试' };
    }
  }

  KD.Auth = {
    getUser: () => currentUser,
    isLoggedIn: () => !!(currentUser && cloudSynced),
    isTeacher: () => !!(currentUser && currentUser.isTeacher),
    isCloudSynced: () => cloudSynced,
    isSameOriginClassroom,
    getCsPoints: () => csPointsBalance,
    refreshCsPoints,
    exchangeCurrency,
    hasCsStageRewarded,
    claimCampaignCsReward,
    openClassroomCases,
    adoptExternalUser,
    handleExternalLogout,
    syncFromChatroomAccount,
    setTeacherLocked,
    isTeacherLocked: () => teacherLocked,
    scheduleCloudSave,
    flushCloudSave,
    flushCloudSaveAsync,
    restoreOrPrompt
  };
})();

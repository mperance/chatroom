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

  let currentUser = null;
  let chatSessionToken = '';
  let cloudSynced = false;
  let cloudReady = false; // 必须先完成首次服务端拉取后才允许回写，防止空档案覆盖旧云端存档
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
      if (!resp.ok || !data || data.status !== 'ok' || !data.self) {
        return null;
      }

      cloudSynced = true;
      cloudReady = false; // 先禁止加载期回写

      const serverProfile = data.profile && typeof data.profile === 'object' ? data.profile : null;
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

  function applyGuestFallback() {
    cloudSynced = false;
    cloudReady = false;
    chatSessionToken = '';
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
    currentUser = null;
    if (KD.Engine) KD.Engine.stopMatch();
    if (KD.Audio) KD.Audio.stopBgm();
    if (KD.Profile && KD.Profile.clearAccountIdentity) {
      KD.Profile.clearAccountIdentity();
    }
    applyGuestFallback();
  }

  async function restoreOrPrompt() {
    if (initialized) return;
    initialized = true;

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
  });

  KD.Auth = {
    getUser: () => currentUser,
    isLoggedIn: () => !!(currentUser && cloudSynced),
    isTeacher: () => !!(currentUser && currentUser.isTeacher),
    isCloudSynced: () => cloudSynced,
    isSameOriginClassroom,
    adoptExternalUser,
    handleExternalLogout,
    syncFromChatroomAccount,
    scheduleCloudSave,
    flushCloudSave,
    restoreOrPrompt
  };
})();

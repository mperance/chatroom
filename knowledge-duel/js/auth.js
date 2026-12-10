/* 《脑力守护者：知识卡牌对决》云课堂聊天室账号登录与身份识别模块
 * - HTTP 模式（lan-server.js）：对接 https://777easyrent.cn 真实学生/老师账号
 *   · 老师 / 超管账号 (role=teacher|super_admin / isAdmin=true)：自动开通 ∞ 无限金币 + ∞ 无限卡包 + 100 关直通备课
 *   · 学生账号 (role=student)：严格锁定学生权限，隐藏并禁用任何手动切老师按钮，按账号独立隔离存档
 * - 聊天室嵌入模式 (?embed=chatroom)：自动接收 DUEL_INIT 同步身份，免二次登录
 * - 离线双击模式 (file://)：严格学生体验模式
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const TOKEN_KEY = 'kd_chatroom_session_token';
  const LAST_ACCOUNT_KEY = 'kd_chatroom_last_account';
  const SSO_SKIP_KEY = 'kd_sso_logged_out';
  const CHATROOM_SESSION_KEY = 'chat_session_token';

  let currentUser = null;
  let chatroomUrl = 'https://777easyrent.cn';
  let loginGateEl = null;
  let initialized = false;

  function apiUrl(subpath) {
    const base = location.pathname.startsWith('/knowledge-duel') ? '/knowledge-duel/' : '/';
    return `${base}${String(subpath || '').replace(/^\/+/, '')}`;
  }

  function isEmbedded() {
    return !!(KD.ChatBridge && KD.ChatBridge.embedded);
  }

  function isHttpMode() {
    return location.protocol === 'http:' || location.protocol === 'https:';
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

  function applyUser(rawUser) {
    if (!rawUser) {
      currentUser = null;
      return null;
    }
    const isTeacher = computeIsTeacher(rawUser);
    currentUser = {
      userId: String(rawUser.userId || rawUser.id || rawUser.account || 'guest'),
      account: String(rawUser.account || ''),
      username: String(rawUser.username || rawUser.name || rawUser.account || '同学').slice(0, 16),
      name: String(rawUser.username || rawUser.name || rawUser.account || '同学').slice(0, 16),
      role: String(rawUser.role || (isTeacher ? 'teacher' : 'student')),
      isAdmin: isTeacher,
      isSuperAdmin: rawUser.isSuperAdmin === true || String(rawUser.role || '').toLowerCase() === 'super_admin',
      isTeacher,
      source: rawUser.source || 'chatroom'
    };

    if (KD.Profile && KD.Profile.setAccountIdentity) {
      KD.Profile.setAccountIdentity(currentUser);
    }
    if (KD.MP && KD.MP.setIdentity) {
      KD.MP.setIdentity({ id: currentUser.userId, name: currentUser.username });
    }
    if (KD.UI && KD.UI.setDefaultIdentity) {
      KD.UI.setDefaultIdentity({ id: currentUser.userId, name: currentUser.username });
    }
    hideLoginGate();
    if (KD.UI && !KD.Engine?.getState()) {
      KD.UI.renderTitleScreen();
    }
    return currentUser;
  }

  function hideLoginGate() {
    if (loginGateEl) {
      loginGateEl.remove();
      loginGateEl = null;
    }
  }

  function showLoginGate(initialError) {
    if (isEmbedded()) return;
    hideLoginGate();
    const esc = KD.DATA ? KD.DATA.esc : (s) => String(s || '');
    const lastAccount = localStorage.getItem(LAST_ACCOUNT_KEY) || '';

    loginGateEl = document.createElement('div');
    loginGateEl.className = 'auth-gate-overlay';
    loginGateEl.id = 'kd-auth-gate';
    loginGateEl.innerHTML = `
      <div class="auth-gate-card">
        <div class="auth-gate-head">
          <img class="auth-gate-logo" src="assets/ui_vs_logo.png" alt="知识大乱斗" />
          <div>
            <h2>🔐 比特老师 · 云课堂账号登录</h2>
            <p>对接服务器聊天室（${esc(chatroomUrl)}）真实学生与教师账号体系</p>
          </div>
        </div>

        <div class="auth-role-tips">
          <div class="auth-role-chip teacher">
            <strong>👩‍🏫 老师 / 超管账号</strong>
            <span>自动解锁 ∞ 无限金币、∞ 无限卡包与 100 关备课直通</span>
          </div>
          <div class="auth-role-chip student">
            <strong>🎓 学生账号</strong>
            <span>独立保存 100 关闯关星级、卡组与佛山英语 40 单元收藏</span>
          </div>
        </div>

        <form class="auth-gate-form" id="kd-auth-form" autocomplete="on">
          <label class="auth-field">
            <span>聊天室账号（学号 / 教师账号）</span>
            <input type="text" id="kd-auth-account" class="text-input" placeholder="例如：bitelaoshi 或学生学号" value="${esc(lastAccount)}" maxlength="32" required autofocus />
          </label>
          <label class="auth-field">
            <span>登录密码</span>
            <input type="password" id="kd-auth-password" class="text-input" placeholder="请输入聊天室登录密码" maxlength="64" required />
          </label>
          <div class="auth-gate-err ${initialError ? '' : 'hidden'}" id="kd-auth-err">${esc(initialError || '')}</div>
          <button type="submit" class="primary-btn auth-submit-btn" id="kd-auth-submit">
            ⚔️ 验证身份并进入魔法学院
          </button>
        </form>
      </div>
    `;

    document.body.appendChild(loginGateEl);

    const form = loginGateEl.querySelector('#kd-auth-form');
    const accInput = loginGateEl.querySelector('#kd-auth-account');
    const pwInput = loginGateEl.querySelector('#kd-auth-password');
    const errEl = loginGateEl.querySelector('#kd-auth-err');
    const submitBtn = loginGateEl.querySelector('#kd-auth-submit');

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const account = (accInput?.value || '').trim();
      const password = pwInput?.value || '';
      if (!account || !password) {
        if (errEl) { errEl.textContent = '请输入账号和密码'; errEl.classList.remove('hidden'); }
        return;
      }
      if (errEl) errEl.classList.add('hidden');
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = '⏳ 正在连接聊天室核验身份…'; }

      const res = await login(account, password);
      if (!res.ok) {
        if (errEl) {
          errEl.textContent = res.error || '账号或密码错误，请核对后重试';
          errEl.classList.remove('hidden');
        }
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = '⚔️ 验证身份并进入魔法学院'; }
        return;
      }

      if (KD.Audio) { KD.Audio.unlock(); KD.Audio.playSfx('correct'); }
      if (KD.UI) {
        const u = res.user;
        KD.UI.showToast(
          u.isTeacher
            ? `👩‍🏫 欢迎 ${u.username}！已自动开通老师特权：∞ 无限金币 & ∞ 无限卡包！`
            : `🎓 欢迎 ${u.username} 同学！已同步个人闯关进度与卡组存档！`,
          3000
        );
      }
    });
  }

  async function login(account, password) {
    try {
      const resp = await fetch(apiUrl('api/chatroom/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account, password })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || !data.ok || !data.user) {
        return { ok: false, error: (data && data.error) || '登录失败，请检查账号和密码' };
      }
      sessionStorage.removeItem(SSO_SKIP_KEY);
      if (data.token) {
        sessionStorage.setItem(TOKEN_KEY, data.token);
      }
      if (data.user.account) {
        localStorage.setItem(LAST_ACCOUNT_KEY, data.user.account);
      }
      const u = applyUser(data.user);
      return { ok: true, user: u };
    } catch (_err) {
      return { ok: false, error: '无法连接游戏服务器，请确认服务正在运行' };
    }
  }

  async function logout() {
    const tok = sessionStorage.getItem(TOKEN_KEY) || '';
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.setItem(SSO_SKIP_KEY, '1');
    currentUser = null;
    if (isHttpMode() && tok) {
      try {
        await fetch(apiUrl('api/chatroom/logout'), {
          method: 'POST',
          headers: { Authorization: `Bearer ${tok}` }
        });
      } catch (_e) {}
    }
    if (KD.Engine) KD.Engine.stopMatch();
    if (KD.Audio) KD.Audio.stopBgm();
    if (KD.Profile && KD.Profile.clearAccountIdentity) {
      KD.Profile.clearAccountIdentity();
    }
    if (KD.UI) KD.UI.renderTitleScreen();
    if (isHttpMode() && !isEmbedded()) {
      showLoginGate();
    }
  }

  async function tryChatroomSso() {
    if (sessionStorage.getItem(SSO_SKIP_KEY) === '1') return null;
    const chatTok = sessionStorage.getItem(CHATROOM_SESSION_KEY) || '';
    if (!chatTok) return null;
    try {
      const resp = await fetch(apiUrl('api/chatroom/sso'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatSessionToken: chatTok })
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data && data.ok && data.user) {
        if (data.token) sessionStorage.setItem(TOKEN_KEY, data.token);
        if (data.user.account) localStorage.setItem(LAST_ACCOUNT_KEY, data.user.account);
        const u = applyUser(data.user);
        if (KD.UI && u) {
          KD.UI.showToast(
            u.isTeacher
              ? `👩‍🏫 已同步云课堂教师身份 ${u.username}：∞ 无限金币 & ∞ 无限卡包！`
              : `🎓 已自动同步云课堂账号 ${u.username}！`,
            2800
          );
        }
        return u;
      }
    } catch (_e) {}
    return null;
  }

  async function restoreOrPrompt() {
    if (initialized) return;
    initialized = true;

    if (isEmbedded()) {
      // 聊天室 iframe 嵌入模式：由 chat-bridge.js 接收 DUEL_INIT 自动完成身份同步
      return;
    }

    if (!isHttpMode()) {
      // file:// 离线打开：严格学生单机体验，无老师特权
      applyUser({
        userId: 'offline_student',
        account: 'offline',
        username: '单机体验同学',
        role: 'student',
        isTeacher: false,
        source: 'offline'
      });
      return;
    }

    try {
      const cfgResp = await fetch(apiUrl('api/chatroom/config'));
      const cfgData = await cfgResp.json().catch(() => null);
      if (cfgData && cfgData.chatroomUrl) chatroomUrl = cfgData.chatroomUrl;
    } catch (_e) {}

    const savedTok = sessionStorage.getItem(TOKEN_KEY) || '';
    if (savedTok) {
      try {
        const resp = await fetch(apiUrl('api/chatroom/session'), {
          headers: { Authorization: `Bearer ${savedTok}` }
        });
        const data = await resp.json().catch(() => null);
        if (resp.ok && data && data.ok && data.user) {
          applyUser(data.user);
          return;
        }
      } catch (_e) {}
      sessionStorage.removeItem(TOKEN_KEY);
    }

    const ssoUser = await tryChatroomSso();
    if (ssoUser) return;

    showLoginGate();
  }

  function adoptExternalUser(user) {
    return applyUser(user);
  }

  KD.Auth = {
    getUser: () => currentUser,
    isLoggedIn: () => !!currentUser,
    isTeacher: () => !!(currentUser && currentUser.isTeacher),
    getChatroomUrl: () => chatroomUrl,
    login,
    logout,
    showLoginGate,
    hideLoginGate,
    adoptExternalUser,
    restoreOrPrompt
  };
})();

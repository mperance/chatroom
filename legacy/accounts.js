/* 课堂账号存储：JSON 原子落盘 + scrypt 随机盐密码哈希 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_PASSWORD = '123456';
const USERNAME_RE = /^[A-Za-z0-9_.-]{2,24}$/;
const cleanName = value => String(value == null ? '' : value)
  .replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 20);
const usernameKey = value => String(value == null ? '' : value).trim().toLowerCase();

function scryptSync(password, salt) {
  return crypto.scryptSync(String(password), salt, 64);
}
function scryptAsync(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password), salt, 64, (err, key) => err ? reject(err) : resolve(key));
  });
}
function credentialSync(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: scryptSync(password, salt).toString('hex') };
}
async function credential(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: (await scryptAsync(password, salt)).toString('hex') };
}
function validPassword(password) {
  return typeof password === 'string' && password.length >= 6 && password.length <= 64;
}

class AccountStore {
  constructor(directory) {
    this.dir = directory;
    this.file = path.join(directory, 'accounts.json');
    this.accounts = new Map();
    this.nextId = 1;
    this.load();
  }

  load() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(this.file)) {
      let data;
      try { data = JSON.parse(fs.readFileSync(this.file, 'utf8')); }
      catch (err) { throw new Error(`账号文件损坏，已停止启动以避免覆盖：${this.file}；${err.message}`); }
      if (!data || data.version !== 1 || !Array.isArray(data.accounts)) {
        throw new Error(`账号文件格式不正确：${this.file}`);
      }
      const usernames = new Set();
      for (const a of data.accounts) {
        if (!a || !Number.isInteger(a.id) || !USERNAME_RE.test(a.username || '') ||
            !['teacher', 'student'].includes(a.role) || !a.salt || !a.hash) {
          throw new Error(`账号文件包含无效记录：${this.file}`);
        }
        const key = usernameKey(a.username);
        if (usernames.has(key)) throw new Error(`账号文件存在重复账号：${a.username}`);
        usernames.add(key);
        this.accounts.set(a.id, { ...a, name: cleanName(a.name) || a.username, mustChange: !!a.mustChange });
        this.nextId = Math.max(this.nextId, a.id + 1);
      }
    }
    const legacyTeacher = [...this.accounts.values()].find(a => a.role === 'teacher' && usernameKey(a.username) === 'teacher');
    if (legacyTeacher && !this.byUsername('yezi')) {
      legacyTeacher.username = 'yezi';
      legacyTeacher.updatedAt = Date.now();
    }
    if (![...this.accounts.values()].some(a => a.role === 'teacher')) {
      const now = Date.now();
      const teacher = {
        id: this.nextId++, username: 'yezi', name: '椰子老师', role: 'teacher',
        ...credentialSync(DEFAULT_PASSWORD), mustChange: true, createdAt: now, updatedAt: now
      };
      this.accounts.set(teacher.id, teacher);
    }
    this.save();
  }

  save() {
    const data = { version: 1, accounts: [...this.accounts.values()] };
    const temp = this.file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(temp, this.file);
  }

  byUsername(username) {
    const key = usernameKey(username);
    return [...this.accounts.values()].find(a => usernameKey(a.username) === key) || null;
  }

  byId(id) { return this.accounts.get(Number(id)) || null; }

  async authenticate(username, password) {
    const account = this.byUsername(username);
    if (!account || typeof password !== 'string' || password.length > 128) return null;
    const candidate = await scryptAsync(password, account.salt);
    const expected = Buffer.from(account.hash, 'hex');
    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) return null;
    return account;
  }

  publicView(a) {
    return {
      id: a.id, username: a.username, name: a.name, role: a.role,
      mustChange: !!a.mustChange, createdAt: a.createdAt, updatedAt: a.updatedAt
    };
  }

  listStudents() {
    return [...this.accounts.values()]
      .filter(a => a.role === 'student')
      .sort((a, b) => a.createdAt - b.createdAt || a.id - b.id)
      .map(a => this.publicView(a));
  }

  validateStudentInput(username, name) {
    const user = String(username == null ? '' : username).trim();
    const displayName = cleanName(name);
    if (!USERNAME_RE.test(user)) throw new Error('账号需为 2～24 位字母、数字、点、下划线或短横线');
    if (!displayName) throw new Error('请输入学生姓名');
    return { username: user, name: displayName };
  }

  async createStudent(username, name) {
    const input = this.validateStudentInput(username, name);
    if (this.byUsername(input.username)) throw new Error('该账号已存在');
    const now = Date.now();
    const account = {
      id: this.nextId++, ...input, role: 'student',
      ...(await credential(DEFAULT_PASSWORD)), mustChange: true, createdAt: now, updatedAt: now
    };
    this.accounts.set(account.id, account);
    this.save();
    return this.publicView(account);
  }

  updateStudent(id, username, name) {
    const account = this.byId(id);
    if (!account || account.role !== 'student') throw new Error('学生账号不存在');
    const input = this.validateStudentInput(username, name);
    const duplicate = this.byUsername(input.username);
    if (duplicate && duplicate.id !== account.id) throw new Error('该账号已被使用');
    Object.assign(account, input, { updatedAt: Date.now() });
    this.save();
    return this.publicView(account);
  }

  async setPassword(id, newPassword, forceDefault = false) {
    const account = this.byId(id);
    if (!account) throw new Error('账号不存在');
    if (!validPassword(newPassword)) throw new Error('密码长度需为 6～64 位');
    if (!forceDefault && newPassword === DEFAULT_PASSWORD) throw new Error('新密码不能继续使用初始密码 123456');
    Object.assign(account, await credential(newPassword), {
      mustChange: !!forceDefault, updatedAt: Date.now()
    });
    this.save();
    return this.publicView(account);
  }

  async resetStudentPassword(id) {
    const account = this.byId(id);
    if (!account || account.role !== 'student') throw new Error('学生账号不存在');
    return this.setPassword(id, DEFAULT_PASSWORD, true);
  }

  deleteStudent(id) {
    const account = this.byId(id);
    if (!account || account.role !== 'student') throw new Error('学生账号不存在');
    this.accounts.delete(account.id);
    this.save();
    return this.publicView(account);
  }
}

module.exports = { AccountStore, DEFAULT_PASSWORD };

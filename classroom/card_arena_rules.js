"use strict";

/**
 * 自创卡牌擂台 · 统一规则校验、知识含金量预算核算与安全出题引擎
 * 单一事实来源：服务端、测试与前端均基于本模块规则，杜绝数值作弊与代码注入。
 */

const SCHEMA_VERSION = "1.0";
const HERO_MAX_HP = 100;
const MIN_DECK_CARDS = 6;
const MAX_DECK_CARDS = 10;
const MIN_POOL_ITEMS = 4;
const MAX_POOL_CAP = 45;
const MAX_RAW_POOL_ITEMS = 80;
const MAX_CARD_EFFECTS = 2;
const MAX_DECKS_PER_USER = 3;
const DEFENSE_BLOCK_DAMAGE_RATIO = 0.3; // 答对减伤 70%，只吃 30% 伤害

const COST_BUDGET_CAPS = Object.freeze({
  1: 6,
  2: 11,
  3: 16,
  4: 22,
  5: 28
});

const QUESTION_TYPES = Object.freeze({
  choice: {
    id: "choice",
    label: "四选一",
    multiplier: 1.0,
    timeLimitSec: 25
  },
  input: {
    id: "input",
    label: "手输作答",
    multiplier: 1.45,
    timeLimitSec: 35
  },
  combo: {
    id: "combo",
    label: "连击问答",
    multiplier: 1.75,
    timeLimitSec: 45
  }
});

const HERO_PASSIVES = Object.freeze({
  scholar_shield: {
    id: "scholar_shield",
    name: "学识护盾",
    desc: "每次答对防御题额外获得 +3 护盾"
  },
  combo_spark: {
    id: "combo_spark",
    name: "连击火花",
    desc: "每打出第 3 张卡牌，额外回复 +1 能量"
  },
  iron_will: {
    id: "iron_will",
    name: "钢铁意志",
    desc: "开局自动获得 +8 护盾"
  },
  quick_study: {
    id: "quick_study",
    name: "博览群书",
    desc: "每 3 个己方回合额外多抽 1 张牌"
  },
  flame_master: {
    id: "flame_master",
    name: "烈焰精通",
    desc: "施加的灼烧每回合额外 +1 伤害"
  },
  vital_spring: {
    id: "vital_spring",
    name: "生命之泉",
    desc: "增益卡答对生效时，额外回复 +3 生命"
  }
});

const EFFECT_CATALOG = Object.freeze({
  shield: {
    type: "shield",
    name: "护盾",
    tier: "basic",
    minKnowledge: 4,
    allowedKinds: ["attack", "support"],
    minValue: 2,
    maxValue: 18,
    hasTurns: false,
    calcCost: (ef) => ef.value
  },
  draw: {
    type: "draw",
    name: "抽牌",
    tier: "basic",
    minKnowledge: 4,
    allowedKinds: ["attack", "support"],
    minValue: 1,
    maxValue: 2,
    hasTurns: false,
    calcCost: (ef) => ef.value * 4
  },
  energy: {
    type: "energy",
    name: "回能",
    tier: "basic",
    minKnowledge: 4,
    allowedKinds: ["attack", "support"],
    minValue: 1,
    maxValue: 2,
    hasTurns: false,
    calcCost: (ef) => ef.value * 4
  },
  burn: {
    type: "burn",
    name: "灼烧",
    tier: "advanced",
    minKnowledge: 8,
    allowedKinds: ["attack"],
    minValue: 2,
    maxValue: 6,
    hasTurns: true,
    minTurns: 2,
    maxTurns: 3,
    calcCost: (ef) => Math.ceil(ef.value * ef.turns * 0.75)
  },
  lifesteal: {
    type: "lifesteal",
    name: "吸血",
    tier: "advanced",
    minKnowledge: 8,
    allowedKinds: ["attack"],
    minValue: 30,
    maxValue: 100,
    hasTurns: false,
    calcCost: (ef) => Math.ceil(ef.value / 15)
  },
  weaken: {
    type: "weaken",
    name: "虚弱",
    tier: "advanced",
    minKnowledge: 8,
    allowedKinds: ["attack"],
    minValue: 20,
    maxValue: 40,
    hasTurns: true,
    minTurns: 1,
    maxTurns: 2,
    calcCost: (ef) => Math.ceil((ef.value / 10) * ef.turns * 1.5)
  },
  thorns: {
    type: "thorns",
    name: "荆棘反伤",
    tier: "advanced",
    minKnowledge: 8,
    allowedKinds: ["support"],
    minValue: 2,
    maxValue: 6,
    hasTurns: true,
    minTurns: 2,
    maxTurns: 3,
    calcCost: (ef) => Math.ceil(ef.value * ef.turns * 0.75)
  },
  pierce: {
    type: "pierce",
    name: "破甲",
    tier: "ultimate",
    minKnowledge: 14,
    requiresHardOrLarge: true,
    allowedKinds: ["attack"],
    minValue: 1,
    maxValue: 1,
    hasTurns: false,
    calcCost: () => 4
  },
  freeze: {
    type: "freeze",
    name: "冻结减能",
    tier: "ultimate",
    minKnowledge: 14,
    requiresHardOrLarge: true,
    allowedKinds: ["attack"],
    minValue: 1,
    maxValue: 1,
    hasTurns: false,
    calcCost: () => 6
  },
  execute: {
    type: "execute",
    name: "斩杀增伤",
    tier: "ultimate",
    minKnowledge: 14,
    requiresHardOrLarge: true,
    allowedKinds: ["attack"],
    minValue: 30,
    maxValue: 60,
    hasTurns: false,
    calcCost: (ef) => Math.ceil(ef.value / 10)
  },
  shock: {
    type: "shock",
    name: "震慑弃牌",
    tier: "ultimate",
    minKnowledge: 14,
    requiresHardOrLarge: true,
    allowedKinds: ["attack"],
    minValue: 1,
    maxValue: 1,
    hasTurns: false,
    calcCost: () => 6
  }
});

function sanitizeText(raw, maxLen = 200, keepNewlines = false) {
  const str = String(raw ?? "").replace(
    keepNewlines ? /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g : /[\x00-\x1F\x7F]/g,
    ""
  );
  return str.trim().slice(0, maxLen);
}

function normalizeCompareKey(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000]+/g, " ")
    .replace(/[，。！？、；：“”‘’,.!?;:'"`~()（）【】\[\]]/g, "");
}

function normalizeAnswerText(raw) {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s\u3000]+/g, " ")
    .replace(/[。！!？?]+$/g, "");
}

function sanitizeAvatarUrl(raw) {
  const url = String(raw || "").trim();
  if (!url) return "";
  if (url.startsWith("/uploads/avatars/") && !url.includes("..") && !url.includes("\\")) {
    return url.slice(0, 220);
  }
  return "";
}

function sanitizeColor(raw, fallback = "#3b82f6") {
  const str = String(raw || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(str)) return str.toLowerCase();
  return fallback;
}

// ============================================================================
// 安全纯算术表达式求值器（禁止 eval / Function，仅支持整数变量与四则/取模/括号）
// ============================================================================
function tokenizeMathExpr(expr) {
  const tokens = [];
  const src = String(expr || "");
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = ch;
      i++;
      while (i < src.length && /[0-9.]/.test(src[i])) {
        num += src[i++];
      }
      const val = Number(num);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: "num", value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = ch;
      i++;
      while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) {
        ident += src[i++];
      }
      tokens.push({ type: "var", value: ident });
      continue;
    }
    if ("+-*/%()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    return null;
  }
  return tokens;
}

function evalSafeArithmetic(expr, vars) {
  const tokens = tokenizeMathExpr(expr);
  if (!tokens || tokens.length === 0 || tokens.length > 64) return null;
  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }
  function consume() {
    return tokens[pos++];
  }

  function parseExpression() {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    if (left === null) return null;
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/" || peek().value === "%")) {
      const op = consume().value;
      const right = parseUnary();
      if (right === null) return null;
      if ((op === "/" || op === "%") && right === 0) return null;
      if (op === "*") left = left * right;
      else if (op === "/") left = left / right;
      else left = left % right;
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const val = parseUnary();
      if (val === null) return null;
      return op === "-" ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === "num") {
      consume();
      return tok.value;
    }
    if (tok.type === "var") {
      consume();
      if (!Object.prototype.hasOwnProperty.call(vars, tok.value)) return null;
      return Number(vars[tok.value]);
    }
    if (tok.type === "op" && tok.value === "(") {
      consume();
      const val = parseExpression();
      if (val === null) return null;
      if (!peek() || peek().type !== "op" || peek().value !== ")") return null;
      consume();
      return val;
    }
    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) return null;
  return result;
}

function evalSafeConstraint(constraintStr, vars) {
  const s = String(constraintStr || "").trim();
  if (!s) return true;
  const match = s.match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
  if (!match) return false;
  const left = evalSafeArithmetic(match[1], vars);
  const right = evalSafeArithmetic(match[3], vars);
  if (left === null || right === null) return false;
  switch (match[2]) {
    case "==": return Math.abs(left - right) < 1e-9;
    case "!=": return Math.abs(left - right) >= 1e-9;
    case ">=": return left >= right - 1e-9;
    case "<=": return left <= right + 1e-9;
    case ">": return left > right + 1e-9;
    case "<": return left < right - 1e-9;
    default: return false;
  }
}

function countMathOperators(expr) {
  const tokens = tokenizeMathExpr(expr) || [];
  let ops = 0;
  let hasMulDiv = false;
  for (const t of tokens) {
    if (t.type === "op" && "+-*/%".includes(t.value)) {
      ops++;
      if ("*/%".includes(t.value)) hasMulDiv = true;
    }
  }
  return { ops, hasMulDiv };
}

function renderTemplate(tpl, vars) {
  return String(tpl || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) return String(vars[key]);
    return `{${key}}`;
  });
}

function analyzeFormulaTemplate(rawFormula, errors, cardPrefix) {
  if (!rawFormula || typeof rawFormula !== "object") {
    errors.push(`${cardPrefix}缺少有效的 formulaTemplate 配置`);
    return null;
  }
  const promptTemplate = sanitizeText(rawFormula.promptTemplate, 220);
  const expression = sanitizeText(rawFormula.expression, 120);
  const explanationTemplate = sanitizeText(rawFormula.explanationTemplate, 220);
  if (!promptTemplate || !expression || !explanationTemplate) {
    errors.push(`${cardPrefix}动态公式必须填写 promptTemplate、expression 与 explanationTemplate`);
    return null;
  }
  const rawVars = rawFormula.vars;
  if (!rawVars || typeof rawVars !== "object" || Array.isArray(rawVars)) {
    errors.push(`${cardPrefix}动态公式缺少 vars 变量范围定义`);
    return null;
  }
  const varEntries = Object.entries(rawVars);
  if (varEntries.length < 1 || varEntries.length > 5) {
    errors.push(`${cardPrefix}动态公式变量数量必须在 1~5 个之间`);
    return null;
  }
  const vars = {};
  let totalRawSpace = 1;
  for (const [key, cfg] of varEntries) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,11}$/.test(key)) {
      errors.push(`${cardPrefix}动态公式变量名 "${key}" 不合法`);
      return null;
    }
    const min = Math.floor(Number(cfg?.min));
    const max = Math.floor(Number(cfg?.max));
    const step = Math.max(1, Math.floor(Number(cfg?.step) || 1));
    if (!Number.isFinite(min) || !Number.isFinite(max) || min > max || max - min > 10000) {
      errors.push(`${cardPrefix}变量 ${key} 的范围无效`);
      return null;
    }
    const count = Math.floor((max - min) / step) + 1;
    totalRawSpace *= Math.min(count, 200);
    vars[key] = { min, max, step };
  }

  const constraints = Array.isArray(rawFormula.constraints)
    ? rawFormula.constraints.map((c) => sanitizeText(c, 80)).filter(Boolean).slice(0, 4)
    : [];

  const tokens = tokenizeMathExpr(expression);
  if (!tokens || tokens.length === 0) {
    errors.push(`${cardPrefix}动态公式 expression 包含非法字符或语法`);
    return null;
  }

  // 采样验证公式确实能稳定生成不重复的合法整数答案题目（独立 LCG 保证各变量正交采样）
  const seenPrompts = new Set();
  const sampleValues = [];
  const varNames = Object.keys(vars);
  let prng = 0x9e3779b9;
  for (let i = 0; i < expression.length; i++) {
    prng = (Math.imul(prng ^ expression.charCodeAt(i), 2654435761)) >>> 0;
  }
  const nextRand = () => {
    prng = (Math.imul(prng, 1664525) + 1013904223) >>> 0;
    return prng;
  };
  for (let attempt = 0; attempt < 320 && seenPrompts.size < 45; attempt++) {
    const picked = {};
    for (const k of varNames) {
      const { min, max, step } = vars[k];
      const steps = Math.floor((max - min) / step) + 1;
      picked[k] = min + (nextRand() % steps) * step;
    }
    let ok = true;
    for (const c of constraints) {
      if (!evalSafeConstraint(c, picked)) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const ans = evalSafeArithmetic(expression, picked);
    if (ans === null || !Number.isInteger(ans) || Math.abs(ans) > 1000000) continue;
    const prompt = renderTemplate(promptTemplate, picked);
    if (!seenPrompts.has(prompt)) {
      seenPrompts.add(prompt);
      sampleValues.push({ vars: picked, ans, prompt });
    }
  }

  if (seenPrompts.size < MIN_POOL_ITEMS) {
    errors.push(`${cardPrefix}动态公式无法稳定生成至少 ${MIN_POOL_ITEMS} 道有效整数题（当前仅采出 ${seenPrompts.size} 道）`);
    return null;
  }

  const { ops, hasMulDiv } = countMathOperators(expression);
  const maxRangeSpread = Math.max(...Object.values(vars).map((v) => Math.abs(v.max - v.min)));
  // 根据算式复杂度确定有效等价题池上限，防止 1~9 个位加法虚标成终极大招
  let complexityCap = 20;
  if (ops >= 2 || (hasMulDiv && maxRangeSpread >= 12) || varNames.length >= 3) {
    complexityCap = 42;
  } else if (hasMulDiv || maxRangeSpread >= 30) {
    complexityCap = 32;
  }
  const effectivePoolSize = Math.min(seenPrompts.size, complexityCap, MAX_POOL_CAP);

  return {
    normalized: {
      promptTemplate,
      vars,
      expression,
      constraints,
      explanationTemplate
    },
    effectivePoolSize,
    distinctSampled: seenPrompts.size,
    totalRawSpace
  };
}

function generateDistractorNumbers(correctVal) {
  const c = Number(correctVal);
  const set = new Set([String(c)]);
  const offsets = [-10, -5, -3, -2, -1, 1, 2, 3, 5, 10, -4, 4, -6, 6, 8, -8, 12, -12];
  // 打乱偏移顺序
  for (let i = offsets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [offsets[i], offsets[j]] = [offsets[j], offsets[i]];
  }
  for (const off of offsets) {
    if (set.size >= 4) break;
    const cand = c + off;
    if (c >= 0 && cand < 0) continue;
    set.add(String(cand));
  }
  let fallback = 1;
  while (set.size < 4) {
    set.add(String(c + fallback * 7));
    fallback++;
  }
  const arr = Array.from(set);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function computeKnowledgeBudget(effectivePoolSize, questionType, comboCount = 1) {
  const qDef = QUESTION_TYPES[questionType] || QUESTION_TYPES.choice;
  let mult = qDef.multiplier;
  if (questionType === "combo") {
    mult = comboCount >= 3 ? 1.85 : 1.65;
  }
  const capped = Math.min(MAX_POOL_CAP, Math.max(0, Number(effectivePoolSize) || 0));
  if (capped < MIN_POOL_ITEMS) return 0;
  return Math.max(1, Math.floor(capped * 0.4 * mult));
}

function validateCard(rawCard, idx) {
  const errors = [];
  const warnings = [];
  const cardPrefix = `第 ${idx + 1} 张卡${rawCard?.name ? `【${sanitizeText(rawCard.name, 20)}】` : ""}：`;

  if (!rawCard || typeof rawCard !== "object") {
    return { ok: false, errors: [`${cardPrefix}格式必须是对象`], warnings, card: null, report: null };
  }

  const id = sanitizeText(rawCard.id || `card_${idx + 1}`, 40) || `card_${idx + 1}`;
  const name = sanitizeText(rawCard.name, 16);
  if (!name || name.length < 1) {
    errors.push(`${cardPrefix}缺少卡牌名称（1~16字）`);
  }

  const cost = Math.floor(Number(rawCard.cost));
  if (!Number.isInteger(cost) || !COST_BUDGET_CAPS[cost]) {
    errors.push(`${cardPrefix}费用 cost 必须是 1~5 的整数`);
  }

  const kind = rawCard.kind === "support" ? "support" : (rawCard.kind === "attack" ? "attack" : "");
  if (!kind) {
    errors.push(`${cardPrefix}kind 必须是 "attack"（进攻卡）或 "support"（增益卡）`);
  }

  const questionType = QUESTION_TYPES[rawCard.questionType] ? rawCard.questionType : "";
  if (!questionType) {
    errors.push(`${cardPrefix}questionType 必须是 "choice"、"input" 或 "combo"`);
  }

  let comboCount = 1;
  if (questionType === "combo") {
    comboCount = Math.floor(Number(rawCard.comboCount) || 2);
    if (comboCount < 2 || comboCount > 3) {
      errors.push(`${cardPrefix}连击卡 comboCount 必须是 2 或 3`);
    }
    if (kind !== "attack") {
      errors.push(`${cardPrefix}combo 连击题型仅可用于进攻卡（attack）`);
    }
  }

  // 解析三种受支持的题目数据源（三选一）
  let sourceType = "";
  let effectivePoolSize = 0;
  let normalizedQuestionPool = null;
  let normalizedVocabPairs = null;
  let normalizedFormula = null;
  let askDirection = "term_to_meaning";

  if (Array.isArray(rawCard.vocabPairs) && rawCard.vocabPairs.length > 0) {
    sourceType = "vocabPairs";
    askDirection = rawCard.askDirection === "meaning_to_term" ? "meaning_to_term" : "term_to_meaning";
    const seenTerms = new Set();
    const seenMeanings = new Set();
    const cleaned = [];
    for (const item of rawCard.vocabPairs.slice(0, MAX_RAW_POOL_ITEMS)) {
      if (!item || typeof item !== "object") continue;
      const term = sanitizeText(item.term, 80);
      const meaning = sanitizeText(item.meaning, 80);
      const explanation = sanitizeText(item.explanation, 160);
      if (!term || !meaning) continue;
      const key = normalizeCompareKey(term);
      if (!key || seenTerms.has(key)) continue;
      if (!explanation) {
        errors.push(`${cardPrefix}词条 "${term}" 缺少简短解析 explanation`);
        continue;
      }
      seenTerms.add(key);
      seenMeanings.add(normalizeCompareKey(meaning));
      cleaned.push({ term, meaning, explanation });
    }
    if (cleaned.length < MIN_POOL_ITEMS) {
      errors.push(`${cardPrefix}vocabPairs 去重有效词条不足 ${MIN_POOL_ITEMS} 个（当前 ${cleaned.length} 个）`);
    }
    if (questionType === "choice" && seenMeanings.size < 4) {
      errors.push(`${cardPrefix}四选一词库至少需要 4 个互不相同的释义`);
    }
    if (questionType === "combo" && cleaned.length < comboCount + 2) {
      errors.push(`${cardPrefix}连击题词库数量至少应多于连击次数`);
    }
    normalizedVocabPairs = cleaned;
    effectivePoolSize = cleaned.length;
  } else if (rawCard.formulaTemplate && typeof rawCard.formulaTemplate === "object") {
    sourceType = "formulaTemplate";
    const analyzed = analyzeFormulaTemplate(rawCard.formulaTemplate, errors, cardPrefix);
    if (analyzed) {
      normalizedFormula = analyzed.normalized;
      effectivePoolSize = analyzed.effectivePoolSize;
    }
  } else if (Array.isArray(rawCard.questionPool) && rawCard.questionPool.length > 0) {
    sourceType = "questionPool";
    const seenPrompts = new Set();
    const cleaned = [];
    for (let qIdx = 0; qIdx < Math.min(rawCard.questionPool.length, MAX_RAW_POOL_ITEMS); qIdx++) {
      const q = rawCard.questionPool[qIdx];
      if (!q || typeof q !== "object") continue;
      const prompt = sanitizeText(q.prompt, 220);
      const answer = sanitizeText(q.answer, 80);
      const explanation = sanitizeText(q.explanation, 160);
      if (!prompt || !answer) continue;
      const key = normalizeCompareKey(prompt);
      if (!key || seenPrompts.has(key)) continue;
      if (!explanation) {
        errors.push(`${cardPrefix}第 ${qIdx + 1} 题缺少答案解析 explanation`);
        continue;
      }
      const entry = { prompt, answer, explanation };
      if (questionType === "choice") {
        const rawOpts = Array.isArray(q.options) ? q.options.map((o) => sanitizeText(o, 80)).filter(Boolean) : [];
        const uniqueOpts = [];
        const optSeen = new Set();
        for (const o of rawOpts) {
          const okKey = normalizeCompareKey(o);
          if (okKey && !optSeen.has(okKey)) {
            optSeen.add(okKey);
            uniqueOpts.push(o);
          }
        }
        if (uniqueOpts.length !== 4) {
          errors.push(`${cardPrefix}选择题「${prompt.slice(0, 16)}...」必须提供 4 个互不相同的 options`);
          continue;
        }
        const ansMatch = uniqueOpts.some((o) => normalizeAnswerText(o) === normalizeAnswerText(answer));
        if (!ansMatch) {
          errors.push(`${cardPrefix}选择题「${prompt.slice(0, 16)}...」的 answer 必须与 4 个选项之一完全一致`);
          continue;
        }
        entry.options = uniqueOpts;
      } else if (Array.isArray(q.acceptableAnswers)) {
        entry.acceptableAnswers = q.acceptableAnswers
          .map((a) => sanitizeText(a, 80))
          .filter(Boolean)
          .slice(0, 6);
      }
      seenPrompts.add(key);
      cleaned.push(entry);
    }
    if (cleaned.length < MIN_POOL_ITEMS) {
      errors.push(`${cardPrefix}questionPool 去重有效题目不足 ${MIN_POOL_ITEMS} 道（当前 ${cleaned.length} 道）`);
    }
    if (questionType === "combo" && cleaned.length < comboCount * 2) {
      errors.push(`${cardPrefix}连击题题池至少需要 ${comboCount * 2} 道不重复题目`);
    }
    normalizedQuestionPool = cleaned;
    effectivePoolSize = cleaned.length;
  } else {
    errors.push(`${cardPrefix}必须提供 vocabPairs（词库）、questionPool（题池）或 formulaTemplate（动态公式）之一`);
  }

  // 计算知识预算与费用预算
  const knowledgeBudget = computeKnowledgeBudget(effectivePoolSize, questionType, comboCount);
  const costBudget = COST_BUDGET_CAPS[cost] || 0;
  const allowedBudget = Math.min(knowledgeBudget, costBudget);

  // 校验数值（伤害 / 护盾 / 治疗 / 特效）
  const damage = Math.max(0, Math.floor(Number(rawCard.damage) || 0));
  const shield = Math.max(0, Math.floor(Number(rawCard.shield) || 0));
  const heal = Math.max(0, Math.floor(Number(rawCard.heal) || 0));

  if (kind === "attack") {
    if (damage < 1) {
      errors.push(`${cardPrefix}进攻卡 damage 至少为 1`);
    }
    if (heal > 0) {
      errors.push(`${cardPrefix}进攻卡不能直接填 heal，如需回血请使用 lifesteal（吸血）特效`);
    }
    if (shield > 0) {
      errors.push(`${cardPrefix}进攻卡如需附带护盾，请放在 effects 中（type: "shield"）`);
    }
  } else if (kind === "support") {
    if (damage > 0) {
      errors.push(`${cardPrefix}增益卡（support）不能设置 damage`);
    }
    if (heal > 20) {
      errors.push(`${cardPrefix}单张增益卡治疗量 heal 不能超过 20`);
    }
  }

  const rawEffects = Array.isArray(rawCard.effects) ? rawCard.effects : [];
  if (rawEffects.length > MAX_CARD_EFFECTS) {
    errors.push(`${cardPrefix}每张卡最多携带 ${MAX_CARD_EFFECTS} 个特殊效果`);
  }

  const normalizedEffects = [];
  const usedEffectTypes = new Set();
  let effectsCost = 0;

  for (const rawEf of rawEffects.slice(0, MAX_CARD_EFFECTS)) {
    if (!rawEf || typeof rawEf !== "object") {
      errors.push(`${cardPrefix}存在无效的特效配置`);
      continue;
    }
    const def = EFFECT_CATALOG[rawEf.type];
    if (!def) {
      errors.push(`${cardPrefix}未知特效类型 "${sanitizeText(rawEf.type, 24)}"`);
      continue;
    }
    if (usedEffectTypes.has(def.type)) {
      errors.push(`${cardPrefix}同一张卡不能重复携带特效 "${def.name}"`);
      continue;
    }
    if (kind && !def.allowedKinds.includes(kind)) {
      errors.push(`${cardPrefix}特效「${def.name}」仅可用于 ${def.allowedKinds.join("/")} 类型卡牌`);
      continue;
    }
    if (knowledgeBudget < def.minKnowledge) {
      errors.push(`${cardPrefix}特效「${def.name}」需要知识预算 ≥ ${def.minKnowledge}（当前仅 ${knowledgeBudget}，请扩充题库或提升题型难度）`);
      continue;
    }
    const isHardOrLarge = questionType !== "choice" || sourceType === "formulaTemplate" || effectivePoolSize >= 25;
    if (def.requiresHardOrLarge && !isHardOrLarge) {
      errors.push(`${cardPrefix}终极特效「${def.name}」需要 ≥ 25 道有效题目，或采用手输/连击/动态公式题型`);
      continue;
    }

    const val = Math.floor(Number(rawEf.value));
    if (!Number.isInteger(val) || val < def.minValue || val > def.maxValue) {
      errors.push(`${cardPrefix}特效「${def.name}」数值 value 必须在 ${def.minValue}~${def.maxValue} 之间`);
      continue;
    }
    const cleanEf = { type: def.type, value: val };
    if (def.hasTurns) {
      const turns = Math.floor(Number(rawEf.turns));
      if (!Number.isInteger(turns) || turns < def.minTurns || turns > def.maxTurns) {
        errors.push(`${cardPrefix}特效「${def.name}」持续回合 turns 必须在 ${def.minTurns}~${def.maxTurns} 之间`);
        continue;
      }
      cleanEf.turns = turns;
    }
    usedEffectTypes.add(def.type);
    effectsCost += def.calcCost(cleanEf);
    normalizedEffects.push(cleanEf);
  }

  const healCost = Math.ceil(heal * 1.25);
  const spentBudget = (kind === "attack" ? damage : (shield + healCost)) + effectsCost;

  if (kind === "support" && spentBudget < 1) {
    errors.push(`${cardPrefix}增益卡必须至少包含护盾、治疗或有效特效`);
  }

  if (spentBudget > allowedBudget) {
    errors.push(
      `${cardPrefix}战力超标！当前消耗 ${spentBudget} 点 > 允许上限 ${allowedBudget} 点（知识预算 ${knowledgeBudget}，${cost || "?"} 费上限 ${costBudget}）。请降低数值/特效，或扩充题池与题型难度。`
    );
  }

  if (effectivePoolSize > MAX_POOL_CAP) {
    warnings.push(`${cardPrefix}有效题池 ${effectivePoolSize} 题（超出 ${MAX_POOL_CAP} 题部分仍参与随机抽题，预算按 ${MAX_POOL_CAP} 封顶）`);
  }
  if (knowledgeBudget > costBudget + 5) {
    warnings.push(`${cardPrefix}知识预算 (${knowledgeBudget}) 远高于 ${cost} 费上限 (${costBudget})，可考虑提高费用发挥更大威力`);
  }

  const report = {
    id,
    name: name || `卡牌 ${idx + 1}`,
    cost: cost || 1,
    kind: kind || "attack",
    questionType: questionType || "choice",
    comboCount,
    sourceType,
    effectivePoolSize,
    knowledgeBudget,
    costBudget,
    allowedBudget,
    spentBudget,
    utilizationPct: allowedBudget > 0 ? Math.round((spentBudget / allowedBudget) * 100) : 0
  };

  const normalizedCard = {
    id,
    name,
    cost,
    kind,
    questionType,
    ...(questionType === "combo" ? { comboCount } : {}),
    damage: kind === "attack" ? damage : 0,
    shield: kind === "support" ? shield : 0,
    heal: kind === "support" ? heal : 0,
    effects: normalizedEffects,
    flavor: sanitizeText(rawCard.flavor || "", 60),
    ...(normalizedQuestionPool ? { questionPool: normalizedQuestionPool } : {}),
    ...(normalizedVocabPairs ? { vocabPairs: normalizedVocabPairs, askDirection } : {}),
    ...(normalizedFormula ? { formulaTemplate: normalizedFormula } : {}),
    statsMeta: {
      sourceType,
      effectivePoolSize,
      knowledgeBudget,
      allowedBudget,
      spentBudget
    }
  };

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    card: normalizedCard,
    report
  };
}

function validateDeckPackage(rawInput) {
  const errors = [];
  const warnings = [];

  if (!rawInput || typeof rawInput !== "object" || Array.isArray(rawInput)) {
    return {
      ok: false,
      errors: ["卡组数据必须是合法的 JSON 对象"],
      warnings,
      deck: null,
      summary: null
    };
  }

  const deckName = sanitizeText(rawInput.deckName, 28);
  const subject = sanitizeText(rawInput.subject, 16);
  const gradeLevel = sanitizeText(rawInput.gradeLevel || "通用学段", 20);

  if (!deckName || deckName.length < 2) {
    errors.push("卡组名称 deckName 必须填写（2~28字）");
  }
  if (!subject || subject.length < 1) {
    errors.push("学科 subject 必须填写（建议单学科，如：英语、数学、语文、科学）");
  }

  const rawHero = rawInput.hero;
  if (!rawHero || typeof rawHero !== "object") {
    errors.push("缺少角色配置 hero 对象");
  }
  const heroName = sanitizeText(rawHero?.name, 16);
  const heroTitle = sanitizeText(rawHero?.title || "", 24);
  const heroEmoji = sanitizeText(rawHero?.emoji || "⚔️", 8) || "⚔️";
  const heroAvatarUrl = sanitizeAvatarUrl(rawHero?.avatarUrl || "");
  const heroAccentColor = sanitizeColor(rawHero?.accentColor, "#3b82f6");
  const passiveId = HERO_PASSIVES[rawHero?.passiveId] ? rawHero.passiveId : "";

  if (!heroName || heroName.length < 1) {
    errors.push("角色名称 hero.name 必须填写（1~16字）");
  }
  if (!passiveId) {
    errors.push(`角色被动 hero.passiveId 无效，请从以下预设任选一个：${Object.keys(HERO_PASSIVES).join(", ")}`);
  }

  const rawCards = Array.isArray(rawInput.cards) ? rawInput.cards : [];
  if (rawCards.length < MIN_DECK_CARDS || rawCards.length > MAX_DECK_CARDS) {
    errors.push(`整套卡组必须包含 ${MIN_DECK_CARDS}~${MAX_DECK_CARDS} 张卡牌（当前 ${rawCards.length} 张）`);
  }

  const normalizedCards = [];
  const cardReports = [];
  const seenCardIds = new Set();
  let attackCount = 0;
  let totalUniqueQuestions = 0;
  const questionTypesUsed = new Set();

  for (let i = 0; i < Math.min(rawCards.length, MAX_DECK_CARDS); i++) {
    const res = validateCard(rawCards[i], i);
    errors.push(...res.errors);
    warnings.push(...res.warnings);
    if (res.card) {
      let cid = res.card.id;
      while (seenCardIds.has(cid)) {
        cid = `${cid}_${i + 1}`;
      }
      res.card.id = cid;
      seenCardIds.add(cid);
      normalizedCards.push(res.card);
      if (res.card.kind === "attack") attackCount++;
      questionTypesUsed.add(res.card.questionType);
    }
    if (res.report) {
      totalUniqueQuestions += res.report.effectivePoolSize;
      cardReports.push(res.report);
    }
  }

  if (normalizedCards.length >= MIN_DECK_CARDS && attackCount < 2) {
    errors.push("卡组至少需要包含 2 张进攻卡（kind: \"attack\"），以免对局无法结束");
  }

  if (questionTypesUsed.size < 2 && normalizedCards.length >= MIN_DECK_CARDS) {
    warnings.push("建议在同一学科下搭配至少 2 种题型（如选择题 + 手输题/连击题），体验更丰富");
  }

  const totalKnowledgeBudget = cardReports.reduce((acc, r) => acc + r.knowledgeBudget, 0);
  const totalSpentBudget = cardReports.reduce((acc, r) => acc + r.spentBudget, 0);
  const totalAllowedBudget = cardReports.reduce((acc, r) => acc + r.allowedBudget, 0);

  const summary = {
    cardCount: normalizedCards.length,
    attackCount,
    supportCount: normalizedCards.length - attackCount,
    questionTypesUsed: Array.from(questionTypesUsed),
    totalUniqueQuestions,
    totalKnowledgeBudget,
    totalAllowedBudget,
    totalSpentBudget
  };

  const normalizedDeck = {
    schemaVersion: SCHEMA_VERSION,
    deckName,
    subject,
    gradeLevel,
    hero: {
      name: heroName,
      title: heroTitle,
      emoji: heroEmoji,
      avatarUrl: heroAvatarUrl,
      accentColor: heroAccentColor,
      maxHp: HERO_MAX_HP,
      passiveId: passiveId || "scholar_shield"
    },
    cards: normalizedCards
  };

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    deck: normalizedDeck,
    cardReports,
    summary
  };
}

// ============================================================================
// 对战出题采样器与阅卷判定器（后端权威执行，前端永不提前拿到答案）
// ============================================================================
function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sampleSingleFromVocab(card, usedKeys) {
  const pairs = Array.isArray(card.vocabPairs) ? card.vocabPairs : [];
  if (pairs.length < 4) return null;
  let candidates = pairs.filter((p) => !usedKeys.has(`v:${p.term}`));
  if (candidates.length === 0) candidates = pairs;
  const target = candidates[Math.floor(Math.random() * candidates.length)];
  usedKeys.add(`v:${target.term}`);

  const askMeaningToTerm = card.askDirection === "meaning_to_term";
  if (card.questionType === "choice") {
    const distractors = shuffleArray(
      pairs.filter((p) => normalizeCompareKey(p.term) !== normalizeCompareKey(target.term))
    );
    const opts = [askMeaningToTerm ? target.term : target.meaning];
    const seenOpt = new Set([normalizeCompareKey(opts[0])]);
    for (const d of distractors) {
      if (opts.length >= 4) break;
      const val = askMeaningToTerm ? d.term : d.meaning;
      const k = normalizeCompareKey(val);
      if (k && !seenOpt.has(k)) {
        seenOpt.add(k);
        opts.push(val);
      }
    }
    return {
      mode: "choice",
      prompt: askMeaningToTerm
        ? `「${target.meaning}」对应的词条是？`
        : `「${target.term}」的正确含义是？`,
      options: shuffleArray(opts),
      answer: askMeaningToTerm ? target.term : target.meaning,
      acceptableAnswers: [askMeaningToTerm ? target.term : target.meaning],
      explanation: target.explanation
    };
  }

  return {
    mode: "input",
    prompt: askMeaningToTerm
      ? `请写出「${target.meaning}」对应的词条/拼写：`
      : `请写出「${target.term}」的含义：`,
    options: [],
    answer: askMeaningToTerm ? target.term : target.meaning,
    acceptableAnswers: [askMeaningToTerm ? target.term : target.meaning],
    explanation: target.explanation
  };
}

function sampleSingleFromFormula(card, usedKeys) {
  const tpl = card.formulaTemplate;
  if (!tpl) return null;
  const varNames = Object.keys(tpl.vars || {});
  let chosen = null;

  for (let attempt = 0; attempt < 120; attempt++) {
    const picked = {};
    for (const k of varNames) {
      const { min, max, step = 1 } = tpl.vars[k];
      const steps = Math.floor((max - min) / step) + 1;
      picked[k] = min + Math.floor(Math.random() * steps) * step;
    }
    let valid = true;
    for (const c of tpl.constraints || []) {
      if (!evalSafeConstraint(c, picked)) {
        valid = false;
        break;
      }
    }
    if (!valid) continue;
    const ans = evalSafeArithmetic(tpl.expression, picked);
    if (ans === null || !Number.isInteger(ans)) continue;
    const prompt = renderTemplate(tpl.promptTemplate, picked);
    if (!usedKeys.has(`f:${prompt}`) || attempt > 80) {
      chosen = { picked, ans, prompt };
      usedKeys.add(`f:${prompt}`);
      break;
    }
  }
  if (!chosen) return null;
  const explanation = renderTemplate(tpl.explanationTemplate, { ...chosen.picked, ans: chosen.ans });
  if (card.questionType === "choice") {
    return {
      mode: "choice",
      prompt: chosen.prompt,
      options: generateDistractorNumbers(chosen.ans),
      answer: String(chosen.ans),
      acceptableAnswers: [String(chosen.ans)],
      explanation
    };
  }
  return {
    mode: "input",
    prompt: chosen.prompt,
    options: [],
    answer: String(chosen.ans),
    acceptableAnswers: [String(chosen.ans)],
    explanation
  };
}

function sampleSingleFromPool(card, usedKeys) {
  const pool = Array.isArray(card.questionPool) ? card.questionPool : [];
  if (pool.length === 0) return null;
  let candidates = pool.filter((q) => !usedKeys.has(`p:${normalizeCompareKey(q.prompt)}`));
  if (candidates.length === 0) candidates = pool;
  const q = candidates[Math.floor(Math.random() * candidates.length)];
  usedKeys.add(`p:${normalizeCompareKey(q.prompt)}`);

  const acceptable = [q.answer, ...(Array.isArray(q.acceptableAnswers) ? q.acceptableAnswers : [])];
  if (card.questionType === "choice" && Array.isArray(q.options) && q.options.length === 4) {
    return {
      mode: "choice",
      prompt: q.prompt,
      options: shuffleArray(q.options),
      answer: q.answer,
      acceptableAnswers: acceptable,
      explanation: q.explanation
    };
  }
  return {
    mode: "input",
    prompt: q.prompt,
    options: [],
    answer: q.answer,
    acceptableAnswers: acceptable,
    explanation: q.explanation
  };
}

function sampleCardChallenge(card, usedKeys = new Set()) {
  const count = card.questionType === "combo" ? Math.max(2, Math.min(3, Number(card.comboCount) || 2)) : 1;
  const items = [];
  for (let i = 0; i < count; i++) {
    let q = null;
    if (Array.isArray(card.vocabPairs) && card.vocabPairs.length > 0) {
      q = sampleSingleFromVocab(card, usedKeys);
    } else if (card.formulaTemplate) {
      q = sampleSingleFromFormula(card, usedKeys);
    } else {
      q = sampleSingleFromPool(card, usedKeys);
    }
    if (q) items.push(q);
  }
  const qDef = QUESTION_TYPES[card.questionType] || QUESTION_TYPES.choice;
  return {
    cardId: card.id,
    cardName: card.name,
    kind: card.kind,
    questionType: card.questionType,
    timeLimitSec: qDef.timeLimitSec,
    items
  };
}

function isAnswerCorrect(questionItem, submittedRaw) {
  const submitted = normalizeAnswerText(submittedRaw);
  if (!submitted) return false;
  const acceptable = Array.isArray(questionItem.acceptableAnswers) && questionItem.acceptableAnswers.length > 0
    ? questionItem.acceptableAnswers
    : [questionItem.answer];
  for (const acc of acceptable) {
    if (normalizeAnswerText(acc) === submitted) return true;
  }
  return false;
}

function gradeChallengeAnswers(challenge, submittedList) {
  const answers = Array.isArray(submittedList) ? submittedList : [submittedList];
  const results = challenge.items.map((item, idx) => {
    const submitted = String(answers[idx] ?? "").trim();
    const correct = isAnswerCorrect(item, submitted);
    return {
      prompt: item.prompt,
      submitted,
      correct,
      correctAnswer: item.answer,
      explanation: item.explanation
    };
  });
  const correctCount = results.filter((r) => r.correct).length;
  const totalCount = results.length;
  return {
    results,
    correctCount,
    wrongCount: totalCount - correctCount,
    totalCount,
    allCorrect: totalCount > 0 && correctCount === totalCount
  };
}

function buildTeacherAuditPrompt(deckRecord, validationResult) {
  const deck = deckRecord.deck || deckRecord;
  const report = validationResult || validateDeckPackage(deck);
  const compactDeck = {
    deckName: deck.deckName,
    subject: deck.subject,
    gradeLevel: deck.gradeLevel,
    hero: deck.hero,
    cards: (deck.cards || []).map((c) => ({
      id: c.id,
      name: c.name,
      cost: c.cost,
      kind: c.kind,
      questionType: c.questionType,
      comboCount: c.comboCount,
      damage: c.damage,
      shield: c.shield,
      heal: c.heal,
      effects: c.effects,
      statsMeta: c.statsMeta,
      vocabPairs: c.vocabPairs,
      formulaTemplate: c.formulaTemplate,
      questionPool: c.questionPool
    }))
  };

  return [
    "你是一名严谨且鼓励学生学习的 AI 课程「卡牌擂台审核官」。请审核以下学生用 AI 设计的单学科卡组，决定是否允许上架到班级擂台。",
    "",
    "【审核维度（逐项检查）】",
    "1. 知识准确性：每道题/词条/公式的答案和解析是否正确？有无错别字、歧义题、多解或错误答案？",
    "2. 学段匹配与防坑：题目是否符合标称学段（" + (deck.gradeLevel || "通用") + "）与单学科（" + (deck.subject || "未填") + "）？有无故意塞入超纲冷僻怪题去坑同学的情况？",
    "3. 知识含金量真实性：题库是否充实有学习价值？有无用无意义变体/近义重复凑题量、刷高伤害的行为？",
    "4. 命名与内容健康：角色名、卡名、文案是否文明健康、适合校园课堂？",
    "5. 系统规则预检结果：" + (report.ok ? "已通过硬规则与预算校验" : "存在硬规则错误：" + report.errors.join("；")) +
      "（总卡数 " + (report.summary?.cardCount || 0) + "，去重总题量 " + (report.summary?.totalUniqueQuestions || 0) + "）。",
    "",
    "【请按以下固定格式输出审核结论】",
    "- 审核结论：建议通过 / 建议退回修改",
    "- 综合评分：X / 100",
    "- 亮点评价（1~2句，给学生正向反馈）：",
    "- 问题清单（若有错误/超纲/凑数题目，请精确点出卡名和具体题号/词条；无问题填“无”）：",
    "- 给学生的简短修改建议（可直接复制到驳回栏）：",
    "",
    "【待审核学生卡组 JSON】",
    "```json",
    JSON.stringify(compactDeck, null, 2),
    "```"
  ].join("\n");
}

// ============================================================================
// 2 套官方标准示例卡组（严格符合 v1.0 规范，供开服即可打擂 + 作为学生范例）
// ============================================================================
const OFFICIAL_STARTER_DECKS = [
  {
    deckId: "official_english_starter",
    ownerId: "official_arena",
    ownerName: "官方守擂官",
    ownerRole: "teacher",
    isOfficial: true,
    status: "approved",
    deck: {
      schemaVersion: SCHEMA_VERSION,
      deckName: "词海先锋 · 英语标准套",
      subject: "英语",
      gradeLevel: "初中通用",
      hero: {
        name: "词海学士",
        title: "英语基础守擂官",
        emoji: "📘",
        avatarUrl: "",
        accentColor: "#3b82f6",
        maxHp: HERO_MAX_HP,
        passiveId: "scholar_shield"
      },
      cards: [
        {
          id: "eng_1",
          name: "微风词刃",
          cost: 1,
          kind: "attack",
          questionType: "choice",
          damage: 5,
          effects: [],
          flavor: "轻快试探对手的基础词汇量",
          vocabPairs: [
            { term: "achieve", meaning: "实现；达到", explanation: "achieve 意为实现目标，如 achieve success。" },
            { term: "brave", meaning: "勇敢的", explanation: "brave 是形容词，意为勇敢的。" },
            { term: "create", meaning: "创造", explanation: "create 表示创造、创作，名词为 creation。" },
            { term: "discover", meaning: "发现", explanation: "discover 意为发现原本存在的事物。" },
            { term: "energy", meaning: "能量；精力", explanation: "energy 指能量或充沛的精力。" },
            { term: "focus", meaning: "集中；专注", explanation: "focus on 表示专注于某事。" },
            { term: "gentle", meaning: "温和的", explanation: "gentle 形容性格温柔或动作轻柔。" },
            { term: "honest", meaning: "诚实的", explanation: "honest 意为诚实的，h 不发音。" },
            { term: "improve", meaning: "提高；改进", explanation: "improve 表示使更好、提高能力。" },
            { term: "journey", meaning: "旅程", explanation: "journey 常指较长距离的旅行或人生历程。" },
            { term: "knowledge", meaning: "知识", explanation: "knowledge 为不可数名词，意为知识。" },
            { term: "memory", meaning: "记忆", explanation: "memory 意为记忆或记忆力。" },
            { term: "patient", meaning: "耐心的", explanation: "patient 作形容词指耐心的，作名词指病人。" },
            { term: "respect", meaning: "尊重", explanation: "respect 表示尊敬、尊重。" },
            { term: "solve", meaning: "解决", explanation: "solve a problem 意为解决问题。" }
          ]
        },
        {
          id: "eng_2",
          name: "句式坚盾",
          cost: 2,
          kind: "support",
          questionType: "choice",
          shield: 8,
          heal: 0,
          effects: [],
          flavor: "用扎实的语法构筑防线",
          questionPool: [
            { prompt: "She ___ to school by bike every day.", options: ["goes", "go", "going", "went"], answer: "goes", explanation: "every day 表经常性动作，主语 She 为第三人称单数，动词用 goes。" },
            { prompt: "There ___ two books on the desk.", options: ["are", "is", "be", "am"], answer: "are", explanation: "There be 句型遵循就近原则，two books 是复数，用 are。" },
            { prompt: "I have lived here ___ 2020.", options: ["since", "for", "at", "in"], answer: "since", explanation: "since + 过去时间点，常用于现在完成时。" },
            { prompt: "He is interested ___ science.", options: ["in", "on", "at", "for"], answer: "in", explanation: "固定搭配 be interested in 表示对……感兴趣。" },
            { prompt: "Look! The birds ___ in the sky.", options: ["are flying", "fly", "flew", "flies"], answer: "are flying", explanation: "Look! 提示动作正在进行，用现在进行时 are flying。" },
            { prompt: "This movie is ___ than that one.", options: ["more exciting", "exciting", "most exciting", "excitinger"], answer: "more exciting", explanation: "than 提示用比较级，多音节词 exciting 比较级加 more。" },
            { prompt: "You had better ___ late for class.", options: ["not be", "not to be", "don't be", "aren't"], answer: "not be", explanation: "had better not do sth. 表示最好不要做某事。" },
            { prompt: "Neither Tom nor I ___ been to Beijing.", options: ["have", "has", "am", "is"], answer: "have", explanation: "neither...nor... 遵循就近原则，靠近 I 用 have。" },
            { prompt: "It takes me 20 minutes ___ home.", options: ["to walk", "walk", "walking", "walked"], answer: "to walk", explanation: "It takes sb. time to do sth. 固定句型用不定式 to do。" },
            { prompt: "The letter ___ yesterday.", options: ["was sent", "sent", "is sent", "sends"], answer: "was sent", explanation: "yesterday 为过去时间，信是被寄出的，用一般过去时被动语态。" },
            { prompt: "Could you tell me ___?", options: ["where he lives", "where does he live", "where did he live", "where lives he"], answer: "where he lives", explanation: "宾语从句必须使用陈述句语序。" },
            { prompt: "My sister enjoys ___ music.", options: ["listening to", "listen to", "to listen", "listened"], answer: "listening to", explanation: "enjoy doing sth. 喜欢做某事，听音乐用 listen to。" },
            { prompt: "We will go hiking if it ___ tomorrow.", options: ["doesn't rain", "won't rain", "didn't rain", "isn't rain"], answer: "doesn't rain", explanation: "if 引导条件状语从句，遵循主将从现原则。" },
            { prompt: "He runs ___ fast that nobody can catch him.", options: ["so", "such", "very", "too"], answer: "so", explanation: "so + 形容词/副词 + that 引导结果状语从句。" },
            { prompt: "How ___ is the river? — About 500 meters.", options: ["long", "far", "often", "soon"], answer: "long", explanation: "询问长度用 How long。" },
            { prompt: "Don't forget ___ the lights before leaving.", options: ["to turn off", "turning off", "turn off", "turned off"], answer: "to turn off", explanation: "forget to do sth. 意为忘记去做某事（还没做）。" },
            { prompt: "She is ___ honest girl.", options: ["an", "a", "the", "/"], answer: "an", explanation: "honest 以元音音素 /ɒ/ 开头，不定冠词用 an。" },
            { prompt: "The book ___ I bought yesterday is very useful.", options: ["that", "who", "whom", "where"], answer: "that", explanation: "先行词 book 是物且在定语从句中作宾语，用 that/which。" },
            { prompt: "They decided ___ a club together.", options: ["to join", "joining", "join", "joined"], answer: "to join", explanation: "decide to do sth. 意为决定做某事。" },
            { prompt: "Would you mind ___ the window?", options: ["opening", "to open", "open", "opened"], answer: "opening", explanation: "mind doing sth. 意为介意做某事。" }
          ]
        },
        {
          id: "eng_3",
          name: "词泉复苏",
          cost: 2,
          kind: "support",
          questionType: "choice",
          shield: 0,
          heal: 5,
          effects: [{ type: "draw", value: 1 }],
          flavor: "温故知新，重整手牌",
          vocabPairs: [
            { term: "ancient", meaning: "古老的", explanation: "ancient 指古代的、古老的。" },
            { term: "balance", meaning: "平衡", explanation: "keep balance 意为保持平衡。" },
            { term: "century", meaning: "世纪", explanation: "century 意为百年、世纪。" },
            { term: "develop", meaning: "发展", explanation: "develop 表示发展、培养。" },
            { term: "environment", meaning: "环境", explanation: "protect the environment 保护环境。" },
            { term: "freedom", meaning: "自由", explanation: "freedom 是 free 的名词形式，意为自由。" },
            { term: "gradually", meaning: "逐渐地", explanation: "gradually 副词，表示渐渐地。" },
            { term: "harmony", meaning: "和谐", explanation: "in harmony with 与……和谐相处。" },
            { term: "imagine", meaning: "想象", explanation: "imagine doing sth. 想象做某事。" },
            { term: "language", meaning: "语言", explanation: "foreign language 外语。" },
            { term: "message", meaning: "消息；信息", explanation: "leave a message 留言。" },
            { term: "nature", meaning: "自然", explanation: "nature 意为大自然或本性。" },
            { term: "opportunity", meaning: "机会", explanation: "opportunity 表示宝贵的机会。" },
            { term: "progress", meaning: "进步", explanation: "make progress 取得进步。" },
            { term: "quality", meaning: "质量；品质", explanation: "high quality 高质量。" },
            { term: "reason", meaning: "原因；理由", explanation: "the reason for ……的原因。" },
            { term: "science", meaning: "科学", explanation: "science 意为科学。" },
            { term: "tradition", meaning: "传统", explanation: "Chinese tradition 中国传统。" },
            { term: "universe", meaning: "宇宙", explanation: "the universe 整个宇宙。" },
            { term: "value", meaning: "价值", explanation: "value 可作名词“价值”或动词“重视”。" },
            { term: "wisdom", meaning: "智慧", explanation: "wisdom 是 wise 的名词形式。" },
            { term: "youth", meaning: "青春；青年", explanation: "youth 表示青春时期或青年人。" },
            { term: "curious", meaning: "好奇的", explanation: "be curious about 对……感到好奇。" },
            { term: "effort", meaning: "努力", explanation: "make an effort 做出努力。" },
            { term: "inspire", meaning: "激励；启发", explanation: "inspire sb. to do sth. 激励某人做某事。" },
            { term: "planet", meaning: "行星", explanation: "Earth is a planet. 地球是一颗行星。" },
            { term: "support", meaning: "支持", explanation: "support 可作动词或名词，表示支持。" },
            { term: "victory", meaning: "胜利", explanation: "win a victory 赢得胜利。" }
          ]
        },
        {
          id: "eng_4",
          name: "炽炎拼写",
          cost: 3,
          kind: "attack",
          questionType: "input",
          askDirection: "meaning_to_term",
          damage: 9,
          effects: [{ type: "burn", value: 3, turns: 2 }],
          flavor: "不靠蒙选项，直击核心拼写",
          vocabPairs: [
            { term: "apple", meaning: "苹果", explanation: "apple 拼写为 a-p-p-l-e。" },
            { term: "bridge", meaning: "桥", explanation: "bridge 意为桥梁，注意结尾 dge。" },
            { term: "cloud", meaning: "云", explanation: "cloud 意为云，形容词为 cloudy。" },
            { term: "dream", meaning: "梦想", explanation: "dream 意为梦想或做梦。" },
            { term: "earth", meaning: "地球", explanation: "earth 意为地球、泥土。" },
            { term: "forest", meaning: "森林", explanation: "forest 意为森林。" },
            { term: "garden", meaning: "花园", explanation: "garden 意为花园、菜园。" },
            { term: "health", meaning: "健康", explanation: "health 是 healthy 的名词形式。" },
            { term: "island", meaning: "岛屿", explanation: "island 中的 s 不发音。" },
            { term: "jacket", meaning: "夹克衫", explanation: "jacket 意为夹克外套。" },
            { term: "kitchen", meaning: "厨房", explanation: "kitchen 意为厨房。" },
            { term: "library", meaning: "图书馆", explanation: "library 意为图书馆。" },
            { term: "mirror", meaning: "镜子", explanation: "mirror 意为镜子，双写 r。" },
            { term: "nation", meaning: "国家；民族", explanation: "nation 意为国家，形容词 national。" },
            { term: "ocean", meaning: "海洋", explanation: "ocean 指大洋、海洋。" },
            { term: "palace", meaning: "宫殿", explanation: "palace 意为宫殿。" },
            { term: "quiet", meaning: "安静的", explanation: "quiet 意为安静的，注意和 quite 区分。" },
            { term: "river", meaning: "河流", explanation: "river 意为河流。" },
            { term: "season", meaning: "季节", explanation: "season 意为季节，如 four seasons。" },
            { term: "ticket", meaning: "票", explanation: "ticket 意为车票、门票。" },
            { term: "uncle", meaning: "叔叔；舅舅", explanation: "uncle 意为叔伯舅父。" },
            { term: "valley", meaning: "山谷", explanation: "valley 意为山谷。" },
            { term: "winter", meaning: "冬天", explanation: "winter 意为冬季。" },
            { term: "yellow", meaning: "黄色的", explanation: "yellow 意为黄色。" },
            { term: "zebra", meaning: "斑马", explanation: "zebra 意为斑马。" }
          ]
        },
        {
          id: "eng_5",
          name: "吸血词咒",
          cost: 3,
          kind: "attack",
          questionType: "choice",
          damage: 11,
          effects: [{ type: "lifesteal", value: 50 }],
          flavor: "海量高频词库汲取对手生机",
          vocabPairs: [
            { term: "ability", meaning: "能力", explanation: "have the ability to do sth. 有能力做某事。" },
            { term: "active", meaning: "积极的；活跃的", explanation: "take an active part in 积极参加。" },
            { term: "advantage", meaning: "优势；优点", explanation: "take advantage of 利用。" },
            { term: "advice", meaning: "建议", explanation: "advice 是不可数名词，一条建议用 a piece of advice。" },
            { term: "afford", meaning: "负担得起", explanation: "afford to do sth. 负担得起做某事。" },
            { term: "agree", meaning: "同意", explanation: "agree with sb. 同意某人。" },
            { term: "allow", meaning: "允许", explanation: "allow sb. to do sth. 允许某人做某事。" },
            { term: "amazing", meaning: "令人惊叹的", explanation: "amazing 修饰事物，amazed 修饰人。" },
            { term: "appear", meaning: "出现", explanation: "appear 反义词为 disappear（消失）。" },
            { term: "attention", meaning: "注意力", explanation: "pay attention to 注意。" },
            { term: "avoid", meaning: "避免", explanation: "avoid doing sth. 避免做某事。" },
            { term: "believe", meaning: "相信", explanation: "believe in 信任、信仰。" },
            { term: "benefit", meaning: "益处；受益", explanation: "benefit from 从……中受益。" },
            { term: "borrow", meaning: "借入", explanation: "borrow sth. from sb. 向某人借入。" },
            { term: "cancel", meaning: "取消", explanation: "cancel a meeting 取消会议。" },
            { term: "celebrate", meaning: "庆祝", explanation: "celebrate a festival 庆祝节日。" },
            { term: "certain", meaning: "确定的", explanation: "be certain of 对……有把握。" },
            { term: "chance", meaning: "机会", explanation: "by chance 偶然地。" },
            { term: "choose", meaning: "选择", explanation: "choose 的过去式是 chose。" },
            { term: "collect", meaning: "收集", explanation: "collect stamps 集邮。" },
            { term: "common", meaning: "常见的；共同的", explanation: "have sth. in common 有共同点。" },
            { term: "compare", meaning: "比较", explanation: "compare A with B 把A和B作比较。" },
            { term: "compete", meaning: "竞争；比赛", explanation: "compete against 与……竞争。" },
            { term: "complete", meaning: "完成；完整的", explanation: "complete the task 完成任务。" },
            { term: "confident", meaning: "自信的", explanation: "be confident in 对……自信。" },
            { term: "connect", meaning: "连接", explanation: "connect A to B 把A连接到B。" },
            { term: "consider", meaning: "考虑", explanation: "consider doing sth. 考虑做某事。" },
            { term: "continue", meaning: "继续", explanation: "continue to do / doing sth. 继续做某事。" },
            { term: "control", meaning: "控制", explanation: "under control 处于控制之中。" },
            { term: "courage", meaning: "勇气", explanation: "have the courage to do 有勇气做某事。" },
            { term: "culture", meaning: "文化", explanation: "traditional culture 传统文化。" },
            { term: "customer", meaning: "顾客", explanation: "customer 意为顾客、客户。" },
            { term: "damage", meaning: "损害；破坏", explanation: "cause damage to 对……造成损害。" },
            { term: "danger", meaning: "危险", explanation: "in danger 处于危险中。" },
            { term: "decide", meaning: "决定", explanation: "make a decision 做出决定。" },
            { term: "describe", meaning: "描述", explanation: "describe sth. to sb. 向某人描述某事。" },
            { term: "design", meaning: "设计", explanation: "design a game 设计一款游戏。" },
            { term: "detail", meaning: "细节", explanation: "in detail 详细地。" },
            { term: "direct", meaning: "直接的；指导", explanation: "direct flight 直飞航班。" },
            { term: "discuss", meaning: "讨论", explanation: "discuss sth. with sb. 与某人讨论。" }
          ]
        },
        {
          id: "eng_6",
          name: "词霸天罚",
          cost: 5,
          kind: "attack",
          questionType: "combo",
          comboCount: 2,
          askDirection: "meaning_to_term",
          damage: 16,
          effects: [{ type: "pierce", value: 1 }, { type: "freeze", value: 1 }],
          flavor: "连续双词拼写考验，破甲并冻结对手能量",
          vocabPairs: [
            { term: "school", meaning: "学校", explanation: "school 意为学校。" },
            { term: "friend", meaning: "朋友", explanation: "friend 注意 ie 顺序。" },
            { term: "family", meaning: "家庭", explanation: "family 意为家庭、家人。" },
            { term: "teacher", meaning: "老师", explanation: "teacher 由 teach + er 构成。" },
            { term: "student", meaning: "学生", explanation: "student 意为学生。" },
            { term: "science", meaning: "科学", explanation: "science 意为科学。" },
            { term: "history", meaning: "历史", explanation: "history 意为历史。" },
            { term: "picture", meaning: "图画；照片", explanation: "picture 意为图片。" },
            { term: "morning", meaning: "早晨", explanation: "morning 意为上午、早晨。" },
            { term: "evening", meaning: "傍晚；晚上", explanation: "evening 意为傍晚。" },
            { term: "weather", meaning: "天气", explanation: "weather 意为天气，不可数。" },
            { term: "country", meaning: "国家；乡村", explanation: "country 复数为 countries。" },
            { term: "village", meaning: "村庄", explanation: "village 意为乡村、村庄。" },
            { term: "mountain", meaning: "高山", explanation: "mountain 意为山脉、高山。" },
            { term: "station", meaning: "车站", explanation: "train station 火车站。" },
            { term: "airport", meaning: "机场", explanation: "airport 由 air + port 构成。" },
            { term: "hospital", meaning: "医院", explanation: "hospital 意为医院。" },
            { term: "museum", meaning: "博物馆", explanation: "museum 意为博物馆。" },
            { term: "concert", meaning: "音乐会", explanation: "concert 意为音乐会。" },
            { term: "festival", meaning: "节日", explanation: "Spring Festival 春节。" },
            { term: "holiday", meaning: "假期", explanation: "summer holiday 暑假。" },
            { term: "present", meaning: "礼物；现在", explanation: "present 意为礼物或目前。" },
            { term: "subject", meaning: "学科；主题", explanation: "favorite subject 最喜欢的学科。" },
            { term: "problem", meaning: "问题；难题", explanation: "no problem 没问题。" },
            { term: "question", meaning: "问题；疑问", explanation: "answer a question 回答问题。" },
            { term: "answer", meaning: "答案；回答", explanation: "answer 中的 w 不发音。" },
            { term: "example", meaning: "例子", explanation: "for example 例如。" },
            { term: "mistake", meaning: "错误", explanation: "make a mistake 犯错。" },
            { term: "success", meaning: "成功", explanation: "success 双写 c 和 s。" },
            { term: "future", meaning: "未来", explanation: "in the future 在将来。" },
            { term: "secret", meaning: "秘密", explanation: "keep a secret 保守秘密。" },
            { term: "wonder", meaning: "奇迹；想知道", explanation: "wonder 意为奇迹或疑惑。" },
            { term: "journey", meaning: "旅程", explanation: "journey 意为长途旅行。" },
            { term: "courage", meaning: "勇气", explanation: "courage 意为勇气。" },
            { term: "victory", meaning: "胜利", explanation: "victory 意为胜利。" },
            { term: "diamond", meaning: "钻石", explanation: "diamond 意为钻石。" },
            { term: "lantern", meaning: "灯笼", explanation: "Lantern Festival 元宵节。" },
            { term: "compass", meaning: "指南针", explanation: "compass 意为指南针、圆规。" },
            { term: "captain", meaning: "队长；船长", explanation: "captain 意为船长或队长。" },
            { term: "whisper", meaning: "低语；耳语", explanation: "whisper 意为轻声说。" }
          ]
        }
      ]
    }
  },
  {
    deckId: "official_math_starter",
    ownerId: "official_arena",
    ownerName: "官方守擂官",
    ownerRole: "teacher",
    isOfficial: true,
    status: "approved",
    deck: {
      schemaVersion: SCHEMA_VERSION,
      deckName: "数理先锋 · 数学动态套",
      subject: "数学",
      gradeLevel: "小学高年级/初中",
      hero: {
        name: "算律法师",
        title: "动态公式守擂官",
        emoji: "📐",
        avatarUrl: "",
        accentColor: "#10b981",
        maxHp: HERO_MAX_HP,
        passiveId: "combo_spark"
      },
      cards: [
        {
          id: "math_1",
          name: "速算飞弹",
          cost: 1,
          kind: "attack",
          questionType: "choice",
          damage: 6,
          effects: [],
          flavor: "基础百内加减随机出题",
          formulaTemplate: {
            promptTemplate: "口算：{a} + {b} = ?",
            vars: { a: { min: 15, max: 65 }, b: { min: 12, max: 45 } },
            expression: "a + b",
            constraints: [],
            explanationTemplate: "直接相加：{a} + {b} = {ans}。"
          }
        },
        {
          id: "math_2",
          name: "几何护壁",
          cost: 2,
          kind: "support",
          questionType: "input",
          shield: 11,
          heal: 0,
          effects: [],
          flavor: "计算面积与周长筑起坚盾",
          formulaTemplate: {
            promptTemplate: "一个长方形长 {a} 厘米、宽 {b} 厘米，它的周长是多少厘米？",
            vars: { a: { min: 6, max: 25 }, b: { min: 3, max: 18 } },
            expression: "(a + b) * 2",
            constraints: ["a > b"],
            explanationTemplate: "长方形周长 = (长 + 宽) × 2 = ({a} + {b}) × 2 = {ans}。"
          }
        },
        {
          id: "math_3",
          name: "等式冥想",
          cost: 2,
          kind: "support",
          questionType: "choice",
          shield: 3,
          heal: 0,
          effects: [{ type: "draw", value: 1 }, { type: "energy", value: 1 }],
          flavor: "精准推演，补牌回能",
          formulaTemplate: {
            promptTemplate: "口算：{a} × {b} = ?",
            vars: { a: { min: 11, max: 24 }, b: { min: 3, max: 9 } },
            expression: "a * b",
            constraints: [],
            explanationTemplate: "拆分计算：{a} × {b} = {ans}。"
          }
        },
        {
          id: "math_4",
          name: "乘积穿刺",
          cost: 3,
          kind: "attack",
          questionType: "input",
          damage: 12,
          effects: [{ type: "pierce", value: 1 }],
          flavor: "手算乘加混合，无视护盾",
          formulaTemplate: {
            promptTemplate: "计算：{a} × {b} + {c} = ?",
            vars: { a: { min: 7, max: 19 }, b: { min: 3, max: 9 }, c: { min: 8, max: 35 } },
            expression: "a * b + c",
            constraints: [],
            explanationTemplate: "先乘后加：{a} × {b} + {c} = {ans}。"
          }
        },
        {
          id: "math_5",
          name: "余数烈焰",
          cost: 3,
          kind: "attack",
          questionType: "input",
          damage: 11,
          effects: [{ type: "burn", value: 3, turns: 2 }],
          flavor: "带括号混合运算点燃灼烧",
          formulaTemplate: {
            promptTemplate: "计算：({a} - {b}) × {c} = ?",
            vars: { a: { min: 25, max: 60 }, b: { min: 5, max: 20 }, c: { min: 3, max: 8 } },
            expression: "(a - b) * c",
            constraints: ["a > b"],
            explanationTemplate: "先算括号内 {a} - {b}，再乘以 {c}，得到 {ans}。"
          }
        },
        {
          id: "math_6",
          name: "双星方程炮",
          cost: 5,
          kind: "attack",
          questionType: "combo",
          comboCount: 2,
          damage: 19,
          effects: [{ type: "execute", value: 40 }, { type: "pierce", value: 1 }],
          flavor: "连续两道动态混合运算，残血斩杀",
          formulaTemplate: {
            promptTemplate: "计算：{a} × {b} - {c} = ?",
            vars: { a: { min: 12, max: 28 }, b: { min: 4, max: 9 }, c: { min: 10, max: 40 } },
            expression: "a * b - c",
            constraints: ["a * b > c"],
            explanationTemplate: "先算乘法 {a} × {b}，再减去 {c}，结果为 {ans}。"
          }
        }
      ]
    }
  }
];

module.exports = {
  SCHEMA_VERSION,
  HERO_MAX_HP,
  MIN_DECK_CARDS,
  MAX_DECK_CARDS,
  MIN_POOL_ITEMS,
  MAX_POOL_CAP,
  MAX_RAW_POOL_ITEMS,
  MAX_CARD_EFFECTS,
  MAX_DECKS_PER_USER,
  DEFENSE_BLOCK_DAMAGE_RATIO,
  COST_BUDGET_CAPS,
  QUESTION_TYPES,
  HERO_PASSIVES,
  EFFECT_CATALOG,
  OFFICIAL_STARTER_DECKS,
  sanitizeText,
  sanitizeAvatarUrl,
  sanitizeColor,
  normalizeCompareKey,
  normalizeAnswerText,
  evalSafeArithmetic,
  computeKnowledgeBudget,
  validateCard,
  validateDeckPackage,
  sampleCardChallenge,
  isAnswerCorrect,
  gradeChallengeAnswers,
  buildTeacherAuditPrompt
};

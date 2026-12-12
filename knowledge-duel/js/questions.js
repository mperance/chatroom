/* 《脑力守护者：知识卡牌对决》v2.0 绑定单卡知识池的动态出题引擎
 * - 数学卡：按卡牌规则纯随机动态生成（10以内加减 / 九九乘法 / 整除 / 四则混合 / 小数百分数 / 一元方程 / 有理数乘方 / 奥数综合）
 * - 语文卡：严格从该卡收录的 X 首古诗 / X 则成语中随机抽题（上下句接龙、作者、成语寓意、典故人物）
 * - 英语卡：严格从该卡收录的 X 个单词/动词中随机抽题（英译中、中译英、过去式、-ing、过去分词、时态填空）
 * - 预留外部动态 API 扩展：KnowledgeDuel.Questions.setExternalFetcher(fn)
 */
(function () {
  'use strict';

  const KD = (window.KnowledgeDuel = window.KnowledgeDuel || {});
  const DATA = KD.DATA;

  let externalFetcher = null;

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function shuffleOptions(content, correctStr, wrongStrs, explain, timeLimit) {
    const unique = [String(correctStr)];
    for (let i = 0; i < wrongStrs.length && unique.length < 4; i += 1) {
      const w = String(wrongStrs[i]);
      if (w && !unique.includes(w)) unique.push(w);
    }
    let pad = 1;
    while (unique.length < 4) {
      const num = Number(correctStr);
      const cand = Number.isFinite(num) ? String(num + pad * 2) : `干扰项 ${pad}`;
      if (!unique.includes(cand)) unique.push(cand);
      pad += 1;
    }

    const indexed = unique.map((text, idx) => ({ text, isCorrect: idx === 0 }));
    for (let i = indexed.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = indexed[i]; indexed[i] = indexed[j]; indexed[j] = t;
    }
    return {
      type: 'multiple_choice',
      content,
      options: indexed.map((o) => o.text),
      correct_index: indexed.findIndex((o) => o.isCorrect),
      time_limit_sec: timeLimit || DATA.QUESTION_TIME_LIMIT_SEC,
      explain: explain || ''
    };
  }

  function numDistractors(ans, deltas, allowNegative) {
    const out = [];
    for (let i = 0; i < deltas.length; i += 1) {
      const v = ans + deltas[i];
      if ((allowNegative || v >= 0) && v !== ans && !out.includes(v)) out.push(v);
    }
    let step = 1;
    while (out.length < 3) {
      const v = ans + step;
      if (v !== ans && !out.includes(v)) out.push(v);
      step += 1;
    }
    return out.slice(0, 3);
  }

  // ==================== 1. 数学按规则纯随机动态生成（含 5 大纯计算限时连击题型，无选择题选项） ====================
  function makeComboNumericQ(tag, expr, ans, _deltas, explain, timeLimit) {
    return {
      type: 'numeric_input',
      content: `${tag} ${expr}`,
      equation: expr,
      options: [],
      correct_index: -1,
      numericAnswer: String(ans),
      isComboQuestion: true,
      time_limit_sec: timeLimit || DATA.COMBO_TIME_LIMIT_SEC,
      explain: explain || ''
    };
  }

  function generateMathByRule(rule, timeLimit) {
    switch (rule) {
      case 'combo_muldiv_10': {
        if (Math.random() < 0.55) {
          const a = randInt(2, 9);
          const b = randInt(2, 9);
          const ans = a * b;
          return makeComboNumericQ('【10以内乘除连击】', `${a} × ${b} = ?`, ans, [-a, a, -b, b, 2, -2], `${a} × ${b} = ${ans}。`, timeLimit);
        }
        const d = randInt(2, 9);
        const q = randInt(2, 9);
        const n = d * q;
        return makeComboNumericQ('【10以内乘除连击】', `${n} ÷ ${d} = ?`, q, [-2, -1, 1, 2, 3], `${n} ÷ ${d} = ${q}。`, timeLimit);
      }

      case 'combo_addsub_100': {
        if (Math.random() < 0.52) {
          const a = randInt(16, 78);
          const b = randInt(12, Math.min(82, 99 - a));
          const ans = a + b;
          return makeComboNumericQ('【100以内加减连击】', `${a} + ${b} = ?`, ans, [-10, -2, -1, 1, 2, 10], `${a} + ${b} = ${ans}。`, timeLimit);
        }
        const a = randInt(35, 99);
        const b = randInt(12, a - 9);
        const ans = a - b;
        return makeComboNumericQ('【100以内加减连击】', `${a} - ${b} = ?`, ans, [-10, -2, -1, 1, 2, 10], `${a} - ${b} = ${ans}。`, timeLimit);
      }

      case 'combo_muldiv_100': {
        if (Math.random() < 0.55) {
          const a = randInt(11, 25);
          const b = randInt(3, 9);
          const ans = a * b;
          return makeComboNumericQ('【100以内乘除连击】', `${a} × ${b} = ?`, ans, [-b, b, -10, 10, -a, a], `${a} × ${b} = ${ans}。`, timeLimit);
        }
        const d = randInt(3, 9);
        const q = randInt(6, Math.floor(99 / d));
        const n = d * q;
        return makeComboNumericQ('【100以内乘除连击】', `${n} ÷ ${d} = ?`, q, [-3, -1, 1, 2, 4], `${n} ÷ ${d} = ${q}。`, timeLimit);
      }

      case 'combo_addsub_1000': {
        if (Math.random() < 0.55) {
          const a = randInt(125, 680);
          const b = randInt(115, Math.min(540, 999 - a));
          const ans = a + b;
          return makeComboNumericQ('【1000以内加减连击】', `${a} + ${b} = ?`, ans, [-100, -10, 10, 100, -2, 2], `${a} + ${b} = ${ans}。`, timeLimit);
        }
        const a = randInt(320, 985);
        const b = randInt(115, a - 85);
        const ans = a - b;
        return makeComboNumericQ('【1000以内加减连击】', `${a} - ${b} = ?`, ans, [-100, -10, 10, 100, -2, 2], `${a} - ${b} = ${ans}。`, timeLimit);
      }

      case 'combo_addsub_10000': {
        if (Math.random() < 0.54) {
          const a = randInt(1240, 6450);
          const b = randInt(1120, Math.min(4850, 9999 - a));
          const ans = a + b;
          return makeComboNumericQ('【10000以内加减连击】', `${a} + ${b} = ?`, ans, [-1000, -100, -10, 10, 100, 1000], `${a} + ${b} = ${ans}。`, timeLimit);
        }
        const a = randInt(3450, 9860);
        const b = randInt(1120, a - 950);
        const ans = a - b;
        return makeComboNumericQ('【10000以内加减连击】', `${a} - ${b} = ?`, ans, [-1000, -100, -10, 10, 100, 1000], `${a} - ${b} = ${ans}。`, timeLimit);
      }

      case 'add_sub_10': {
        const isAdd = Math.random() < 0.52;
        if (isAdd) {
          const a = randInt(1, 9);
          const b = randInt(1, 10 - a);
          const ans = a + b;
          const wrongs = numDistractors(ans, [-2, -1, 1, 2, 3], false);
          return shuffleOptions(
            `【10以内加法】计算：${a} + ${b} = ？`,
            String(ans),
            wrongs.map(String),
            `${a} + ${b} = ${ans}。`,
            timeLimit
          );
        }
        const a = randInt(2, 10);
        const b = randInt(1, a);
        const ans = a - b;
        const wrongs = numDistractors(ans, [-2, -1, 1, 2, 3], false);
        return shuffleOptions(
          `【10以内减法】计算：${a} - ${b} = ？`,
          String(ans),
          wrongs.map(String),
          `${a} - ${b} = ${ans}。`,
          timeLimit
        );
      }

      case 'mul_99': {
        const a = randInt(2, 9);
        const b = randInt(2, 9);
        const ans = a * b;
        const wrongs = numDistractors(ans, [-a, a, -b, b, -2, 2], false);
        return shuffleOptions(
          `【九九乘法】计算：${a} × ${b} = ？`,
          String(ans),
          wrongs.map(String),
          `口诀速算：${a} × ${b} = ${ans}。`,
          timeLimit
        );
      }

      case 'div_and_2digit': {
        if (Math.random() < 0.55) {
          const d = randInt(2, 9);
          const q = randInt(2, 9);
          const dividend = d * q;
          const wrongs = numDistractors(q, [-2, -1, 1, 2, 3], false);
          return shuffleOptions(
            `【表内除法】计算：${dividend} ÷ ${d} = ？`,
            String(q),
            wrongs.map(String),
            `因为 ${d} × ${q} = ${dividend}，所以商是 ${q}。`,
            timeLimit
          );
        }
        const isAdd = Math.random() < 0.5;
        if (isAdd) {
          const a = randInt(18, 68);
          const b = randInt(14, 31);
          const ans = a + b;
          return shuffleOptions(
            `【两位数加法】计算：${a} + ${b} = ？`,
            String(ans),
            numDistractors(ans, [-10, -2, 2, 10, 1], false).map(String),
            `${a} + ${b} = ${ans}。`,
            timeLimit
          );
        }
        const a = randInt(42, 95);
        const b = randInt(14, a - 12);
        const ans = a - b;
        return shuffleOptions(
          `【两位数减法】计算：${a} - ${b} = ？`,
          String(ans),
          numDistractors(ans, [-10, -2, 2, 10, 1], false).map(String),
          `${a} - ${b} = ${ans}。`,
          timeLimit
        );
      }

      case 'mixed_ops': {
        const kind = randInt(1, 3);
        if (kind === 1) {
          const a = randInt(6, 18);
          const b = randInt(4, 14);
          const c = randInt(2, 6);
          const ans = (a + b) * c;
          const wrongs = [a + b * c, ans + c, Math.max(1, ans - c), ans + 10];
          return shuffleOptions(
            `【四则混合】计算：(${a} + ${b}) × ${c} = ？`,
            String(ans),
            wrongs.map(String),
            `先算括号内 ${a}+${b}=${a + b}，再乘 ${c} 得 ${ans}。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const a = randInt(4, 9);
          const b = randInt(4, 9);
          const c = randInt(6, 25);
          const ans = a * b + c;
          return shuffleOptions(
            `【先乘后加】计算：${a} × ${b} + ${c} = ？`,
            String(ans),
            [a * (b + c), ans + a, Math.max(1, ans - b), ans + 10].map(String),
            `先算乘法 ${a}×${b}=${a * b}，再加 ${c} 得 ${ans}。`,
            timeLimit
          );
        }
        const a = randInt(12, 29);
        const b = randInt(3, 8);
        const ans = a * b;
        return shuffleOptions(
          `【两位数乘法】计算：${a} × ${b} = ？`,
          String(ans),
          numDistractors(ans, [-b, b, -10, 10], false).map(String),
          `${a} × ${b} = ${ans}。`,
          timeLimit
        );
      }

      case 'decimal_percent': {
        if (Math.random() < 0.5) {
          const pct = pick([10, 15, 20, 25, 30, 40, 50, 75]);
          const base = pick([40, 60, 80, 120, 160, 200]);
          const ans = (base * pct) / 100;
          return shuffleOptions(
            `【百分数速算】${base} 的 ${pct}% 是多少？`,
            String(ans),
            numDistractors(ans, [-10, -5, 5, 10, 15], false).map(String),
            `${base} × ${pct}% = ${ans}。`,
            timeLimit
          );
        }
        const a10 = randInt(12, 48);
        const b10 = randInt(11, 39);
        const isAdd = Math.random() < 0.55;
        if (isAdd) {
          const ans = ((a10 + b10) / 10).toFixed(1);
          const w = [((a10 + b10 + 10) / 10).toFixed(1), ((a10 + b10 - 10) / 10).toFixed(1), ((a10 + b10 + 2) / 10).toFixed(1)];
          return shuffleOptions(
            `【小数加法】计算：${(a10 / 10).toFixed(1)} + ${(b10 / 10).toFixed(1)} = ？`,
            ans,
            w,
            `对齐小数点相加得 ${ans}。`,
            timeLimit
          );
        }
        const factor = pick([0.5, 1.5, 2.5, 0.25]);
        const mul = pick([4, 8, 12, 16]);
        const ans = factor * mul;
        return shuffleOptions(
          `【小数乘法】计算：${factor} × ${mul} = ？`,
          String(ans),
          numDistractors(ans, [-2, -1, 1, 2, 4], false).map(String),
          `${factor} × ${mul} = ${ans}。`,
          timeLimit
        );
      }

      case 'linear_eq': {
        if (Math.random() < 0.5) {
          const a = randInt(2, 7);
          const x = randInt(2, 12);
          const b = randInt(3, 19);
          const c = a * x + b;
          const wrongs = numDistractors(x, [-2, -1, 1, 2, 3], false).map((v) => `x = ${v}`);
          return shuffleOptions(
            `【一元方程】解方程：${a}x + ${b} = ${c}`,
            `x = ${x}`,
            wrongs,
            `${a}x = ${c} - ${b} = ${c - b}，故 x = ${x}。`,
            timeLimit
          );
        }
        const c = randInt(2, 5);
        const diffA = randInt(2, 4);
        const a = c + diffA;
        const x = randInt(3, 11);
        const b = randInt(4, 15);
        const d = diffA * x - b;
        const rhs = d >= 0 ? `${c}x + ${d}` : `${c}x - ${Math.abs(d)}`;
        const wrongs = numDistractors(x, [-2, -1, 1, 2, 3], false).map((v) => `x = ${v}`);
        return shuffleOptions(
          `【移项方程】解方程：${a}x - ${b} = ${rhs}`,
          `x = ${x}`,
          wrongs,
          `移项合并得 ${diffA}x = ${d + b}，故 x = ${x}。`,
          timeLimit
        );
      }

      case 'rational_power': {
        const kind = randInt(1, 3);
        if (kind === 1) {
          const a = randInt(2, 7);
          const b = randInt(2, 9);
          const c = randInt(5, 22);
          const ans = (-a) * b + c;
          const wrongs = [a * b + c, (-a) * b - c, ans + 2, ans - 4];
          return shuffleOptions(
            `【有理数运算】计算：(-${a}) × ${b} + ${c} = ？`,
            String(ans),
            wrongs.map(String),
            `(-${a})×${b} = ${-a * b}，再加 ${c} 得 ${ans}。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const a = randInt(2, 7);
          const b = randInt(3, 15);
          const ans = a * a - b;
          const wrongs = [-a * a - b, a * 2 - b, ans + 4, ans - 2];
          return shuffleOptions(
            `【乘方混合】计算：(-${a})² - ${b} = ？`,
            String(ans),
            wrongs.map(String),
            `(-${a})² = ${a * a}，${a * a} - ${b} = ${ans}。`,
            timeLimit
          );
        }
        const a = randInt(2, 5);
        const b = randInt(2, 9);
        const ans = a * a * a - (-b);
        return shuffleOptions(
          `【立方与负数】计算：${a}³ - (-${b}) = ？`,
          String(ans),
          [a * a * a - b, a * 3 + b, ans + 2, ans - 4].map(String),
          `${a}³ = ${a * a * a}，减去 (-${b}) 相当于加上 ${b}，得 ${ans}。`,
          timeLimit
        );
      }

      case 'pattern_g12': {
        // 新题型：低段数列找规律填数（等差递增 / 等差递减 / 差值递增 / 倍数）
        const kind = randInt(1, 4);
        if (kind === 1) {
          const a1 = randInt(1, 12);
          const d = randInt(2, 6);
          const seq = [a1, a1 + d, a1 + 2 * d, a1 + 3 * d];
          const ans = a1 + 4 * d;
          return shuffleOptions(
            `【数列找规律】按规律填数：${seq.join('，')}，（ ? ）`,
            String(ans),
            numDistractors(ans, [-d, -2, -1, 1, 2, d], false).map(String),
            `后一个数比前一个数多 ${d}，${seq[3]} + ${d} = ${ans}。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const d = randInt(2, 5);
          const a1 = randInt(20, 45);
          const seq = [a1, a1 - d, a1 - 2 * d, a1 - 3 * d];
          const ans = a1 - 4 * d;
          return shuffleOptions(
            `【数列找规律】按规律填数：${seq.join('，')}，（ ? ）`,
            String(ans),
            numDistractors(ans, [-d, -2, 1, 2, d], false).map(String),
            `依次递减 ${d}，${seq[3]} - ${d} = ${ans}。`,
            timeLimit
          );
        }
        if (kind === 3) {
          const a1 = randInt(1, 5);
          const seq = [a1, a1 + 1, a1 + 3, a1 + 6, a1 + 10];
          const ans = a1 + 15;
          return shuffleOptions(
            `【进阶找规律】按规律填数：${seq.join('，')}，（ ? ）`,
            String(ans),
            numDistractors(ans, [-2, -1, 1, 2, 4], false).map(String),
            `相邻差依次为 +1、+2、+3、+4、+5，故 ${seq[4]} + 5 = ${ans}。`,
            timeLimit
          );
        }
        const a1 = randInt(1, 3);
        const seq = [a1, a1 * 2, a1 * 4, a1 * 8];
        const ans = a1 * 16;
        return shuffleOptions(
          `【倍增找规律】按规律填数：${seq.join('，')}，（ ? ）`,
          String(ans),
          numDistractors(ans, [-4, -2, 2, 4, 8], false).map(String),
          `每个数都是前一个数的 2 倍，${seq[3]} × 2 = ${ans}。`,
          timeLimit
        );
      }

      case 'geometry_g34': {
        // 新题型：中段图形周长与面积巧算
        const kind = randInt(1, 4);
        if (kind === 1) {
          const l = randInt(6, 16);
          const w = randInt(3, l - 1);
          const ans = (l + w) * 2;
          return shuffleOptions(
            `【长方形周长】一个长 ${l}cm、宽 ${w}cm 的长方形，周长是多少 cm？`,
            `${ans} cm`,
            [l * w, l + w, ans + 4, Math.max(4, ans - 4)].filter((v) => v !== ans).slice(0, 3).map((v) => `${v} cm`),
            `长方形周长 = (长 + 宽) × 2 = (${l} + ${w}) × 2 = ${ans} cm。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const s = randInt(4, 12);
          const ans = s * s;
          return shuffleOptions(
            `【正方形面积】边长为 ${s}m 的正方形花坛，占地面积是多少 m²？`,
            `${ans} m²`,
            [s * 4, s * 2, ans + s, Math.max(4, ans - s)].filter((v) => v !== ans).slice(0, 3).map((v) => `${v} m²`),
            `正方形面积 = 边长 × 边长 = ${s} × ${s} = ${ans} m²。`,
            timeLimit
          );
        }
        if (kind === 3) {
          const l = randInt(5, 13);
          const w = randInt(3, 9);
          const ans = l * w;
          return shuffleOptions(
            `【长方形面积】一块长 ${l}m、宽 ${w}m 的黑板，面积是多少 m²？`,
            `${ans} m²`,
            [(l + w) * 2, ans + w, Math.max(4, ans - l), ans + 6].filter((v) => v !== ans).slice(0, 3).map((v) => `${v} m²`),
            `长方形面积 = 长 × 宽 = ${l} × ${w} = ${ans} m²。`,
            timeLimit
          );
        }
        const s = randInt(4, 15);
        const perim = s * 4;
        return shuffleOptions(
          `【周长反推边长】一个正方形相框的周长是 ${perim}cm，它的边长是多少 cm？`,
          `${s} cm`,
          numDistractors(s, [-2, -1, 1, 2, 4], false).map((v) => `${v} cm`),
          `正方形边长 = 周长 ÷ 4 = ${perim} ÷ 4 = ${s} cm。`,
          timeLimit
        );
      }

      case 'logic_ratio_g56': {
        // 新题型：高段比例、折扣百分数与行程相遇逻辑题
        const kind = randInt(1, 4);
        if (kind === 1) {
          const v1 = randInt(4, 9);
          const v2 = randInt(5, 11);
          const t = randInt(2, 5);
          const ans = (v1 + v2) * t;
          return shuffleOptions(
            `【相遇行程】甲每小时走 ${v1}km，乙每小时走 ${v2}km，两人相向而行 ${t} 小时相遇，两地相距多少 km？`,
            `${ans} km`,
            [(v1 + v2), Math.abs(v2 - v1) * t + 6, ans + v1, Math.max(4, ans - v2)].filter((v) => v !== ans).slice(0, 3).map((v) => `${v} km`),
            `速度和 × 时间 = (${v1} + ${v2}) × ${t} = ${ans} km。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const price = pick([60, 80, 100, 120, 150, 200]);
          const disc = pick([7, 8, 9]);
          const ans = Math.round(price * disc / 10);
          return shuffleOptions(
            `【打折百分数】一件原价 ${price} 元的书包打 ${disc} 折出售，现价是多少元？`,
            `${ans} 元`,
            numDistractors(ans, [-10, -5, 5, 10, 15], false).map((v) => `${v} 元`),
            `打 ${disc} 折即按原价的 ${disc * 10}% 计算：${price} × ${disc * 10}% = ${ans} 元。`,
            timeLimit
          );
        }
        if (kind === 3) {
          const a = randInt(2, 5);
          const b = randInt(3, 7);
          const k = randInt(2, 6);
          const ans = b * k;
          return shuffleOptions(
            `【比例求解】如果 ${a} : ${b} = ${a * k} : x，那么 x 等于多少？`,
            String(ans),
            numDistractors(ans, [-b, -2, 2, b, 4], false).map(String),
            `前项扩大了 ${k} 倍，后项同样扩大 ${k} 倍：${b} × ${k} = ${ans}。`,
            timeLimit
          );
        }
        const gap = pick([4, 5, 6, 8]);
        const segs = randInt(5, 11);
        const totalLen = gap * segs;
        const ans = segs + 1;
        return shuffleOptions(
          `【植树问题】在长 ${totalLen}m 的小路一侧每隔 ${gap}m 栽一棵树（两端都栽），一共需要栽几棵树？`,
          `${ans} 棵`,
          [segs, segs - 1, segs + 2].map((v) => `${v} 棵`),
          `两端都栽：棵数 = 间隔数 + 1 = ${totalLen} ÷ ${gap} + 1 = ${ans} 棵。`,
          timeLimit
        );
      }

      case 'olympiad_mixed':
      default: {
        const kind = randInt(1, 4);
        if (kind === 1) {
          const r = randInt(4, 14);
          const c = randInt(5, 16);
          const heads = r + c;
          const legs = r * 4 + c * 2;
          return shuffleOptions(
            `【鸡兔同笼】笼中共有 ${heads} 个头、${legs} 条腿，兔子有几只？`,
            `${r} 只`,
            [`${c} 只`, `${r + 2} 只`, `${Math.max(1, r - 2)} 只`],
            `兔 = (${legs} - ${heads}×2) ÷ 2 = ${r} 只。`,
            timeLimit
          );
        }
        if (kind === 2) {
          const a1 = randInt(2, 8);
          const d = randInt(2, 5);
          const n = pick([8, 10, 12]);
          const an = a1 + (n - 1) * d;
          const sum = ((a1 + an) * n) / 2;
          return shuffleOptions(
            `【等差数列】${a1}, ${a1 + d}, …, ${an} 共 ${n} 项，总和是多少？`,
            String(sum),
            [sum + n, sum - d * 2, sum + a1 * 2].map(String),
            `等差求和 = (${a1}+${an})×${n}÷2 = ${sum}。`,
            timeLimit
          );
        }
        if (kind === 3) {
          const x = randInt(8, 18);
          const y = randInt(3, x - 2);
          return shuffleOptions(
            `【二元方程组】已知 x + y = ${x + y}，x - y = ${x - y}，求 x × y？`,
            String(x * y),
            [x * y + x, Math.max(1, x * y - y), (x + 1) * y].map(String),
            `解得 x=${x}, y=${y}，故 x×y = ${x * y}。`,
            timeLimit
          );
        }
        const [a, b, c] = pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15]]);
        return shuffleOptions(
          `【勾股定理】直角三角形两直角边分别为 ${a} 和 ${b}，斜边长为？`,
          String(c),
          numDistractors(c, [-2, -1, 1, 2], false).map(String),
          `√(${a}² + ${b}²) = √${a * a + b * b} = ${c}。`,
          timeLimit
        );
      }
    }
  }

  // ==================== 2. 语文绑定单卡 X 首古诗 / X 则成语出题 ====================
  function generatePoemQuestion(cardDef, usedSet, timeLimit) {
    const poems = (cardDef.poem_ids || []).map((id) => DATA.POEMS_BY_ID[id]).filter(Boolean);
    if (poems.length === 0) return generateMathByRule('add_sub_10', timeLimit);

    // 优先抽取本局尚未考过的诗篇
    const unused = poems.filter((p) => !usedSet || !usedSet.has(`poem_${cardDef.card_id}_${p.id}`));
    const poem = unused.length > 0 ? pick(unused) : pick(poems);
    if (usedSet) usedSet.add(`poem_${cardDef.card_id}_${poem.id}`);

    const mode = Math.random();
    // 所有其他诗句作干扰池（保证长度尽量接近）
    const allOtherLines = [];
    DATA.POEM_LIBRARY.forEach((p) => {
      if (p.id !== poem.id) p.lines.forEach((ln) => allOtherLines.push(ln));
    });

    // 优先 25% 概率触发 ai.md 30 首必背古诗词挖空池（含 3 个易混淆错误项）
    if (DATA.POETRY_BLANK_30 && DATA.POETRY_BLANK_30.length > 0 && Math.random() < 0.28) {
      const targetDiff = cardDef.grade === 'g12' ? 1 : (cardDef.grade === 'g34' ? 2 : 3);
      const matching = DATA.POETRY_BLANK_30.filter((x) => x.difficulty <= targetDiff);
      const picked = pick(matching.length ? matching : DATA.POETRY_BLANK_30);
      return shuffleOptions(
        `【《${picked.title}》诗句挖空】${picked.question_blank}（${picked.author}）`,
        picked.correct_answer,
        picked.wrong_answers,
        `完整诗句：${picked.full_text}`,
        timeLimit
      );
    }

    if (mode < 0.36 && Array.isArray(poem.fragments) && poem.fragments.length > 0) {
      // 诗词碎片拼接组合题型（支持点击碎片依次拼接，同时附带 4 选项兼容 AI 与极速作答）
      const targetFrags = pick(poem.fragments);
      const ansLine = targetFrags.join('');
      let shuffled = DATA.shuffle(targetFrags);
      if (shuffled.join('') === ansLine && targetFrags.length >= 2) {
        shuffled = targetFrags.slice().reverse();
      }
      const sameLen = DATA.shuffle(allOtherLines.filter((l) => l !== ansLine && Math.abs(l.length - ansLine.length) <= 1));
      const wrongs = sameLen.length >= 3 ? sameLen.slice(0, 3) : DATA.shuffle(allOtherLines).slice(0, 3);
      const q = shuffleOptions(
        `【《${poem.title}》碎片拼接】将碎片「${shuffled.join(' / ')}」拼成完整诗句：`,
        ansLine,
        wrongs,
        `出自 ${poem.author}《${poem.title}》：“${ansLine}”。`,
        timeLimit
      );
      q.isAssemble = true;
      q.fragments = shuffled;
      q.targetLine = ansLine;
      return q;
    }

    if (mode < 0.68 && poem.lines.length >= 2) {
      // 考下一句
      const pairIdx = randInt(0, poem.lines.length - 2);
      const qLine = poem.lines[pairIdx];
      const ansLine = poem.lines[pairIdx + 1];
      const sameLen = DATA.shuffle(allOtherLines.filter((l) => l !== ansLine && Math.abs(l.length - ansLine.length) <= 1));
      const wrongs = sameLen.length >= 3 ? sameLen.slice(0, 3) : DATA.shuffle(allOtherLines).slice(0, 3);
      return shuffleOptions(
        `【《${poem.title}》接龙】“${qLine}”的下一句是？`,
        ansLine,
        wrongs,
        `出自 ${poem.author}《${poem.title}》：“${qLine}，${ansLine}。”`,
        timeLimit
      );
    }
    if (mode < 0.84 && poem.lines.length >= 2) {
      // 考上一句
      const pairIdx = randInt(1, poem.lines.length - 1);
      const qLine = poem.lines[pairIdx];
      const ansLine = poem.lines[pairIdx - 1];
      const sameLen = DATA.shuffle(allOtherLines.filter((l) => l !== ansLine && Math.abs(l.length - ansLine.length) <= 1));
      const wrongs = sameLen.length >= 3 ? sameLen.slice(0, 3) : DATA.shuffle(allOtherLines).slice(0, 3);
      return shuffleOptions(
        `【《${poem.title}》上句】“${qLine}”的上一句是？`,
        ansLine,
        wrongs,
        `出自 ${poem.author}《${poem.title}》：“${ansLine}，${qLine}。”`,
        timeLimit
      );
    }
    // 考作者
    const allAuthors = Array.from(new Set(DATA.POEM_LIBRARY.map((p) => p.author))).filter((a) => a !== poem.author);
    const sample = poem.lines.slice(0, 2).join('，');
    return shuffleOptions(
      `【诗篇作者】“${sample}”出自《${poem.title}》，作者是哪位诗人？`,
      poem.author,
      DATA.shuffle(allAuthors).slice(0, 3),
      `《${poem.title}》的作者是 ${poem.author}。`,
      timeLimit
    );
  }

  function generateIdiomQuestion(cardDef, usedSet, timeLimit) {
    const idioms = (cardDef.idiom_ids || []).map((id) => DATA.IDIOMS_BY_ID[id]).filter(Boolean);
    if (idioms.length === 0) return generateMathByRule('add_sub_10', timeLimit);

    const unused = idioms.filter((it) => !usedSet || !usedSet.has(`idiom_${cardDef.card_id}_${it.id}`));
    const item = unused.length > 0 ? pick(unused) : pick(idioms);
    if (usedSet) usedSet.add(`idiom_${cardDef.card_id}_${item.id}`);

    const others = DATA.shuffle(DATA.IDIOM_LIBRARY.filter((x) => x.id !== item.id));
    const r = Math.random();
    if (item.story && r < 0.45) {
      return shuffleOptions(
        `【成语故事片段】“${item.story}”——这则故事对应的成语是？`,
        item.idiom,
        others.slice(0, 3).map((x) => x.idiom),
        `正确答案：“${item.idiom}”（${item.hero}），寓意：${item.meaning}。`,
        timeLimit
      );
    }
    if (r < 0.72) {
      return shuffleOptions(
        `【成语释义】成语“${item.idiom}”的意思是？`,
        item.meaning,
        others.slice(0, 3).map((x) => x.meaning),
        `“${item.idiom}”（典故人物：${item.hero}）：${item.meaning}。`,
        timeLimit
      );
    }
    if (r < 0.9) {
      return shuffleOptions(
        `【看义猜成语】形容“${item.meaning}”的是哪一个成语？`,
        item.idiom,
        others.slice(0, 3).map((x) => x.idiom),
        `正确答案是“${item.idiom}”（典故相关：${item.hero}）。`,
        timeLimit
      );
    }
    const heroPool = Array.from(new Set(others.map((x) => x.hero))).filter((h) => h !== item.hero);
    return shuffleOptions(
      `【成语典故】成语故事“${item.idiom}”中的主人公/核心角色是？`,
      item.hero,
      DATA.shuffle(heroPool).slice(0, 3),
      `“${item.idiom}”讲述的是 ${item.hero} 的故事，寓意：${item.meaning}。`,
      timeLimit
    );
  }

  // ==================== 3. 英语绑定单卡 X 个单词/动词时态出题 ====================
  function makeVerbDistractors(entry, targetForm) {
    const cands = new Set();
    if (entry.w) cands.add(entry.w);
    if (entry.third) cands.add(entry.third);
    if (entry.past) cands.add(entry.past);
    if (entry.ing) cands.add(entry.ing);
    if (entry.pp) cands.add(entry.pp);
    // 经典易错规则变化干扰项（如 goed, eated, swiming 等）
    cands.add(`${entry.w}ed`);
    cands.add(`${entry.w}ing`);
    cands.add(`${entry.w}s`);
    if (entry.w.endsWith('e')) cands.add(`${entry.w}d`);
    cands.delete(targetForm);
    return DATA.shuffle(Array.from(cands)).slice(0, 3);
  }

  function generateContextualEnglish200Question(cardDef, usedSet, timeLimit) {
    const bank = DATA.ENGLISH_200 || [];
    if (bank.length === 0) return null;
    const diffRange = {
      g12: [1, 2],
      g34: [2, 3],
      g56: [3, 4],
      g79: [4, 5]
    }[cardDef.grade] || [1, 5];

    const pool = bank.filter((x) => x.difficulty >= diffRange[0] && x.difficulty <= diffRange[1]);
    const list = pool.length >= 6 ? pool : bank;
    const unused = list.filter((w) => !usedSet || !usedSet.has(`en200_${w.id}`));
    const entry = unused.length > 0 ? pick(unused) : pick(list);
    if (usedSet) usedSet.add(`en200_${entry.id}`);

    const others = DATA.shuffle(bank.filter((x) => x.word !== entry.word));
    const roll = Math.random();
    if (roll < 0.42) {
      return shuffleOptions(
        `【${entry.tag}·情景词义】"${entry.context}" — 句中 “${entry.word}” 的意思是？`,
        entry.meaning,
        others.slice(0, 3).map((x) => x.meaning),
        `${entry.word} = ${entry.meaning}（过去式 ${entry.past} / 进行时 ${entry.ing}）。译文：${entry.contextCn}`,
        timeLimit
      );
    }
    if (roll < 0.72) {
      const wrongs = makeVerbDistractors({ w: entry.word, past: entry.past, ing: entry.ing, pp: entry.past }, entry.past);
      return shuffleOptions(
        `【${entry.tag}·过去式】情景：${entry.contextCn} — 动词 “${entry.word}” 的过去式是？`,
        entry.past,
        wrongs,
        `${entry.word}（${entry.meaning}）过去式为 ${entry.past}，进行时为 ${entry.ing}。`,
        timeLimit
      );
    }
    const wrongs = makeVerbDistractors({ w: entry.word, past: entry.past, ing: entry.ing, pp: entry.past }, entry.ing);
    return shuffleOptions(
      `【${entry.tag}·进行时】情景：${entry.contextCn} — 动词 “${entry.word}” 的现在分词(-ing)是？`,
      entry.ing,
      wrongs,
      `${entry.word}（${entry.meaning}）现在分词为 ${entry.ing}，过去式为 ${entry.past}。`,
      timeLimit
    );
  }

  // 拼写破甲：把单词中的 2 个关键字母挖空并构造逼真的拼写干扰项
  function makeSpellingQuestion(entry, unitBadge, timeLimit) {
    const raw = String(entry.w || '').trim();
    const letters = raw.split('');
    if (letters.length < 4 || raw.includes(' ')) return null;
    const vowels = ['a', 'e', 'i', 'o', 'u'];
    const idxs = [];
    for (let i = 1; i < letters.length - 1; i += 1) {
      if (/[a-z]/i.test(letters[i])) idxs.push(i);
    }
    if (idxs.length < 2) return null;
    const p1 = idxs[Math.floor(idxs.length * 0.35)];
    const p2 = idxs[Math.min(idxs.length - 1, Math.max(p1 + 1, Math.floor(idxs.length * 0.72)))];
    const masked = letters.map((ch, idx) => (idx === p1 || idx === p2 ? '_' : ch)).join(' ');
    const ansPair = `${letters[p1]} , ${letters[p2]}`;

    const wrongPairs = [];
    const altChar = (ch) => {
      const low = ch.toLowerCase();
      if (vowels.includes(low)) {
        const other = vowels.filter((v) => v !== low);
        return pick(other);
      }
      const confusables = { b: 'd', d: 'b', p: 'q', m: 'n', n: 'm', c: 'k', k: 'c', s: 'z', t: 'd', r: 'l', l: 'r', f: 'v', g: 'j' };
      return confusables[low] || pick(['e', 'a', 'n', 'r', 't', 'o', 's']);
    };
    const candList = [
      `${altChar(letters[p1])} , ${letters[p2]}`,
      `${letters[p1]} , ${altChar(letters[p2])}`,
      `${altChar(letters[p1])} , ${altChar(letters[p2])}`,
      `${letters[p2]} , ${letters[p1]}`
    ];
    candList.forEach((c) => {
      if (c !== ansPair && !wrongPairs.includes(c)) wrongPairs.push(c);
    });
    while (wrongPairs.length < 3) {
      const c = `${pick(vowels)} , ${pick(['n', 'r', 't', 'l', 'e', 'i'])}`;
      if (c !== ansPair && !wrongPairs.includes(c)) wrongPairs.push(c);
    }

    return shuffleOptions(
      `【${unitBadge}·拼写破甲】补全“${entry.cn}” ${entry.phonetic || ''} 的缺失字母：${masked}`,
      ansPair,
      wrongPairs.slice(0, 3),
      `完整拼写：${entry.w} ${entry.phonetic || ''} (${entry.pos || ''}) = ${entry.cn}。`,
      timeLimit
    );
  }

  function generateFoshanUnitQuestion(cardDef, usedSet, timeLimit) {
    const words = DATA.WORD_GROUPS[cardDef.word_group] || [];
    if (words.length === 0) return null;

    const unused = words.filter((w) => !usedSet || !usedSet.has(`en_${cardDef.card_id}_${w.w}`));
    const entry = unused.length > 0 ? pick(unused) : pick(words);
    if (usedSet) usedSet.add(`en_${cardDef.card_id}_${entry.w}`);

    const sameUnitOthers = DATA.shuffle(words.filter((w) => w.w !== entry.w));
    const unitBadge = cardDef.unit_label ? `${cardDef.unit_label}` : '英语单元';
    const phoneticTag = entry.phonetic ? ` ${entry.phonetic}` : '';
    const baseExplain = `${entry.w}${phoneticTag} (${entry.pos || ''}) = ${entry.cn}${entry.sentence ? ` · 例句：${entry.sentence.replace('____', entry.w)}` : ''}`;
    const style = cardDef.en_play_style || 'shard_strike';
    const roll = Math.random();

    // 1. 拼写破甲流：优先字母拼写补全
    if (style === 'spell_pierce' && roll < 0.56) {
      const spQ = makeSpellingQuestion(entry, unitBadge, timeLimit);
      if (spQ) return spQ;
    }

    // 2. 时态风暴流：动词全时态变形（过去式 / -ing / 过去分词 / 三单 / 时态语境）
    const canAskTense = !!(entry.past && entry.ing && entry.pp);
    if (style === 'tense_storm' && canAskTense && roll < 0.68) {
      const tenseKind = randInt(1, 5);
      if (tenseKind === 1) {
        return shuffleOptions(
          `【${unitBadge}·动词过去式】动词 “${entry.w}”${phoneticTag}（${entry.cn}）的过去式是？`,
          entry.past,
          makeVerbDistractors(entry, entry.past),
          `${entry.w} 三态：${entry.w} → ${entry.past} → ${entry.pp}（-ing: ${entry.ing}）。`,
          timeLimit
        );
      }
      if (tenseKind === 2) {
        return shuffleOptions(
          `【${unitBadge}·现在分词】动词 “${entry.w}”${phoneticTag}（${entry.cn}）的 -ing 形式是？`,
          entry.ing,
          makeVerbDistractors(entry, entry.ing),
          `${entry.w} 的现在分词为 ${entry.ing}。`,
          timeLimit
        );
      }
      if (tenseKind === 3) {
        return shuffleOptions(
          `【${unitBadge}·过去分词】动词 “${entry.w}”${phoneticTag}（${entry.cn}）的过去分词是？`,
          entry.pp,
          makeVerbDistractors(entry, entry.pp),
          `${entry.w} 的过去分词为 ${entry.pp}。`,
          timeLimit
        );
      }
      if (tenseKind === 4 && entry.third) {
        return shuffleOptions(
          `【${unitBadge}·第三人称单数】He always ___ (${entry.w}) very carefully.`,
          entry.third,
          makeVerbDistractors(entry, entry.third),
          `主语 He 为第三人称单数，${entry.w} 变为 ${entry.third}。`,
          timeLimit
        );
      }
      return shuffleOptions(
        `【${unitBadge}·过去时填空】Yesterday, she ___ (${entry.w}) it happily.`,
        entry.past,
        makeVerbDistractors(entry, entry.past),
        `Yesterday 提示一般过去时，${entry.w} 用过去式 ${entry.past}。`,
        timeLimit
      );
    }

    // 3. 语境共鸣流 & 其他流派的情景例句选词填空
    const contextChance = style === 'context_echo' ? 0.68 : 0.34;
    if (entry.sentence && roll < contextChance) {
      return shuffleOptions(
        `【${unitBadge}·课堂语境填空】${entry.sentence}（提示：${entry.cn}）`,
        entry.w,
        sameUnitOthers.slice(0, 3).map((x) => x.w),
        baseExplain,
        timeLimit
      );
    }

    // 4. 英译中 / 中译英（严格从本单元 10 词抽取干扰项，强化单元辨析！）
    if (Math.random() < 0.54) {
      return shuffleOptions(
        `【${unitBadge}·英译中】“${entry.w}”${phoneticTag} 的中文意思是？`,
        entry.cn,
        sameUnitOthers.slice(0, 3).map((x) => x.cn),
        baseExplain,
        timeLimit
      );
    }
    return shuffleOptions(
      `【${unitBadge}·中译英】中文 “${entry.cn}”（${entry.pos || ''}）对应的英文是？`,
      entry.w,
      sameUnitOthers.slice(0, 3).map((x) => x.w),
      baseExplain,
      timeLimit
    );
  }

  function generateEnglishQuestion(cardDef, usedSet, timeLimit) {
    // 佛山课标 40 单元英语卡：严格绑定该单元的 10 个专属单词出题，确保抽不同单元考不同词！
    if (cardDef.unit_key && DATA.WORD_GROUPS[cardDef.word_group]) {
      const unitQ = generateFoshanUnitQuestion(cardDef, usedSet, timeLimit);
      if (unitQ) return unitQ;
    }

    // 初中/高段 30% 概率联动 ai.md 50 初一英语词汇熔炉池（3错1对精准时态干扰项）
    if ((cardDef.grade === 'g79' || cardDef.grade === 'g56') && DATA.VOCAB_G7_50 && DATA.VOCAB_G7_50.length > 0 && Math.random() < 0.32) {
      const entry = pick(DATA.VOCAB_G7_50);
      const wrongs = entry.tense_options.filter((x) => x !== entry.correct_tense);
      return shuffleOptions(
        `【${entry.category}·初一词汇熔炉】“${entry.word}”（${entry.translation}）的${entry.tense_prompt}是？`,
        entry.correct_tense,
        wrongs,
        `${entry.word}（${entry.translation}）的${entry.tense_prompt}为 ${entry.correct_tense}。`,
        timeLimit
      );
    }

    // 50% 概率联动 200 个三情景英语大词库（日常对话 / 奇幻故事 / 科学探索）
    if (DATA.ENGLISH_200 && DATA.ENGLISH_200.length >= 20 && Math.random() < 0.5) {
      const ctxQ = generateContextualEnglish200Question(cardDef, usedSet, timeLimit);
      if (ctxQ) return ctxQ;
    }

    const words = DATA.WORD_GROUPS[cardDef.word_group] || [];
    if (words.length === 0) return generateMathByRule('add_sub_10', timeLimit);

    const unused = words.filter((w) => !usedSet || !usedSet.has(`en_${cardDef.card_id}_${w.w}`));
    const entry = unused.length > 0 ? pick(unused) : pick(words);
    if (usedSet) usedSet.add(`en_${cardDef.card_id}_${entry.w}`);

    // 构建其他单词作释义/单词干扰池
    const allWords = [];
    Object.values(DATA.WORD_GROUPS).forEach((grp) => grp.forEach((item) => {
      if (item.w !== entry.w) allWords.push(item);
    }));
    const sameCardOthers = words.filter((w) => w.w !== entry.w);
    const distractorPool = DATA.shuffle(sameCardOthers.length >= 3 ? sameCardOthers : allWords);

    const canAskTense = !!(cardDef.ask_tenses && entry.past && entry.ing && entry.pp);
    const roll = Math.random();

    if (canAskTense && roll < 0.56) {
      const tenseKind = randInt(1, 5);
      if (tenseKind === 1) {
        return shuffleOptions(
          `【动词过去式】动词 “${entry.w}”（${entry.cn}）的过去式是？`,
          entry.past,
          makeVerbDistractors(entry, entry.past),
          `${entry.w} → 过去式 ${entry.past}，过去分词 ${entry.pp}，现在分词 ${entry.ing}。`,
          timeLimit
        );
      }
      if (tenseKind === 2) {
        return shuffleOptions(
          `【现在分词 -ing】动词 “${entry.w}”（${entry.cn}）的现在分词形式是？`,
          entry.ing,
          makeVerbDistractors(entry, entry.ing),
          `${entry.w} 的现在分词为 ${entry.ing}。`,
          timeLimit
        );
      }
      if (tenseKind === 3) {
        return shuffleOptions(
          `【过去分词】动词 “${entry.w}”（${entry.cn}）的过去分词是？`,
          entry.pp,
          makeVerbDistractors(entry, entry.pp),
          `${entry.w} 的三态：${entry.w} - ${entry.past} - ${entry.pp}。`,
          timeLimit
        );
      }
      if (tenseKind === 4) {
        return shuffleOptions(
          `【一般过去时填空】Yesterday, Tom ___ (${entry.w}) very carefully.`,
          entry.past,
          makeVerbDistractors(entry, entry.past),
          `Yesterday 提示一般过去时，动词 ${entry.w} 用过去式 ${entry.past}。`,
          timeLimit
        );
      }
      return shuffleOptions(
        `【现在完成时填空】She has already ___ (${entry.w}) it!`,
        entry.pp,
        makeVerbDistractors(entry, entry.pp),
        `has already + 过去分词构成现在完成时，${entry.w} 的过去分词为 ${entry.pp}。`,
        timeLimit
      );
    }

    // 英译中 或 中译英
    if (Math.random() < 0.55) {
      return shuffleOptions(
        `【英语词义】“${entry.w}” 的中文意思是？`,
        entry.cn,
        distractorPool.slice(0, 3).map((x) => x.cn),
        `${entry.w} (${entry.pos || ''}) = ${entry.cn}${entry.past ? `（过去式：${entry.past}）` : ''}。`,
        timeLimit
      );
    }
    return shuffleOptions(
      `【中译英】中文 “${entry.cn}” 对应的英文是？`,
      entry.w,
      distractorPool.slice(0, 3).map((x) => x.w),
      `“${entry.cn}” 对应英文 ${entry.w}。`,
      timeLimit
    );
  }

  // ==================== 4. 过牌卡专属新题型（错别字/修辞/文史病句/情景交际/语法/近反义词） ====================
  function generateDrawBankQuestion(cardDef, usedSet, timeLimit) {
    const banks = KD.DRAW_BANKS || {};
    const list = banks[cardDef.draw_bank_key] || [];
    if (list.length === 0) return generateMathByRule('pattern_g12', timeLimit);
    const fresh = list.filter((it, idx) => !usedSet || !usedSet.has(`db_${cardDef.draw_bank_key}_${idx}`));
    const chosen = fresh.length > 0 ? pick(fresh) : pick(list);
    const chosenIdx = list.indexOf(chosen);
    if (usedSet && chosenIdx !== -1) usedSet.add(`db_${cardDef.draw_bank_key}_${chosenIdx}`);
    return shuffleOptions(chosen.q, chosen.ans, chosen.w || [], chosen.exp || '', timeLimit);
  }

  // ===== 主入口：根据卡牌对象动态生成题目 =====
  async function fetchQuestion(card, usedSet) {
    const cardDef = DATA.CARDS[card.card_id] || card;
    const timeLimit = cardDef.time_limit_sec || DATA.QUESTION_TIME_LIMIT_SEC;

    if (!cardDef.is_combo && typeof externalFetcher === 'function') {
      try {
        const res = await externalFetcher(cardDef);
        if (
          res &&
          typeof res.content === 'string' &&
          Array.isArray(res.options) &&
          res.options.length === 4 &&
          Number.isInteger(res.correct_index) &&
          res.correct_index >= 0 &&
          res.correct_index < 4
        ) {
          return {
            type: res.type || 'multiple_choice',
            content: res.content,
            options: res.options.map(String),
            correct_index: res.correct_index,
            time_limit_sec: Number(res.time_limit_sec) || timeLimit,
            explain: String(res.explain || '')
          };
        }
      } catch (_e) {}
    }

    if (cardDef.pool_type === 'math_rule') {
      return generateMathByRule(cardDef.math_rule, timeLimit);
    }
    if (cardDef.pool_type === 'draw_bank') {
      return generateDrawBankQuestion(cardDef, usedSet, timeLimit);
    }
    if (cardDef.pool_type === 'poems') {
      return generatePoemQuestion(cardDef, usedSet, timeLimit);
    }
    if (cardDef.pool_type === 'idioms') {
      return generateIdiomQuestion(cardDef, usedSet, timeLimit);
    }
    if (cardDef.pool_type === 'words') {
      return generateEnglishQuestion(cardDef, usedSet, timeLimit);
    }
    return generateMathByRule('add_sub_10', timeLimit);
  }

  // 供卡组详情弹窗预览数学随机示例题
  function getMathRuleExamples(rule, count) {
    const list = [];
    const n = count || 3;
    for (let i = 0; i < n; i += 1) {
      const q = generateMathByRule(rule, 15);
      list.push({
        content: q.content,
        answer: q.numericAnswer != null ? String(q.numericAnswer) : (q.options && q.options[q.correct_index] != null ? q.options[q.correct_index] : ''),
        explain: q.explain
      });
    }
    return list;
  }

  KD.Questions = {
    fetchQuestion,
    generateMathByRule,
    getMathRuleExamples,
    setExternalFetcher(fn) {
      externalFetcher = typeof fn === 'function' ? fn : null;
    },
    getBankStats() {
      const totalWords = Object.values(DATA.WORD_GROUPS).reduce((s, g) => s + g.length, 0) + (DATA.ENGLISH_200 ? DATA.ENGLISH_200.length : 0);
      return {
        math: '13 大数学规则（含 5 大纯计算限时连击题型）· 无限随机生成',
        chinese: `${DATA.POEM_LIBRARY.length} 首古诗词（含碎片拼接） + ${DATA.IDIOM_LIBRARY.length} 则成语故事片段`,
        english: `${totalWords} 词汇（含 200 情景词库：日常对话/奇幻故事/科学探索）`
      };
    }
  };
})();

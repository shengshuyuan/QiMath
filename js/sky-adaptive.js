/**
 * [INPUT]: 读取 MT.skyJunior、MT.skyTables、四则题库、MT.progress、MT.storage 和 MT.skyDaily。
 * [OUTPUT]: MT.skyAdaptive 提供分科定级、分阶出题、提示、干扰项与错题同步。
 * [POS]: 连接主站题本和冒险回合，独立于场景渲染。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var TIER_NAMES = [
    '', '云海新星', '凑十能手', '微风旅者', '进位骑士', '破十游侠',
    '逆向神探', '双翼飞手', '风暴算师', '云端大师', '传奇领主'
  ];

  var TASK_SCOPES = {
    addsub: { id: 'addsub', label: '加减冒险', short: '加减', ops: ['add', 'sub'], domain: 'addsub' },
    add: { id: 'add', label: '加法特训', short: '加法', ops: ['add'], domain: 'addsub' },
    sub: { id: 'sub', label: '减法特训', short: '减法', ops: ['sub'], domain: 'addsub' },
    mul: { id: 'mul', label: '乘法特训', short: '乘法', ops: ['mul'], domain: 'mul' },
    div: { id: 'div', label: '除法特训', short: '除法', ops: ['div'], domain: 'div' },
    all: { id: 'all', label: '全能四则', short: '四则', ops: ['add', 'sub', 'mul', 'div'], domain: 'all' }
  };

  var VALID_PETS = ['bunny', 'fox', 'pup', 'dragon'];
  var VALID_HATS = ['redcap', 'astro', 'wizard', 'crown'];
  var VALID_TRAILS = ['star', 'rainbow', 'flame', 'bolt'];
  var RATING_MIN = 100;
  var RATING_MAX = 1000;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function shuffle(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  function tierFromRating(rating) {
    return clamp(Math.floor((rating - 100) / 90) + 1, 1, 10);
  }

  // 带 ±15 分滞回的段位判定，避免孩子在临界点反复横跳升降级
  function tierWithHysteresis(rating, currentTier) {
    var cur = clamp(currentTier || tierFromRating(rating), 1, 10);
    var upEdge = 100 + cur * 90 + 15;
    var downEdge = 100 + (cur - 1) * 90 - 15;
    if (cur < 10 && rating >= upEdge) return tierFromRating(rating);
    if (cur > 1 && rating <= downEdge) return tierFromRating(rating);
    return cur;
  }

  function domainOf(scope) {
    return (TASK_SCOPES[scope] && TASK_SCOPES[scope].domain) || 'addsub';
  }

  function createProfile() {
    return {
      junior: MT.skyJunior.fresh(),
      tableProgress: { mul: 0, div: 0 },
      rating: 370,
      tier: 4,
      placementLeft: 5,
      ratings: { addsub: 370, mul: 280, div: 250, all: 340 },
      tiers: { addsub: 4, mul: 1, div: 1, all: 4 },
      placements: { addsub: 5, mul: 5, div: 5, all: 5 },
      gems: 0,
      bestIsland: 0,
      bestStreak: 0,
      totalFreed: 0,
      pet: 'bunny',
      unlockedPets: ['bunny'],
      petLevels: { bunny: 1, fox: 1, pup: 1, dragon: 1 },
      hat: 'redcap',
      unlockedHats: ['redcap'],
      trail: 'star',
      unlockedTrails: ['star'],
      crates: 0,
      avatar: 'scout',
      taskScope: 'addsub',
      relaxMode: false,
      skyWrong: [],
      quests: null
    };
  }

  function normalizeProfile(raw, progress) {
    var d = createProfile();
    if (!raw || typeof raw !== 'object') return d;
    if (typeof raw.rating === 'number' && isFinite(raw.rating)) {
      d.rating = clamp(Math.round(raw.rating), RATING_MIN, RATING_MAX);
    }
    d.junior=MT.skyJunior.restore(raw.junior);
    d.tier = tierFromRating(d.rating);
    if (typeof raw.placementLeft === 'number' && isFinite(raw.placementLeft)) {
      d.placementLeft = clamp(Math.floor(raw.placementLeft), 0, 5);
    }
    if (raw.ratings && typeof raw.ratings === 'object') {
      ['addsub', 'mul', 'div', 'all'].forEach(function (k) {
        if (typeof raw.ratings[k] === 'number' && isFinite(raw.ratings[k])) {
          d.ratings[k] = clamp(Math.round(raw.ratings[k]), RATING_MIN, RATING_MAX);
        }
      });
    } else {
      d.ratings.addsub = d.rating;
    }
    ['addsub', 'mul', 'div', 'all'].forEach(function (k) {
      var rawT = raw.tiers && raw.tiers[k];
      d.tiers[k] = (typeof rawT === 'number' && isFinite(rawT)) ? clamp(Math.floor(rawT), 1, 10) : tierFromRating(d.ratings[k]);
    });
    if (raw.placements && typeof raw.placements === 'object') {
      ['addsub', 'mul', 'div', 'all'].forEach(function (k) {
        if (typeof raw.placements[k] === 'number' && isFinite(raw.placements[k])) {
          d.placements[k] = clamp(Math.floor(raw.placements[k]), 0, 5);
        }
      });
    } else {
      d.placements.addsub = d.placementLeft;
    }
    ['gems', 'bestIsland', 'bestStreak', 'totalFreed', 'crates'].forEach(function (k) {
      if (typeof raw[k] === 'number' && isFinite(raw[k]) && raw[k] >= 0) d[k] = Math.floor(raw[k]);
    });
    if (Array.isArray(raw.unlockedPets)) {
      d.unlockedPets = raw.unlockedPets.filter(function (x, i, a) { return VALID_PETS.indexOf(x) !== -1 && a.indexOf(x) === i; });
      if (d.unlockedPets.indexOf('bunny') === -1) d.unlockedPets.unshift('bunny');
    }
    d.pet = d.unlockedPets.indexOf(raw.pet) !== -1 ? raw.pet : 'bunny';
    if (raw.petLevels && typeof raw.petLevels === 'object') {
      VALID_PETS.forEach(function (p) {
        var lv = raw.petLevels[p];
        if (typeof lv === 'number' && isFinite(lv)) d.petLevels[p] = clamp(Math.floor(lv), 1, 3);
      });
    }
    if (Array.isArray(raw.unlockedHats)) {
      d.unlockedHats = raw.unlockedHats.filter(function (x, i, a) { return VALID_HATS.indexOf(x) !== -1 && a.indexOf(x) === i; });
      if (d.unlockedHats.indexOf('redcap') === -1) d.unlockedHats.unshift('redcap');
    }
    d.hat = d.unlockedHats.indexOf(raw.hat) !== -1 ? raw.hat : 'redcap';
    if (Array.isArray(raw.unlockedTrails)) {
      d.unlockedTrails = raw.unlockedTrails.filter(function (x, i, a) { return VALID_TRAILS.indexOf(x) !== -1 && a.indexOf(x) === i; });
      if (d.unlockedTrails.indexOf('star') === -1) d.unlockedTrails.unshift('star');
    }
    d.trail = d.unlockedTrails.indexOf(raw.trail) !== -1 ? raw.trail : 'star';
    if (raw.taskScope && TASK_SCOPES[raw.taskScope]) d.taskScope = raw.taskScope;
    ['mul','div'].forEach(function (op) {
      var n = raw.tableProgress && raw.tableProgress[op];
      if (Number.isSafeInteger(n)) d.tableProgress[op] = tables.limitProgress(n,op,progress);
      d.tiers[op]=practiceTier(d,op,progress);
    });
    d.avatar = raw.avatar === 'dragon' ? 'dragon' : 'scout';
    d.relaxMode = !!raw.relaxMode;
    if (Array.isArray(raw.skyWrong)) {
      d.skyWrong = raw.skyWrong.filter(function (w) {
        return w && typeof w.expr === 'string' && typeof w.answer === 'number' && isFinite(w.answer) && w.answer >= 0;
      }).slice(0, 20);
    }
    if (MT.skyDaily) d.daily=MT.skyDaily.restore(raw.daily);
    if (Array.isArray(raw.quests)) d.quests = raw.quests.slice(0, 3);
    if (d.taskScope==='mul' || d.taskScope==='div') d.tier=d.tiers[d.taskScope];
    return d;
  }

  var tables = MT.skyTables, practiceTier = tables.tier;

  function getDomainTier(profile, scope) {
    if (MT.skyJunior.active(profile)) return MT.skyJunior.tier(profile,scope || profile.junior.scope);
    var dom = domainOf(scope || profile.taskScope);
    if (dom==='mul' || dom==='div') return practiceTier(profile,dom);
    if (profile.tiers && typeof profile.tiers[dom] === 'number') return clamp(profile.tiers[dom], 1, 10);
    return tierFromRating((profile.ratings && profile.ratings[dom]) || profile.rating || 370);
  }

  function createSession(scope) {
    return {
      scope: TASK_SCOPES[scope] ? scope : 'addsub',
      recent: [],
      wrongStreak: 0,
      rightStreak: 0,
      retryQueue: [],
      recentIds: [],
      recentFacts: {mul:[],div:[]},
      tableTurns: {mul:0,div:0},
      sessionWrongs: [] // 供结算页「本局成长笔记」复盘
    };
  }

  /* ==============================================================
     确定性诊断型干扰项（必含 1 个典型错因项 + 1 个近邻项）
     ============================================================== */
  function buildChoices(answer, count, op, meta) {
    var used = {};
    used[answer] = true;
    var out = [answer];

    function tryPush(v) {
      if (out.length >= count) return false;
      if (typeof v !== 'number' || !isFinite(v) || v < 0) return false;
      v = Math.round(v);
      if (used[v]) return false;
      used[v] = true;
      out.push(v);
      return true;
    }

    // 第 1 个干扰项：高诊断价值典型错因（忘进退位、逆向符号混淆、相邻口诀）
    var primary = [];
    if (meta && meta.missing && typeof meta.wrongDir === 'number') primary.push(meta.wrongDir);
    if (op === 'mul' && meta) {
      primary.push(answer + meta.a, answer - meta.a, answer + meta.b, answer - meta.b);
    } else if (op === 'div') {
      primary.push(answer + 1, answer - 1, answer + 2);
    } else {
      if (answer >= 10) primary.push(answer - 10, answer + 10);
      if (meta && meta.carry) primary.push(answer - 1, answer + 1);
      primary.push(answer + 2, answer - 2);
    }
    primary = shuffle(primary);
    for (var i = 0; i < primary.length && out.length < 2; i++) tryPush(primary[i]);

    // 第 2 个干扰项：近邻心算差错（±1 / ±2 / ±3）
    var near = shuffle([answer + 1, answer - 1, answer + 2, answer - 2, answer + 3, answer - 3]);
    for (var j = 0; j < near.length && out.length < count; j++) tryPush(near[j]);

    var step = 1;
    while (out.length < count && step < 40) {
      tryPush(answer + step);
      tryPush(answer - step);
      step++;
    }
    return shuffle(out);
  }

  /* ==============================================================
     绝不剧透答案的儿童脚手架提示（留出最后一步给 Wilder 自己算）
     ============================================================== */
  function scaffoldAddHint(a, b) {
    if (a === 0 || b === 0) return '任何数加 0，大小都不变哦！';
    var big = a >= b ? a : b;
    var small = a >= b ? b : a;
    if (a + b <= 10) return '从较大的数 ' + big + ' 接着往后数 ' + small + ' 个数！';
    if (a + b <= 20 && big < 10) {
      var need = 10 - big;
      var rest = small - need;
      return '凑十法：把 ' + small + ' 拆成 ' + need + ' 和 ' + rest + '，先算 ' + big + ' + ' + need + ' = 10，再加 ' + rest + ' 是多少？';
    }
    var a1 = a % 10, b1 = b % 10;
    if (a1 + b1 >= 10) {
      // 优先把更接近整十的数凑整
      var target = a1 >= b1 ? a : b;
      var other = a1 >= b1 ? b : a;
      var toTen = 10 - (target % 10);
      var left = other - toTen;
      if (left === 0) return '看个位：' + (target % 10) + ' + ' + toTen + ' 刚好凑成 10，加上十位一共是多少？';
      return '先凑整十：' + target + ' + ' + toTen + ' = ' + (target + toTen) + '，再加 ' + left + ' 是多少？';
    }
    return '个位加个位：' + a1 + ' + ' + b1 + ' = ' + (a1 + b1) + '，再加上十位合起来是多少？';
  }

  function scaffoldSubHint(m, s) {
    if (s === 0) return '减 0 就是没有拿走，还是原来的数哦！';
    if (m <= 10) return '想加法算减法：' + s + ' 加几等于 ' + m + '？';
    var m1 = m % 10, s1 = s % 10;
    if (m <= 20 && s < 10 && s1 > m1) {
      return '破十法：把 ' + m + ' 拆成 10 和 ' + m1 + '，先算 10 − ' + s + ' = ' + (10 - s) + '，再加 ' + m1 + ' 是多少？';
    }
    if (s < 10 && s1 > m1) {
      return '退位拆减：先从 ' + m + ' 减掉 ' + m1 + ' 到整十 ' + (m - m1) + '，还要再减 ' + (s - m1) + ' 是多少？';
    }
    if (s >= 10) {
      if (s1 === 0) return '整十减法：个位 ' + m1 + ' 不变，十位先相减是多少？';
      var tens = s - s1;
      return '先减整十：' + m + ' − ' + tens + ' = ' + (m - tens) + '，再减 ' + s1 + ' 是多少？';
    }
    return '个位够减：先算 ' + m1 + ' − ' + s1 + '，十位不变，合起来是多少？';
  }

  function scaffoldMulHint(a, b) {
    if (a <= 9 && b <= 9) {
      if (b > 2) return '想 ' + a + ' 的口诀：' + a + ' × ' + (b - 1) + ' = ' + (a * (b - 1)) + '，再多加 1 个 ' + a + ' 是多少？';
      return '表示 ' + b + ' 个 ' + a + ' 相加，算一算合起来是多少？';
    }
    if (a===10) return '想一想，' + b + ' 个十合起来是多少？';
    var tens = a - (a % 10);
    return '拆分算：先算 ' + tens + ' × ' + b + ' = ' + (tens * b) + '，再加 ' + (a % 10) + ' × ' + b + ' 是多少？';
  }

  /* ==============================================================
     单题工厂（覆盖 Tier 1~10 加减法 + 乘除法）
     ============================================================== */
  function makeAdd(a, b, missingPos, tier, isBounty) {
    var sum = a + b;
    var expr, answer, resolved, speech, hint, wrongDir;
    if (missingPos === 'b') {
      expr = a + ' + ? = ' + sum;
      answer = b;
      resolved = a + ' + ' + b + ' = ' + sum;
      speech = a + '加几等于' + sum;
      wrongDir = sum + a;
      hint = sum > 10 && a < 10
        ? '凑十逆推：' + a + ' 加 ' + (10 - a) + ' 到 10，还要再加 ' + (sum - 10) + '，一共加几？'
        : '逆向想减法：' + sum + ' − ' + a + ' 等于多少？';
    } else if (missingPos === 'a') {
      expr = '? + ' + b + ' = ' + sum;
      answer = a;
      resolved = a + ' + ' + b + ' = ' + sum;
      speech = '几加' + b + '等于' + sum;
      wrongDir = sum + b;
      hint = '逆向想减法：' + sum + ' − ' + b + ' 等于多少？';
    } else {
      expr = a + ' + ' + b;
      answer = sum;
      resolved = a + ' + ' + b + ' = ' + sum;
      speech = a + '加' + b + '等于多少';
      hint = scaffoldAddHint(a, b);
    }
    return {
      id: 'add:' + a + '+' + b + ':' + (missingPos || 'ans'),
      op: 'add',
      syncKey: sum <= 20 && MT.add ? MT.add.canon(a, b) : null,
      tier: tier,
      expr: expr,
      resolved: resolved,
      answer: answer,
      speech: speech,
      hint: hint,
      isBounty: !!isBounty,
      choices: buildChoices(answer, 3, 'add', {
        a: a, b: b, missing: !!missingPos, wrongDir: wrongDir, carry: ((a % 10) + (b % 10)) >= 10
      }),
      timeBonus: clamp(3 + tier * 0.25, 3, 5)
    };
  }

  function makeSub(m, s, missingPos, tier, isBounty) {
    var diff = m - s;
    var expr, answer, resolved, speech, hint, wrongDir;
    if (missingPos === 's') {
      expr = m + ' − ? = ' + diff;
      answer = s;
      resolved = m + ' − ' + s + ' = ' + diff;
      speech = m + '减几等于' + diff;
      wrongDir = m + diff;
      hint = '想：' + m + ' 拿走多少还剩 ' + diff + '？也就是算 ' + m + ' − ' + diff + '！';
    } else if (missingPos === 'm') {
      expr = '? − ' + s + ' = ' + diff;
      answer = m;
      resolved = m + ' − ' + s + ' = ' + diff;
      speech = '几减' + s + '等于' + diff;
      wrongDir = Math.abs(diff - s);
      hint = '逆向加回去：把拿走的 ' + s + ' 和剩下的 ' + diff + ' 合起来是多少？';
    } else {
      expr = m + ' − ' + s;
      answer = diff;
      resolved = m + ' − ' + s + ' = ' + diff;
      speech = m + '减' + s + '等于多少';
      hint = scaffoldSubHint(m, s);
    }
    return {
      id: 'sub:' + m + '-' + s + ':' + (missingPos || 'ans'),
      op: 'sub',
      syncKey: m <= 20 ? (m + '-' + s) : null,
      tier: tier,
      expr: expr,
      resolved: resolved,
      answer: answer,
      speech: speech,
      hint: hint,
      isBounty: !!isBounty,
      choices: buildChoices(answer, 3, 'sub', {
        a: m, b: s, missing: !!missingPos, wrongDir: wrongDir, carry: (s % 10) > (m % 10)
      }),
      timeBonus: clamp(3 + tier * 0.25, 3, 5)
    };
  }

  function makeChainAddSub(tier) {
    var pattern = randInt(0, 2);
    var a, b, c, mid, ans, expr, speech, hint;
    if (pattern === 0) {
      a = randInt(12, 48); b = randInt(6, 24); c = randInt(5, 20);
      mid = a + b; ans = mid - c;
      expr = a + ' + ' + b + ' − ' + c;
      speech = a + '加' + b + '再减' + c;
      hint = '从左往右算：先算 ' + a + ' + ' + b + ' = ' + mid + '，再减 ' + c + ' 是多少？';
    } else if (pattern === 1) {
      a = randInt(35, 85); b = randInt(8, 24); c = randInt(5, 19);
      mid = a - b; ans = mid + c;
      expr = a + ' − ' + b + ' + ' + c;
      speech = a + '减' + b + '再加' + c;
      hint = '从左往右算：先算 ' + a + ' − ' + b + ' = ' + mid + '，再加 ' + c + ' 是多少？';
    } else {
      a = randInt(40, 88); b = randInt(7, 18); c = randInt(5, 17);
      mid = a - b; ans = mid - c;
      expr = a + ' − ' + b + ' − ' + c;
      speech = a + '减' + b + '再减' + c;
      hint = '先算 ' + a + ' − ' + b + ' = ' + mid + '，再减 ' + c + ' 是多少？';
    }
    return {
      id: 'chain:' + expr,
      op: 'addsub',
      syncKey: null,
      tier: tier,
      expr: expr,
      resolved: expr + ' = ' + ans,
      answer: ans,
      speech: speech,
      hint: hint,
      isBounty: false,
      choices: buildChoices(ans, 3, 'add', { a: a, b: b, carry: true }),
      timeBonus: 5
    };
  }

  // 同一组数生成互逆题。第二个数为除数，第一个数为商，口诀阶段两者都不超过 9。
  var tableMax = tables.limits;
  function tierName(scope,tier) {
    if (scope!=='mul' && scope!=='div') return TIER_NAMES[tier];
    if (tier<=5) return tableMax[tier]+' 以内口诀';
    if (tier===6) return scope==='mul' ? '九九口诀' : '表内除法';
    if (tier===7) return '口诀填空';
    if (tier===8) return scope==='mul' ? '乘 10' : '商是 10';
    return scope==='mul' ? '两位数乘法' : '两位数商';
  }

  function makeMul(tier, isBounty, forcedKey, nums) {
    var parsed = forcedKey && MT.mul.parse(forcedKey);
    if (parsed) nums = [parsed.a,parsed.b];
    var a=nums[0], b=nums[1];
    if (!parsed && tier===7 && Math.random()<0.25) {
      var prod = a * b;
      return {
        id: 'mul:' + a + 'x?=' + prod,
        op: 'mul',
        syncKey: MT.mul ? MT.mul.canon(a, b) : null,
        tier: tier,
        expr: a + ' × ? = ' + prod,
        resolved: a + ' × ' + b + ' = ' + prod,
        answer: b,
        speech: a + '乘几等于' + prod,
        hint: '想 ' + a + ' 的乘法口诀：哪一句的得数是 ' + prod + '？',
        isBounty: !!isBounty,
        choices: buildChoices(b, 3, 'div', { a: a, b: b }),
        timeBonus: 5
      };
    }
    var ans = a * b;
    return {
      id: 'mul:' + a + 'x' + b,
      op: 'mul',
      syncKey: a <= 9 && b <= 9 && MT.mul ? MT.mul.canon(a, b) : null,
      tier: tier,
      expr: a + ' × ' + b,
      resolved: a + ' × ' + b + ' = ' + ans,
      answer: ans,
      speech: a + '乘' + b + '等于多少',
      hint: scaffoldMulHint(a, b),
      isBounty: !!isBounty,
      choices: buildChoices(ans, 3, 'mul', { a: a, b: b }),
      timeBonus: clamp(3 + tier * 0.2, 3, 5)
    };
  }

  function makeDiv(tier, isBounty, forcedKey, nums) {
    var parsed = forcedKey && MT.div.parse(forcedKey);
    if (parsed) nums = [parsed.quot,parsed.divisor];
    var q=nums[0], d=nums[1], m=q*d;
    if (!parsed && tier===7 && Math.random()<0.25) {
      return {
        id: 'div:' + m + '/?=' + q,
        op: 'div',
        syncKey: m + 'd' + d,
        tier: tier,
        expr: m + ' ÷ ? = ' + q,
        resolved: m + ' ÷ ' + d + ' = ' + q,
        answer: d,
        speech: m + '除以几等于' + q,
        hint: '想乘法口诀：几乘 ' + q + ' 等于 ' + m + '？',
        isBounty: !!isBounty,
        choices: buildChoices(d, 3, 'div', { a: m, b: q }),
        timeBonus: 5
      };
    }
    return {
      id: 'div:' + m + '/' + d,
      op: 'div',
      syncKey: d <= 9 && q <= 9 ? (m + 'd' + d) : null,
      tier: tier,
      expr: m + ' ÷ ' + d,
      resolved: m + ' ÷ ' + d + ' = ' + q,
      answer: q,
      speech: m + '除以' + d + '等于多少',
      hint: q>10 ? '先分出 '+(10*d)+'，每份有 10。剩下的 '+(m-10*d)+' 再分成 '+d+' 份，每份还能加几？' :
        '想乘法算除法：' + d + ' 乘几等于 ' + m + '？',
      isBounty: !!isBounty,
      choices: buildChoices(q, 3, 'div', { a: m, b: d }),
      timeBonus: clamp(3 + tier * 0.2, 3, 5)
    };
  }

  // 修平 10 阶加减梯度：Tier 2 改为凑十填空，Tier 4 专攻 9/8 进位，Tier 5 全量进退位，Tier 9 专注两位数加减
  function generateAddByTier(tier) {
    var a, b;
    if (tier === 1) { a = randInt(1, 5); b = randInt(1, 9 - a); return makeAdd(a, b, null, tier); }
    if (tier === 2) { a = randInt(1, 9); b = 10 - a; return makeAdd(a, b, 'b', tier); } // 凑十填空：7 + ? = 10
    if (tier === 3) { a = randInt(10, 16); b = randInt(1, 19 - a); return makeAdd(a, b, null, tier); }
    if (tier === 4) { a = randInt(8, 9); b = randInt(2, 9); return makeAdd(a, b, null, tier); } // 9/8 加几凑十入门
    if (tier === 5) { a = randInt(4, 7); b = randInt(11 - a, 9); return makeAdd(a, b, null, tier); } // 7/6/5/4 加几全进位
    if (tier === 6) { a = randInt(3, 9); b = randInt(11 - a, 9); return makeAdd(a, b, Math.random() < 0.7 ? 'b' : 'a', tier); }
    if (tier === 7) {
      if (Math.random() < 0.5) { a = randInt(1, 7) * 10 + randInt(1, 8); b = randInt(1, 9 - (a % 10)); }
      else { a = randInt(12, 68); b = randInt(1, 3) * 10; }
      return makeAdd(a, b, null, tier);
    }
    if (tier === 8) { var tens = randInt(1, 8) * 10, ones = randInt(4, 9); a = tens + ones; b = randInt(10 - ones, 9); return makeAdd(a, b, null, tier); }
    if (tier === 9) { a = randInt(15, 58); b = randInt(14, 95 - a); return makeAdd(a, b, null, tier); }
    return makeChainAddSub(tier);
  }

  function generateSubByTier(tier) {
    var m, s;
    if (tier === 1) { m = randInt(4, 9); s = randInt(1, m - 1); return makeSub(m, s, null, tier); }
    if (tier === 2) { m = 10; s = randInt(1, 9); return makeSub(m, s, null, tier); }
    if (tier === 3) { m = randInt(12, 19); s = randInt(1, m % 10); return makeSub(m, s, null, tier); }
    if (tier === 4) { m = randInt(11, 17); s = randInt(8, 9); return makeSub(m, s, null, tier); } // 十几减 9/8 破十入门
    if (tier === 5) { m = randInt(11, 16); s = randInt((m % 10) + 1, 7); return makeSub(m, s, null, tier); } // 全量破十退位
    if (tier === 6) { m = randInt(11, 18); s = randInt((m % 10) + 1, 9); return makeSub(m, s, Math.random() < 0.65 ? 's' : 'm', tier); }
    if (tier === 7) {
      if (Math.random() < 0.5) { m = randInt(2, 9) * 10 + randInt(3, 9); s = randInt(1, m % 10); }
      else { m = randInt(35, 95); s = randInt(1, 3) * 10; }
      return makeSub(m, s, null, tier);
    }
    if (tier === 8) { var tens = randInt(2, 9) * 10, ones = randInt(0, 6); m = tens + ones; s = randInt(ones + 1, 9); return makeSub(m, s, null, tier); }
    if (tier === 9) { m = randInt(42, 95); s = randInt(14, m - 12); return makeSub(m, s, null, tier); }
    return makeChainAddSub(tier);
  }

  // 复习题也要符合当前上限。保留超纲错题，等练到对应阶段再取。
  function allowedFact(profile,op,a,b) {
    var tier=practiceTier(profile,op), max=tableMax[tier];
    if (op==='div') max=Math.min(max,18);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a<1 || b<1 || a>max || b>Math.min(max,9)) return false;
    return a<=10 || b<=(tier===9 ? 5 : 6);
  }
  function eligible(profile,ops,w) {
    if (w.op==='addsub') return ops.includes('add') && ops.includes('sub');
    if (!ops.includes(w.op)) return false;
    if (w.op!=='mul' && w.op!=='div') return true;
    var parts=/^(\d+) (×|÷) (\d+|\?)(?: = (\d+))?$/.exec(w.expr);
    if (!parts || parts[2] !== (w.op==='div' ? '÷' : '×') || (parts[3]==='?' && practiceTier(profile,w.op)<7)) return false;
    var b=parts[3]==='?' ? w.answer : Number(parts[3]);
    return allowedFact(profile,w.op,w.op==='div' ? Number(parts[1])/b : Number(parts[1]),b);
  }

  function pickBountyFromWrong(profile, ops, tier) {
    if (Math.random() > 0.30) return null;
    // 优先抽取高阶持久化错题 skyWrong
    if (profile.skyWrong && profile.skyWrong.length) {
      var matching = profile.skyWrong.filter(function (w) { return eligible(profile,ops,w); });
      if (matching.length && Math.random() < 0.5) {
        var sw = pick(matching);
        return {
          id: sw.id || ('sw:' + sw.expr),
          op: sw.op || 'add',
          syncKey: null,
          tier: tier,
          expr: sw.expr,
          resolved: sw.resolved || (sw.expr + ' = ' + sw.answer),
          answer: sw.answer,
          speech: sw.speech || sw.expr,
          hint: sw.hint || '仔细算一算个位和十位！',
          isBounty: true,
          fromSkyWrong: true,
          choices: buildChoices(sw.answer, 3, sw.op || 'add', { carry: true }),
          timeBonus: 5
        };
      }
    }
    var p = MT.progress;
    if (!p) return null;
    var pool = [];
    if (ops.indexOf('add') !== -1 && p.addWrong) Object.keys(p.addWrong).forEach(function (k) { pool.push({ op: 'add', key: k }); });
    if (ops.indexOf('sub') !== -1 && p.subWrong) Object.keys(p.subWrong).forEach(function (k) { pool.push({ op: 'sub', key: k }); });
    if (ops.includes('mul') && p.wrong) Object.keys(p.wrong).forEach(function (k) {
      var x=MT.mul.parse(k);
      if (allowedFact(profile,'mul',x.a,x.b)) pool.push({ op: 'mul', key: k });
    });
    if (ops.includes('div') && p.divWrong) Object.keys(p.divWrong).forEach(function (k) {
      var x=MT.div.parse(k);
      if (x.n===x.divisor*x.quot && allowedFact(profile,'div',x.quot,x.divisor)) pool.push({ op: 'div', key: k });
    });
    if (!pool.length) return null;
    var chosen = pick(pool);
    if (chosen.op === 'add' && MT.add) { var fa = MT.add.parse(chosen.key); return makeAdd(fa.a, fa.b, null, tier, true); }
    if (chosen.op === 'sub' && MT.sub) { var fs = MT.sub.parse(chosen.key); return makeSub(fs.m, fs.s, null, tier, true); }
    if (chosen.op === 'mul') return makeMul(tier, true, chosen.key);
    if (chosen.op === 'div') return makeDiv(tier, true, chosen.key);
    return null;
  }

  var makers={add:makeAdd,sub:makeSub,mul:makeMul,div:makeDiv};
  function nextQuestion(profile, session) {
    if (MT.skyJunior.active(profile)) return MT.skyJunior.next(profile,session,makers);
    var scopeDef = TASK_SCOPES[session.scope] || TASK_SCOPES.addsub;
    var ops = scopeDef.ops;
    var tier = getDomainTier(profile, session.scope);

    // 1. 局内错题 3 题后重现（雪耻）
    for (var i = 0; i < session.retryQueue.length; i++) {
      session.retryQueue[i].wait--;
      if (session.retryQueue[i].wait <= 0) {
        var retryItem = session.retryQueue.splice(i, 1)[0].q;
        if (!eligible(profile,ops,retryItem)) { i--; continue; }
        retryItem.isRetry = true;
        retryItem.choices = shuffle(retryItem.choices);
        tables.remember(session,retryItem);
        return retryItem;
      }
    }

    // 2. 黄金错题悬赏
    var bounty = pickBountyFromWrong(profile, ops, tier);
    if (bounty && session.recentIds.indexOf(bounty.id) === -1 && !tables.recent(session,bounty)) {
      tables.remember(session,bounty);
      recordRecentId(session, bounty.id);
      return bounty;
    }

    // 3. 按段位出题（addsub 下 Tier 4 偏重进位加，Tier 5 偏重破十减）
    var q = null;
    for (var attempt = 0; attempt < 8; attempt++) {
      var chosenOp = pick(ops);
      if (session.scope === 'addsub' && tier === 4) chosenOp = Math.random() < 0.72 ? 'add' : 'sub';
      else if (session.scope === 'addsub' && tier === 5) chosenOp = Math.random() < 0.72 ? 'sub' : 'add';

      if (chosenOp === 'add') q = generateAddByTier(tier);
      else if (chosenOp === 'sub') q = generateSubByTier(tier);
      else {
        var level = practiceTier(profile,chosenOp);
        var nums = tables.pick(profile,session,chosenOp,level);
        q = chosenOp==='mul' ? makeMul(level,false,null,nums) : makeDiv(level,false,null,nums);
      }
      if (session.recentIds.indexOf(q.id) === -1) break;
    }
    tables.remember(session,q);
    recordRecentId(session, q.id);
    return q;
  }

  function recordRecentId(session, id) {
    session.recentIds.push(id);
    if (session.recentIds.length > 6) session.recentIds.shift();
  }

  function syncWrongRecords(profile, question, isCorrect, usedHint) {
    // 1. 同步 20 以内 / 九九表主站错题本
    var p = MT.progress;
    if (p && question && question.syncKey) {
      var mod = question.op === 'add' ? MT.add : question.op === 'sub' ? MT.sub : question.op === 'mul' ? MT.mul : question.op === 'div' ? MT.div : null;
      if (mod && mod.bag) {
        var book = mod.bag(p);
        var k = question.syncKey;
        var table = question.op==='mul' || question.op==='div';
        if (isCorrect && !usedHint) {
          if (p.stats) p.stats.totalCorrect = (p.stats.totalCorrect || 0) + 1;
          if (table && (question.isRetry || question.isBounty)) return;
          if (book.wrong && book.wrong[k]) {
            book.wrong[k].rightStreak = (book.wrong[k].rightStreak || 0) + 1;
            if (book.wrong[k].rightStreak >= 2) { delete book.wrong[k]; if (book.mastered) book.mastered[k] = true; }
          } else if (book.mastered) {
            book.mastered[k] = true;
          }
          if (table && book.mastered[k]) delete book.needs[k];
        } else if (!isCorrect) {
          if (table) {
            delete book.mastered[k];
            book.needs[k] = true;
          }
          if (book.wrong) {
            var cur = book.wrong[k] || { wrongCount: 0, rightStreak: 0, lastAt: 0, fromLevel: 1 };
            cur.wrongCount = (cur.wrongCount || 0) + 1;
            cur.rightStreak = 0;
            cur.lastAt = Date.now();
            book.wrong[k] = cur;
          }
          if (p.stats) p.stats.totalWrong = (p.stats.totalWrong || 0) + 1;
        }
      }
      return;
    }

    // 2. 高阶错题（100 以内 / 逆运算 / 连算）持久化到 profile.skyWrong
    if (!profile.skyWrong) profile.skyWrong = [];
    if (!isCorrect) {
      var exists = profile.skyWrong.some(function (w) { return w.expr === question.expr; });
      if (!exists) {
        profile.skyWrong.unshift({
          id: question.id, op: question.op, expr: question.expr, resolved: question.resolved,
          answer: question.answer, speech: question.speech, hint: question.hint, streak: 0
        });
        if (profile.skyWrong.length > 20) profile.skyWrong.pop();
      }
    } else if (isCorrect && !usedHint && question.fromSkyWrong) {
      profile.skyWrong = profile.skyWrong.filter(function (w) { return w.expr !== question.expr; });
    }
  }

  function recordAnswer(profile, session, question, isCorrect, thinkMs, usedHint) {
    if (MT.skyJunior.active(profile)) return MT.skyJunior.record(profile,session,question,isCorrect,usedHint);
    var dom = domainOf(session.scope);
    if (!profile.ratings) profile.ratings = { addsub: profile.rating || 370, mul: 280, div: 250, all: 340 };
    if (!profile.tiers) profile.tiers = { addsub: tierFromRating(profile.ratings.addsub), mul: tierFromRating(profile.ratings.mul), div: tierFromRating(profile.ratings.div), all: tierFromRating(profile.ratings.all) };
    if (!profile.placements) profile.placements = { addsub: profile.placementLeft || 0, mul: 5, div: 5, all: 5 };

    var prevTier=getDomainTier(profile,session.scope);
    var op=question.op;
    var table = op==='mul' || op==='div';
    var previous = table && practiceTier(profile,op);
    syncWrongRecords(profile, question, isCorrect, usedHint);
    if (table) tables.record(profile,question,isCorrect,usedHint,previous);
    var curRating = profile.ratings[dom] || 370;
    var ratingTier = profile.tiers[dom] || tierFromRating(curRating);
    var isPlacement = (profile.placements[dom] || 0) > 0;
    var targetMs = 2600 + prevTier * 480;
    var clampedThink = clamp(thinkMs || 3000, 300, 18000);

    session.recent.push({ ok: !!isCorrect, thinkMs: clampedThink, usedHint: !!usedHint });
    if (session.recent.length > 6) session.recent.shift();

    var delta = 0;
    if (isCorrect) {
      session.rightStreak++;
      session.wrongStreak = 0;
      if (usedHint) delta = 6;
      else if (isPlacement) delta = clampedThink <= targetMs ? 95 : 55;
      else delta = 14 + (clampedThink <= targetMs * 0.7 ? 16 : clampedThink <= targetMs ? 10 : 4) + Math.min(session.rightStreak * 2, 10);
    } else {
      session.wrongStreak++;
      session.rightStreak = 0;
      delta = isPlacement ? -85 : -36;
      if (session.wrongStreak >= 2) delta -= 42;
      if (!session.retryQueue.some(function (it) { return it.q.id === question.id; }) && session.retryQueue.length < 4) {
        session.retryQueue.push({ q: question, wait: 3 });
      }
      if (!session.sessionWrongs.some(function (w) { return w.expr === question.expr; })) {
        session.sessionWrongs.push({ resolved: question.resolved, hint: question.hint });
      }
    }

    if (isPlacement) profile.placements[dom] = Math.max(0, profile.placements[dom] - 1);
    if (session.recent.length >= 5) {
      var okCount = session.recent.filter(function (r) { return r.ok; }).length;
      if (okCount <= 2 && delta > -20) delta -= 32;
    }

    var nextRating = clamp(Math.round(curRating + delta), RATING_MIN, RATING_MAX);
    profile.ratings[dom] = nextRating;
    if (dom!=='mul' && dom!=='div') profile.tiers[dom] = isPlacement ? tierFromRating(nextRating) : tierWithHysteresis(nextRating, ratingTier);
    var nextTier=getDomainTier(profile,session.scope);
    // 同步主展示字段（方便首页横幅与旧代码读取）
    profile.rating = nextRating;
    profile.tier = nextTier;
    profile.placementLeft = profile.placements[dom];

    var direction = nextTier > prevTier ? 'up' : (nextTier < prevTier ? 'down' : 'same');
    return {
      prevTier: prevTier,
      nextTier: nextTier,
      direction: direction,
      tierName: tierName(session.scope,nextTier),
      comfortTimeBonus: direction === 'down' ? 8 : 0,
      coachMsg: direction === 'up'
        ? ('太厉害了！晋升到「' + tierName(session.scope,nextTier) + '」（Lv.' + nextTier + '）！')
        : direction === 'down'
          ? '风有点大，我们先稳住节奏！赠送 +8 秒云海护盾～'
          : ''
    };
  }

  MT.skyAdaptive = {
    TIER_NAMES: TIER_NAMES, tierName: tierName,
    TASK_SCOPES: TASK_SCOPES,
    VALID_PETS: VALID_PETS,
    VALID_HATS: VALID_HATS,
    VALID_TRAILS: VALID_TRAILS,
    tierFromRating: tierFromRating,
    getDomainTier: getDomainTier,
    createProfile: createProfile,
    normalizeProfile: normalizeProfile,
    createSession: createSession,
    nextQuestion: nextQuestion,
    recordAnswer: recordAnswer
  };
})(window.MT = window.MT || {});

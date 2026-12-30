/**
 * [INPUT]: 读取 MT.mul 的 45 条口诀和乘除法各自的掌握、错题与待练记录。
 * [OUTPUT]: MT.skyTables 计算掌握数和阶段，按练习范围选数，记录独立作答。
 * [POS]: 云海冒险的乘除法规则。存档恢复时读取传入的题本，游戏中读取当前题本。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var limits = [0,3,5,6,7,8,9,9,10,15,24];
  var facts = MT.mul.keys().map(function (key) {
    var f = MT.mul.parse(key), product = f.a * f.b;
    // 除法两种方向共用一条口诀，错题仍按原来的除数复习。
    return { key:key, a:f.a, b:f.b, forward:product+'d'+f.b, reverse:product+'d'+f.a };
  });
  var required = Math.ceil(facts.length * 0.9);
  var step = 6, bridge = 7 * step;

  function bookFor(op, progress) {
    var p = progress || MT.progress;
    return p ? MT[op].bag(p) : {mastered:{}, wrong:{}, needs:{}};
  }

  function mastered(book, first, second) {
    return (book.mastered[first] || book.mastered[second]) &&
      !book.wrong[first] && !book.wrong[second] && !book.needs[first] && !book.needs[second];
  }

  function count(op, progress) {
    var book = bookFor(op, progress), n = 0;
    facts.forEach(function (f) {
      if (op==='div' ? mastered(book,f.forward,f.reverse) : mastered(book,f.key,f.key)) n++;
    });
    return n;
  }

  // 未达到覆盖要求时，重复刷题不能预存两位数阶段的进度。
  function limitProgress(n, op, progress) {
    if (n > bridge && count(op,progress) < required) return bridge;
    return Math.max(0, Math.min(60,n));
  }

  function tier(profile, op, progress) {
    var n = profile.tableProgress && profile.tableProgress[op] || 0;
    if (n >= bridge && count(op,progress) < required) return 7;
    return Math.min(10, 1 + Math.floor(n / step));
  }

  function record(profile, question, correct, hint, previous) {
    var op = question.op;
    var independent = !hint && !question.isRetry && !question.isBounty;
    if (!correct) question.isRetry = true;
    if (!profile.tableProgress) profile.tableProgress = {mul:0,div:0};
    var n = profile.tableProgress[op] || 0;
    n += !correct ? -1 : independent ? 1 : 0;
    profile.tableProgress[op] = previous <= 7 ? Math.min(bridge,Math.max(0,n)) : limitProgress(n,op);
    profile.tiers[op] = tier(profile,op);
  }

  function recentKey(q) {
    if (q.op==='mul') return q.syncKey;
    var f = MT.div.parse(q.syncKey);
    return MT.mul.canon(f.quot,f.divisor);
  }

  function recent(session, q) {
    return q.syncKey && session.recentFacts[q.op] && session.recentFacts[q.op].includes(recentKey(q));
  }

  function remember(session, q) {
    if (q.op!=='mul' && q.op!=='div') return;
    var recent = session.recentFacts[q.op];
    recent.push(q.syncKey ? recentKey(q) : null);
    if (recent.length > 2) recent.shift();
    session.tableTurns[q.op]++;
  }

  function choose(pool) { return pool[Math.floor(Math.random() * pool.length)]; }
  function randomInt(min,max) { return min + Math.floor(Math.random() * (max-min+1)); }

  function pickTable(op, max, session) {
    var book = bookFor(op), recent = session.recentFacts[op];
    var weak = [], unseen = [], known = [];
    facts.forEach(function (f) {
      if (f.b > max || recent.includes(f.key)) return;
      var first = op==='div' ? f.forward : f.key, second = op==='div' ? f.reverse : f.key;
      var reverse = Math.random() < 0.5;
      var pool = unseen, weight = 1;
      if (mastered(book,first,second)) pool = known;
      else if (book.wrong[first] || book.wrong[second] || book.needs[first] || book.needs[second]) {
        pool = weak;
        if (op==='div') reverse = MT.div.score(second,book) > MT.div.score(first,book);
        var mistake = book.wrong[reverse ? second : first];
        // 错得越多，复习机会越多。最多四份权重，给其他错题留出机会。
        if (mistake) weight = Math.min(4, 1 + (mistake.wrongCount || 0));
      }
      var pair = reverse ? [f.b,f.a] : [f.a,f.b];
      for (var i=0; i<weight; i++) pool.push(pair);
    });
    // 每三次常规选题穿插一次薄弱项。没有新题时集中补缺。
    if (weak.length && (!unseen.length || session.tableTurns[op]%3===0)) return choose(weak);
    return choose(unseen.length ? unseen : known);
  }

  function pick(profile, session, op, level) {
    if (level <= 7) return pickTable(op,limits[level],session);
    if (level === 8) {
      // 商为 10 的题与表内题交替，避免靠猜作答。乘法也趁过渡期补齐剩下的口诀。
      if (profile.tableProgress[op]%2 && (op==='div' || count(op)<facts.length)) return pickTable(op,9,session);
      return [10,randomInt(2,9)];
    }
    if (session.tableTurns[op]%5===4 && count(op)<facts.length) return pickTable(op,9,session);
    var max = op==='div' ? Math.min(18,limits[level]) : limits[level];
    return [randomInt(11,max),randomInt(2,level===9 ? 5 : 6)];
  }

  MT.skyTables = { limits:limits, required:required, total:facts.length, count:count, tier:tier,
    limitProgress:limitProgress, record:record, recent:recent, remember:remember, pick:pick };
})(window.MT);

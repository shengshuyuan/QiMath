/**
 * [INPUT]: depends on localStorage, window.MT.navigation, window.MT.mul, window.MT.skyAdaptive, window.MT.skyDaily, window.MT.skyJunior
 * [OUTPUT]: provides MT.storage (load, save, flush, reset, backup, readBackup, importBackup, defaults)
 * [POS]: 持久化并校验 mt99.progress.v1。先恢复题本，再按本次导入的记录计算乘除阶段。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var KEY = 'mt99.progress.v1';
  var BROKEN = 'mt99.progress.broken.';
  var SKY_PETS = ['bunny', 'fox', 'pup', 'dragon'];
  var SKY_HATS = ['redcap', 'astro', 'wizard', 'crown'];
  var SKY_TRAILS = ['star', 'rainbow', 'flame', 'bolt'];
  var SKY_SCOPES = ['addsub', 'add', 'sub', 'mul', 'div', 'all'];
  var SKY_DOMAINS = ['addsub', 'mul', 'div', 'all'];

  var available = true;
  var mem = null;

  try {
    localStorage.setItem('__mt_t', '1');
    localStorage.removeItem('__mt_t');
  } catch (e) {
    available = false;
  }

  function defaultLevels(count) {
    var lv = {};
    var n;
    for (n = 1; n <= count; n++) {
      lv[n] = { unlocked: n === 1, passed: false, bestStars: 0, roundsPlayed: 0 };
    }
    return lv;
  }

  function copyLevels(src, count) {
    var lv = defaultLevels(count);
    if (!src) return lv;
    for (var n = 1; n <= count; n++) {
      if (!src[n]) continue;
      lv[n] = {
        unlocked: !!src[n].unlocked || n === 1,
        passed: !!src[n].passed,
        bestStars: src[n].bestStars || 0,
        roundsPlayed: src[n].roundsPlayed || 0
      };
    }
    return lv;
  }

  function defaults() {
    return {
      version: 1,
      mastered: {},
      needsPractice: {},
      wrong: {},
      levels: defaultLevels(9),
      divMastered: {},
      divNeedsPractice: {},
      divWrong: {},
      divLevels: defaultLevels(9),
      addMastered: {},
      addNeedsPractice: {},
      addWrong: {},
      addLevels: defaultLevels(6),
      subMastered: {},
      subNeedsPractice: {},
      subWrong: {},
      subLevels: defaultLevels(6),
      topics: {},
      sky: {
        rating: 370,
        tier: 4,
        placementLeft: 5,
        junior: MT.skyJunior ? MT.skyJunior.fresh() : undefined,
        tableProgress: { mul: 0, div: 0 },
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
      },
      badges: [],
      settings: {
        speechOn: true,
        speechStyle: 'koujue',
        speechRate: 'normal',
        soundOn: 'on',
        tableMode: 'triangle',
        autoNext: 'on',
        reduceMotion: 'off',
        printAnswers: 'off',
        lastView: 'array',
        objectSkin: 'dot',
        hapticOn: 'on',
        op: 'mul',
        topic: 'basic',
        lastLocation: '',
        divStory: 'share'
      },
      stats: { totalCorrect: 0, totalWrong: 0, firstSeenAt: Date.now(), lastSeenAt: Date.now(), activeDays: [] }
    };
  }

  function rawGet() {
    if (!available) return mem;
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function rawSet(str) {
    if (!available) { mem = str; return; }
    try { localStorage.setItem(KEY, str); } catch (e) { available = false; mem = str; }
  }

  function foldMap(map, merge) {
    var out = {};
    if (!map) return out;
    for (var k in map) {
      if (!Object.prototype.hasOwnProperty.call(map, k)) continue;
      var ck = k;
      if (String(k).indexOf('x') !== -1 && MT.mul) {
        var f = MT.mul.parse(k);
        if (f.a && f.b) ck = MT.mul.canon(f.a, f.b);
      }
      if (!Object.prototype.hasOwnProperty.call(out, ck)) out[ck] = map[k];
      else if (merge) out[ck] = merge(out[ck], map[k]);
    }
    return out;
  }

  function load() {
    var txt = rawGet();
    if (!txt) return defaults();
    var data;
    try { data = JSON.parse(txt); } catch (e) { data = null; }
    if (!data || data.version !== 1) {
      try {
        if (available) {
          localStorage.removeItem(KEY);
          localStorage.setItem(BROKEN + 'last', txt);
        }
      } catch (e) {}
      return defaults();
    }
    return restore(data);
  }

  function restore(data) {
    var d = defaults();
    d.mastered = foldMap(data.mastered);
    d.needsPractice = foldMap(data.needsPractice);
    d.wrong = foldMap(data.wrong, function (a, b) {
      return (b.wrongCount || 0) > (a.wrongCount || 0) ? b : a;
    });
    if (data.stats && typeof data.stats === 'object') {
      ['totalCorrect', 'totalWrong', 'firstSeenAt', 'lastSeenAt'].forEach(function (key) {
        var value = data.stats[key];
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) d.stats[key] = Math.floor(value);
      });
      if (Array.isArray(data.stats.activeDays)) {
        var seenDays = {};
        d.stats.activeDays = data.stats.activeDays.filter(function (day) {
          if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || seenDays[day]) return false;
          seenDays[day] = true;
          return true;
        }).sort();
        if (d.stats.activeDays.length > 90) d.stats.activeDays = d.stats.activeDays.slice(d.stats.activeDays.length - 90);
      }
    }
    if (data.settings) {
      for (var k in d.settings) {
        if (Object.prototype.hasOwnProperty.call(data.settings, k)) d.settings[k] = data.settings[k];
      }
    }
    d.levels = copyLevels(data.levels, 9);
    d.divLevels = copyLevels(data.divLevels, 9);
    d.addLevels = copyLevels(data.addLevels, 6);
    d.subLevels = copyLevels(data.subLevels, 6);
    if (data.divWrong) d.divWrong = data.divWrong;
    if (data.divMastered) d.divMastered = data.divMastered;
    if (data.divNeedsPractice) d.divNeedsPractice = data.divNeedsPractice;
    if (data.addWrong) d.addWrong = data.addWrong;
    if (data.addMastered) d.addMastered = data.addMastered;
    if (data.addNeedsPractice) d.addNeedsPractice = data.addNeedsPractice;
    if (data.subWrong) d.subWrong = data.subWrong;
    if (data.subMastered) d.subMastered = data.subMastered;
    if (data.subNeedsPractice) d.subNeedsPractice = data.subNeedsPractice;
    if (data.topics && typeof data.topics === 'object' && !Array.isArray(data.topics)) {
      // 目录是课程清单；导航还没加载时用这份兜底，避免漏一门就丢掉进度。
      var topicIds = (MT.navigation && MT.navigation.courses)
        ? MT.navigation.courses.filter(function (c) { return c.topic !== 'basic'; }).map(function (c) { return c.id; })
        : ['mixed', 'length', 'money', 'angle', 'time', 'mass'];
      topicIds.forEach(function (id) {
        var src = data.topics[id];
        if (!src || typeof src !== 'object') return;
        var dest = { skills: {}, wrong: {}, range: src.range === 100 ? 100 : 20, lastSkill: '' };
        if (typeof src.lastSkill === 'string') dest.lastSkill = src.lastSkill;
        if (src.skills && typeof src.skills === 'object') {
          Object.keys(src.skills).forEach(function (key) {
            if (!/^[a-z]+$/.test(key)) return;
            var s = src.skills[key];
            if (!s || typeof s !== 'object') return;
            dest.skills[key] = {
              completed: Math.max(0, Math.floor(Number(s.completed) || 0)),
              clean: Math.max(0, Math.floor(Number(s.clean) || 0))
            };
          });
        }
        if (src.wrong && typeof src.wrong === 'object') {
          Object.keys(src.wrong).forEach(function (key) {
            var w = src.wrong[key];
            if (!w || !/^[a-z]+$/.test(w.skill) || !Number.isFinite(w.seed) || !Number.isInteger(w.seed)) return;
            // 仅保存重建题目所需的数据，不信任本地记录中的 HTML。
            dest.wrong[key] = {
              skill: w.skill, seed: w.seed >>> 0, range: w.range === 100 ? 100 : 20,
              wrongCount: Math.max(1, Math.floor(Number(w.wrongCount) || 1)),
              cleanStreak: w.cleanStreak === 1 ? 1 : 0,
              errorKind: typeof w.errorKind === 'string' ? w.errorKind : 'answer'
            };
          });
        }
        // 人民币趣味游戏的历史星级与轮次，需与课程进度一同恢复。
        if (id === 'money' && src.games && typeof src.games === 'object') {
          dest.games = {};
          Object.keys(src.games).forEach(function (key) {
            if (!/^[a-z]+$/.test(key)) return;
            var g = src.games[key];
            if (!g || typeof g !== 'object') return;
            dest.games[key] = {
              rounds: Math.max(0, Math.floor(Number(g.rounds) || 0)),
              bestStars: Math.max(0, Math.floor(Number(g.bestStars) || 0))
            };
          });
        }
        d.topics[id] = dest;
      });
    }
    if (Array.isArray(data.badges)) {
      d.badges = data.badges;
    }
    if (data.sky && typeof data.sky === 'object' && !Array.isArray(data.sky)) {
      if (MT.skyAdaptive && MT.skyAdaptive.normalizeProfile) {
        d.sky = MT.skyAdaptive.normalizeProfile(data.sky, d);
      } else {
        var sk = data.sky;
        if (MT.skyJunior) d.sky.junior=MT.skyJunior.restore(sk.junior);
        if (typeof sk.rating === 'number' && Number.isFinite(sk.rating)) d.sky.rating = Math.max(100, Math.min(1000, Math.round(sk.rating)));
        d.sky.tier = Math.max(1, Math.min(10, Math.floor((d.sky.rating - 100) / 90) + 1));
        if (typeof sk.placementLeft === 'number' && Number.isFinite(sk.placementLeft)) d.sky.placementLeft = Math.max(0, Math.min(5, Math.floor(sk.placementLeft)));
        if (sk.ratings && typeof sk.ratings === 'object') {
          SKY_DOMAINS.forEach(function (k) {
            if (typeof sk.ratings[k] === 'number' && Number.isFinite(sk.ratings[k])) d.sky.ratings[k] = Math.max(100, Math.min(1000, Math.round(sk.ratings[k])));
          });
        } else d.sky.ratings.addsub = d.sky.rating;
        ['mul','div'].forEach(function (op) {
          var n=sk.tableProgress && sk.tableProgress[op];
          if (Number.isSafeInteger(n)) d.sky.tableProgress[op]=Math.max(0,Math.min(60,n));
        });
        if (sk.placements && typeof sk.placements === 'object') {
          SKY_DOMAINS.forEach(function (k) {
            if (typeof sk.placements[k] === 'number' && Number.isFinite(sk.placements[k])) d.sky.placements[k] = Math.max(0, Math.min(5, Math.floor(sk.placements[k])));
          });
        } else d.sky.placements.addsub = d.sky.placementLeft;
        ['gems', 'bestIsland', 'bestStreak', 'totalFreed', 'crates'].forEach(function (k) {
          if (typeof sk[k] === 'number' && Number.isFinite(sk[k]) && sk[k] >= 0) d.sky[k] = Math.floor(sk[k]);
        });
        if (Array.isArray(sk.unlockedPets)) {
          d.sky.unlockedPets = sk.unlockedPets.filter(function (x, i, a) { return SKY_PETS.indexOf(x) !== -1 && a.indexOf(x) === i; });
          if (d.sky.unlockedPets.indexOf('bunny') === -1) d.sky.unlockedPets.unshift('bunny');
        }
        d.sky.pet = d.sky.unlockedPets.indexOf(sk.pet) !== -1 ? sk.pet : 'bunny';
        if (sk.petLevels && typeof sk.petLevels === 'object') {
          SKY_PETS.forEach(function (k) {
            if (typeof sk.petLevels[k] === 'number' && Number.isFinite(sk.petLevels[k])) d.sky.petLevels[k] = Math.max(1, Math.min(3, Math.floor(sk.petLevels[k])));
          });
        }
        if (Array.isArray(sk.unlockedHats)) {
          d.sky.unlockedHats = sk.unlockedHats.filter(function (x, i, a) { return SKY_HATS.indexOf(x) !== -1 && a.indexOf(x) === i; });
          if (d.sky.unlockedHats.indexOf('redcap') === -1) d.sky.unlockedHats.unshift('redcap');
        }
        d.sky.hat = d.sky.unlockedHats.indexOf(sk.hat) !== -1 ? sk.hat : 'redcap';
        if (Array.isArray(sk.unlockedTrails)) {
          d.sky.unlockedTrails = sk.unlockedTrails.filter(function (x, i, a) { return SKY_TRAILS.indexOf(x) !== -1 && a.indexOf(x) === i; });
          if (d.sky.unlockedTrails.indexOf('star') === -1) d.sky.unlockedTrails.unshift('star');
        }
        d.sky.trail = d.sky.unlockedTrails.indexOf(sk.trail) !== -1 ? sk.trail : 'star';
        if (SKY_SCOPES.indexOf(sk.taskScope) !== -1) d.sky.taskScope = sk.taskScope;
        d.sky.avatar = sk.avatar === 'dragon' ? 'dragon' : 'scout';
        d.sky.relaxMode = !!sk.relaxMode;
        if (Array.isArray(sk.skyWrong)) d.sky.skyWrong = sk.skyWrong.slice(0, 20);
        if (MT.skyDaily) d.sky.daily=MT.skyDaily.restore(sk.daily);
        if (Array.isArray(sk.quests)) d.sky.quests = sk.quests.slice(0, 3);
      }
    }
    return d;
  }

  function backup() {
    return JSON.stringify({ app: 'QiMath', version: 1, progress: MT.progress || load() }, null, 2);
  }

  function readBackup(text) {
    var data;
    if (typeof text !== 'string' || text.length > 2 * 1024 * 1024) throw new Error('请选择不超过 2 MB 的 QiMath 进度备份。');
    try {
      data = JSON.parse(text, function (key, value) {
        if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new Error('不安全的字段');
        return value;
      });
    } catch (e) { throw new Error('文件不是有效的 QiMath 进度备份。'); }
    function record(value) { return value && typeof value === 'object' && !Array.isArray(value); }
    function requireValid(ok) { if (!ok) throw new Error('备份格式或进度数据不正确，请选择从 QiMath 导出的 JSON 文件。'); }
    function number(value) { return Number.isSafeInteger(value) && value >= 0; }
    function numericRecord(value, allowed) {
      requireValid(record(value));
      Object.keys(value).forEach(function (key) {
        requireValid(allowed.indexOf(key) !== -1 && number(value[key]));
      });
    }
    requireValid(record(data) && data.app === 'QiMath' && data.version === 1 && record(data.progress));
    var p = data.progress, model = defaults();
    requireValid(p.version === 1);
    Object.keys(p).forEach(function (key) { requireValid(Object.prototype.hasOwnProperty.call(model, key)); });
    Object.keys(model).forEach(function (key) {
      if (key === 'version' || key === 'sky') return;
      requireValid(Array.isArray(model[key]) ? Array.isArray(p[key]) : record(p[key]));
    });
    if (p.sky !== undefined) {
      requireValid(record(p.sky));
      var skyAllowed = ['rating', 'tier', 'placementLeft', 'ratings', 'tiers', 'placements', 'tableProgress', 'junior', 'gems', 'bestIsland', 'bestStreak', 'totalFreed', 'pet', 'unlockedPets', 'petLevels', 'hat', 'unlockedHats', 'trail', 'unlockedTrails', 'crates', 'taskScope', 'avatar', 'daily', 'relaxMode', 'skyWrong', 'quests'];
      Object.keys(p.sky).forEach(function (k) { requireValid(skyAllowed.indexOf(k) !== -1); });
      if (p.sky.junior !== undefined) requireValid(MT.skyJunior && MT.skyJunior.valid(p.sky.junior));
      if (p.sky.rating !== undefined) requireValid(number(p.sky.rating) && p.sky.rating >= 100 && p.sky.rating <= 1000);
      if (p.sky.tier !== undefined) requireValid(number(p.sky.tier) && p.sky.tier >= 1 && p.sky.tier <= 10);
      if (p.sky.placementLeft !== undefined) requireValid(number(p.sky.placementLeft) && p.sky.placementLeft <= 5);
      ['gems', 'bestIsland', 'bestStreak', 'totalFreed', 'crates'].forEach(function (k) {
        if (p.sky[k] !== undefined) requireValid(number(p.sky[k]));
      });
      if (p.sky.pet !== undefined) requireValid(SKY_PETS.indexOf(p.sky.pet) !== -1);
      if (p.sky.hat !== undefined) requireValid(SKY_HATS.indexOf(p.sky.hat) !== -1);
      if (p.sky.trail !== undefined) requireValid(SKY_TRAILS.indexOf(p.sky.trail) !== -1);
      if (p.sky.taskScope !== undefined) requireValid(SKY_SCOPES.indexOf(p.sky.taskScope) !== -1);
      if (p.sky.daily != null) requireValid(MT.skyDaily && MT.skyDaily.valid(p.sky.daily));
      if (p.sky.avatar !== undefined) requireValid(['scout','dragon'].indexOf(p.sky.avatar) !== -1);
      if (p.sky.relaxMode !== undefined) requireValid(typeof p.sky.relaxMode === 'boolean');
      if (p.sky.unlockedPets !== undefined) {
        requireValid(Array.isArray(p.sky.unlockedPets));
        p.sky.unlockedPets.forEach(function (x) { requireValid(SKY_PETS.indexOf(x) !== -1); });
      }
      if (p.sky.unlockedHats !== undefined) {
        requireValid(Array.isArray(p.sky.unlockedHats));
        p.sky.unlockedHats.forEach(function (x) { requireValid(SKY_HATS.indexOf(x) !== -1); });
      }
      if (p.sky.unlockedTrails !== undefined) {
        requireValid(Array.isArray(p.sky.unlockedTrails));
        p.sky.unlockedTrails.forEach(function (x) { requireValid(SKY_TRAILS.indexOf(x) !== -1); });
      }
      if (p.sky.ratings !== undefined) {
        requireValid(record(p.sky.ratings));
        Object.keys(p.sky.ratings).forEach(function (k) { requireValid(SKY_DOMAINS.indexOf(k) !== -1 && number(p.sky.ratings[k]) && p.sky.ratings[k] >= 100 && p.sky.ratings[k] <= 1000); });
      }
      if (p.sky.tiers !== undefined) {
        requireValid(record(p.sky.tiers));
        Object.keys(p.sky.tiers).forEach(function (k) { requireValid(SKY_DOMAINS.indexOf(k) !== -1 && number(p.sky.tiers[k]) && p.sky.tiers[k] >= 1 && p.sky.tiers[k] <= 10); });
      }
      if (p.sky.tableProgress !== undefined) {
        numericRecord(p.sky.tableProgress,['mul','div']);
        requireValid(p.sky.tableProgress.mul<=60 && p.sky.tableProgress.div<=60);
      }
      if (p.sky.placements !== undefined) {
        requireValid(record(p.sky.placements));
        Object.keys(p.sky.placements).forEach(function (k) { requireValid(SKY_DOMAINS.indexOf(k) !== -1 && number(p.sky.placements[k]) && p.sky.placements[k] <= 5); });
      }
      if (p.sky.petLevels !== undefined) {
        requireValid(record(p.sky.petLevels));
        Object.keys(p.sky.petLevels).forEach(function (k) { requireValid(SKY_PETS.indexOf(k) !== -1 && number(p.sky.petLevels[k]) && p.sky.petLevels[k] >= 1 && p.sky.petLevels[k] <= 3); });
      }
      if (p.sky.quests !== undefined && p.sky.quests !== null) {
        var validQuestIds = ['q_freed', 'q_streak', 'q_soccer', 'q_bounty', 'q_gems', 'q_island'];
        requireValid(Array.isArray(p.sky.quests) && p.sky.quests.length <= 3);
        p.sky.quests.forEach(function (q) {
          requireValid(record(q) && validQuestIds.indexOf(q.id) !== -1 && (q.progress === undefined || number(q.progress)));
        });
      }
      if (p.sky.skyWrong !== undefined) {
        requireValid(Array.isArray(p.sky.skyWrong) && p.sky.skyWrong.length <= 20);
        p.sky.skyWrong.forEach(function (w) {
          requireValid(record(w) && typeof w.expr === 'string' && w.expr.length <= 40 && number(w.answer));
        });
      }
    }
    var statNumKeys = ['totalCorrect', 'totalWrong', 'firstSeenAt', 'lastSeenAt'];
    requireValid(record(p.stats));
    Object.keys(p.stats).forEach(function (key) {
      requireValid(statNumKeys.indexOf(key) !== -1 || key === 'activeDays');
    });
    statNumKeys.forEach(function (key) { requireValid(number(p.stats[key])); });
    if (p.stats.activeDays !== undefined) {
      requireValid(Array.isArray(p.stats.activeDays) && p.stats.activeDays.length <= 120);
      p.stats.activeDays.forEach(function (day) {
        requireValid(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day));
      });
    }
    Object.keys(p.settings).forEach(function (key) {
      requireValid(Object.prototype.hasOwnProperty.call(model.settings, key) && typeof p.settings[key] === typeof model.settings[key]);
      if (typeof p.settings[key] === 'string') requireValid(p.settings[key].length <= 200 && /^[a-zA-Z0-9_/#.\-]*$/.test(p.settings[key]));
    });
    p.badges.forEach(function (id) { requireValid(typeof id === 'string' && /^[a-z_]+$/.test(id)); });
    ['', 'div', 'add', 'sub'].forEach(function (prefix) {
      function field(name) { return prefix ? prefix + name : name.charAt(0).toLowerCase() + name.slice(1); }
      ['Mastered', 'NeedsPractice', 'Wrong'].forEach(function (name) {
        var map = p[field(name)];
        Object.keys(map).forEach(function (key) {
          requireValid(/^\d{1,2}[xd/+\-]\d{1,2}$/.test(key));
          if (name === 'Wrong') {
            numericRecord(map[key], ['wrongCount', 'rightStreak', 'lastAt', 'fromLevel']);
            requireValid(number(map[key].wrongCount) && map[key].wrongCount >= 1);
          } else requireValid(typeof map[key] === 'boolean');
        });
      });
      var levels = p[field('Levels')], count = prefix === 'add' || prefix === 'sub' ? 6 : 9;
      Object.keys(levels).forEach(function (key) {
        var level = levels[key];
        requireValid(/^[1-9]$/.test(key) && Number(key) <= count && record(level));
        requireValid(typeof level.unlocked === 'boolean' && typeof level.passed === 'boolean' && number(level.bestStars) && level.bestStars <= 3 && number(level.roundsPlayed));
      });
    });
    var topicIds = ['mixed', 'length', 'money', 'angle', 'time', 'mass'];
    Object.keys(p.topics).forEach(function (id) {
      var topic = p.topics[id];
      requireValid(topicIds.indexOf(id) !== -1 && record(topic) && record(topic.skills) && record(topic.wrong));
      requireValid((topic.range === 20 || topic.range === 100) && typeof topic.lastSkill === 'string' && /^[a-z]*$/.test(topic.lastSkill));
      Object.keys(topic.skills).forEach(function (key) {
        requireValid(/^[a-z]+$/.test(key));
        numericRecord(topic.skills[key], ['completed', 'clean']);
        requireValid(number(topic.skills[key].completed) && number(topic.skills[key].clean));
      });
      Object.keys(topic.wrong).forEach(function (key) {
        var wrong = topic.wrong[key];
        requireValid(/^[a-z0-9_:.-]+$/.test(key) && record(wrong) && typeof wrong.skill === 'string' && /^[a-z]+$/.test(wrong.skill));
        requireValid(number(wrong.seed) && wrong.seed <= 4294967295 && number(wrong.wrongCount) && number(wrong.cleanStreak));
        requireValid((wrong.range === 20 || wrong.range === 100) && (wrong.errorKind === undefined || (typeof wrong.errorKind === 'string' && /^(answer|order|calculation|unit|reading|help)$/.test(wrong.errorKind))));
      });
      if (topic.games !== undefined) {
        requireValid(id === 'money' && record(topic.games));
        Object.keys(topic.games).forEach(function (key) {
          requireValid(/^[a-z]+$/.test(key));
          numericRecord(topic.games[key], ['rounds', 'bestStars']);
          requireValid(number(topic.games[key].rounds) && number(topic.games[key].bestStars) && topic.games[key].bestStars <= 5);
        });
      }
    });
    return restore(p);
  }

  function importBackup(text) {
    var progress = readBackup(text);
    // 导入不能回退到内存模式；写入失败时保留原记录，并留下导入前的备份。
    if (!available) throw new Error('这个浏览器不能保存进度，暂时无法导入。');
    try {
      localStorage.setItem(KEY + '.before-import', backup());
      localStorage.setItem(KEY, JSON.stringify(progress));
    } catch (e) { throw new Error('进度未导入：浏览器存储空间不足或不允许保存。原进度仍保留。'); }
    if (timer) { clearTimeout(timer); timer = null; }
    MT.progress = progress;
  }

  var timer = null;

  function flush() {
    if (timer) { clearTimeout(timer); timer = null; }
    if (!MT.progress) return;
    MT.progress.stats.lastSeenAt = Date.now();
    try { rawSet(JSON.stringify(MT.progress)); } catch (e) {}
  }

  function save() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 150);
  }

  function reset() {
    MT.progress = defaults();
    try { if (available) localStorage.removeItem(KEY); } catch (e) {}
    flush();
  }

  MT.storage = {
    available: available,
    load: load,
    save: save,
    flush: flush,
    reset: reset,
    backup: backup,
    readBackup: readBackup,
    importBackup: importBackup,
    defaults: defaults
  };

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush();
  });
})(window.MT = window.MT || {});

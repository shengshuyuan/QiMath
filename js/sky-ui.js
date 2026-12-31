/**
 * [INPUT]: 读取 MT.skyJuniorUI 控件、MT.skyJunior 进度、MT.skyDaily 挑战、MT.skyTables 口诀、MT.skyAdaptive 阶段和 MT.skyModes 岛屿。
 * [OUTPUT]: 提供 MT.skyUI 玩法图标、选项分组、对战题卡、暂停与结算面板、装备目录与悬赏计算。
 * [POS]: 云海冒险视图，由 sky-game.js 绑定交互。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var PETS = [
    { id: 'bunny', name: '雪绒小兔', icon: '🐰', cost: 0, evoCosts: [0, 80, 180], perk: 'Lv.1 陪伴 · Lv.2 移速+8% · Lv.3 过岛+3💎' },
    { id: 'fox', name: '橙尾小狐狸', icon: '🦊', cost: 45, evoCosts: [0, 100, 220], perk: 'Lv.1 宝石+1 · Lv.2 宝石+2 · Lv.3 自动吸近处宝石' },
    { id: 'pup', name: '星际小汪', icon: '🐶', cost: 90, evoCosts: [0, 130, 260], perk: 'Lv.1 充能+8 · Lv.2 充能+14 · Lv.3 开局带 40% 能量' },
    { id: 'dragon', name: '翡翠小飞龙', icon: '🐲', cost: 160, evoCosts: [0, 180, 340], perk: 'Lv.1 WILD+2s · Lv.2 WILD+4s · Lv.3 连对3题回血' }
  ];

  var HATS = [
    { id: 'redcap', name: '初始装扮', icon: '🧢', cost: 0 },
    { id: 'astro', name: '星际宇航盔', icon: '👩‍🚀', cost: 55 },
    { id: 'wizard', name: '数学魔法帽', icon: '🧙', cost: 110 },
    { id: 'crown', name: '云海金王冠', icon: '👑', cost: 200 }
  ];

  var TRAILS = [
    { id: 'star', name: '星光尾迹', icon: '✨', cost: 0 },
    { id: 'rainbow', name: '彩虹尾迹', icon: '🌈', cost: 70 },
    { id: 'flame', name: '火焰尾迹', icon: '🔥', cost: 130 },
    { id: 'bolt', name: '雷电尾迹', icon: '⚡', cost: 210 }
  ];

  var QUEST_POOL = [
    { id: 'q_freed', title: '净化 12 个浮空岛目标', target: 12, reward: 25, metric: 'freed' },
    { id: 'q_streak', title: '达成 6 次连续答对', target: 6, reward: 30, metric: 'streak' },
    { id: 'q_soccer', title: '在射门岛踢进 4 球', target: 4, reward: 25, metric: 'soccer' },
    { id: 'q_bounty', title: '击败 2 只黄金错题悬赏', target: 2, reward: 35, metric: 'bounty' },
    { id: 'q_gems', title: '单局收集 30 颗蓝宝石', target: 30, reward: 25, metric: 'gems' },
    { id: 'q_island', title: '一口气闯到第 3 座岛', target: 3, reward: 40, metric: 'island' }
  ];

  var SVG_SPEAK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5.5a9.5 9.5 0 0 1 0 13"/></svg>';
  var SVG_BULB = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.3 1 2.3h6c0-1 .3-1.7 1-2.3A7 7 0 0 0 12 2z"/></svg>';
  var SVG_STAR = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 2.4l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.3l-5.9 3.2 1.2-6.6L2.5 9.3l6.6-.9z"/></svg>';
  var SVG_UP = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';

  function ensureQuests(profile) {
    // 永远按白名单 QUEST_POOL 重建 title/target/reward/metric，杜绝备份导入 XSS 注入
    var byId = {};
    QUEST_POOL.forEach(function (q) { byId[q.id] = q; });
    if (Array.isArray(profile.quests) && profile.quests.length === 3) {
      var rebuilt = [];
      for (var i = 0; i < 3; i++) {
        var raw = profile.quests[i];
        var def = raw && byId[raw.id];
        if (!def) break;
        var prog = typeof raw.progress === 'number' && isFinite(raw.progress) && raw.progress >= 0 ? Math.floor(raw.progress) : 0;
        rebuilt.push({ id: def.id, title: def.title, target: def.target, reward: def.reward, metric: def.metric, progress: Math.min(prog, def.target) });
      }
      if (rebuilt.length === 3) { profile.quests = rebuilt; return profile.quests; }
    }
    profile.quests = QUEST_POOL.slice(0, 3).map(function (q) {
      return { id: q.id, title: q.title, target: q.target, reward: q.reward, metric: q.metric, progress: 0 };
    });
    return profile.quests;
  }

  function advanceQuests(profile, metric, value, isMax) {
    var qs = ensureQuests(profile);
    var completed = [];
    for (var i = 0; i < qs.length; i++) {
      var q = qs[i];
      if (q.metric !== metric) continue;
      q.progress = isMax ? Math.max(q.progress || 0, value) : ((q.progress || 0) + value);
      if (q.progress >= q.target) {
        profile.gems += q.reward;
        completed.push(q.title + ' (+💎' + q.reward + ')');
        // 滚动刷新下一条悬赏任务
        var nextIdx = (QUEST_POOL.findIndex(function (x) { return x.id === q.id; }) + 3) % QUEST_POOL.length;
        var nextDef = QUEST_POOL[nextIdx];
        qs[i] = { id: nextDef.id, title: nextDef.title, target: nextDef.target, reward: nextDef.reward, metric: nextDef.metric, progress: 0 };
      }
    }
    return completed;
  }

  // 与场景共用配色。图标只做辨识，按钮文字提供无障碍名称。
  function modeIcon(id) {
    var drawings = {
      auto:'<path fill="#ffcf60" stroke="#ac6825" d="M5 13 22 8l19 5 17-5v43l-17 5-19-5-17 5Z"/><path fill="#fff0af" d="M9 16 22 12v35L9 51zm32 1 13-4v35l-13 4Z"/><path fill="#71c85f" d="m9 26 12-4 8 5-4 10-16 3Zm29 11 16-9v13l-8 5-8-3Z"/><path d="M13 45q8-17 16-8t14-6" stroke="#bd5323" fill="none" stroke-dasharray="3 5"/><path fill="#ff504b" stroke="#b7353d" d="M43 33Q23 10 43 6q20 4 0 27Z"/><circle fill="white" cx="43" cy="16" r="5"/>',
      critter:'<path fill="#ffcb42" stroke="#a46525" d="M21 19Q7 22 10 5l14 10m19 4q14 3 11-14L40 15"/><rect x="6" y="14" width="52" height="41" rx="14" stroke="#502c97" fill="#9554e6"/><path fill="#bf8bff" d="M10 29q0-12 12-12h20q12 0 12 12Z"/><g fill="white"><circle cx="21" cy="29" r="8"/><circle cx="43" cy="29" r="8"/></g><g fill="#271b56"><circle cx="23" cy="30" r="4"/><circle cx="41" cy="30" r="4"/><rect x="14" y="39" width="36" height="10" rx="5"/></g><path fill="#fff" d="M19 39h7l-3 7zm19 0h7l-4 7Z"/>',
      soccer:'<circle cx="32" cy="32" r="26" fill="#fff" stroke="#263a61"/><path fill="#b5d9ed" d="M9 41Q45 57 52 17A25 25 0 0 1 9 41"/><path fill="none" stroke="#597396" stroke-width="2" d="M32 30V11m0 19 22-5m-22 5L46 50M32 30 18 50m14-20-23-5"/><path fill="#23375c" d="m32 20 11 8-4 13H25l-4-13ZM21 9l11 5 11-5q-11-6-22 0ZM8 20l6 4-2 10-6 1Zm48 0-6 4 2 10 6 1ZM13 49l8-2 6 10Zm38 0-8-2-6 10Z"/>',
      crate:'<rect x="6" y="15" width="52" height="39" rx="6" fill="#a9471a" stroke="#8e401d"/><path fill="#ff9e24" stroke="#a65318" d="M5 32V22Q5 9 18 9h28q13 0 13 13v10Z"/><path stroke="#ffe877" stroke-width="6" d="M16 14v35m32-35v35M8 31h48"/><rect x="24" y="25" width="16" height="17" rx="4" fill="#ffdb4d" stroke="#ba620f"/><path stroke="#71381d" stroke-width="5" d="M32 31v5"/>',
      totem:'<rect x="11" y="11" width="42" height="46" rx="8" stroke="#364f7a" fill="#6384ad"/><rect x="15" y="17" width="32" height="35" rx="5" fill="#96b5d4"/><path fill="#83da44" stroke="#388544" d="M7 21Q8 6 20 7h25q9 0 12 14H34l-5 7-6-7Z"/><path stroke="#273664" d="M19 31h6m14 0h6M22 46h20"/><path fill="#d6f4ff" d="M31 26 26 40h10Z"/>',
      boss:'<path fill="#f7a323" stroke="#aa601d" d="M5 17 21 29 32 9l11 20 16-12-8 34H13Z"/><path fill="#ffe65c" d="m9 22 13 11 10-19 10 19 13-11-4 17H13Z"/><rect x="11" y="45" width="42" height="9" rx="4" fill="#ffdb46" stroke="#af691b"/><g fill="#fff7ad" stroke="#d58c18"><circle cx="6" cy="17" r="4"/><circle cx="32" cy="9" r="4"/><circle cx="58" cy="17" r="4"/></g><path fill="#fc4661" stroke="#ad334c" d="m32 26 6 8-6 8-6-8Z"/>',
      duel:'<circle cx="32" cy="32" r="21" fill="#2938af" stroke="#402791"/><circle cx="32" cy="30" r="18" fill="#17bcfa"/><circle cx="30" cy="27" r="13" fill="#76faff"/><circle cx="26" cy="23" r="7" fill="white"/><path fill="none" stroke="#fff4af" stroke-width="5" d="M51 20C83 10 31 53 6 47Q0 44 13 34"/><path fill="#fff39d" d="m50 0 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/>'
    };
    return '<svg aria-hidden="true" class="sky-emblem" viewBox="0 0 64 64" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">'+drawings[id]+'</svg>';
  }

  function buildShellHTML(profile, scope, isEmbedded) {
    var scopes = MT.skyAdaptive.TASK_SCOPES;
    var scopeButtons = Object.keys(scopes).map(function (k) {
      return '<button type="button" class="sky-pill' + (scope === k ? ' is-on' : '') + '" data-sky-scope="' + k + '">' + scopes[k].label + '</button>';
    }).join('');

    var modes = [{id:'auto',name:'冒险轮换'}].concat(MT.skyModes.MODES);
    // 让对战入口的键盘顺序与画面一致。
    modes.sort(function (a,b) { return Number(b.id==='duel')-Number(a.id==='duel'); });
    var modeButtons = modes.map(function (m) {
      var duel = m.id==='duel';
      var name = m.id==='boss' ? '巨像挑战岛' : m.name;
      return '<button type="button" class="sky-pill" data-sky-mode="'+m.id+'">'+
        modeIcon(m.id)+name+(duel ? '<small>答对反弹 · 超时扣心</small>' : '')+'</button>';
    }).join('');

    var tier = MT.skyAdaptive.getDomainTier(profile, scope);
    return '<div class="sky-shell' + (isEmbedded ? ' is-embedded' : '') + '" id="sky-shell" tabindex="-1" aria-label="云海冒险">' +
      '<div class="sky-stage" id="sky-stage"></div>' +
      '<div class="sky-labels" id="sky-labels"></div>' +

      '<div class="sky-hud-top" id="sky-hud-top" hidden>' +
        '<div class="sky-hud-row1">' +
          '<div class="sky-hearts" id="sky-hearts" role="img" aria-label="生命值"></div>' +
          '<div class="sky-progress-pill sky-progress-desktop">' +
            '<div class="sky-progress-title"><span id="sky-island-badge">第 1 岛 · 萌怪净化</span> · <span id="sky-tier-badge">Lv.' + tier + '</span></div>' +
            '<div class="sky-beans" id="sky-beans"></div>' +
            '<div class="duel-clock"><div><span>敌方蓄力</span><b role="timer"></b></div><i></i></div>' +
          '</div>' +
          '<div class="sky-hud-right">' +
            '<div class="sky-gems-pill">💎 <b id="sky-gems-num">' + profile.gems + '</b></div>' +
            '<button type="button" class="sky-icon-btn" id="sky-btn-pause" aria-label="暂停游戏" title="暂停游戏（Esc）" aria-haspopup="dialog"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><rect x="4" y="3" width="4" height="14" rx="2"/><rect x="12" y="3" width="4" height="14" rx="2"/></svg></button>' +
          '</div>' +
        '</div>' +
        '<div class="sky-guide" id="sky-guide" hidden>' +
          '<span class="sky-guide-avatar" aria-hidden="true">✨</span>' +
          '<span class="sky-guide-text" id="sky-guide-text"></span>' +
        '</div>' +
      '</div>' +

      '<div class="sky-toast" id="sky-toast" role="status" aria-live="polite" hidden></div>' +

      '<div class="duel-feedback" role="status"></div>' +
      '<div class="sky-hud-bottom" id="sky-hud-bottom" hidden>' +
        '<div class="sky-prompt-wrap">' +
          '<div class="sky-streak-banner" id="sky-streak-banner" hidden></div>' +
          '<div class="sky-hint-bar" id="sky-hint-bar" role="status" hidden></div>' +
          '<div class="sky-prompt-card" id="sky-prompt-card">' +
            '<div class="duel-chain" role="img"><span aria-hidden="true">★</span><span aria-hidden="true">★</span><span aria-hidden="true">★</span></div>' +
            '<button type="button" class="sky-card-btn" id="sky-btn-speak" aria-label="朗读算式" title="听算式">' + SVG_SPEAK + '</button>' +
            '<button type="button" class="sky-prompt-main" aria-controls="sky-keypad" aria-expanded="false" title="打开数字盘">' +
              '<span class="sky-prompt-expr" id="sky-prompt-expr" aria-live="polite">7 + ? = 15</span>' +
              '<span class="sky-prompt-sub" id="sky-prompt-sub">点数字牌直冲，或用方向键跑跳！</span>' +
            '</button>' +
            '<button type="button" class="sky-card-btn is-hint" id="sky-btn-hint" aria-controls="sky-hint-bar" aria-label="解题思路提示" title="看思路提示">' + SVG_BULB + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="duel-answers" role="group" aria-label="选择反击答案">' +
          ['A','S','D'].map(function (key) {
            return '<button type="button" aria-keyshortcuts="'+key+'"><kbd aria-hidden="true">'+key+'</kbd><b></b></button>';
          }).join('') +
        '</div>' +
        '<div class="sky-bottom-controls">' +
          '<div class="sky-timer-box" id="sky-timer-box">' +
            '<span class="sky-timer-val" id="sky-timer-val">1:00</span>' +
            '<span class="sky-timer-delta" id="sky-timer-delta" hidden>+4s</span>' +
          '</div>' +
          '<div class="sky-controls-right">' +
            '<button type="button" class="sky-wild-btn" id="sky-btn-wild" aria-label="释放 WILD 狂热技能">' +
              '<span class="sky-wild-ring" id="sky-wild-ring"></span>' +
              '<span class="sky-wild-text">WILD</span>' +
            '</button>' +
            '<div class="sky-action-row">' +
              '<button type="button" class="sky-act-btn is-attack" id="sky-btn-attack" aria-label="射门或冲刺">' + SVG_STAR + '</button>' +
              '<button type="button" class="sky-act-btn is-jump" id="sky-btn-jump" aria-label="跳跃">' + SVG_UP + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="sky-joy-zone" id="sky-joy-zone" hidden>' +
        '<div class="sky-joy-base" id="sky-joy-base"><div class="sky-joy-knob" id="sky-joy-knob"></div></div>' +
      '</div>' +

      '<div class="sky-keypad" id="sky-keypad" hidden>' +
        '<div class="sky-kp-head">' +
          '<span>⚡ 闪电心算（双倍能量）</span>' +
          '<b class="sky-kp-val" id="sky-kp-val">?</b>' +
          '<button type="button" class="sky-kp-close" id="sky-kp-close" aria-label="关闭数字盘">✕</button>' +
        '</div>' +
        '<div class="sky-kp-grid" id="sky-kp-grid"></div>' +
      '</div>' +

      '<div class="sky-overlay sky-overlay-lobby" id="sky-lobby">' +
        '<div class="sky-cover">' +
          (isEmbedded ? '' : '<button type="button" id="sky-btn-back-home">← 返回目录</button>') +
          '<h2>Wilder 的云海冒险</h2>' +
          '<div class="sky-avatars" role="group" aria-label="选择出战角色">' +
          '<button type="button" data-avatar="scout" aria-pressed="' + (profile.avatar!=='dragon') + '">🧢 探险家</button>' +
          '<button type="button" data-avatar="dragon" aria-pressed="' + (profile.avatar==='dragon') + '">🐲 小龙</button></div>' +
          '<p>算出答案，点数字牌，向下一座岛出发！</p>' +
        '</div>' +
        '<div class="sky-deck">' +
          '<div class="sky-setup">' + MT.skyJuniorUI.controls() +
            '<div class="sky-section-label">选择玩法<span id="sky-mode-tip" role="status"></span></div>' +
            '<div class="sky-pill-row" id="sky-mode-row" role="group" aria-label="选择玩法">' + modeButtons + '</div>' +
            '<div class="sky-section-label">练习内容<small id="sky-table-goal" role="status"></small></div>' +
            '<div class="sky-pill-row" id="sky-scope-row" role="group" aria-label="练习内容">' + scopeButtons + '</div>' +
            '<div class="sky-pace-row" role="group" aria-label="冒险计时">' +
              '<button type="button" class="sky-pill' + (!profile.relaxMode ? ' is-on' : '') + '" data-sky-pace="timed">限时挑战 · 60 秒</button>' +
              '<button type="button" class="sky-pill' + (profile.relaxMode ? ' is-on' : '') + '" data-sky-pace="relax">悠闲探索 · 不计时</button>' +
            '</div>' +
            '<div class="duel-pace" role="group" aria-label="每题作答时间">' +
              '<button type="button" class="sky-pill is-on" data-seconds="10">每题 10 秒</button>' +
              '<button type="button" class="sky-pill" data-seconds="15">每题 15 秒</button>' +
              '<button type="button" class="sky-pill" data-seconds="20" hidden>每题 20 秒</button>' +
              '<small>答错或超时扣一颗心，连对三题额外获得 2 颗宝石。</small>' +
            '</div>' +
            '<div class="sky-lobby-actions">' +
              '<button type="button" class="btn sky-start-btn" id="sky-btn-start">出发闯关 →</button>' +
              '<button type="button" class="btn btn-soft sky-camp-btn" id="sky-btn-camp">🎒 云海营地<span id="sky-crate-badge"></span></button>' +
            '</div>' +
            '<p class="sky-key-tip"><kbd>WASD</kbd> 或方向键移动　<kbd>空格</kbd> 跳跃　<kbd>J</kbd> 冲刺 / 射门</p>' +
          '</div>' +
          '<aside class="sky-record">' +
            '<div class="sky-section-label">我的冒险记录</div>' +
            '<div class="sky-stats-strip" id="sky-stats-strip"></div>' +
            '<div class="sky-quests-strip" id="sky-quests-strip"></div>' +
          '</aside>' +
        '</div>' +
      '</div>' +

      '<div class="sky-overlay" id="sky-camp" hidden>' +
        '<div class="sky-lobby-card">' +
          '<div class="sky-lobby-head">' +
            '<h3>🎒 Wilder 的云海营地 · 💎 <span id="sky-camp-gems">0</span></h3>' +
            '<button type="button" class="btn btn-soft" id="sky-camp-close">返回</button>' +
          '</div>' +
          '<div class="sky-crate-banner" id="sky-crate-banner" hidden></div>' +
          '<div class="sky-section"><div class="sky-section-label">跟宠伙伴（支持 Lv.1 → Lv.3 进化）</div><div class="sky-shop-grid" id="sky-shop-pets"></div></div>' +
          '<div class="sky-section"><div class="sky-section-label">冒险帽子</div><div class="sky-shop-grid" id="sky-shop-hats"></div></div>' +
          '<div class="sky-section"><div class="sky-section-label">奔跑尾迹</div><div class="sky-shop-grid" id="sky-shop-trails"></div></div>' +
        '</div>' +
      '</div>' +

      '<div class="sky-overlay" id="sky-modal" role="dialog" aria-modal="true" tabindex="-1" hidden>' +
        '<div class="sky-lobby-card sky-modal-card" id="sky-modal-body"></div>' +
      '</div>' +
    '</div>';
  }

  function nextGoalHint(profile) {
    var best = null;
    PETS.concat(HATS, TRAILS).forEach(function (it) {
      var owned = profile.unlockedPets.indexOf(it.id) !== -1 || profile.unlockedHats.indexOf(it.id) !== -1 || profile.unlockedTrails.indexOf(it.id) !== -1;
      if (!owned && it.cost > 0) {
        var gap = Math.max(0, it.cost - profile.gems);
        if (!best || gap < best.gap) best = { name: it.name, icon: it.icon, gap: gap };
      }
    });
    if (!best) return '所有基础装扮已集齐，快去把萌宠进化到 Lv.3 吧！';
    return best.gap === 0
      ? ('🎉 宝石够啦！现在就能去营地解锁 ' + best.icon + ' ' + best.name + '！')
      : ('再攒 💎 ' + best.gap + ' 就能解锁 ' + best.icon + ' ' + best.name + '！');
  }

  function renderQuestsHTML(profile) {
    function list(qs) {
      return '<div class="sky-quest-list">' + qs.map(function (q) {
        var pct = Math.min(100, Math.round(((q.progress || 0) / q.target) * 100));
        return '<div class="sky-quest-item' + (q.got ? ' is-complete' : '') + '"><div class="sky-quest-top"><span>' + q.title + ' · ' + q.progress + '/' + q.target +
          '</span><b>' + (q.got ? '✓ 已领' : '💎+' + q.reward) + '</b></div>' +
          '<div class="sky-quest-bar"><i style="width:' + pct + '%"></i></div></div>';
      }).join('') + '</div>';
    }
    var cards = MT.skyDaily.cards(profile);
    var claimed = cards.filter(function (q) { return q.got; }).length;
    return '<div class="sky-section-label">每日任务<small>'+claimed+' / '+cards.length+' 已完成</small></div>'+list(cards)+
      '<details class="sky-contracts"><summary>冒险悬赏</summary>'+list(ensureQuests(profile))+'</details>';
  }

  function tierChip(profile,scope,tier) {
    if (MT.skyJunior.active(profile)) {
      var j=profile.junior;
      var text=scope==='mul'||scope==='div' ? '点亮口诀 '+j[scope].length+'/45' : '二年级';
      return '<div class="sky-stat-chip"><span>'+text+'</span><b>'+MT.skyJunior.label(profile,scope)+'</b></div>';
    }
    var label = '当前段位';
    if (scope==='mul' || scope==='div') label = '掌握口诀 ' + MT.skyTables.count(scope) + '/' + MT.skyTables.total;
    return '<div class="sky-stat-chip"><span>'+label+'</span><b>Lv.'+tier+' '+MT.skyAdaptive.tierName(scope,tier)+'</b></div>';
  }

  function renderEndRunHTML(islandNum, runGems, profile, scope, reason, wrongs) {
    var tier = MT.skyAdaptive.getDomainTier(profile, scope);
    var title = reason === 'time' ? '时间到，冒险结束！' : reason === 'duel' ? '本场对战结束' : '本次冒险结束';
    // 同一算式只展示一次。保留原始作答记录供学习报告使用。
    var notes = new Map();
    (wrongs || []).forEach(function (w) {
      if (!notes.has(w.resolved)) notes.set(w.resolved,w);
    });
    var notesHTML = notes.size
      ? '<div class="sky-notes"><div class="sky-section-label">本局错题回顾</div>' +
        Array.from(notes.values()).slice(0,3).map(function (w) {
          return '<div class="sky-note-row"><b>' + w.resolved + '</b><small>' + w.hint + '</small></div>';
        }).join('') + '</div>'
      : reason === 'duel' ? '<div class="sky-notes">下一轮可以选每题 15 秒，先看算式，再选数字。</div>'
      : '<div class="sky-notes is-perfect">🌟 本局零失误！Wilder 的心算稳如泰山！</div>';

    return '<h3 class="sky-panel-title">' + title + '</h3>' +
      '<div class="sky-stats-strip">' +
        '<div class="sky-stat-chip"><span>'+(reason==='duel' ? '对战进度' : '抵达岛屿')+'</span><b>第 ' + islandNum + (reason==='duel' ? ' 战' : ' 岛')+'</b></div>' +
        '<div class="sky-stat-chip"><span>本局宝石</span><b>💎 +' + runGems + '</b></div>' +
        tierChip(profile,scope,tier) +
        '<div class="sky-stat-chip"><span>待开盲盒</span><b>🎁 ' + (profile.crates || 0) + ' 个</b></div>' +
      '</div>' +
      notesHTML +
      '<div class="sky-next-hook">' + nextGoalHint(profile) + '</div>' +
      '<div class="sky-lobby-actions">' +
        '<button type="button" class="btn sky-start-btn" id="sky-again-btn">🚀 再来一局</button>' +
        '<button type="button" class="btn btn-soft" id="sky-gocmp-btn">去营地</button>' +
        '<button type="button" class="btn btn-soft" id="sky-end-lobby">返回大厅</button>' +
      '</div>';
  }

  function renderCosmeticCards(list, ownedList, activeId, kind) {
    return list.map(function (item) {
      var owned = ownedList.indexOf(item.id) !== -1;
      var active = activeId === item.id;
      return '<div class="sky-shop-card' + (active ? ' is-active' : '') + '">' +
        '<div class="sky-shop-icon">' + item.icon + '</div>' +
        '<div class="sky-shop-name">' + item.name + '</div>' +
        '<button type="button" class="btn ' + (active ? 'btn-soft' : 'btn-main') + ' sky-shop-btn" data-buy-' + kind + '="' + item.id + '">' +
          (active ? '已装备' : owned ? '换上' : '💎 ' + item.cost + ' 解锁') + '</button>' +
      '</div>';
    }).join('');
  }

  function renderCamp(dom, profile, hooks) {
    dom.campGems.textContent = profile.gems;
    if (profile.crates > 0) {
      dom.crateBanner.hidden = false;
      dom.crateBanner.innerHTML = '<span>🎁 你有 <b>' + profile.crates + '</b> 个 Boss 云海盲盒未开启！</span>' +
        '<button type="button" class="btn sky-start-btn" id="sky-open-crate-btn">✨ 立即开箱！</button>';
      dom.crateBanner.querySelector('#sky-open-crate-btn').onclick = function () { openCrateWithAnim(dom, profile, hooks); };
    } else {
      dom.crateBanner.hidden = true;
    }

    dom.shopPets.innerHTML = PETS.map(function (item) {
      var owned = profile.unlockedPets.indexOf(item.id) !== -1;
      var active = profile.pet === item.id;
      var lv = (profile.petLevels && profile.petLevels[item.id]) || 1;
      var nextCost = lv < 3 ? item.evoCosts[lv] : 0;
      var evoBtn = owned && lv < 3
        ? '<button type="button" class="btn btn-soft sky-shop-btn" data-evo-pet="' + item.id + '">⬆ 进化 Lv.' + (lv + 1) + ' (💎' + nextCost + ')</button>'
        : (owned ? '<span class="sky-max-tag">🌟 已满阶 Lv.3</span>' : '');
      return '<div class="sky-shop-card' + (active ? ' is-active' : '') + '">' +
        '<div class="sky-shop-icon">' + item.icon + '</div>' +
        '<div class="sky-shop-name">' + item.name + (owned ? ' Lv.' + lv : '') + '</div>' +
        '<div class="sky-shop-perk">' + item.perk + '</div>' +
        '<button type="button" class="btn ' + (active ? 'btn-soft' : 'btn-main') + ' sky-shop-btn" data-buy-pet="' + item.id + '">' +
          (active ? '已跟随' : owned ? '带它出战' : '💎 ' + item.cost + ' 解锁') + '</button>' + evoBtn +
      '</div>';
    }).join('');

    dom.shopHats.innerHTML = renderCosmeticCards(HATS, profile.unlockedHats, profile.hat, 'hat');
    dom.shopTrails.innerHTML = renderCosmeticCards(TRAILS, profile.unlockedTrails, profile.trail, 'trail');

    dom.shopPets.onclick = function (e) {
      var b = e.target.closest('[data-buy-pet]');
      if (b) { buyOrEquip('pet', b.dataset.buyPet, PETS, profile, dom, hooks); return; }
      var ev = e.target.closest('[data-evo-pet]');
      if (ev) evolvePet(ev.dataset.evoPet, profile, dom, hooks);
    };
    dom.shopHats.onclick = function (e) {
      var b = e.target.closest('[data-buy-hat]');
      if (b) buyOrEquip('hat', b.dataset.buyHat, HATS, profile, dom, hooks);
    };
    dom.shopTrails.onclick = function (e) {
      var b = e.target.closest('[data-buy-trail]');
      if (b) buyOrEquip('trail', b.dataset.buyTrail, TRAILS, profile, dom, hooks);
    };
  }

  function buyOrEquip(kind, id, list, profile, dom, hooks) {
    var item = list.filter(function (x) { return x.id === id; })[0];
    if (!item) return;
    var key = kind === 'pet' ? 'unlockedPets' : kind === 'hat' ? 'unlockedHats' : 'unlockedTrails';
    if (profile[key].indexOf(id) === -1) {
      if (profile.gems < item.cost) {
        hooks.toast('还差 ' + (item.cost - profile.gems) + ' 颗蓝宝石，再去闯关收集吧！', 'warn');
        if (MT.sound) MT.sound.play('wrong');
        return;
      }
      profile.gems -= item.cost;
      profile[key].push(id);
      if (MT.sound) MT.sound.play('win');
    } else if (MT.sound) MT.sound.play('click');
    profile[kind] = id;
    hooks.onChanged();
    renderCamp(dom, profile, hooks);
  }

  function evolvePet(petId, profile, dom, hooks) {
    var item = PETS.filter(function (x) { return x.id === petId; })[0];
    if (!item) return;
    profile.petLevels = profile.petLevels || { bunny: 1, fox: 1, pup: 1, dragon: 1 };
    var lv = profile.petLevels[petId] || 1;
    if (lv >= 3) return;
    var cost = item.evoCosts[lv];
    if (profile.gems < cost) { hooks.toast('进化需要 💎' + cost + '，再去闯两座岛吧！', 'warn'); return; }
    profile.gems -= cost;
    profile.petLevels[petId] = lv + 1;
    profile.pet = petId;
    hooks.onChanged();
    if (MT.sound) MT.sound.play('win');
    if (MT.confetti) MT.confetti.burst();
    hooks.toast('✨ ' + item.name + ' 进化到 Lv.' + (lv + 1) + '！获得光环与更强技能！', 'up');
    renderCamp(dom, profile, hooks);
  }

  // Boss 云海盲盒 1.2s 抖动揭晓演出（有概率直接开出未解锁帽子/尾迹，或 60~95 蓝宝石！）
  function openCrateWithAnim(dom, profile, hooks) {
    if (!(profile.crates > 0)) return;
    profile.crates--;
    dom.openPanel(
      '<div class="sky-crate-anim"><div class="sky-crate-box">🎁</div><h3>云海盲盒正在开启…</h3></div>');
    if (MT.sound) MT.sound.play('wild');
    setTimeout(function () {
      if (!dom.modalBody || !dom.modalBody.isConnected) return;
      var lockedHats = HATS.filter(function (h) { return profile.unlockedHats.indexOf(h.id) === -1; });
      var lockedTrails = TRAILS.filter(function (t) { return profile.unlockedTrails.indexOf(t.id) === -1; });
      var rewardHTML = '';
      if (lockedHats.length && Math.random() < 0.45) {
        var h = lockedHats[0];
        profile.unlockedHats.push(h.id);
        profile.hat = h.id;
        rewardHTML = '<div class="sky-crate-prize">' + h.icon + '</div><h3>🎉 抽中稀有帽子：' + h.name + '！</h3>';
      } else if (lockedTrails.length && Math.random() < 0.5) {
        var tr = lockedTrails[0];
        profile.unlockedTrails.push(tr.id);
        profile.trail = tr.id;
        rewardHTML = '<div class="sky-crate-prize">' + tr.icon + '</div><h3>🎉 抽中炫酷尾迹：' + tr.name + '！</h3>';
      } else {
        var bonus = 60 + Math.floor(Math.random() * 36);
        profile.gems += bonus;
        rewardHTML = '<div class="sky-crate-prize">💎</div><h3>🎉 开出超大宝石袋：+' + bonus + ' 蓝宝石！</h3>';
      }
      hooks.onChanged();
      if (MT.sound) MT.sound.play('win');
      if (MT.confetti) MT.confetti.burst();
      dom.openPanel(rewardHTML + '<div class="sky-lobby-actions"><button type="button" class="btn sky-start-btn" id="sky-crate-ok">太棒啦！收下奖励</button></div>');
      dom.modalBody.querySelector('#sky-crate-ok').onclick = function () {
        renderCamp(dom, profile, hooks);
        dom.closePanel(dom.crateBanner.hidden ? dom.campClose : dom.crateBanner.querySelector('button'));
      };
    }, 1150);
  }

  function renderPauseHTML(islandNum, runGems, fighting) {
    return '<h3 class="sky-panel-title">'+(fighting ? '对战暂停' : '冒险暂停')+'</h3>' +
      '<p class="sky-modal-sub">第 ' + islandNum + (fighting ? ' 战' : ' 岛') + '　·　本局已获 💎 ' + runGems + '</p>' +
      '<div class="sky-lobby-actions">' +
        '<button type="button" class="btn sky-start-btn" id="sky-resume-btn">'+(fighting ? '继续对战' : '继续冒险')+'</button>' +
        '<button type="button" class="btn btn-soft" id="sky-restart-btn">重新开局</button>' +
        '<button type="button" class="btn btn-soft" id="sky-quit-btn">返回大厅</button>' +
      '</div>';
  }

  function renderRestHTML() {
    return '<h3>👀 云海护眼补给站</h3>' +
      '<p class="sky-modal-sub">Wilder 已经专心玩了 25 分钟啦！向窗外远处看看绿树或蓝天 20 秒，眨眨眼喝口水，倒计时结束就能领 💎 50 蓝宝石！</p>' +
      '<div class="sky-lobby-actions">' +
        '<button type="button" class="btn sky-start-btn" id="sky-rest-claim" disabled>望远休息中（20 秒）…</button>' +
      '</div>';
  }

  function renderLobbyStatsHTML(profile, scope) {
    var tier = MT.skyAdaptive.getDomainTier(profile, scope);
    return tierChip(profile,scope,tier) +
      '<div class="sky-stat-chip"><span>最高岛屿</span><b>第 ' + Math.max(1, profile.bestIsland) + ' 岛</b></div>' +
      '<div class="sky-stat-chip"><span>蓝宝石</span><b>💎 ' + profile.gems + '</b></div>' +
      '<div class="sky-stat-chip"><span>最高连对</span><b>🔥 ' + profile.bestStreak + '</b></div>';
  }

  MT.skyUI = {
    PETS: PETS,
    HATS: HATS,
    TRAILS: TRAILS,
    QUEST_POOL: QUEST_POOL,
    ensureQuests: ensureQuests,
    advanceQuests: advanceQuests,
    buildShellHTML: buildShellHTML,
    renderLobbyStatsHTML: renderLobbyStatsHTML,
    renderQuestsHTML: renderQuestsHTML,
    renderEndRunHTML: renderEndRunHTML,
    renderPauseHTML: renderPauseHTML,
    renderRestHTML: renderRestHTML,
    renderCamp: renderCamp,
    nextGoalHint: nextGoalHint
  };
})(window.MT = window.MT || {});

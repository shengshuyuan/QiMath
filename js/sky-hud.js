/**
 * [INPUT]: 读取 MT.skyJuniorUI 学习范围、sky-ui.js 的节点、答题回调、游戏状态、MT.skyAdaptive 练习阶段、MT.skyJunior 和 MT.skyTables 口诀目标。
 * [OUTPUT]: MT.skyHUD.create 返回当前视图的节点、弹窗焦点与反馈方法。
 * [POS]: 同步大厅角色、任务、题卡、数字盘、跳跃提示、目标和半程装备与怪物战术选择。判题和计时由 sky-game.js 驱动。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  function fmtTime(sec) {
    var s = Math.max(0, Math.ceil(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function cacheDom(root) {
    function q(id) { return root.querySelector('#' + id); }
    var dom = {
      shell: q('sky-shell'), stage: q('sky-stage'), labels: q('sky-labels'),
      hudTop: q('sky-hud-top'), hudBottom: q('sky-hud-bottom'),
      hearts: q('sky-hearts'), guide: q('sky-guide'), guideText: q('sky-guide-text'),
      islandBadge: q('sky-island-badge'), tierBadge: q('sky-tier-badge'), beans: q('sky-beans'),
      gemsNum: q('sky-gems-num'), btnPause: q('sky-btn-pause'), toast: q('sky-toast'),
      timerBox: q('sky-timer-box'), timerVal: q('sky-timer-val'), timerDelta: q('sky-timer-delta'),
      streakBanner: q('sky-streak-banner'), promptCard: q('sky-prompt-card'), promptMain: root.querySelector('.sky-prompt-main'),
      promptExpr: q('sky-prompt-expr'), promptSub: q('sky-prompt-sub'),
      btnSpeak: q('sky-btn-speak'), btnHint: q('sky-btn-hint'), hintBar: q('sky-hint-bar'),
      btnWild: q('sky-btn-wild'), wildRing: q('sky-wild-ring'),
      btnAttack: q('sky-btn-attack'), btnJump: q('sky-btn-jump'),
      joyZone: q('sky-joy-zone'), joyBase: q('sky-joy-base'), joyKnob: q('sky-joy-knob'),
      keypad: q('sky-keypad'), kpVal: q('sky-kp-val'), kpGrid: q('sky-kp-grid'), kpClose: q('sky-kp-close'),
      lobby: q('sky-lobby'), statsStrip: q('sky-stats-strip'), questsStrip: q('sky-quests-strip'),
      scopeRow: q('sky-scope-row'), modeRow: q('sky-mode-row'),
      btnStart: q('sky-btn-start'), btnCamp: q('sky-btn-camp'), crateBadge: q('sky-crate-badge'),
      btnBackHome: q('sky-btn-back-home'),
      camp: q('sky-camp'), campGems: q('sky-camp-gems'), campClose: q('sky-camp-close'),
      crateBanner: q('sky-crate-banner'), shopPets: q('sky-shop-pets'), shopHats: q('sky-shop-hats'), shopTrails: q('sky-shop-trails'),
      modal: q('sky-modal'), modalBody: q('sky-modal-body')
    };
    var btns = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'];
    dom.kpGrid.innerHTML = btns.map(function (ch) {
      var cls = ch === '✓' ? ' is-ok' : ch === '⌫' ? ' is-del' : '';
      return '<button type="button" class="sky-kp-btn' + cls + '" data-kp="' + ch + '">' + ch + '</button>';
    }).join('');
    // 所有覆盖层使用同一套焦点规则，开箱等待和护眼倒计时也能接住焦点。
    dom.openPanel = function (html) {
      dom.modalBody.innerHTML = html;
      var heading = dom.modalBody.querySelector('h3');
      heading.id = heading.id || 'sky-panel-title';
      dom.modal.setAttribute('aria-labelledby',heading.id);
      dom.modal.hidden = false;
      dom.modalBody.scrollTop = 0;
      (dom.modalBody.querySelector('button:enabled') || dom.modal).focus({preventScroll:true});
      Array.from(dom.shell.children).forEach(function (el) {
        if (el!==dom.modal) el.inert=true;
      });
    };
    dom.closePanel = function (target) {
      if (dom.modal.hidden) return;
      dom.modal.hidden = true;
      Array.from(dom.shell.children).forEach(function (el) { el.inert=false; });
      if (target) target.focus({preventScroll:true});
    };
    dom.modal.onkeydown = function (e) {
      var exit = dom.modal.querySelector('#sky-resume-btn, #sky-end-lobby, #sky-crate-ok');
      if (e.key==='Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (exit && !e.repeat) exit.click();
      }
      if (e.key!=='Tab') return;
      var buttons = Array.from(dom.modal.querySelectorAll('button:enabled'));
      e.preventDefault();
      if (buttons.length) {
        var index = buttons.indexOf(document.activeElement);
        buttons[(index+(e.shiftKey ? -1 : 1)+buttons.length)%buttons.length].focus();
      }
    };
    dom.lobby.querySelectorAll('.sky-pill').forEach(function (button) {
      button.setAttribute('aria-pressed',String(button.classList.contains('is-on')));
    });
    dom.camp.onkeydown = function (e) {
      if (e.key==='Escape' && dom.modal.hidden) dom.campClose.click();
    };
    return dom;
  }

  function create(root, S, getProfile, GOALS_PER_ISLAND, handleAnswer) {
    var dom = cacheDom(root);
    var lastHearts, lastBeans, selected;
    var system = window.matchMedia('(prefers-reduced-motion: reduce)');
    var effects = new Set();

    function reduced() {
      return system.matches || !!(MT.progress && MT.progress.settings && MT.progress.settings.reduceMotion === 'on');
    }

    function play(el, frames, duration, delay) {
      if (!el || !el.animate || reduced()) return;
      var fx = el.animate(frames, { duration: duration, delay: delay || 0, easing: 'ease-out' });
      effects.add(fx);
      fx.onfinish = fx.oncancel = function () { effects.delete(fx); };
    }

    function select(target) {
      if (target === selected) return;
      if (selected) selected.entity.tag.el.classList.remove('is-targeted');
      selected = target;
      if (target) target.entity.tag.el.classList.add('is-targeted');
    }

    function reset() {
      select(null);
      effects.forEach(function (fx) { fx.cancel(); });
      effects.clear();
      dom.shell.classList.remove('is-paused');
      dom.streakBanner.hidden = dom.timerDelta.hidden = dom.toast.hidden = true;
      dom.promptCard.classList.remove('is-solved');
    }

    function toggleKeypad(open) {
      if (open && (!S.question || !S.inGame || S.paused || S.gateTransition || (S.modeState && S.modeState.locked))) return;
      S.keypadOpen = !!open;
      S.keypadValue = '';
      dom.promptMain.setAttribute('aria-expanded',String(S.keypadOpen));
      if (!open && dom.keypad.contains(document.activeElement)) dom.promptMain.focus({preventScroll:true});
      dom.keypad.hidden = !S.keypadOpen;
      if (dom.kpVal) dom.kpVal.textContent = '?';
    }

    // 修复逐位试探漏洞：需点 ✓ 或按回车统一判定（杜绝只凭长度试错）
    function handleKeypadInput(ch) {
      if (!S.question || !S.inGame || S.paused || S.gateTransition || (S.modeState && S.modeState.locked)) return;
      if (ch === '⌫') {
        S.keypadValue = S.keypadValue.slice(0, -1);
        dom.kpVal.textContent = S.keypadValue || '?';
        return;
      }
      if (ch === '✓') {
        if (!S.keypadValue.length) return;
        var num = parseInt(S.keypadValue, 10);
        var ok = num === S.question.answer;
        S.keypadValue = '';
        dom.kpVal.textContent = '?';
        handleAnswer(num, ok, true);
        return;
      }
      if (S.keypadValue.length < 3) {
        S.keypadValue += ch;
        dom.kpVal.textContent = S.keypadValue;
      }
    }

    function guide() {
      var guide = S.modeDef.guide;
      if (S.modeDef.id === 'boss' && MT.skyJunior.relaxed(getProfile())) guide = '跳过红圈得 2 颗宝石。悠闲模式碰圈不扣心！';
      if (!S.renderer.webgl && (S.modeDef.id === 'critter' || S.modeDef.id === 'boss')) guide = '点正确的数字牌，击碎水晶！';
      dom.guideText.textContent = guide;
      dom.guide.hidden = false;
      clearTimeout(S._guideTimer);
      S._guideTimer = setTimeout(function () { if (dom.guide) dom.guide.hidden = true; }, 4500);
    }

    var cue = '';
    function ringCue() {
      var state = S.modeState, ring = state.shock;
      var ready = !state.locked && ring.active && !ring.hitThisWave &&
        ring.previousGap > 0 && ring.previousGap <= (ring.bonus ? 3.5 : 3);
      var next = ready ? 'jump' : ring.bonus && ring.rewarded ? 'charged' : '';
      if (next === cue) return;
      cue = next;
      dom.btnJump.classList.toggle('is-ready',ready);
      if (!state.locked) {
        dom.promptSub.textContent = ready ? '现在按 ↑ 跳！' : cue === 'charged'
          ? '金环到手！答对额外 +3 💎' : actionTip();
      }
    }

    function actionTip() {
      if (S.modeDef.id==='totem' && S.player.totemLit) return '再跳对一座图腾，多得 3 颗宝石';
      if (S.question.rescue) return '🐰 答对昨天的错题，救出小兔！';
      if (S.question.isRetry) return '再试一次，慢慢算';
      if (S.question.isBounty) return '⭐ 悬赏题，答对双倍宝石';
      if (S.modeDef.id === 'totem' && S.islandFreed<GOALS_PER_ISLAND-1) return '可选挑战 · 连跳两座正确图腾 +3 💎';
      if (S.modeDef.id === 'soccer') return '点击球门数字牌射门';
      if (S.renderer.webgl && S.modeDef.id === 'critter') return '跳过金环再答对，额外 +3 💎';
      if (S.renderer.webgl && S.modeDef.id === 'boss') return '按 ↑ 跳过红圈，首次 +2 💎';
      return '点数字牌直冲，或跑跳撞击！';
    }

    function question() {
      cue = '';
      dom.btnJump.classList.remove('is-ready');
      dom.hintBar.hidden = true;
      dom.promptExpr.textContent = S.question.expr;
      dom.promptSub.textContent = actionTip();
      if (S.keypadOpen) dom.kpVal.textContent = '?';
      select(null);
      dom.streakBanner.hidden = true;
      dom.promptCard.classList.remove('is-solved');
      play(dom.promptExpr, [{opacity: 0.4, translate: '0 6px'}, {opacity: 1, translate: '0 0'}], 190);
      renderHUD();
    }

    function reward(item, text) {
      dom.btnJump.classList.remove('is-ready');
      select(null);
      dom.streakBanner.textContent = text;
      dom.streakBanner.hidden = false;
      dom.hintBar.hidden = true;
      dom.promptCard.classList.add('is-solved');
      dom.promptExpr.textContent = S.question.resolved;
      dom.promptSub.textContent = S.islandFreed === GOALS_PER_ISLAND ? '石门已打开' : '本岛进度 ' + S.islandFreed + ' / ' + GOALS_PER_ISLAND;
      if (reduced()) return;
      var pill = dom.gemsNum.parentNode;
      var from = (item ? item.entity.tag.el : dom.promptExpr).getBoundingClientRect();
      var to = pill.getBoundingClientRect();
      var x = from.left + from.width / 2 - to.left - to.width / 2;
      var y = from.top + from.height / 2 - to.top - to.height / 2;
      // 以宝石栏为终点。复用三个装饰节点，切题时无需回收。
      if (!pill.querySelector('.sky-spark')) {
        for (var i = 0; i < 3; i++) {
          var spark = document.createElement('i');
          spark.className = 'sky-spark';
          spark.setAttribute('aria-hidden', 'true');
          pill.appendChild(spark);
        }
      }
      pill.querySelectorAll('.sky-spark').forEach(function (el, n) {
        play(el, [
          { translate: x+'px '+y+'px', opacity: 0, scale: '0.4' },
          { translate: (x*0.84+22*(n-1))+'px '+(y*0.7-22)+'px', opacity: 1, scale: '1.25', offset: 0.32 },
          { translate: '0 0', opacity: 0.9, scale: '0.6' }
        ], 390, n*48);
      });
      play(pill, {scale: ['1','1.14','1']}, 185, 405);
      play(dom.beans.children[S.islandFreed-1], {scale: ['0.6','1.45','1']}, 300);
    }

    function retry(item, protectedHit) {
      select(null);
      play(item ? item.entity.tag.el : dom.kpVal, {translate: ['0','-5px','4px','-2px','0']}, 260);
      if (!protectedHit) play(dom.hearts.children[S.hearts], {scale: ['1.3','0.65','1']}, 320);
    }

    function renderHUD() {
      var p = getProfile();
      var tier = MT.skyAdaptive.getDomainTier(p, S.scope);
      var heartsHTML = '';
      for (var h = 0; h < S.maxHearts; h++) heartsHTML += '<span class="sky-heart' + (h < S.hearts ? ' is-full' : ' is-empty') + '">❤</span>';
      if (heartsHTML !== lastHearts) {
        dom.hearts.innerHTML = lastHearts = heartsHTML;
        dom.hearts.setAttribute('aria-label','剩余生命 '+S.hearts+' / '+S.maxHearts);
      }

      var beansHTML = '';
      for (var b = 0; b < GOALS_PER_ISLAND; b++) beansHTML += '<span class="sky-bean' + (b < S.islandFreed ? ' is-lit' : '') + '"></span>';
      if (beansHTML !== lastBeans) {
        dom.beans.innerHTML = lastBeans = beansHTML;
        if (S.islandFreed < GOALS_PER_ISLAND/2) {
          var marker = dom.beans.children[GOALS_PER_ISLAND/2-1];
          marker.classList.add('is-gift');
          marker.title = S.preferredMode==='duel' ? '答对三题，选择战术' : '答对三题，挑一件装备';
        }
      }
      dom.islandBadge.textContent = '第 ' + S.islandNum + ' 岛 · ' + (S.modeDef ? S.modeDef.name : '');
      dom.tierBadge.textContent = MT.skyJunior.active(p) ? MT.skyJunior.label(p,S.scope) : 'Lv.' + tier + ' ' + MT.skyAdaptive.tierName(S.scope,tier);
      if (S.player.gift) dom.tierBadge.textContent = S.player.gift === 'shield' ? '🛡 护盾 ×1' : '💎 每题 +3';
      dom.gemsNum.textContent = p.gems;

      dom.timerVal.textContent = MT.skyJunior.relaxed(p) ? '🌱 悠闲' : fmtTime(S.timeLeft);
      dom.timerBox.classList.toggle('is-urgent', !MT.skyJunior.relaxed(p) && S.timeLeft <= 10 && S.wildLeft <= 0);
      dom.timerBox.classList.toggle('is-frozen', S.wildLeft > 0);

      var ready = S.wildCharge >= 100 && S.wildLeft <= 0;
      dom.btnWild.classList.toggle('is-ready', ready);
      dom.wildRing.style.setProperty('--pct', (S.wildLeft > 0 ? 100 : S.wildCharge) + '%');
    }

    function flashTimerDelta(text) {
      dom.timerDelta.textContent = text;
      dom.timerDelta.className = 'sky-timer-delta ' + (text.charAt(0) === '+' ? 'is-plus' : 'is-minus');
      dom.timerDelta.hidden = false;
      clearTimeout(S._deltaTimer);
      S._deltaTimer = setTimeout(function () { if (dom.timerDelta) dom.timerDelta.hidden = true; }, 950);
    }

    function showToast(text, kind) {
      dom.toast.textContent = text;
      dom.toast.className = 'sky-toast is-' + (kind || 'up');
      dom.toast.hidden = false;
      clearTimeout(S._toastTimer);
      S._toastTimer = setTimeout(function () { if (dom.toast) dom.toast.hidden = true; }, 2600);
    }

    function pause(paused) {
      dom.shell.classList.toggle('is-paused', paused);
      effects.forEach(function (fx) { if (paused) fx.pause(); else fx.play(); });
    }

    function offer(next) {
      S.paused = true;
      pause(true);
      dom.toast.hidden = dom.guide.hidden = true;
      var panel = dom.modalBody, battle = S.preferredMode==='duel';
      dom.openPanel('<section class="sky-supply">' +
        '<small>第 ' + S.islandNum + (battle ? ' 战' : ' 岛') + '　✦　已过半程</small><h3 id="sky-gift-title">选一件冒险装备</h3>' +
        '<div class="sky-gifts">' +
        '<button type="button" data-gift="shield"><svg viewBox="0 0 88 88" aria-hidden="true">' +
        '<path fill="#147bb8" stroke="#164476" stroke-width="4" d="M44 5 78 18Q78 67 44 82Q10 67 10 18Z"/>' +
        '<path fill="#64e4ff" stroke="#dffbff" stroke-width="4" d="M44 12 70 23Q69 57 44 72Q19 57 18 23Z"/>' +
        '<path fill="#238cda" d="M44 15 68 24Q66 56 44 69Z"/><path fill="white" d="M44 22 49 35 62 41 49 46 44 60 39 46 26 41 39 35Z"/></svg>' +
        '<strong>泡泡护盾</strong><span>抵挡一次扣心</span></button>' +
        '<button type="button" data-gift="star"><svg viewBox="0 0 88 88" aria-hidden="true">' +
        '<path fill="#ffc940" stroke="#b05412" stroke-linejoin="round" stroke-width="5" d="M44 5 56 29 82 33 63 52 68 79 44 66 20 79 25 52 6 33 32 29Z"/>' +
        '<path fill="#fff6ad" d="M44 10 44 44 11 35 33 32Z"/><path fill="#ff922b" d="M44 44 77 35 60 51 65 74 44 63Z"/>' +
        '<path fill="#fff" d="M44 23 51 39 65 43 50 48 44 61 38 48 23 43 38 39Z"/></svg>' +
        '<strong>寻宝星</strong><span>每答对一题 +3 💎</span></button></div>' +
        '<p>再答对 3 题 · 装备仅本'+(battle ? '场' : '岛')+'有效</p></section>');
      var buttons = panel.querySelectorAll('[data-gift]');
      if (battle) {
        var tactic=S.modeState.tactic, attack=buttons[1];
        panel.querySelector('small').textContent='第 '+S.islandNum+' 战　·　♥ × '+S.hearts+'　·　还差 3 球';
        panel.querySelector('h3').textContent=tactic.cue;
        panel.querySelector('p').textContent='计时已暂停 · 选一种战术，仅本场有效';
        buttons[0].querySelector('span').textContent='答错或超时，挡一次伤害';
        attack.dataset.gift=tactic.id;
        attack.querySelector('strong').textContent=tactic.name;
        attack.querySelector('span').textContent=tactic.effect;
        if (tactic.id!=='star') {
          attack.querySelector('svg').innerHTML=tactic.id==='fire' ?
            '<path fill="#fc5926" stroke="#ac3021" stroke-width="4" stroke-linejoin="round" d="M41 5Q70 21 61 42L72 31C87 54 70 81 44 82C13 82 6 51 21 32L28 44Q45 29 41 5Z"/>' +
            '<path fill="#ffbd27" d="M47 24Q68 45 54 55L68 49Q70 73 44 78Q19 75 22 50L32 58Q45 48 47 24Z"/>' +
            '<path fill="#fff7a3" d="M45 46Q50 61 58 64Q56 76 44 77Q27 74 34 60L38 65Z"/>' :
            '<path fill="#7059bf" stroke="#35276c" stroke-width="4" d="M21 39H67V77H21Z"/>' +
            '<g fill="#9b8afb" stroke="#372878" stroke-width="3.5"><rect x="11" y="18" width="17" height="31" rx="7"/><rect x="27" y="9" width="18" height="39" rx="8"/><rect x="44" y="8" width="18" height="40" rx="8"/><rect x="61" y="14" width="16" height="36" rx="7"/><rect x="12" y="36" width="36" height="20" rx="9"/></g>' +
            '<rect x="15" y="60" width="59" height="17" rx="5" fill="#ffcd38" stroke="#843f26" stroke-width="4"/><path fill="#fff8a6" d="M23 64H65V68H23Z"/>';
        }
      }
      buttons.forEach(function (button, i) {
        button.onkeydown = function (e) {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            buttons[1-i].focus();
          }
        };
        button.onclick = function () {
          if (!S.paused || !dom.modal.contains(button)) return;
          S.player.gift = button.dataset.gift;
          dom.closePanel(dom.btnPause);
          panel.innerHTML = '';
          S.paused = false;
          pause(false);
          next();
          if (MT.sound) MT.sound.play('gem');
          S.renderer.burstParticles(S.player.x,1,S.player.z,i ? 0xffca3a : 0x59edff,14);
        };
      });
    }

    function bindLobby(saveProfile,renderLobbyStats,duel) {
      MT.skyJuniorUI.mount(S,dom,function () {
        renderLobbyStats();
        duel.lobby();
        saveProfile();
      });
      dom.scopeRow.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-sky-scope]');
        if (!btn) return;
        S.scope = btn.dataset.skyScope;
        var p=getProfile();
        if (MT.skyJunior.active(p)) p.junior.scope=S.scope;
        else p.taskScope=S.scope;
        saveProfile();
        MT.skyHUD.syncPills(dom.scopeRow, 'skyScope', S.scope);
        renderLobbyStats();
        duel.lobby();
        if (MT.sound) MT.sound.play('click');
      });

      dom.modeRow.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-sky-mode]');
        if (!btn) return;
        S.preferredMode = btn.dataset.skyMode;
        duel.lobby();
        if (MT.sound) MT.sound.play('click');
      });

      dom.lobby.addEventListener('click', function (e) {
        var pace = e.target.closest('[data-sky-pace]');
        if (!pace) return;
        var p = getProfile();
        if (MT.skyJunior.active(p)) p.junior.relax=pace.dataset.skyPace==='relax';
        else p.relaxMode=pace.dataset.skyPace==='relax';
        saveProfile();
        MT.skyHUD.syncPills(dom.lobby.querySelector('.sky-pace-row'),'skyPace',pace.dataset.skyPace);
        if (MT.sound) MT.sound.play('click');
      });

    }
    function bindAvatar(saveProfile) {
      dom.lobby.querySelector('.sky-avatars').onclick = function (e) {
        var button=e.target.closest('[data-avatar]');
        if (!button) return;
        getProfile().avatar=button.dataset.avatar;
        this.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b===button)); });
        saveProfile();
      };
    }
    function lobbyStats(saveProfile) {
      var p = getProfile(), previous=p.daily;
      dom.statsStrip.innerHTML = MT.skyUI.renderLobbyStatsHTML(p, S.scope);
      var isTable = S.scope==='mul' || S.scope==='div';
      var goal = dom.lobby.querySelector('#sky-table-goal');
      goal.textContent = '';
      if (MT.skyJunior.active(p)) goal.textContent=MT.skyJunior.label(p,S.scope);
      else if (isTable && MT.skyAdaptive.getDomainTier(p,S.scope)<=7) {
        goal.textContent = MT.skyTables.count(S.scope) < MT.skyTables.required
          ? '表内练习目标 · 掌握 '+MT.skyTables.required+' 条口诀' : '口诀已达标，继续完成表内练习';
      }
      var expanded = dom.questsStrip.querySelector('details[open]');
      dom.questsStrip.innerHTML = MT.skyUI.renderQuestsHTML(p);
      if (expanded) dom.questsStrip.querySelector('details').open=true;
      if (p.daily!==previous) saveProfile();
      dom.crateBadge.textContent = p.crates > 0 ? (' 🎁' + p.crates) : '';
    }
    return { dom: dom, bindLobby:bindLobby, bindAvatar:bindAvatar, lobbyStats:lobbyStats, render: renderHUD, toast: showToast, delta: flashTimerDelta,
      toggleKeypad:toggleKeypad, keypadInput:handleKeypadInput,
      guide: guide, ringCue: ringCue, select: select, question: question, reward: reward, retry: retry, reset: reset,
      reduced: reduced, pause: pause, offer: offer };
  }

  function syncPills(row, dataKey, val) {
    var kids = row.querySelectorAll('.sky-pill');
    kids.forEach(function (button) {
      var selected = button.dataset[dataKey] === val;
      button.classList.toggle('is-on',selected);
      button.setAttribute('aria-pressed',String(selected));
    });
  }

  MT.skyHUD = { syncPills: syncPills, create: create, fmtTime: fmtTime };
})(window.MT);

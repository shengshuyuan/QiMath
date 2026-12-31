/**
 * [INPUT]: 依赖 MT.skyJunior 的小龙保护和分组提示、sky-duel-art.js、skyModes、skyHUD、skyRenderer 与题目选项。
 * [OUTPUT]: MT.skyDuel 提供半程战术、卡题练习、针对性再战、玩法提示、光球回合时钟、答题锁、触盾声、敌方血量和对战输入。
 * [POS]: sky-game.js 接收命中事件并结算。动画只读取回合，不自行扣心。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var enemies = ['紫角兽', '金焰兽', '巨像王'];
  var tactics = [
    {id:'star', name:'夺回宝石', cue:'紫角兽吞下了宝石', effect:'每答对一题，多得 3 颗宝石', icon:'💎'},
    {id:'fire', name:'借火反击', cue:'金焰兽正在聚火', effect:'连对 2 题，额外 +9 💎', icon:'🔥'},
    {id:'quake', name:'震退重拳', cue:'巨像王举起双拳', effect:'答对后，末两题各加 3 秒', icon:'✊'}
  ];

  // 火种只看选卡后的相邻两次作答。跨战连击、学力评分和普通岛装备不参与。
  function resolveTactic(state, gift, correct, finalHit) {
    if (state.spent) return 0;
    if (gift==='quake' && correct) {
      state.spent = true;
      state.extra = 3;
    }
    if (gift==='fire') {
      // 最后一球只能释放已有火种，不能再提示下一次反击。
      state.ember = correct && (!finalHit || state.ember) ? (state.ember||0)+1 : 0;
      if (state.ember===2) {
        state.spent = true;
        state.ember = 0;
        return 9;
      }
    }
    return 0;
  }

  var impactAt = 0.54;
  var keys = ['KeyA','KeyS','KeyD'];

  function round(seconds) {
    return { limit:seconds, left:seconds, phase:'aim', age:0, guardAt:0.18, impactAt:impactAt };
  }

  // 点击和到期都必须先抢到同一把答题锁。命中帧才结算。
  function commit(turn, index, correct, streak) {
    if (turn.phase !== 'aim') return false;
    turn.phase = 'flight';
    turn.index = index;
    turn.correct = correct;
    turn.combo = correct && (streak+1)%3 === 0;
    turn.age = 0;
    return true;
  }

  function advance(turn, dt) {
    if (turn.phase === 'aim') {
      var before = turn.left;
      turn.left = Math.max(0,before-dt);
      if (!turn.left) {
        commit(turn,-1,false,0);
        return 'timeout';
      }
      if (before > 3 && turn.left <= 3) return 'warning';
    } else if (turn.phase === 'flight') {
      var previous = turn.age;
      turn.age += dt;
      if (turn.age >= turn.impactAt) {
        turn.phase = 'impact';
        return 'impact';
      }
      if (turn.correct && previous < turn.guardAt && turn.age >= turn.guardAt) return 'parry';
    } else if (turn.phase === 'impact') {
      turn.age += dt;
      if (turn.age >= turn.impactAt + (turn.telegraph || turn.special || turn.practice ? 1.15 : turn.combo ? 0.86 : 0.67)) {
        turn.phase = 'done';
        return 'done';
      }
    }
  }

  function create(S,hud,goals,hooks) {
    var dom = hud.dom, root = dom.shell;
    var bar = root.querySelector('.duel-clock'), digits = bar.querySelector('b');
    var label = bar.querySelector('span'), feedback = root.querySelector('.duel-feedback');
    var answers = Array.from(root.querySelectorAll('.duel-answers button'));
    var speed = root.querySelector('.duel-pace');
    var chain = root.querySelector('.duel-chain');
    function comboMeter(count) {
      chain.setAttribute('aria-label','三连击进度 '+count+' / 3');
      Array.from(chain.children).forEach(function (star,i) { star.classList.toggle('lit',i<count); });
    }
    var junior, seconds = 10, lastKey = -1, turn, enemy, view;
    var art = MT.skyDuelArt;
    var misses, practice, rehearsed, timeouts, mistakes, review;
    function setPace(value) {
      seconds=value;
      MT.skyHUD.syncPills(speed,'seconds',String(seconds));
      lobby();
    }
    function rematch(restart) {
      var again=dom.modalBody.querySelector('#sky-again-btn');
      function option(text, action) {
        var button=document.createElement('button');
        button.type='button';
        button.className='btn btn-soft duel-replay';
        button.textContent=text;
        button.onclick=action;
        again.parentNode.insertBefore(button,again);
      }
      again.textContent='原速再战 · '+seconds+' 秒';
      var notes=dom.modalBody.querySelector('.sky-notes');
      if (notes && !mistakes) notes.textContent='先看算式，再选数字。下次可以试试泡泡护盾。';
      if (timeouts>=2 && seconds===10) option('15 秒再战',function () {setPace(15);restart();});
      if (mistakes>=2 && review) option('再练这类题',function () {restart(review);});
    }
    function sound(id) { if (MT.sound) MT.sound.play(id); }

    var tips = {
      auto:'轮流挑战五座岛', critter:'选对数字，净化萌怪', soccer:'选对球门，射门得分',
      crate:'撞开正确的宝箱', totem:'跳上正确的数字台', boss:'击碎水晶，破除护盾', duel:'每题限时，连续反击'
    };
    function lobby() {
      var enabled = S.preferredMode === 'duel';
      var on=MT.skyJunior.active(MT.progress.sky);
      if (on!==junior) {
        junior=on;
        seconds=on ? 20 : 10;
        speed.querySelector('[data-seconds="20"]').hidden=!on;
        speed.querySelector('small').textContent=on ? '每题第一次答错或超时，小龙帮你挡住。再错才扣心。' :
          '答错或超时扣一颗心，连对三题额外获得 2 颗宝石。';
        dom.modeRow.querySelector('[data-sky-mode="duel"] small').textContent=on ? '小龙守护 · 6 题一战' : '答对反弹 · 超时扣心';
        MT.skyHUD.syncPills(speed,'seconds',String(seconds));
      }
      dom.lobby.classList.toggle('select-duel',enabled);
      dom.lobby.querySelector('#sky-mode-tip').textContent = tips[S.preferredMode] || tips.auto;
      dom.lobby.querySelector('.sky-cover p').textContent = enabled ?
        '看准算式，选对答案，把光球弹回去！' : '算出答案，点数字牌，向下一座岛出发！';
      dom.btnStart.textContent = enabled ? '开始对战 →' : '出发闯关 →';
      if (enabled) {
        var summary = document.createElement('small');
        summary.textContent=(junior && S.scope==='all'?'综合复习':MT.skyAdaptive.TASK_SCOPES[S.scope].label)+' · 每题 '+seconds+' 秒';
        dom.btnStart.appendChild(summary);
      }
      MT.skyHUD.syncPills(dom.modeRow,'skyMode',S.preferredMode);
    }
    speed.onclick = function (e) {
      var button = e.target.closest('[data-seconds]');
      if (!button) return;
      setPace(Number(button.dataset.seconds));
      sound('click');
    };

    function setup() {
      lastKey = -1;
      var r = S.renderer;
      r.clearModeObjects();
      root.classList.remove('duel-crossing');
      if (S.islandNum===1) { timeouts=mistakes=0; review=null; }
      enemy = (S.islandNum-1)%enemies.length;
      r.greeting = false;
      S.player.x = -2.85;
      S.player.z = 0.36;
      S.player.ry = -2.22;
      view = art.build(r,enemy);
      r.duelView = view;
      return {duel:true, tactic:tactics[enemy], modeId:'duel', locked:true, targets:[], critters:[view.foe], time:0};
    }

    function health() {
      dom.islandBadge.textContent = '第 '+S.islandNum+' 战 · '+enemies[enemy];
      dom.tierBadge.textContent = (goals-S.islandFreed)+' / '+goals;
      if (S.player.gift) dom.tierBadge.textContent += S.player.gift==='shield' ? ' 🛡' : S.modeState.tactic.icon;
    }

    function begin(retry) {
      if (!retry) { misses=0; rehearsed=false; }
      var state=S.modeState;
      practice=misses>=2 && !rehearsed;
      turn = round(seconds+(state.extra||0));
      turn.ember=!!state.ember;
      dom.promptCard.classList.toggle('is-practice',practice);
      turn.preview=S.islandFreed===goals/2-1;
      turn.practice=practice;
      view.turn = turn;
      S.lastTs = 0;
      feedback.textContent = '';
      feedback.className = 'duel-feedback';
      root.classList.remove('duel-hurt','duel-hit');
      answers.forEach(function (button,i) {
        button.disabled = false;
        button.className = '';
        button.querySelector('b').textContent = S.question.choices[i];
      });
      if (lastKey>=0 && (document.activeElement===document.body || document.activeElement===root)) {
        answers[lastKey].focus({preventScroll:true});
      }
      lastKey=-1;
      comboMeter(S.streak%3);
      bar.removeAttribute('data-phase');
      dom.promptExpr.classList.toggle('duel-long', S.question.expr.length>10);
      dom.promptSub.textContent = S.streak%3===2 ? '再答对一次，三连击额外 +2 💎' :
        S.question.isBounty ? '悬赏题 · 答对双倍宝石' : '选对数字，把光球弹回去';
      if (turn.preview) dom.promptSub.textContent='再答对 1 题，选择战术';
      if (S.player.gift==='fire' && !state.spent) dom.promptSub.textContent=state.ember ?
        '🔥 已接住火种，再答对一次就能反击' : S.islandFreed===goals-1 ? '再答对 1 题就赢了' : '连对 2 题，借火反击';
      if (S.player.gift==='quake') dom.promptSub.textContent=state.extra ? '重拳已破 · 本题多 3 秒' : '答对这一题，震退重拳';
      if (S.player.gift==='star') dom.promptSub.textContent='夺回宝石 · 每次命中额外 +3 💎';
      if (S.player.gift==='shield') dom.promptSub.textContent='泡泡护盾 · 可挡一次伤害';
      if (S.question.rescue) dom.promptSub.textContent='🐰 答对昨天的错题，救出小兔！';
      if (practice) {
        MT.skyJunior.hint(S.question,dom.hintBar);
        dom.promptSub.textContent='练习一次，不扣心、不计分';
      }
      health();
      countdown();
    }

    function countdown() {
      if (practice) {
        label.textContent='跟着提示试一试';
        digits.textContent='练习';
        bar.style.setProperty('--left',1);
        bar.classList.remove('urgent');
        return;
      }
      var remaining = Math.ceil(turn.left);
      if (turn.shown !== remaining) {
        turn.shown = remaining;
        digits.textContent = remaining+' 秒';
        bar.classList.toggle('urgent',remaining<=3);
        label.textContent = remaining<=3 ? '即将命中' : '敌方蓄力';
      }
      bar.style.setProperty('--left',turn.left/turn.limit);
    }

    function launch() {
      lastKey=answers.indexOf(document.activeElement);
      if (lastKey>=0) root.focus({preventScroll:true});
      answers.forEach(function (button,i) {
        button.disabled = true;
        if (i===turn.index) button.className = turn.correct ? 'right' : 'wrong';
      });
      turn.dragon=!practice && !turn.correct && MT.skyJunior.guard(S);
      turn.blocked=turn.dragon || (!turn.correct && S.player.gift==='shield');
      turn.special=!practice && turn.correct && !S.modeState.spent &&
        (turn.ember || S.player.gift==='quake');
      turn.telegraph=!practice && turn.preview && turn.correct;
      S.modeState.thinkMs = (turn.limit-turn.left)*1000;
      bar.classList.remove('urgent');
      bar.dataset.phase=turn.correct ? 'counter' : 'danger';
      digits.textContent = turn.combo ? '三连击' : turn.correct ? '已格挡' : '未格挡';
      dom.promptSub.textContent = turn.correct ? '反击光球正在飞向对手' : '准备再次挑战';
      label.textContent = turn.correct ? '反击' : turn.index<0 ? '超时' : '敌方出击';
      bar.style.setProperty('--left',1);
      feedback.textContent = turn.correct ? (turn.combo ? '三连爆发！' : '反弹！') :
        turn.index<0 ? '时间到！' : '没挡住！';
      feedback.className = 'duel-feedback ' + (turn.correct ? 'counter' : 'danger');
      if (turn.blocked || practice) {
        bar.dataset.phase='counter';
        digits.textContent=practice ? '练习' : turn.dragon ? '小龙' : '护盾';
        label.textContent=practice ? '再试一遍' : turn.dragon ? '小龙守护' : '护盾展开';
        feedback.className='duel-feedback counter';
        feedback.textContent=practice ? '练习' : turn.dragon ? '小龙守护！' : '护盾展开';
      }
      sound(turn.correct ? 'dash' : 'wave');
    }

    function choose(i) {
      if (!S.inGame || S.paused || S.gateTransition || !S.modeState.duel) return;
      if (commit(turn,i,S.question.choices[i]===S.question.answer,S.streak)) launch();
    }
    answers.forEach(function (button,i) { button.onclick = function () { choose(i); }; });

    function key(e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var index = keys.indexOf(e.code);
      if (index < 0) return;
      e.preventDefault();
      if (!e.repeat) choose(index);
    }

    function impact() {
      if (practice) {
        rehearsed=true;
        feedback.textContent=turn.correct ? '学会了！' : '再试一次';
        dom.promptSub.textContent='接下来正式反击';
        sound(turn.correct ? 'parry' : 'click');
        return;
      }
      var blocked=turn.blocked;
      if (!turn.correct) {
        misses++;
        if (turn.index<0) timeouts++;
        else { mistakes++; review=S.question; }
      }
      S.modeState.counterBonus=resolveTactic(S.modeState,S.player.gift,turn.correct,S.islandFreed===goals-1);
      var gain = S.runGems;
      if (turn.index < 0) {
        // 超时重试不算独立掌握，也不把未提交的答案写进错题本。
        if (S.question.op==='mul' || S.question.op==='div') S.question.isRetry=true;
        S.streak = 0;
        if (!MT.skyJunior.protect(S)) MT.skyModes.takeHit(S);
        if (junior) {
          MT.skyJunior.miss(S.session);
          S.question.isRetry=true;
          MT.skyJunior.hint(S.question,dom.hintBar);
        }
        hud.render();
        hud.retry(null,blocked);
        sound(blocked ? 'parry' : 'hurt');
      } else {
        hooks.answer(S.question.choices[turn.index],turn.correct,false,null);
      }
      turn.defeated = S.islandFreed===goals;
      comboMeter(turn.combo ? 3 : S.streak%3);
      label.textContent=turn.correct ? '反击命中' : turn.dragon ? '小龙格挡' : blocked ? '护盾格挡' : '受到攻击';
      digits.textContent=turn.correct ? S.streak+' 连对' : blocked ? '安全' : '−1 ♥';
      dom.promptExpr.classList.toggle('duel-long',dom.promptExpr.textContent.length>10);
      health();
      root.classList.add(turn.correct || blocked ? 'duel-hit' : 'duel-hurt');
      feedback.textContent = turn.correct ? (turn.defeated ? '击破！' : '命中！')+'  💎 +'+(S.runGems-gain) :
        turn.dragon ? '小龙挡住啦！' : blocked ? '盾碎了，没掉心' : '−1 ♥';
      dom.promptSub.textContent = turn.correct ? (turn.defeated ? '对手已击败！' : '答对了！') : '再试一次，还是这道题';
      if (turn.telegraph) {
        feedback.textContent=S.modeState.tactic.cue;
        dom.promptSub.textContent='准备选择战术';
      } else if (turn.special) {
        feedback.textContent=turn.ember ? '借火反击！ +9 💎' : '重拳击破！';
        dom.promptSub.textContent=turn.defeated ? '反击制胜！' : turn.ember ? '反击成功' : '接下来每题多 3 秒';
        sound('surge');
      } else if (!turn.defeated && S.modeState.ember) feedback.textContent='接住火种！';
      art.hit(S.renderer,turn,hud.reduced());
    }

    function tick(dt,quiet) {
      var event = practice && turn.phase==='aim' ? null : advance(turn,turn.phase==='aim' ? dt : Math.min(dt,0.05));
      if (turn.phase==='aim' || event==='timeout') countdown();
      if (event==='warning') sound('click');
      if (event==='timeout') launch();
      if (event==='parry') {
        if (!quiet) S.renderer.strikeAt = S.renderer.time;
        sound(turn.combo ? 'surge' : 'parry');
      }
      if (event==='impact') impact();
      if (event==='done') {
        if (!S.hearts) { hooks.end('duel'); return; }
        if (turn.defeated) {
          S.renderer.duelView = null;
          root.classList.add('duel-crossing');
          hooks.clear();
          dom.islandBadge.textContent = enemies[enemy]+' 已击败';
          return;
        }
        if (practice) {
          dom.hintBar.hidden=true;
          begin(true);
        } else if (turn.correct) {
          if (S.islandFreed===goals/2) { hud.offer(hooks.next); return; }
          hooks.next();
        } else {
          S.questionStartAt = performance.now();
          S.firstMoveAt = 0;
          begin(true);
        }
      }
      S.modeState.time += dt;
      S.renderer.update(Math.min(dt,0.05),S.player,quiet);
    }

    return { rematch:rematch, setup:setup, begin:begin, tick:tick, key:key, lobby:lobby };
  }

  MT.skyDuel = { resolveTactic:resolveTactic, create:create, round:round, commit:commit, advance:advance };
})(window.MT);

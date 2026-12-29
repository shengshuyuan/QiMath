/**
 * [INPUT]: 依赖 sky-duel-art.js、skyModes、skyHUD、skyRenderer 与题目选项。
 * [OUTPUT]: MT.skyDuel 提供光球回合时钟、答题锁、敌方血量和对战输入。
 * [POS]: sky-game.js 接收命中事件并结算。动画只读取回合，不自行扣心。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var enemies = ['紫角兽', '金焰兽', '巨像王'];
  var impactAt = 0.54;
  var keys = ['KeyA','KeyS','KeyD'];

  function round(seconds) {
    return { limit:seconds, left:seconds, phase:'aim', age:0, impactAt:impactAt };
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
      turn.age += dt;
      if (turn.age >= turn.impactAt) {
        turn.phase = 'impact';
        return 'impact';
      }
    } else if (turn.phase === 'impact') {
      turn.age += dt;
      if (turn.age >= turn.impactAt + (turn.combo ? 0.86 : 0.67)) {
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
    var seconds = 10, turn, enemy, view;
    var art = MT.skyDuelArt;
    function sound(id) { if (MT.sound) MT.sound.play(id); }

    function lobby() {
      var enabled = S.preferredMode === 'duel';
      dom.lobby.classList.toggle('select-duel',enabled);
      dom.btnStart.textContent = enabled ? '开始对战 →' : '出发闯关 →';
      MT.skyHUD.syncPills(dom.modeRow,'skyMode',S.preferredMode);
    }
    speed.onclick = function (e) {
      var button = e.target.closest('[data-seconds]');
      if (!button) return;
      seconds = Number(button.dataset.seconds);
      MT.skyHUD.syncPills(speed,'seconds',String(seconds));
    };

    function setup() {
      var r = S.renderer;
      r.clearModeObjects();
      root.classList.remove('duel-crossing');
      enemy = (S.islandNum-1)%enemies.length;
      r.greeting = false;
      S.player.x = -2.85;
      S.player.z = 0.36;
      S.player.ry = -2.22;
      view = art.build(r,enemy);
      r.duelView = view;
      return {duel:true, modeId:'duel', locked:true, targets:[], critters:[view.foe], time:0};
    }

    function health() {
      dom.islandBadge.textContent = '第 '+S.islandNum+' 战 · '+enemies[enemy];
      dom.tierBadge.textContent = (goals-S.islandFreed)+' / '+goals;
      if (S.player.gift) dom.tierBadge.textContent += S.player.gift==='shield' ? ' 🛡' : ' ⭐';
    }

    function begin() {
      turn = round(seconds);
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
      dom.promptExpr.classList.toggle('duel-long', S.question.expr.length>10);
      dom.promptSub.textContent = S.streak%3===2 ? '再答对一次，三连击额外 +2 💎' :
        S.question.isBounty ? '悬赏题 · 答对双倍宝石' : '选对数字，把光球弹回去';
      health();
      countdown();
    }

    function countdown() {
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
      answers.forEach(function (button,i) {
        button.disabled = true;
        if (i===turn.index) button.className = turn.correct ? 'right' : 'wrong';
      });
      S.modeState.thinkMs = (turn.limit-turn.left)*1000;
      digits.textContent = turn.combo ? '三连击' : turn.correct ? '已格挡' : '未格挡';
      dom.promptSub.textContent = turn.correct ? '反击光球正在飞向对手' : '准备再次挑战';
      label.textContent = turn.correct ? '反击' : turn.index<0 ? '超时' : '敌方出击';
      feedback.textContent = turn.correct ? (turn.combo ? '三连爆发！' : '反弹！') :
        turn.index<0 ? '时间到！' : '没挡住！';
      feedback.className = 'duel-feedback ' + (turn.correct ? 'counter' : 'danger');
      sound(turn.correct ? (turn.combo ? 'wild' : 'dash') : 'wave');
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
      var blocked = !turn.correct && S.player.gift==='shield';
      var gain = S.runGems;
      if (turn.index < 0) {
        // 超时只影响战斗，不能把没提交的答案写进错题本。
        S.streak = 0;
        MT.skyModes.takeHit(S);
        hud.render();
        hud.retry(null,blocked);
        sound(blocked ? 'gem' : 'wrong');
      } else {
        hooks.answer(S.question.choices[turn.index],turn.correct,false,null);
      }
      turn.defeated = S.islandFreed===goals;
      dom.promptExpr.classList.toggle('duel-long',dom.promptExpr.textContent.length>10);
      health();
      root.classList.add(turn.correct ? 'duel-hit' : 'duel-hurt');
      feedback.textContent = turn.correct ? (turn.defeated ? '击破！' : '命中！')+'  💎 +'+(S.runGems-gain) :
        blocked ? '护盾格挡！' : '−1 ♥';
      dom.promptSub.textContent = turn.correct ? S.streak+' 连对' : '再试一次，还是这道题';
      art.hit(S.renderer,turn,hud.reduced());
    }

    function tick(dt,quiet) {
      var event = advance(turn,turn.phase==='aim' ? dt : Math.min(dt,0.05));
      if (turn.phase==='aim' || event==='timeout') countdown();
      if (event==='warning') sound('click');
      if (event==='timeout') launch();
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
        if (turn.correct) {
          if (S.islandFreed===goals/2) { hud.offer(hooks.next); return; }
          hooks.next();
        } else {
          S.questionStartAt = performance.now();
          S.firstMoveAt = 0;
          begin();
        }
      }
      S.modeState.time += dt;
      S.renderer.update(Math.min(dt,0.05),S.player,quiet);
    }

    return { setup:setup, begin:begin, tick:tick, key:key, lobby:lobby };
  }

  MT.skyDuel = { create:create, round:round, commit:commit, advance:advance };
})(window.MT);

/**
 * [INPUT]: 读取 MT.skyDaily、MT.skyDuel、MT.skyAdaptive、skyModes、skyHUD、skyUI、skyMotion、skyRenderer 和 MT.sound。
 * [OUTPUT]: MT.sky 提供挂载、卸载、开局与游戏状态。
 * [POS]: 分派普通冒险与战术奖励、错题再战和逐题计时分流、物理循环、金环加成、判题与过岛。同步题卡输入方式和面板返回焦点。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var GOALS_PER_ISLAND = 6;
  var TIME_CAP = 75;

  var S = {
    mounted: false,
    root: null,
    renderer: null,
    rafId: 0,
    lastTs: 0,
    runId: 0,
    paused: false,
    inGame: false,
    scope: 'addsub',
    preferredMode: 'auto',
    session: null,
    islandNum: 1,
    modeDef: null,
    modeState: null,
    question: null,
    questionStartAt: 0,
    firstMoveAt: 0,
    usedHint: false,
    islandFreed: 0,
    hearts: 5,
    maxHearts: 5,
    timeLeft: 60,
    streak: 0,
    runGems: 0,
    wildCharge: 0,
    wildLeft: 0,
    gateTransition: false,
    gateRunTimer: 0,
    nextQTimer: 0,
    hitStop: 0,
    keypadOpen: false,
    keypadValue: '',
    autoTarget: null, // 点击 3D 数字牌直冲/射门目标
    sessionStartedAt: 0,
    lastRestPromptAt: 0,
    keys: {},
    joy: { active: false, dx: 0, dy: 0, id: null, cx: 0, cy: 0 },
    player: { x: 0, y: 0, z: 4.0, vx: 0, vy: 0, vz: 0, ry: 0, speed: 0, dash: 0, invuln: 0 }
  };

  var dom = {}, hud, duel;
  function getProfile() {
    if (!MT.progress) return MT.skyAdaptive.createProfile();
    if (!MT.progress.sky) MT.progress.sky = MT.skyAdaptive.createProfile();
    return MT.progress.sky;
  }
  function saveProfile() {
    if (MT.storage && MT.storage.save) MT.storage.save();
  }
  function clearAllTimers() {
    clearTimeout(S._deltaTimer);
    if (hud) hud.reset();
    clearTimeout(S._toastTimer);
    clearTimeout(S._guideTimer);
    clearInterval(S._restInterval);
  }
  function clearInputs() {
    S.keys = {};
    S.joy = { active: false, dx: 0, dy: 0, id: null, cx: 0, cy: 0 };
    if (!S.paused || !S.inGame) S.autoTarget = null;
    if (dom.joyKnob) dom.joyKnob.style.transform = 'translate(0,0)';
  }
  function bindEvents() {
    hud.bindAvatar(saveProfile);
    dom.scopeRow.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sky-scope]');
      if (!btn) return;
      S.scope = btn.dataset.skyScope;
      getProfile().taskScope = S.scope;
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
      p.relaxMode = pace.dataset.skyPace === 'relax';
      saveProfile();
      MT.skyHUD.syncPills(dom.lobby.querySelector('.sky-pace-row'),'skyPace',pace.dataset.skyPace);
      if (MT.sound) MT.sound.play('click');
    });

    dom.btnStart.addEventListener('click', function () {
      if (MT.speech) MT.speech.warmup();
      if (MT.sound) MT.sound.play('click');
      startNewRun();
    });

    dom.btnCamp.addEventListener('click', function () {
      if (MT.sound) MT.sound.play('click');
      openCamp();
    });

    dom.campClose.addEventListener('click', function () {
      dom.camp.hidden = true;
      dom.lobby.hidden = false;
      dom.btnCamp.focus({preventScroll:true});
      renderLobbyStats();
    });

    if (dom.btnBackHome) {
      dom.btnBackHome.addEventListener('click', function () {
        if (MT.sound) MT.sound.play('click');
        location.hash = '#/catalog';
      });
    }

    dom.btnPause.addEventListener('click', function () {
      if (!S.inGame || S.paused) return;
      if (MT.sound) MT.sound.play('click');
      openPauseModal();
    });

    dom.btnSpeak.addEventListener('click', function () {
      if (S.question && MT.speech) MT.speech.play(S.question.speech, 'calc');
    });

    dom.btnHint.addEventListener('click', function () {
      if (!S.question) return;
      if (S.usedHint && !dom.hintBar.hidden) { dom.hintBar.hidden=true; return; }
      S.usedHint = true;
      dom.hintBar.textContent = '💡 ' + S.question.hint;
      dom.hintBar.hidden = false;
      if (MT.sound) MT.sound.play('click');
      if (MT.speech) MT.speech.play(S.question.hint, 'calc');
    });

    dom.promptMain.addEventListener('click', function () {
      if (S.inGame && !S.paused) hud.toggleKeypad(!S.keypadOpen);
    });

    dom.labels.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-target-id]');
      if (!btn || !S.inGame || S.paused || S.gateTransition || !S.modeState || S.modeState.locked) return;
      var tid = btn.dataset.targetId;
      var target = S.modeState.targets.filter(function (t) { return t.id === tid; })[0];
      if (!target || target.cooldown > 0 || target.mustExit) return;
      if (!S.firstMoveAt) S.firstMoveAt = performance.now();
      if (S.modeState.modeId === 'soccer') {
        MT.skyModes.kickBallTo(S.modeState, S.renderer, target, {
          onKick: function () { if (MT.sound) MT.sound.play('kick'); }
        });
      } else {
        S.autoTarget = target;
      }
    });

    dom.btnJump.addEventListener('click', function () { doJump(); });
    dom.btnAttack.addEventListener('click', function () { doAction(); });
    dom.btnWild.addEventListener('click', function () { activateWild(); });
    dom.kpClose.addEventListener('click', function () { hud.toggleKeypad(false); });
    dom.kpGrid.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-kp]');
      if (btn) hud.keypadInput(btn.dataset.kp);
    });

    dom.joyZone.addEventListener('pointerdown', function (e) {
      if (S.joy.active) return;
      e.preventDefault();
      dom.joyZone.classList.add('is-touch-used');
      S.joy.active = true;
      S.joy.id = e.pointerId;
      var rect = dom.joyBase.getBoundingClientRect();
      S.joy.cx = rect.left + rect.width / 2;
      S.joy.cy = rect.top + rect.height / 2;
      updateJoy(e.clientX, e.clientY);
    });

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('resize', onResize);
  }
  function updateJoy(cx, cy) {
    var dx = cx - S.joy.cx, dy = cy - S.joy.cy, maxR = 42;
    var d = Math.sqrt(dx * dx + dy * dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    S.joy.dx = dx / maxR; S.joy.dy = dy / maxR;
    if (dom.joyKnob) dom.joyKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
  }
  function onPointerMove(e) { if (S.joy.active && e.pointerId === S.joy.id) updateJoy(e.clientX, e.clientY); }
  function onPointerUp(e) {
    if (!S.joy.active || e.pointerId !== S.joy.id) return;
    S.joy.active = false; S.joy.dx = 0; S.joy.dy = 0; S.joy.id = null;
    if (dom.joyKnob) dom.joyKnob.style.transform = 'translate(0,0)';
  }
  function onKeyDown(e) {
    if (!S.mounted || !S.inGame || S.paused) return;
    if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    var code = e.code || '';
    if (code==='Escape' && e.repeat) return;
    if (code==='Escape' && S.keypadOpen) { hud.toggleKeypad(false); return; }
    if (code==='Enter' && S.keypadOpen && S.keypadValue.length && !dom.keypad.contains(document.activeElement)) {
      e.preventDefault();
      if (!e.repeat) hud.keypadInput('✓');
      return;
    }
    if ((code==='Enter' || code==='Space') && e.target.tagName==='BUTTON' && e.target.matches(':focus-visible')) return;
    if (S.preferredMode==='duel' && code!=='Escape') { duel.key(e); return; }
    if (/^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Space)$/.test(code)) e.preventDefault();
    S.keys[code] = true;
    if (code !== 'Escape') S.autoTarget = null;
    if (code === 'Space') doJump();
    else if (code === 'KeyJ' || code === 'KeyK') doAction();
    else if (code === 'KeyQ' || code === 'ShiftLeft') activateWild();
    else if (code === 'Escape') openPauseModal();
    else if (/^[0-9]$/.test(e.key)) {
      if (!S.keypadOpen) hud.toggleKeypad(true);
      hud.keypadInput(e.key);
    } else if (e.key === 'Backspace' && S.keypadOpen) {
      hud.keypadInput('⌫');
    } else if (e.key === 'Enter') doAction();
  }
  function onVisibility() {
    if (document.hidden && S.inGame && !S.paused && S.preferredMode==='duel') openPauseModal();
    S.lastTs = 0;
  }
  function onKeyUp(e) { if (e.code) S.keys[e.code] = false; }
  function onResize() { if (S.renderer) S.renderer.resize(); }

  // ---- 大厅、营地（宠物 3 阶进化 / 尾迹 / Boss 盲盒开箱） ----
  function renderLobbyStats() {
    hud.lobbyStats(saveProfile);
  }
  function openCamp() {
    dom.lobby.hidden = true;
    dom.camp.hidden = false;
    dom.campClose.focus();
    var p = getProfile();
    MT.skyUI.renderCamp(dom, p, {
      toast: hud.toast,
      onChanged: function () {
        saveProfile();
        if (S.renderer) S.renderer.setCosmetics(p.hat, p.pet, (p.petLevels && p.petLevels[p.pet]) || 1, p.trail, p.avatar);
      }
    });
  }

  // ---- 游戏主流程：开局、过岛、刷题、连击倍率、20 秒护眼与结算 ----
  function startNewRun(review) {
    clearAllTimers();
    clearInputs();
    S.runId++;
    S.lastTs = 0;
    S.hitStop = 0;
    var p = getProfile();
    S.inGame = true;
    S.paused = false;
    S.islandNum = 1;
    S.hearts = S.maxHearts;
    S.timeLeft = 60;
    S.streak = 0;
    S.runGems = 0;
    S.wildCharge = (p.pet === 'pup' && p.petLevels && p.petLevels.pup >= 3) ? 40 : 0;
    S.wildLeft = 0;
    S.gateTransition = false;
    S.gateRunTimer = 0;
    S.nextQTimer = 0;
    S.session = MT.skyAdaptive.createSession(S.scope);
    if (review && review.choices) S.session.retryQueue.push({q:review,wait:1});
    if (!S.sessionStartedAt) S.sessionStartedAt = Date.now();

    dom.lobby.hidden = true;
    dom.camp.hidden = true;
    dom.closePanel();
    dom.hudTop.hidden = false;
    dom.hudBottom.hidden = false;
    dom.shell.focus({preventScroll:true});
    dom.joyZone.hidden = false;
    hud.toggleKeypad(false);

    if (S.renderer) {
      S.renderer.setCosmetics(p.hat, p.pet, (p.petLevels && p.petLevels[p.pet]) || 1, p.trail, p.avatar);
      S.renderer.setWildMode(false);
    }
    loadIsland(1);
  }
  function loadIsland(islandNum) {
    S.islandNum = islandNum;
    S.islandFreed = 0;
    S.gateTransition = false;
    S.gateRunTimer = 0;
    S.autoTarget = null;
    S.modeDef = MT.skyModes.modeForIsland(islandNum, S.preferredMode);
    S.player = { x: S.modeDef.spawnX || 0, y: 0, z: S.modeDef.spawnZ || 4.3, vx: 0, vy: 0, vz: 0, ry: 0, speed: 0, dash: 0, invuln: 0 };

    if (S.renderer) {
      var tier = MT.skyAdaptive.getDomainTier(getProfile(), S.scope);
      S.renderer.setTheme(islandNum===1 ? 0 : Math.floor((tier - 1) / 3) + ((islandNum - 1) % 2), S.modeDef.id);
      S.renderer.setGateOpen(false);
    }

    var fighting = S.modeDef.id==='duel';
    dom.shell.classList.toggle('is-duel',fighting);
    dom.guide.hidden = dom.joyZone.hidden = fighting;
    dom.promptMain.disabled = fighting;
    dom.promptMain.title = fighting ? '' : '打开数字盘';
    dom.promptExpr.classList.remove('duel-long');
    if (fighting) S.modeState = duel.setup();
    else hud.guide();
    spawnNextQuestion();
  }
  function spawnNextQuestion() {
    var p = getProfile();
    S.question = MT.skyAdaptive.nextQuestion(p, S.session);
    S.questionStartAt = performance.now();
    S.firstMoveAt = 0;
    S.usedHint = false;
    S.keypadValue = '';
    S.autoTarget = null;
    if (S.modeDef.id!=='duel') S.modeState = MT.skyModes.setupQuestion(S.renderer, S.modeDef.id, S.question, S.islandNum);
    S.modeState.relaxed = !!p.relaxMode;
    hud.question();
    if (S.modeState.duel) duel.begin();
  }
  function handleAnswer(chosenValue, isCorrect, isFlashMode, item) {
    if (!S.inGame || S.paused || S.gateTransition) return;
    if (isCorrect && S.modeState) {
      S.modeState.locked = true;
      if (isFlashMode) S.renderer.setShockwave(0,false);
    }
    S.autoTarget = null;

    var p = getProfile();
    var now = performance.now();
    var thinkMs = S.firstMoveAt > S.questionStartAt
      ? Math.min(now - S.questionStartAt, (S.firstMoveAt - S.questionStartAt) + 1800)
      : (now - S.questionStartAt);

    if (S.modeState.duel) thinkMs = S.modeState.thinkMs;
    var outcome = MT.skyAdaptive.recordAnswer(p, S.session, S.question, isCorrect, thinkMs, S.usedHint);

    var pairBonus = S.modeDef.id==='totem' ? MT.skyModes.totemBonus(S.player,isCorrect,item) : 0;
    if (isCorrect) {
      S.hitStop = S.modeState.duel || isFlashMode || hud.reduced() ? 0 : 0.055;
      S.streak++;
      S.islandFreed++;
      p.totalFreed = (p.totalFreed || 0) + 1;
      if (S.streak > p.bestStreak) p.bestStreak = S.streak;

      var mult = S.streak >= 6 ? 3 : S.streak >= 3 ? 2 : 1;
      var foxLv = p.pet === 'fox' ? ((p.petLevels && p.petLevels.fox) || 1) : 0;
      var gemGain = ((S.question.isBounty ? 6 : 3) + foxLv) * mult + (S.wildLeft > 0 ? 2 : 0);
      gemGain += pairBonus + MT.skyModes.gemBonus(S.player,S.modeState);
      if (S.modeState.duel) gemGain += (S.modeState.counterBonus||0) + (S.streak%3===0 ? 2 : 0);
      p.gems += gemGain;
      S.runGems += gemGain;

      if (!p.relaxMode && !S.modeState.duel) {
        var bonusSec = Math.round(S.question.timeBonus + (isFlashMode ? 2 : 0));
        S.timeLeft = Math.min(TIME_CAP, S.timeLeft + bonusSec);
        hud.delta('+' + bonusSec + 's');
      }

      var pupLv = p.pet === 'pup' ? ((p.petLevels && p.petLevels.pup) || 1) : 0;
      var wildGain = (isFlashMode ? 32 : 22) + pupLv * 6;
      if (S.wildLeft <= 0) S.wildCharge = Math.min(100, S.wildCharge + wildGain);

      var healStep = (p.pet === 'dragon' && p.petLevels && p.petLevels.dragon >= 3) ? 3 : 4;
      if (S.streak > 0 && S.streak % healStep === 0 && S.hearts < S.maxHearts) S.hearts++;

      var events={free:1,gem:gemGain};
      if (S.modeDef.id!=='boss') events[S.modeDef.id==='soccer' ? 'goal' : S.modeDef.id]=1;
      var doneQ = MT.skyDaily.advance(p,events)
        .concat(MT.skyUI.advanceQuests(p, 'freed', 1, false))
        .concat(MT.skyUI.advanceQuests(p, 'streak', S.streak, true))
        .concat(MT.skyUI.advanceQuests(p, 'gems', S.runGems, true));
      if (S.modeDef.id === 'soccer') doneQ = doneQ.concat(MT.skyUI.advanceQuests(p, 'soccer', 1, false));
      if (S.question.isBounty) doneQ = doneQ.concat(MT.skyUI.advanceQuests(p, 'bounty', 1, false));

      var bannerPrefix = S.streak >= 2 ? ('🔥 ' + S.streak + ' 连对' + (mult > 1 ? ' ×' + mult : '') + '！ ') : '✓ ';
      if (MT.sound) MT.sound.play(S.modeState.duel ? 'monster' : !item ? 'right' : S.modeDef.id === 'soccer' ? 'goal' :
        S.modeState.solvedAnim && S.modeState.solvedAnim.flight ? 'dash' : S.modeState.critters.length ? 'monster' : 'strike');
      if (item) S.renderer.triggerShake(0.16);
      if (MT.badges) {
        MT.badges.unlock('sky_explorer');
        if (S.streak >= 5) MT.badges.unlock('sky_streak');
      }
      if (doneQ.length) hud.toast('🎯 任务完成 · ' + doneQ[0], 'up');
      else if (outcome.coachMsg) hud.toast(outcome.coachMsg, 'up');

      hud.toggleKeypad(false);
      saveProfile();
      hud.render();

      if (pairBonus) bannerPrefix = '连跳成功！'+bannerPrefix;
      hud.reward(item, bannerPrefix + '💎 +' + gemGain);
      if (S.modeState.duel) return;
      if (S.islandFreed >= GOALS_PER_ISLAND) onIslandCleared();
      else S.nextQTimer = 0.62; // 帧驱动切题计时，暂停自动冻结永不死锁
    } else {
      S.streak = 0;
      var protectedHit = MT.skyModes.takeHit(S);
      if (!S.modeState.duel && !p.relaxMode && outcome.comfortTimeBonus > 0) {
        S.timeLeft = Math.min(TIME_CAP, S.timeLeft + outcome.comfortTimeBonus);
        hud.delta('+' + outcome.comfortTimeBonus + 's');
      }
      if (MT.sound) MT.sound.play(protectedHit ? 'parry' : S.modeState.duel ? 'hurt' : 'wrong');
      if (!protectedHit && S.renderer) S.renderer.triggerShake(0.12);

      dom.hintBar.textContent = '💡 ' + S.question.hint;
      dom.hintBar.hidden = false;
      if (protectedHit && !S.modeState.duel) hud.toast('护盾挡住了这次扣心，再试一次！', 'up');
      else if (outcome.coachMsg) hud.toast(outcome.coachMsg, 'calm');
      saveProfile();
      hud.render();

      hud.retry(item, protectedHit);
      if (!S.modeState.duel && S.hearts <= 0) endRun('hearts');
    }
  }
  function onIslandCleared() {
    S.gateTransition = true;
    S.gateRunTimer = MT.skyMotion.duration;
    var p = getProfile();
    if (S.islandNum > p.bestIsland) p.bestIsland = S.islandNum;
    var bonusGems = 10 + (p.pet === 'bunny' && p.petLevels && p.petLevels.bunny >= 3 ? 3 : 0);
    if (S.modeDef.id === 'boss') { p.crates = (p.crates || 0) + 1; bonusGems += 15; }
    p.gems += bonusGems;
    S.runGems += bonusGems;
    var tasks=MT.skyDaily.advance(p,{stage:1,gem:bonusGems,boss:S.modeDef.id==='boss' ? 1 : 0})
      .concat(MT.skyUI.advanceQuests(p, 'island', S.islandNum+1, true));

    if (!p.relaxMode && !S.modeState.duel) {
      S.timeLeft = Math.min(TIME_CAP, S.timeLeft + 10);
      hud.delta('+10s');
    }
    saveProfile();

    if (S.renderer) {
      S.renderer.setGateOpen(true);
      S.renderer.burstParticles(0, 2.0, -7.8, 0xfacc15, 30);
    }
    if (MT.confetti && !hud.reduced()) MT.confetti.burst();
    dom.guide.hidden=true;
    if (tasks.length) hud.toast('任务完成 · '+tasks[0],'up');
    dom.gemsNum.textContent = p.gems;
    dom.streakBanner.textContent = (S.modeDef.id === 'boss' ? '👑 击败巨像 · 🎁 盲盒' : '第 ' + S.islandNum + ' 岛通关') + ' · 💎 +' + bonusGems;
    dom.promptSub.textContent = S.streak + ' 连对 · 飞往第 ' + (S.islandNum+1) + ' 岛';
  }

  function activateWild() {
    if (!S.inGame || S.paused || S.wildCharge < 100 || S.wildLeft > 0) return;
    var p = getProfile();
    var drLv = p.pet === 'dragon' ? ((p.petLevels && p.petLevels.dragon) || 1) : 0;
    S.wildCharge = 0;
    S.wildLeft = 8 + drLv * 2;
    if (S.renderer) {
      S.renderer.setWildMode(true);
      S.renderer.burstParticles(S.player.x, 1.4, S.player.z, 0xfacc15, 28);
    }
    if (MT.sound) MT.sound.play('wild');
    var tasks=MT.skyDaily.advance(p,{wild:1});
    saveProfile();
    if (tasks.length) hud.toast('任务完成 · '+tasks[0],'up');
    else hud.toast('⚡ WILD 黄金狂热！时间冻结 ' + S.wildLeft + ' 秒，无敌护盾+宝石磁铁！', 'up');
    hud.render();
  }

  function doJump() {
    if (!S.inGame || S.paused || S.gateTransition || S.nextQTimer > 0 || S.player.y > 0 || S.player.vy > 0) return;
    S.player.vy = 8.4;
    if (MT.sound) MT.sound.play('jump');
  }

  function doAction() {
    if (!S.inGame || S.paused || S.gateTransition) return;
    MT.skyModes.triggerAction(S.modeState, S.renderer, S.player, {
      onKick: function () { if (MT.sound) MT.sound.play('kick'); },
      onDash: function () { if (MT.sound) MT.sound.play('dash'); },
      onAnswer: function (val, ok, item) { handleAnswer(val, ok, false, item); }
    });
  }

  function openPauseModal() {
    var restore = dom.shell.contains(document.activeElement) ? document.activeElement : dom.shell;
    S.paused = true;
    hud.pause(true);
    clearInputs();
    dom.openPanel(MT.skyUI.renderPauseHTML(S.islandNum, S.runGems, S.preferredMode==='duel'));
    dom.modalBody.querySelector('#sky-resume-btn').onclick = function () { S.paused = false; S.lastTs = 0; hud.pause(false); dom.closePanel(restore); };
    dom.modalBody.querySelector('#sky-restart-btn').onclick = function () { startNewRun(); };
    dom.modalBody.querySelector('#sky-quit-btn').onclick = function () { returnToLobby(); };
  }

  function openRestModal(onAfter) {
    S.paused = true;
    hud.pause(true);
    clearInputs();
    var left = 20;
    dom.openPanel(MT.skyUI.renderRestHTML());
    var btn = dom.modalBody.querySelector('#sky-rest-claim');
    clearInterval(S._restInterval);
    S._restInterval = setInterval(function () {
      left--;
      if (left > 0) btn.textContent = '望远休息中（' + left + ' 秒）…';
      else { clearInterval(S._restInterval); btn.disabled = false; btn.textContent = '✨ 休息好啦，领取 💎 50 继续闯关！'; }
    }, 1000);
    btn.onclick = function () {
      var p = getProfile();
      p.gems += 50; saveProfile();
      S.paused = false; S.lastTs = 0; hud.pause(false); dom.closePanel(dom.btnPause);
      if (onAfter) onAfter();
    };
  }
  function needsEyeRest() {
    var now = Date.now();
    return S.sessionStartedAt && (now - Math.max(S.sessionStartedAt, S.lastRestPromptAt) >= 25 * 60 * 1000);
  }

  function endRun(reason) {
    clearAllTimers();
    clearInputs();
    S.inGame = false;
    S.paused = true;
    hud.toggleKeypad(false);
    var p = getProfile();
    dom.openPanel(MT.skyUI.renderEndRunHTML(S.islandNum, S.runGems, p, S.scope, reason, S.session ? S.session.sessionWrongs : []));
    dom.modalBody.querySelector('#sky-end-lobby').onclick = returnToLobby;
    function restart(review) {
      if (needsEyeRest()) { S.lastRestPromptAt = Date.now(); openRestModal(function () {startNewRun(review);}); }
      else startNewRun(review);
    }
    dom.modalBody.querySelector('#sky-again-btn').onclick = function () {restart();};
    if (reason==='duel') duel.rematch(restart);
    dom.modalBody.querySelector('#sky-gocmp-btn').onclick = function () { returnToLobby(); openCamp(); };
  }

  function returnToLobby() {
    clearAllTimers();
    clearInputs();
    S.inGame = false;
    S.paused = false;
    S.nextQTimer = 0;
    hud.toggleKeypad(false);
    dom.closePanel();
    dom.hudTop.hidden = true;
    dom.hudBottom.hidden = true;
    dom.joyZone.hidden = true;
    dom.shell.classList.remove('is-duel','duel-hit','duel-hurt','duel-crossing');
    S.renderer.duelView = null;
    dom.lobby.hidden = false;
    dom.btnStart.focus({preventScroll:true});
    hud.pause(false);
    renderLobbyStats();
  }

  // ---- 60FPS 主渲染与物理循环（顿帧、冲刺、击退、过岛冲门演出） ----
  function tick(ts) {
    if (!S.mounted) return;
    S.rafId = requestAnimationFrame(tick);
    var elapsed = S.lastTs ? (ts-S.lastTs)/1000 : 0.016;
    var dt = Math.min(0.05,elapsed);
    S.lastTs = ts;
    if (S.paused) return;
    var reduceMotion = hud.reduced();

    if (S.inGame) {
      if (S.modeState.duel && !S.gateTransition) {
        duel.tick(elapsed,reduceMotion);
        return;
      }
      if (S.hitStop > 0) {
        S.hitStop = Math.max(0, S.hitStop - dt);
        if (S.renderer) S.renderer.update(0.002, S.player, reduceMotion);
        return;
      }

      if (S.gateTransition) {
        var before = S.gateRunTimer;
        S.gateRunTimer -= dt;
        MT.skyModes.updateMode(S.modeState, S.renderer, S.player, dt);
        MT.skyMotion.crossGate(S.player, S.gateRunTimer, reduceMotion);
        MT.skyMotion.gateSounds(before, S.gateRunTimer);
        if (before > 0.8 && S.gateRunTimer <= 0.8 && !reduceMotion) {
          S.renderer.burstParticles(0, 0.3, -8.5, 0xfff2b0, 16);
        }
        if (S.gateRunTimer <= 0) {
          if (needsEyeRest()) {
            S.lastRestPromptAt = Date.now();
            openRestModal(function () { loadIsland(S.islandNum + 1); });
          } else {
            loadIsland(S.islandNum + 1);
          }
        }
        if (S.renderer) S.renderer.update(dt, S.player, reduceMotion);
        return;
      }

      var p = getProfile();
      S.player.foxMagnet = (p.pet === 'fox' && p.petLevels && p.petLevels.fox >= 3);

      if (S.nextQTimer > 0) {
        S.nextQTimer = Math.max(0, S.nextQTimer - dt);
        MT.skyModes.recoverPlayer(S.modeState, S.player, S.nextQTimer, reduceMotion);
        if (S.nextQTimer <= 0 && !S.gateTransition) {
          if (S.modeState.recovery && S.modeState.recovery.y > 0 && MT.sound) MT.sound.play('land');
          if (S.islandFreed === GOALS_PER_ISLAND/2) {
            clearInputs();
            hud.offer(spawnNextQuestion);
            return;
          }
          spawnNextQuestion();
        }
      }
      if (S.wildLeft > 0) {
        S.wildLeft = Math.max(0, S.wildLeft - dt);
        if (S.wildLeft <= 0 && S.renderer) S.renderer.setWildMode(false);
      } else if (!p.relaxMode) {
        var prevSec = Math.ceil(S.timeLeft);
        S.timeLeft = Math.max(0, S.timeLeft - dt);
        var curSec = Math.ceil(S.timeLeft);
        if (curSec !== prevSec) {
          dom.timerVal.textContent = MT.skyHUD.fmtTime(S.timeLeft);
          dom.timerBox.classList.toggle('is-urgent', curSec <= 10);
          if (curSec <= 5 && curSec > 0 && MT.sound) MT.sound.play('click');
        }
        if (S.timeLeft <= 0) { endRun('time'); return; }
      }

      if (S.player.invuln > 0) S.player.invuln = Math.max(0, S.player.invuln - dt);
      if (S.player.dash > 0) S.player.dash = Math.max(0, S.player.dash - dt);

      if (S.nextQTimer > 0) {
        MT.skyModes.updateMode(S.modeState, S.renderer, S.player, dt);
        S.renderer.update(dt, S.player, reduceMotion);
        return;
      }
      var ix = 0, iz = 0;
      if (S.keys.KeyA || S.keys.ArrowLeft) ix -= 1;
      if (S.keys.KeyD || S.keys.ArrowRight) ix += 1;
      if (S.keys.KeyW || S.keys.ArrowUp) iz -= 1;
      if (S.keys.KeyS || S.keys.ArrowDown) iz += 1;
      if (S.joy.active) { ix += S.joy.dx; iz += S.joy.dy; S.autoTarget = null; }

      if (ix || iz) S.autoTarget = null;
      if (S.autoTarget && ix === 0 && iz === 0) {
        var adx = S.autoTarget.x - S.player.x, adz = S.autoTarget.z - S.player.z;
        var ad = Math.sqrt(adx * adx + adz * adz);
        if (ad < 2.4 && (S.modeDef.id === 'totem' || S.modeDef.id === 'crate') && S.player.y <= 0.05) {
          doJump();
        }
        if (ad > 0.3) { ix = adx / ad; iz = adz / ad; }
        else S.autoTarget = null;
      }

      var len = Math.sqrt(ix * ix + iz * iz);
      var bunnyBoost = (p.pet === 'bunny' && p.petLevels && p.petLevels.bunny >= 2) ? 1.08 : 1.0;
      if (len > 0.08) {
        if (!S.firstMoveAt) S.firstMoveAt = performance.now();
        if (dom.guide && !dom.guide.hidden) dom.guide.hidden = true;
        ix /= Math.max(1, len); iz /= Math.max(1, len);
        var moveSpd = (S.wildLeft > 0 ? 8.4 : S.autoTarget ? 9.0 : 6.4) * bunnyBoost;
        S.player.x += ix * moveSpd * dt;
        S.player.z += iz * moveSpd * dt;
        S.player.ry = Math.atan2(-ix, -iz);
        S.player.speed = moveSpd;
      } else {
        S.player.speed = 0;
      }

      if (Math.abs(S.player.vx) > 0.05 || Math.abs(S.player.vz) > 0.05) {
        S.player.x += S.player.vx * dt;
        S.player.z += S.player.vz * dt;
        S.player.vx *= Math.pow(0.04, dt);
        S.player.vz *= Math.pow(0.04, dt);
      }

      var rad = Math.sqrt(S.player.x * S.player.x + S.player.z * S.player.z);
      if (rad > 7.6) { S.player.x = (S.player.x / rad) * 7.6; S.player.z = (S.player.z / rad) * 7.6; }

      if (S.player.y > 0 || S.player.vy > 0) {
        S.player.y += S.player.vy * dt;
        S.player.vy -= 22 * dt;
        if (S.player.y <= 0) {
          if (MT.sound) MT.sound.play('land',0.5+Math.min(0.65,Math.abs(S.player.vy)/14));
          S.player.y = S.player.vy = 0;
        }
      }

      MT.skyModes.updateMode(S.modeState, S.renderer, S.player, dt, {
        onGem: function (n, source) {
          if (source === 'dodge') hud.toast('漂亮闪避！ 💎 +2', 'up');
          var prof = getProfile();
          prof.gems += n; S.runGems += n;
          var tasks=MT.skyDaily.advance(prof,{gem:n});
          if (tasks.length) hud.toast('任务完成 · '+tasks[0],'up');
          dom.gemsNum.textContent = prof.gems;
          if (MT.sound) MT.sound.play('gem');
          saveProfile();
        },
        onWave: function (bonus) {
          if (!bonus && MT.sound) MT.sound.play('wave');
        },
        onCharge: function () { if (MT.sound) MT.sound.play('gem'); },
        onWaveHit: function () {
          if (MT.skyModes.takeHit(S)) {
            hud.toast('护盾挡住了冲击波！', 'up');
            hud.render();
            return;
          }
          if (MT.sound) MT.sound.play(protectedHit ? 'parry' : S.modeState.duel ? 'hurt' : 'wrong');
          if (S.renderer) S.renderer.triggerShake(0.45);
          hud.toast('按 ↑ 跳过红圈，还能得宝石！', 'warn');
          hud.render();
          if (S.hearts <= 0) endRun('hearts');
        },
        onNeedJump: function (modeId) {
          if (MT.sound) MT.sound.play('click');
          hud.toast(modeId === 'totem' ? '⬆️ 按空格或蓝色 ↑ 键跳上石柱圆台！' : '⬆️ 按 ↑ 跳起来踩碎，或按 ★ 冲刺砸箱！', 'calm');
        },
        onAnswer: function (val, ok, item) { handleAnswer(val, ok, false, item); }
      });
    }

    var target = S.inGame && S.modeState && !S.modeState.locked
      ? (S.modeState.ballFlying ? S.modeState.kickTarget : S.autoTarget) : null;
    hud.select(target);
    if (S.inGame) hud.ringCue();
    if (S.renderer) S.renderer.update(dt, S.player, reduceMotion, target);
  }
  function mount(container, opts) {
    unmount();
    opts = opts || {};
    var p = getProfile();
    S.scope = opts.scope && MT.skyAdaptive.TASK_SCOPES[opts.scope] ? opts.scope : (p.taskScope || 'addsub');
    S.preferredMode = opts.mode || (new URLSearchParams(location.search).get('play') === 'duel' ? 'duel' : 'auto');
    S.root = container;
    S.mounted = true;
    S.inGame = false;
    S.paused = false;
    S.nextQTimer = 0;
    S.keys = {};
    container.innerHTML = MT.skyUI.buildShellHTML(p, S.scope, !!opts.embedded);
    hud = MT.skyHUD.create(container, S, getProfile, GOALS_PER_ISLAND, handleAnswer);
    dom = hud.dom;
    duel = MT.skyDuel.create(S,hud,GOALS_PER_ISLAND,{
      answer:handleAnswer, next:spawnNextQuestion, clear:onIslandCleared, end:endRun
    });
    duel.lobby();
    bindEvents();
    renderLobbyStats();
    S.renderer = MT.skyRenderer.create(dom.stage, dom.labels, { avatar:p.avatar, hat: p.hat, pet: p.pet, petLevel: (p.petLevels && p.petLevels[p.pet]) || 1 });
    S.renderer.setTrail(p.trail);
    S.lastTs = 0;
    S.rafId = requestAnimationFrame(tick);
  }

  function unmount() {
    S.mounted = false;
    S.inGame = false;
    clearAllTimers();
    clearInputs();
    if (S.rafId) { cancelAnimationFrame(S.rafId); S.rafId = 0; }
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('blur', clearInputs);
    document.removeEventListener('visibilitychange',onVisibility);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);
    if (S.renderer) { S.renderer.dispose(); S.renderer = null; }
    duel = hud = null; dom = {};
    if (S.root) { S.root.innerHTML = ''; S.root = null; }
  }

  MT.sky = { mount: mount, unmount: unmount, startNewRun: startNewRun, state: S };
})(window.MT = window.MT || {});

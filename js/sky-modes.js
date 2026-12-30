/**
 * [INPUT]: 读取 MT.skyRenderer 实体、MT.skyMotion 姿态和玩家状态。
 * [OUTPUT]: MT.skyModes 提供五岛与独立对战的入口、冒险布置、碰撞、回位、金环加成、图腾连跳、闪避与岛内装备结算。
 * [POS]: 关卡层统一足球重置点与抛物命中时序。答题回调只执行一次。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  // 射门岛让角色从左侧斜向助跑。球留在中线，避免被帽檐遮挡。
  var KICKOFF_Z = 0.28, STRIKER_X = -1.4, RETURN_Z = 3.45;
  function resetBall(ball) {
    ball.pos.x = 0;
    ball.pos.y = 0.42;
    ball.pos.z = KICKOFF_Z;
    if (ball.mesh) ball.mesh.position.set(0, 0.42, KICKOFF_Z);
  }

  var MODES = [
    {
      id: 'critter',
      name: '萌怪净化岛',
      icon: '👾',
      guide: '点正确数字净化萌怪。按 ↑ 跳过金环再答对，多得 3 颗宝石！',
      actionLabel: '冲刺'
    },
    {
      id: 'soccer', spawnX: STRIKER_X, spawnZ: RETURN_Z,
      name: '云海射门岛',
      icon: '⚽',
      guide: '足球时间到！带球靠近并按 ★ 射门，或直接点目标球门数字牌大力抽射！',
      actionLabel: '射门'
    },
    {
      id: 'crate',
      name: '魔法宝箱岛',
      icon: '📦',
      guide: '发光宝箱藏着小精灵！按 ↑ 跳起来下踩，或按 ★ 冲刺撞碎正确箱子！',
      actionLabel: '砸箱'
    },
    {
      id: 'totem',
      name: '图腾跳台岛',
      icon: '🗿',
      guide: '神秘图腾圆台浮起！按 ↑ 跳上写着正确答案的高台激活能量！',
      actionLabel: '跳台'
    },
    {
      id: 'boss',
      name: '远古巨像 Boss 岛',
      icon: '👑',
      guide: '按 ↑ 跳过红圈，首次成功得 2 颗宝石！击碎正确的水晶破盾。',
      actionLabel: '破盾'
    },
    { id:'duel', name:'光球对战', icon:'⚔️' }
  ];

  function modeForIsland(islandNum, preferred) {
    if (preferred && preferred !== 'auto') {
      for (var i = 0; i < MODES.length; i++) if (MODES[i].id === preferred) return MODES[i];
    }
    if (islandNum > 0 && islandNum % 5 === 0) return MODES[4];
    var seq = ['critter', 'soccer', 'crate', 'totem'];
    var id = seq[(islandNum - 1) % seq.length];
    for (var j = 0; j < MODES.length; j++) if (MODES[j].id === id) return MODES[j];
    return MODES[0];
  }

  function dist2D(ax, az, bx, bz) {
    var dx = ax - bx, dz = az - bz;
    return Math.sqrt(dx * dx + dz * dz);
  }

  function randomGemSpecs() {
    var specs = [];
    for (var i = 0; i < 5; i++) {
      var ang = (i / 5) * Math.PI * 2 + Math.random() * 0.6;
      var rad = 3.2 + Math.random() * 2.8;
      // 其中 2 颗是空中金色宝石（y = 1.95），奖励跳跃采集！
      specs.push({ x: Math.cos(ang) * rad, y: i < 2 ? 1.95 : 0.72, z: Math.sin(ang) * rad });
    }
    return specs;
  }

  function setupQuestion(renderer, modeId, question, islandNum) {
    renderer.clearModeObjects();
    renderer.spawnGems(randomGemSpecs());

    var state = {
      modeId: modeId,
      question: question,
      targets: [],
      critters: [],
      ball: null,
      ballVel: { x: 0, y: 0, z: 0 },
      ballFlying: false,
      shock: { active: false, radius: 0.5, cooldown: modeId === 'critter' ? 1.35 : 2.6,
        hitThisWave: false, rewarded: false, bonus: modeId === 'critter' },
      locked: false,
      solvedAnim: null,
      time: 0
    };

    var choices = question.choices || [question.answer, question.answer + 1, Math.max(0, question.answer - 1)];
    var xs = [-4.2, 0, 4.2];

    if (modeId === 'soccer') {
      for (var i = 0; i < 3; i++) {
        var val = choices[i];
        var goal = renderer.spawnGoal('goal_' + i, xs[i], -4.6, val, i);
        state.targets.push({ id: goal.id, value: val, isCorrect: val === question.answer, x: xs[i], z: -4.6, radius: 1.55, entity: goal, cooldown: 0 });
      }
      state.ball = renderer.spawnSoccerBall(0, KICKOFF_Z);
    } else if (modeId === 'critter') {
      // 数字方块位于玩家和怪物之间。
      var mainC = renderer.spawnCritter('critter_main', 0, -4.65, question.expr, question.isBounty, false);
      state.critters.push(mainC);
      if (islandNum % 2 === 1) {
        var sideC = renderer.spawnCritter('critter_side', -4.35, -4.35, question.isBounty ? '悬赏×2' : '加油呀！', false, true);
        state.critters.push(sideC);
      }
      var cCoords = [[-4.45, 1.28], [0, -0.35], [4.45, 1.28]];
      for (var c = 0; c < 3; c++) {
        var cv = choices[c];
        var cry = renderer.spawnBoxOrCrystal('cry_' + c, cCoords[c][0], cCoords[c][1], cv, 'crystal', c);
        state.targets.push({ id: cry.id, value: cv, isCorrect: cv === question.answer, x: cCoords[c][0], z: cCoords[c][1], radius: 1.2, entity: cry, cooldown: 0 });
      }
    } else if (modeId === 'crate') {
      var bCoords = [[-3.9, -2.0], [0, -3.1], [3.9, -2.0]];
      for (var b = 0; b < 3; b++) {
        var bv = choices[b];
        var box = renderer.spawnBoxOrCrystal('crate_' + b, bCoords[b][0], bCoords[b][1], bv, 'crate', b);
        state.targets.push({ id: box.id, value: bv, isCorrect: bv === question.answer, x: bCoords[b][0], z: bCoords[b][1], radius: 1.32, entity: box, cooldown: 0 });
      }
    } else if (modeId === 'totem') {
      var tCoords = [[-4.0, -2.3], [0, -3.4], [4.0, -2.3]];
      for (var t = 0; t < 3; t++) {
        var tv = choices[t];
        var pad = renderer.spawnBoxOrCrystal('totem_' + t, tCoords[t][0], tCoords[t][1], tv, 'totem', t);
        state.targets.push({ id: pad.id, value: tv, isCorrect: tv === question.answer, x: tCoords[t][0], z: tCoords[t][1], radius: 1.38, entity: pad, cooldown: 0, phase: t * 2.0 });
      }
    } else {
      var bossC = renderer.spawnCritter('boss_main', 0, -4.1, '👑 ' + question.expr, true, false);
      if (bossC.mesh) bossC.mesh.scale.setScalar(1.55);
      state.critters.push(bossC);
      var sCoords = [[-4.1, 0.3], [0, 0.6], [4.1, 0.3]];
      for (var s = 0; s < 3; s++) {
        var sv = choices[s];
        var sh = renderer.spawnBoxOrCrystal('boss_cry_' + s, sCoords[s][0], sCoords[s][1], sv, 'crystal', s);
        state.targets.push({ id: sh.id, value: sv, isCorrect: sv === question.answer, x: sCoords[s][0], z: sCoords[s][1], radius: 1.25, entity: sh, cooldown: 0 });
      }
    }

    if (state.critters.length) {
      state.shock.x = state.critters[0].pos.x;
      state.shock.z = state.critters[0].pos.z;
    }
    return state;
  }

  // 答错后施加轻柔反向击退，防止按住方向键原地吃二次伤害
  function applyKnockback(player, fromX, fromZ) {
    var dx = player.x - fromX;
    var dz = player.z - fromZ;
    var d = Math.sqrt(dx * dx + dz * dz) || 1;
    player.vx = (dx / d) * 8.5;
    player.vz = (dz / d) * 8.5;
    player.invuln = 0.9;
  }

  function resolveHit(modeState, renderer, player, item, callbacks) {
    if (item.isCorrect) {
      renderer.celebrate(item.x, item.z, modeState.modeId !== 'soccer');
      modeState.locked = true;
      var launch = item.entity.ring && !renderer.reduceMotion;
      modeState.solvedAnim = { t:0, item:item, flight:launch ? 0.3 : 0 };
      moveCreatures(modeState,renderer,player);
      modeState.critters.forEach(function (cr) { renderer.removeLabel(cr.id); });
      if (modeState.critters.length) renderer.setShockwave(0, false);
      renderer.burstParticles(item.x, 1.3, item.z, modeState.modeId === 'soccer' ? 0x22c55e : 0xfacc15, 18);
      callbacks.onAnswer(item.value, true, item);
      if (launch) {
        item.entity.tag.el.disabled=true;
        item.entity.ring.visible=false;
      } else renderer.removeLabel(item.id);
    } else {
      item.cooldown = 1.2;
      item.mustExit = modeState.modeId !== 'soccer';
      applyKnockback(player, item.x, item.z);
      renderer.burstParticles(item.x, 1.0, item.z, 0xef4444, 10);
      callbacks.onAnswer(item.value, false, item);
    }
  }

  // 旧目标和新目标共用坐标。命中后退回场内，防止换题瞬间再次碰撞。
  function recoverPlayer(state, player, remaining, reduced) {
    if (!state.recovery) {
      state.recovery = { x: player.x, z: player.z, y: player.y, ry: player.ry };
    }
    var start = state.recovery;
    var soccer = state.modeId==='soccer';
    var atStart = soccer ? start.x===STRIKER_X && start.z===RETURN_Z : start.z>=3.2;
    if (atStart && !start.y && !player.dash) return;
    var t = reduced ? (remaining <= 0 ? 1 : 0) : Math.max(0, 1 - remaining / 0.5);
    var ease = t*t*(3-2*t);
    player.x = start.x*(1-ease) + (soccer ? STRIKER_X*ease : 0);
    player.z = start.z + (RETURN_Z-start.z)*ease;
    player.y = start.y*(1-ease) + 0.64*Math.sin(Math.PI*t);
    if (t === 1) player.y = 0;
    player.ry = start.ry*(1-ease);
    player.dash = player.speed = player.vx = player.vy = player.vz = 0;
  }

  function moveCreatures(state,renderer,player) {
    for (var i = 0; i < state.critters.length; i++) {
      var cr = state.critters[i];
      if (cr.mesh) MT.skyMotion.creature(cr,i,state,player,renderer.reduceMotion);
    }
  }

  // 发射时固定圆心。金环只存一次加成，答对后才发放。
  function updateRing(state, renderer, player, dt, callbacks) {
    var ring = state.shock;
    if (ring.bonus && ring.rewarded) return;
    if (!ring.active) {
      ring.cooldown -= dt;
      if (ring.cooldown > 0) return;
      var source = state.critters[0].pos;
      ring.x = source.x;
      ring.z = source.z;
      ring.radius = 0.8;
      ring.previousGap = null;
      ring.hitThisWave = false;
      ring.active = true;
      if (callbacks.onWave) callbacks.onWave(ring.bonus);
    }
    ring.radius += dt * (ring.bonus ? 5.4 : 4.6);
    renderer.setShockwave(ring.radius,true,ring);
    var distance = dist2D(player.x,player.z,ring.x,ring.z);
    // 红圈和金环都在中心线到达时判定，给起跳留出前半圈的时间。
    var gap = distance - ring.radius;
    var crossed = gap <= 0 && (gap > -0.55 || ring.previousGap > 0);
    ring.previousGap = gap;
    if (!ring.hitThisWave && crossed) {
      ring.hitThisWave = true;
      if (player.y >= 0.45) {
        if (!ring.rewarded) {
          ring.rewarded = true;
          renderer.burstParticles(player.x,player.y+0.25,player.z,ring.bonus ? 0xffdb32 : 0x75faff,12);
          if (ring.bonus && callbacks.onCharge) callbacks.onCharge();
          if (!ring.bonus && callbacks.onGem) callbacks.onGem(2,'dodge');
        }
      } else if (!ring.bonus && !state.relaxed && player.invuln <= 0 && !renderer.wildMode) {
        applyKnockback(player,ring.x,ring.z);
        if (callbacks.onWaveHit) callbacks.onWaveHit();
      }
    }
    if (ring.radius > 14.2 || (ring.bonus && ring.rewarded)) {
      ring.active = false;
      ring.cooldown = ring.bonus ? 2.1 : 2.35;
      renderer.setShockwave(0,false);
    }
  }

  function updateMode(modeState, renderer, player, dt, callbacks) {
    if (!modeState) return;
    modeState.time += dt;

    // 答对后立即播放目标飞升/炸裂演出，消除僵等感
    if (modeState.locked) {
      if (modeState.solvedAnim) modeState.solvedAnim.t += dt;
      if (modeState.solvedAnim && !renderer.reduceMotion) {
        var it = modeState.solvedAnim.item;
        if (it && it.entity && it.entity.mesh) {
          var elapsed = modeState.solvedAnim.t;
          var recoil = Math.sin(Math.min(1,elapsed/0.18)*Math.PI);
          if (modeState.solvedAnim.flight) {
            var t=Math.min(1,elapsed/modeState.solvedAnim.flight);
            var foe=modeState.critters[0].pos;
            it.entity.mesh.position.set(it.x+(foe.x-it.x)*t,1.08+0.38*t+1.8*Math.sin(t*Math.PI),it.z+(foe.z-it.z)*t);
            it.entity.mesh.rotation.z=Math.sin(t*Math.PI)*0.25;
            if (t===1 && it.entity.mesh.visible) {
              it.entity.mesh.visible=false;
              renderer.removeLabel(it.id);
              renderer.burstParticles(foe.x,1.45,foe.z,0xffe469,14);
              renderer.triggerShake(0.14);
              if (MT.sound) MT.sound.play('monster');
            }
          } else if (it.entity.mesh.userData.lid) {
            it.entity.mesh.scale.set(1+0.12*recoil,1-0.2*recoil,1+0.12*recoil);
            it.entity.mesh.userData.lid.rotation.x = -Math.min(1.55, modeState.solvedAnim.t * 7);
          } else if (modeState.modeId === 'soccer') {
            it.entity.mesh.position.z = it.z - Math.sin(elapsed*32)*0.32*Math.exp(-elapsed*7);
          } else {
            var size = Math.max(0.01,1-Math.pow(elapsed/0.44,2));
            it.entity.mesh.scale.set(size+0.24*recoil,size-0.26*recoil,size+0.24*recoil);
            it.entity.mesh.rotation.y += dt * 12;
          }
        }
      }
      if (modeState.solvedAnim) moveCreatures(modeState,renderer,player);
      return;
    }

    moveCreatures(modeState,renderer,player);

    // 2. 图腾圆台微幅律动 + 宝箱/水晶自转
    for (var ti = 0; ti < modeState.targets.length; ti++) {
      var tg = modeState.targets[ti];
      if (tg.cooldown > 0) tg.cooldown = Math.max(0, tg.cooldown - dt);
      if (tg.entity && tg.entity.mesh && !renderer.reduceMotion) {
        if (modeState.modeId === 'totem') {
          tg.entity.mesh.position.y = 0.28 + Math.sin(modeState.time * 2.4 + (tg.phase || 0)) * 0.16;
        } else if (modeState.modeId === 'crate') {
          tg.entity.mesh.rotation.y = -tg.x*0.074 + Math.sin(modeState.time*1.8)*0.08;
        } else if (tg.entity.ring) {
          var phase=modeState.time*2.8+ti*1.8;
          tg.entity.mesh.position.y=1.08+Math.sin(phase)*0.062;
          tg.entity.mesh.rotation.y=-tg.x*0.049+Math.sin(phase*0.6)*0.086;
          tg.entity.ring.scale.setScalar(1+0.055*Math.sin(phase));
        } else if (modeState.modeId !== 'soccer') {
          tg.entity.mesh.rotation.y += dt * 1.5;
        }
      }
    }

    // 答题优先。没有可见的波纹时不判定伤害。
    if (modeState.critters.length && renderer.webgl !== false) {
      updateRing(modeState,renderer,player,dt,callbacks);
    }

    // 4. 地面与空中蓝宝石收集（支持 WILD 磁铁 + 橙尾小狐狸 Lv.3 宝石磁铁！）
    var foxMagnet = player.foxMagnet ? 3.8 : 1.3;
    var magnetR = renderer.wildMode ? 6.8 : foxMagnet;
    for (var gi = 0; gi < renderer.gems.length; gi++) {
      var gm = renderer.gems[gi];
      if (gm.collected) continue;
      var dg = dist2D(player.x, player.z, gm.x, gm.z);
      if (dg < magnetR && (renderer.wildMode || player.foxMagnet) && dg > 1.0) {
        gm.x += (player.x - gm.x) * Math.min(1, dt * 8);
        gm.z += (player.z - gm.z) * Math.min(1, dt * 8);
        if (gm.mesh) { gm.mesh.position.x = gm.x; gm.mesh.position.z = gm.z; }
      }
      var heightOk = !gm.air || renderer.wildMode || player.foxMagnet || player.y >= 0.65;
      if (dg < 1.3 && heightOk) {
        gm.collected = true;
        if (gm.mesh) gm.mesh.visible = false;
        renderer.removeLabel(gm.id);
        renderer.burstParticles(gm.x, gm.y, gm.z, gm.air ? 0xfacc15 : 0x38bdf8, 8);
        if (callbacks.onGem) callbacks.onGem(gm.air ? 2 : 1);
      }
    }

    // 5. 足球物理（圆形安全边界，永不卡死四角）
    if (modeState.modeId === 'soccer' && modeState.ball) {
      var b = modeState.ball;
      if (modeState.ballFlying) {
        b.pos.x += modeState.ballVel.x * dt;
        b.pos.z += modeState.ballVel.z * dt;
        b.pos.y = Math.max(0.42, b.pos.y + modeState.ballVel.y * dt);
        modeState.ballVel.y -= 16 * dt;
        if (b.mesh) { b.mesh.position.set(b.pos.x, b.pos.y, b.pos.z); b.mesh.rotation.x -= dt * 12; }
        for (var k = 0; k < modeState.targets.length; k++) {
          var goal = modeState.targets[k];
          if (goal.cooldown <= 0 && dist2D(b.pos.x, b.pos.z, goal.x, goal.z) < goal.radius) {
            modeState.ballFlying = false;
            modeState.ballVel = { x: 0, y: 0, z: 0 };
            if (!goal.isCorrect) { resetBall(b); }
            resolveHit(modeState, renderer, player, goal, callbacks);
            return;
          }
        }
        if (Math.sqrt(b.pos.x * b.pos.x + b.pos.z * b.pos.z) > 8.4) {
          modeState.ballFlying = false;
          resetBall(b);
        }
      } else {
        var db = dist2D(player.x, player.z, b.pos.x, b.pos.z);
        if (db < 1.18 && player.speed > 0.1) {
          var nx = (b.pos.x - player.x) / (db || 1);
          var nz = (b.pos.z - player.z) / (db || 1);
          b.pos.x += nx * dt * 5.0;
          b.pos.z += nz * dt * 5.0;
          var br = Math.sqrt(b.pos.x * b.pos.x + b.pos.z * b.pos.z);
          if (br > 6.5) { b.pos.x = (b.pos.x / br) * 6.5; b.pos.z = (b.pos.z / br) * 6.5; }
          if (b.mesh) { b.mesh.position.set(b.pos.x, 0.42, b.pos.z); b.mesh.rotation.x -= dt * 7; }
          for (var m = 0; m < modeState.targets.length; m++) {
            var gl = modeState.targets[m];
            if (gl.cooldown <= 0 && dist2D(b.pos.x, b.pos.z, gl.x, gl.z) < gl.radius) {
              if (!gl.isCorrect) { resetBall(b); }
              resolveHit(modeState, renderer, player, gl, callbacks);
              return;
            }
          }
        }
      }
      return;
    }

    // 6. 差异化碰撞判定：图腾需跳跃登台 / 宝箱需跳跃下砸或冲刺 / 水晶可直接撞击
    for (var i = 0; i < modeState.targets.length; i++) {
      var item = modeState.targets[i];
      var distance = dist2D(player.x, player.z, item.x, item.z);
      if (distance >= item.radius) item.mustExit = false;
      if (item.cooldown > 0 || item.mustExit) continue;
      if (distance < item.radius) {
        if ((modeState.modeId === 'totem' && player.y < 0.25 && player.dash <= 0) ||
            (modeState.modeId === 'crate' && player.y < 0.22 && player.dash <= 0)) {
          // 徒步撞上宝箱/图腾：给轻弹反馈与明确跳跃/冲刺提示，绝不静默卡死
          if (!modeState.hintBounceCd || modeState.time > modeState.hintBounceCd) {
            modeState.hintBounceCd = modeState.time + 1.1;
            var bx = player.x - item.x, bz = player.z - item.z, bd = Math.sqrt(bx * bx + bz * bz) || 1;
            player.vx = (bx / bd) * 4.5; player.vz = (bz / bd) * 4.5;
            if (callbacks.onNeedJump) callbacks.onNeedJump(modeState.modeId);
          }
          continue;
        }
        resolveHit(modeState, renderer, player, item, callbacks);
        return;
      }
    }
  }

  // 直接朝指定球门/目标射门（支持点击 3D 数字牌直冲/射门）
  function kickBallTo(modeState, renderer, target, callbacks) {
    if (!modeState || !modeState.ball || modeState.ballFlying) return false;
    var b = modeState.ball;
    var tx = target.x - b.pos.x;
    var tz = target.z - b.pos.z;
    var tl = Math.sqrt(tx * tx + tz * tz) || 1;
    modeState.ballVel = { x: (tx / tl) * 15.5, y: 4.8, z: (tz / tl) * 15.5 };
    modeState.ballFlying = true;
    modeState.kickTarget = target;
    renderer.burstParticles(b.pos.x, 0.5, b.pos.z, renderer.wildMode ? 0xf97316 : 0xffffff, 10);
    if (callbacks && callbacks.onKick) callbacks.onKick();
    return true;
  }

  function triggerAction(modeState, renderer, player, callbacks) {
    if (!modeState || modeState.locked) return false;
    if (modeState.modeId === 'soccer' && modeState.ball && !modeState.ballFlying) {
      var b = modeState.ball;
      if (dist2D(player.x, player.z, b.pos.x, b.pos.z) > 3.6) return false;
      var dirX = -Math.sin(player.ry);
      var dirZ = -Math.cos(player.ry);
      var best = modeState.targets[1] || modeState.targets[0];
      var bestScore = -999;
      for (var i = 0; i < modeState.targets.length; i++) {
        var g = modeState.targets[i];
        var vx = g.x - b.pos.x, vz = g.z - b.pos.z;
        var len = Math.sqrt(vx * vx + vz * vz) || 1;
        var score = (vx / len) * dirX + (vz / len) * dirZ - dist2D(player.x, player.z, g.x, g.z) * 0.04;
        if (score > bestScore) { bestScore = score; best = g; }
      }
      return kickBallTo(modeState, renderer, best, callbacks);
    }

    // 非足球模式：靠近目标直接重击/跃击；远离目标触发星光冲刺（Dash）！
    var nearest = null, minDist = 2.6;
    for (var j = 0; j < modeState.targets.length; j++) {
      var tg = modeState.targets[j];
      var d = dist2D(player.x, player.z, tg.x, tg.z);
      if (d < minDist && tg.cooldown <= 0) { minDist = d; nearest = tg; }
    }
    if (nearest) {
      player.ry = Math.atan2(player.x-nearest.x, player.z-nearest.z);
      resolveHit(modeState, renderer, player, nearest, callbacks);
      return true;
    }
    // 触发短距星光冲刺（可直接撞碎宝箱与水晶）
    player.dash = 0.28;
    player.vx = -Math.sin(player.ry) * 13.5;
    player.vz = -Math.cos(player.ry) * 13.5;
    renderer.burstParticles(player.x, 0.7, player.z, 0x38bdf8, 8);
    if (callbacks && callbacks.onDash) callbacks.onDash();
    return true;
  }

  // 装备随本岛的玩家对象释放。护盾只挡伤害，错题仍进入复习。
  function takeHit(state) {
    if (state.player.gift === 'shield') {
      state.player.gift = null;
      return true;
    }
    state.hearts = Math.max(0,state.hearts-1);
    return false;
  }

  // 连跳只计算腾空时命中的正确图腾。跑动、冲刺仍能正常通关。
  function totemBonus(player, correct, item) {
    var jumped = correct && item && player.y >= 0.25 && !(player.dash > 0);
    var pair = jumped && player.totemLit;
    player.totemLit = !!jumped && !pair;
    return pair ? 3 : 0;
  }

  function gemBonus(player, state) {
    var ring = state && state.shock;
    return (player.gift === 'star' ? 3 : 0) + (ring && ring.bonus && ring.rewarded ? 3 : 0);
  }

  MT.skyModes = {
    takeHit: takeHit, totemBonus: totemBonus, gemBonus: gemBonus,
    MODES: MODES,
    modeForIsland: modeForIsland,
    setupQuestion: setupQuestion,
    recoverPlayer: recoverPlayer,
    updateMode: updateMode,
    triggerAction: triggerAction,
    kickBallTo: kickBallTo
  };
})(window.MT = window.MT || {});

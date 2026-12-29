#!/usr/bin/env node
/**
 * [INPUT]: 加载基础运算、存储、Three.js、离线模型、动作和关卡脚本。
 * [OUTPUT]: 校验网格、出题、升降阶、装备、金环、闪避、碰撞保护、五岛回位、过门声画同步与对战计时。
 * [POS]: 用模拟渲染器独立验证云海冒险规则。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
'use strict';

var assert = require('node:assert/strict');
var fs = require('node:fs');
var path = require('node:path');
var vm = require('node:vm');

var store = {};
var ctx = {
  console: console, atob: atob,
  localStorage: {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  },
  setTimeout: function () { return 1; },
  clearTimeout: function () {},
  addEventListener: function () {},
  document: { addEventListener: function () {}, visibilityState: 'visible' }
};
ctx.window = ctx;
vm.createContext(ctx);

['core.js', 'ops.js', 'mul.js', 'div.js', 'add.js', 'sub.js', 'storage.js', 'sky-adaptive.js', 'sky-motion.js', 'sky-modes.js',
  'vendor/three.min.js', 'sky-cast.js', 'sky-dragon.js', 'sky-meshes.js', 'sky-art.js', 'sky-duel-art.js', 'sky-duel.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
});

var MT = ctx.MT;
MT.progress = MT.storage.defaults();

// 对战单独进入。普通冒险保留五岛循环。
assert.equal(MT.skyModes.modeForIsland(1,'duel').id, 'duel');
assert.equal(MT.skyModes.modeForIsland(5,'auto').id, 'boss');
assert.equal(MT.skyModes.modeForIsland(6,'auto').id, 'soccer');
var duel = MT.skyDuel;
[10,15].forEach(function (limit) {
  [20,60,120].forEach(function (fps) {
    var turn = duel.round(limit), events = [];
    for (var i=0; i<(limit+2)*fps; i++) {
      var event = duel.advance(turn,1/fps);
      if (event) events.push(event);
      if (event==='timeout') {
        assert.ok(Math.abs((i+1)/fps-limit) <= 1/fps + 1e-8);
        assert.equal(duel.commit(turn,1,true,2),false);
      }
    }
    assert.deepEqual(events,['warning','timeout','impact','done']);
    assert.equal(turn.index,-1);
    assert.equal(turn.left,0);
  });
});
// 读秒结束前答题，飞行期间不再触发超时或接受第二次输入。
var lastMoment = duel.round(10);
assert.equal(duel.advance(lastMoment,9.999),'warning');
assert.equal(duel.commit(lastMoment,1,true,2),true);
assert.equal(duel.commit(lastMoment,2,false,0),false);
assert.equal(lastMoment.combo,true);
assert.equal(lastMoment.index,1);
assert.equal(duel.advance(lastMoment,0.5),undefined);
assert.equal(duel.advance(lastMoment,0.05),'impact');
assert.equal(duel.advance(lastMoment,0.7),undefined);
assert.equal(duel.advance(lastMoment,0.2),'done');
var miss = duel.round(15);
assert.equal(duel.commit(miss,0,false,2),true);
assert.equal(miss.combo,false);
assert.equal(duel.advance(miss,0.55),'impact');
assert.equal(duel.advance(miss,0.7),'done');

// 真实网格与关节检查，不需要 WebGL 上下文。
function checkMesh(root) {
  root.updateMatrixWorld(true);
  root.traverse(function (node) {
    assert.ok(node.matrixWorld.elements.every(Number.isFinite));
    if (!node.isMesh) return;
    var geo = node.geometry;
    assert.ok(geo.attributes.position.array.every(Number.isFinite));
    if (geo.index) assert.ok(geo.index.array.every(function (idx) { return idx < geo.attributes.position.count; }));
  });
  MT.skyMeshes.disposeObject3D(root);
}
['plum','mint','amber','king'].forEach(function (skin) {
  var mesh = MT.skyMeshes.makeCritterMesh(skin==='amber',skin==='king',skin==='mint');
  assert.ok(mesh.getObjectByName(skin));
  var cr = {mesh:mesh,pos:{x:0,z:-4},baseX:0};
  var state = {time:1.4,shock:{active:false,cooldown:0.2}};
  MT.skyMotion.creature(cr,0,state,{x:0},false);
  state.solvedAnim = {t:0.15,item:{x:1}};
  MT.skyMotion.creature(cr,0,state,{x:1},false);
  checkMesh(mesh);
});
var chest = MT.skyArt.chest(0xff4757);
chest.userData.lid.rotation.x = -1.55;
[MT.skyMeshes.makePlayer('redcap').root,chest,MT.skyArt.crystal(0x8b5cf6),
  MT.skyArt.pad(0x2ed573),MT.skyArt.ball()].forEach(checkMesh);

// 1. 验证所有任务范围（addsub/add/sub/mul/div/all）下 Tier 1~10 生成 2400 题的严谨性
var scopes = ['addsub', 'add', 'sub', 'mul', 'div', 'all'];
var totalChecked = 0;
scopes.forEach(function (sc) {
  for (var tier = 1; tier <= 10; tier++) {
    var profile = MT.skyAdaptive.createProfile();
    profile.rating = 100 + (tier - 1) * 90 + 10;
    profile.tier = tier;
    var session = MT.skyAdaptive.createSession(sc);
    for (var n = 0; n < 40; n++) {
      var q = MT.skyAdaptive.nextQuestion(profile, session);
      assert.ok(q && typeof q.answer === 'number' && Number.isFinite(q.answer) && q.answer >= 0, '答案必须是非负整数: ' + JSON.stringify(q));
      assert.ok(q.expr && q.resolved && q.hint && q.speech, '题目文案完整');
      assert.equal(q.choices.length, 3, '每题必须有 3 个候选数字');
      assert.ok(q.choices.indexOf(q.answer) !== -1, '正确答案必须在候选数字中: ' + q.expr);
      assert.equal(new Set(q.choices).size, 3, '候选数字不可重复: ' + JSON.stringify(q.choices));
      totalChecked++;
    }
  }
});

// 2. 验证自适应定级与升阶曲线（快速全对从 Tier 4 跃升至高段位）
var fastProfile = MT.skyAdaptive.createProfile();
var fastSession = MT.skyAdaptive.createSession('addsub');
var startTier = fastProfile.tier;
for (var i = 0; i < 12; i++) {
  var fq = MT.skyAdaptive.nextQuestion(fastProfile, fastSession);
  MT.skyAdaptive.recordAnswer(fastProfile, fastSession, fq, true, 1600, false);
}
assert.ok(fastProfile.tier >= startTier + 3, '连续快速答对后应明显升阶，当前: ' + fastProfile.tier);

// 3. 验证温和退阶保护与螺旋错题重现队列
var struggleProfile = MT.skyAdaptive.createProfile();
struggleProfile.rating = 650;
struggleProfile.tier = MT.skyAdaptive.tierFromRating(650);
struggleProfile.placementLeft = 0;
var struggleSession = MT.skyAdaptive.createSession('addsub');
var missedQ = MT.skyAdaptive.nextQuestion(struggleProfile, struggleSession);
var r1 = MT.skyAdaptive.recordAnswer(struggleProfile, struggleSession, missedQ, false, 6500, false);
var r2 = MT.skyAdaptive.recordAnswer(struggleProfile, struggleSession, MT.skyAdaptive.nextQuestion(struggleProfile, struggleSession), false, 7000, false);
assert.ok(struggleProfile.tier < 7, '连续答错后应温和退阶');
assert.ok(r1.comfortTimeBonus > 0 || r2.comfortTimeBonus > 0, '退阶时应提供时间护盾保护信心');
assert.ok(struggleSession.retryQueue.length >= 1, '答错题目应进入螺旋复习队列');

// 4. 验证 5 种关卡模式轮换与布局（萌怪、射门、宝箱、跳台、Boss）
var fakeRenderer = {
  clearModeObjects: function () {},
  spawnGems: function () {},
  spawnGoal: function (id, x, z, v) { return { id: id, pos: { x: x, z: z }, value: v }; },
  spawnSoccerBall: function (x, z) { return { pos: { x: x, y: 0.42, z: z } }; },
  spawnCritter: function (id, x, z) { return { id: id, pos: { x: x, z: z } }; },
  spawnBoxOrCrystal: function (id, x, z, v) { return { id: id, pos: { x: x, z: z }, value: v }; }
};
for (var island = 1; island <= 5; island++) {
  var mDef = MT.skyModes.modeForIsland(island, 'auto');
  var sampleQ = MT.skyAdaptive.nextQuestion(fastProfile, fastSession);
  var mState = MT.skyModes.setupQuestion(fakeRenderer, mDef.id, sampleQ, island);
  assert.equal(mState.targets.length, 3, '每座岛必须有 3 个交互目标: ' + mDef.id);
  assert.equal(mState.targets.filter(function (t) { return t.isCorrect; }).length, 1, '每座岛必须恰好 1 个正确答案: ' + mDef.id);
  mState.targets.forEach(function (target) {
    [true, false].forEach(function (reduced) {
      var player = { x: target.x, y: 1, z: target.z, ry: 0.5, dash: 0.2, vx: 4 };
      var state = {};
      MT.skyModes.recoverPlayer(state, player, 0.25, reduced);
      assert.equal(player.z === target.z, reduced);
      MT.skyModes.recoverPlayer(state, player, 0, reduced);
      assert.equal(player.y, 0);
      assert.equal(player.vx, 0);
      mState.targets.forEach(function (next) {
        assert.ok(Math.hypot(player.x-next.x, player.z-next.z) > next.radius, '切题后应离开全部碰撞区');
      });
    });
  });
}
assert.equal(MT.skyModes.modeForIsland(5, 'auto').id, 'boss', '第 5 座岛应为 Boss 岛');

// 装备随玩家重建失效。护盾只抵挡一次，寻宝星不抵挡伤害。
var run = { hearts: 2, player: { gift: 'shield' } };
assert.equal(MT.skyModes.takeHit(run),true);
assert.equal(run.hearts,2);
assert.equal(MT.skyModes.takeHit(run),false);
assert.equal(run.hearts,1);
assert.equal(MT.skyModes.gemBonus({gift:'star'}),3);
assert.equal(MT.skyModes.gemBonus({}),0);

// 同一题跳过两次冲击波只奖一次。下一波仍能造成伤害。
var boss = MT.skyModes.setupQuestion(fakeRenderer,'boss',sampleQ,5);
var rewards = [], hits = 0;
var actor = { x:0, z:4, y:1, invuln:0 };
fakeRenderer.gems = [];
fakeRenderer.setShockwave = fakeRenderer.burstParticles = function () {};
[1,1,0].forEach(function (height) {
  actor.y = height;
  Object.assign(boss.shock,{active:true,radius:8.05,hitThisWave:false});
  MT.skyModes.updateMode(boss,fakeRenderer,actor,0.025,{
    onGem:function (n,kind) { rewards.push([n,kind]); },
    onWaveHit:function () { hits++; }
  });
});
assert.deepEqual(rewards,[[2,'dodge']]);
assert.equal(hits,1);

// 金环和红圈都在中心线到达时结算，不能因为帧率或原地停留重复奖惩。
[20,60,120].forEach(function (fps) {
  var hero = {x:0,z:4.3,y:0,invuln:0};
  var level = MT.skyModes.setupQuestion(fakeRenderer,'critter',sampleQ,1);
  var charges = 0, waves = 0;
  var hooks = {
    onCharge: function () { charges++; },
    onWave: function () { waves++; },
    onWaveHit: function () { assert.fail('金环不扣心'); },
    onGem: function () { assert.fail('金环不能直接发宝石'); }
  };
  for (var step=0; step<fps*16; step++) {
    hero.y = step < fps*4 ? 0 : 0.8;
    MT.skyModes.updateMode(level,fakeRenderer,hero,1/fps,hooks);
    if (step === fps*4) assert.equal(MT.skyModes.gemBonus(hero,level),0);
  }
  assert.equal(waves,2);
  assert.equal(charges,1);
  assert.equal(MT.skyModes.gemBonus(hero,level),3);
  assert.equal(MT.skyModes.gemBonus({gift:'star'},level),6);
  assert.equal(MT.skyModes.gemBonus(hero,MT.skyModes.setupQuestion(fakeRenderer,'critter',sampleQ,1)),0);
});

var calmBoss = MT.skyModes.setupQuestion(fakeRenderer,'boss',sampleQ,5);
var calmPlayer = {x:0,z:4,y:0,invuln:0};
calmBoss.relaxed = true;
Object.assign(calmBoss.shock,{active:true,radius:8.05});
MT.skyModes.updateMode(calmBoss,fakeRenderer,calmPlayer,0.025,{
  onWaveHit: function () { assert.fail('悠闲模式不因冲击波扣心'); }
});
assert.equal(calmPlayer.invuln,0);
assert.ok(calmBoss.shock.hitThisWave);
var trial = MT.skyModes.setupQuestion(fakeRenderer,'critter',sampleQ,1);
var wrong = trial.targets.find(function (t) { return !t.isCorrect; });
var resting = {x:wrong.x,z:wrong.z,y:0,invuln:0};
var answers = 0;
var countAnswer = {onAnswer:function () { answers++; }};
for (var tick=0;tick<100;tick++) MT.skyModes.updateMode(trial,fakeRenderer,resting,0.03,countAnswer);
assert.equal(answers,1,'停在同一块错误水晶上只判一次');
resting.z += 2;
MT.skyModes.updateMode(trial,fakeRenderer,resting,0.03,countAnswer);
resting.z = wrong.z;
MT.skyModes.updateMode(trial,fakeRenderer,resting,0.03,countAnswer);
assert.equal(answers,2,'离开再进入后可再次判定');

// 从边缘、起点和跳砸高处过门。各帧率均只起跳一次且落在桥面。
[20, 60, 120].forEach(function (fps) {
  [true, false].forEach(function (reduced) {
    [[-4.2,0,-4.6],[0,0,4.3],[3.9,1.3,-2]].forEach(function (start) {
      var player = { x: start[0], y: start[1], z: start[2] };
      var frames = Math.ceil(MT.skyMotion.duration*fps), leaps = 0;
      var sounds = [];
      MT.sound = { play: function (name) { sounds.push(name); } };
      for (var i = 0; i <= frames; i++) {
        var oldZ = player.z, oldY = player.y;
        MT.skyMotion.gateSounds(MT.skyMotion.duration-(i-1)/fps,MT.skyMotion.duration-i/fps);
        MT.skyMotion.crossGate(player, MT.skyMotion.duration-i/fps, reduced);
        assert.ok(player.z <= oldZ && player.z >= -10.601, '过门时不能折返或冲出桥面');
        if (oldY === 0 && player.y > 0) leaps++;
        if (reduced) assert.equal(player.fade, 0);
      }
      assert.deepEqual(sounds, ['gate','bridge','arrive']);
      delete MT.sound;
      assert.equal(leaps, reduced ? 0 : 1);
      assert.ok(Math.abs(player.x) < 0.001 && Math.abs(player.z+10.6) < 0.001);
      assert.equal(player.y, 0);
    });
  });
});

// 5. 验证 storage 备份兼容（含 sky 与不含 sky 的历史备份都能正常恢复）
MT.progress.sky.gems = 88;
MT.progress.sky.pet = 'fox';
MT.progress.sky.unlockedPets.push('fox');
var backupStr = MT.storage.backup();
var restored = MT.storage.readBackup(backupStr);
assert.equal(restored.sky.gems, 88);
assert.equal(restored.sky.pet, 'fox');
var legacy = JSON.parse(backupStr);
delete legacy.progress.sky;
var restoredLegacy = MT.storage.readBackup(JSON.stringify(legacy));
assert.equal(restoredLegacy.sky.pet, 'bunny', '旧备份缺少 sky 字段时应自动补全默认值');

console.log('check-sky-3d: ok (' + totalChecked + ' generated problems across +-/*, adaptive up/down, 5 island modes, gate at 20/60/120 fps, backup compat)');

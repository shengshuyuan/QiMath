#!/usr/bin/env node
/**
 * [INPUT]: 加载基础运算、二年级模式、存储、Three.js、离线模型、动作和关卡脚本。
 * [OUTPUT]: 校验大厅选项、暂停与错题回顾、头模面数、双角色网格、触盾时序、战术奖励、图腾连跳、每日任务、方块飞行、乘除口诀覆盖率、错题复习与分阶、错题分流、升降阶、装备、金环、闪避、碰撞保护、五岛回位、过门声画同步与对战计时。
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

['core.js', 'ops.js', 'mul.js', 'div.js', 'add.js', 'sub.js', 'storage.js', 'sky-daily.js', 'sky-tables.js', 'sky-junior.js', 'sky-junior-ui.js', 'sky-adaptive.js', 'sky-motion.js', 'sky-modes.js',
  'vendor/three.min.js', 'sky-cast.js', 'sky-dragon.js', 'sky-scout.js', 'sky-explorer.js', 'sky-meshes.js', 'sky-art.js', 'sky-duel-art.js', 'sky-duel.js', 'sky-ui.js', 'sky-hud.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
});

var MT = ctx.MT;
MT.progress = MT.storage.defaults();

// 大厅的视觉顺序就是键盘顺序。结算只合并重复展示，保留作答历史。
var profileUI = MT.skyAdaptive.createProfile();
var lobbyHTML = MT.skyUI.buildShellHTML(profileUI,'addsub',false);
assert.equal((lobbyHTML.match(/data-sky-mode=/g)||[]).length,7);
assert.ok(lobbyHTML.indexOf('data-sky-mode="duel"') < lobbyHTML.indexOf('data-sky-mode="auto"'));
assert.match(MT.skyUI.renderPauseHTML(2,10,true),/第 2 战/);
assert.match(MT.skyUI.renderPauseHTML(2,10,false),/返回大厅/);
var repeated = {resolved:'9 + 3 = 12',hint:'凑十'};
var mistakes = [repeated,repeated,repeated,{resolved:'8 + 7 = 15',hint:'凑十'}];
var review = MT.skyUI.renderEndRunHTML(1,0,profileUI,'addsub','duel',mistakes);
assert.equal((review.match(/class="sky-note-row"/g)||[]).length,2);
assert.equal(mistakes.length,4);
assert.match(review,/sky-end-lobby/);

// 对战单独进入。普通冒险保留五岛循环。
assert.equal(MT.skyModes.modeForIsland(1,'duel').id, 'duel');
assert.equal(MT.skyModes.modeForIsland(5,'auto').id, 'boss');
assert.equal(MT.skyModes.modeForIsland(6,'auto').id, 'soccer');
var duel = MT.skyDuel;
// 选卡后的连对独立计数。失手灭火，最后一球仍可反击。
[
  [[true,true,true],[0,9,0]],
  [[true,false,true,true],[0,0,0,9]],
  [[true,false,true,false,true],[0,0,0,0,0]]
].forEach(function (example) {
  var battle={};
  assert.deepEqual(example[0].map(function (ok) {return duel.resolveTactic(battle,'fire',ok);}),example[1]);
});
var finalBall = {ember:0};
assert.equal(duel.resolveTactic(finalBall,'fire',true,true),0);
assert.equal(finalBall.ember,0);
assert.equal(duel.resolveTactic({ember:1},'fire',true,true),9);
var heavy={};
duel.resolveTactic(heavy,'quake',false);
assert.equal(heavy.extra,undefined);
duel.resolveTactic(heavy,'quake',true);
duel.resolveTactic(heavy,'quake',true);
assert.equal(heavy.extra,3);
assert.equal(duel.resolveTactic({},'shield',true),0);
var jumper={y:0.5,dash:0};
assert.equal(MT.skyModes.totemBonus(jumper,true,{}),0);
assert.equal(MT.skyModes.totemBonus(jumper,false,{}),0);
assert.equal(MT.skyModes.totemBonus(jumper,true,{}),0);
assert.equal(MT.skyModes.totemBonus(jumper,true,{}),3);
assert.equal(jumper.totemLit,false);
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
[20,60,120].forEach(function (fps) {
  [true,false].forEach(function (correct) {
    var turn=duel.round(10), events=[];
    duel.commit(turn,0,correct,2);
    for (var i=0; i<2*fps; i++) {
      var event=duel.advance(turn,1/fps);
      if (event) events.push(event);
      if (event==='parry') assert.ok(turn.age>=turn.guardAt && turn.age<turn.guardAt+1/fps+1e-8);
      if (event==='impact') assert.ok(turn.age>=turn.impactAt && turn.age<turn.impactAt+1/fps+1e-8);
    }
    assert.deepEqual(events,correct ? ['parry','impact','done'] : ['impact','done']);
  });
});
var lastMoment = duel.round(10);
assert.equal(duel.advance(lastMoment,9.999),'warning');
assert.equal(duel.commit(lastMoment,1,true,2),true);
assert.equal(duel.commit(lastMoment,2,false,0),false);
assert.equal(lastMoment.combo,true);
assert.equal(lastMoment.index,1);
assert.equal(duel.advance(lastMoment,0.5),'parry');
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
  if (skin==='plum') {
    var face=mesh.userData.face;
    assert.equal(face.jaw.name,'jaw');
    state.solvedAnim = {t:0.27,flight:0.3,item:{x:1}};
    MT.skyMotion.creature(cr,0,state,{x:1},false);
    assert.ok(face.jaw.rotation.x>0.3 && face.mouth.scale.y>1.9);
    MT.skyMotion.creature(cr,0,state,{x:1},true);
    assert.equal(face.jaw.rotation.x,0);
    var parts=MT.skyCastParts;
    MT.skyCastParts=Object.assign({},parts,{jaw:undefined});
    var older=MT.skyMeshes.makeCritterMesh(false,false,false);
    assert.equal(older.userData.face.mouth.name,'grin');
    checkMesh(older);
    MT.skyCastParts=parts;
  }
  state.solvedAnim = {t:0.15,item:{x:1}};
  MT.skyMotion.creature(cr,0,state,{x:1},false);
  checkMesh(mesh);
});
var chest = MT.skyArt.chest(0xff4757);
chest.userData.lid.rotation.x = -1.55;
[MT.skyMeshes.makePlayer('redcap').root,chest,MT.skyArt.crystal(0x8b5cf6),
  MT.skyArt.pad(0x2ed573),MT.skyArt.ball()].forEach(checkMesh);

// 角色的头饰、眼睑和装备在每个姿态下都必须有效。
['scout','dragon'].forEach(function (avatar) {
  ['redcap','astro','wizard','crown'].forEach(function (hat) {
    var rig=MT.skyMeshes.makePlayer(hat,avatar), T=ctx.THREE;
    assert.equal(!!rig.explorer,avatar==='scout');
    if (rig.explorer) {
      ['face','hair','smile','eye0Gloss','eye1Gloss'].forEach(function (part) {
        assert.ok(rig.head.getObjectByName(part),part);
      });
      assert.equal(!!rig.head.getObjectByName('cap'),hat==='redcap');
      if (hat==='redcap') {
        var count=0;
        rig.head.traverse(function (o) {
          if (o.isMesh) count+=(o.geometry.index || o.geometry.attributes.position).count/3;
        });
        assert.ok(count>0 && count<16000);
      }
    }
    var r={dragon:rig,player:rig.root,worldGroup:new T.Group(),time:2,hitTime:-2,
      camera:new T.Group(),landing:new T.Mesh(),landedAt:-1,pulse:{visible:false}};
    MT.skyMotion.build(r);
    [0,1,0].forEach(function(y) {
      r.time+=0.16;
      MT.skyMotion.pose(r,{x:0,z:0,y:y,vy:y?4:-3,speed:6,dash:0,gift:'shield'},0.016,0,0.1);
      assert.equal(rig.shield.visible,true);
      assert.equal(rig.eyes.length,2);
      checkMesh(rig.root.clone());
    });
    var steps=[];
    MT.sound={ play:function (name) { steps.push(name); } };
    var walker={x:0,z:0,y:0,vy:0,speed:6,dash:0};
    r.step=0;
    for (var i=0;i<60;i++) MT.skyMotion.pose(r,walker,1/60,0,1);
    assert.deepEqual(steps,['foot','foot','foot','foot','foot']);
    r.reduceMotion=true;
    for (var j=0;j<60;j++) MT.skyMotion.pose(r,walker,1/60,0,1);
    assert.equal(steps.length,5);
    assert.equal(rig.legL.position.y,rig.legR.position.y);
    assert.equal(rig.pack.rotation.x,0);
    delete MT.sound;
    checkMesh(rig.root);
  });
});

// 每日只发一次。跨天避免重复，兼容没有任务的旧档。
var originalDay=MT.core.todayKey, day='2026-12-28', dailyProfile=MT.skyAdaptive.createProfile();
MT.core.todayKey=function(){return day;};
MT.skyDaily.cards(dailyProfile);
var yesterday=dailyProfile.daily.list.map(function(q){return q.id;});
assert.equal(new Set(yesterday).size,3);
var allEvents={free:12,stage:2,gem:60,goal:3,duel:5,crate:5,wild:2,totem:4,boss:1};
assert.equal(MT.skyDaily.advance(dailyProfile,allEvents).length,3);
assert.equal(MT.skyDaily.advance(dailyProfile,allEvents).length,0);
assert.equal(dailyProfile.gems,90);
day='2026-12-29';
assert.ok(MT.skyDaily.cards(dailyProfile).every(function(card){return !card.got && !card.progress;}));
assert.ok(dailyProfile.daily.list.every(function(q){return !yesterday.includes(q.id);}));
MT.core.todayKey=originalDay;

// 1. 验证所有任务范围（addsub/add/sub/mul/div/all）下 Tier 1~10 生成 2400 题的严谨性
function fillFacts(progress,op,n) {
  var bag = MT[op].bag(progress);
  MT.mul.keys().slice(0,n).forEach(function (key) {
    var f = MT.mul.parse(key);
    bag.mastered[op==='mul' ? key : f.a*f.b+'d'+f.b] = true;
  });
}
var beforeTables=MT.progress;
MT.progress=MT.storage.defaults();
fillFacts(MT.progress,'mul',45);
fillFacts(MT.progress,'div',45);
var scopes = ['addsub', 'add', 'sub', 'mul', 'div', 'all'];
var totalChecked = 0;
scopes.forEach(function (sc) {
  for (var tier = 1; tier <= 10; tier++) {
    var profile = MT.skyAdaptive.createProfile();
    profile.rating = 100 + (tier - 1) * 90 + 10;
    profile.tier = tier;
    profile.tiers.addsub=profile.tiers.all=tier;
    profile.tableProgress.mul=profile.tableProgress.div=(tier-1)*6;
    var session = MT.skyAdaptive.createSession(sc);
    for (var n = 0; n < 40; n++) {
      var q = MT.skyAdaptive.nextQuestion(profile, session);
      assert.ok(q && typeof q.answer === 'number' && Number.isFinite(q.answer) && q.answer >= 0, '答案必须是非负整数: ' + JSON.stringify(q));
      assert.ok(q.expr && q.resolved && q.hint && q.speech, '题目文案完整');
      assert.equal(q.choices.length, 3, '每题必须有 3 个候选数字');
      assert.ok(q.choices.indexOf(q.answer) !== -1, '正确答案必须在候选数字中: ' + q.expr);
      assert.equal(new Set(q.choices).size, 3, '候选数字不可重复: ' + JSON.stringify(q.choices));
      if (q.op==='div' || q.op==='mul') {
        var nums=q.resolved.match(/\d+/g).map(Number);
        var left=q.op==='div' ? nums[2] : nums[0];
        assert.equal(left*nums[1],q.op==='div' ? nums[0] : nums[2]);
        assert.ok(nums[1]>=1 && nums[1]<=9);
        if (tier<=7) assert.ok(left>=1 && left<=[0,3,5,6,7,8,9,9][tier]);
        if (tier===8) assert.equal(left,10);
        if (tier>=9) assert.ok(left>=11 && left<=(tier===9 ? 15 : q.op==='div' ? 18 : 24));
        if (tier<7) assert.ok(!q.expr.includes('?'));
      }
      totalChecked++;
    }
  }
});

// 旧高分、跨科和错题队列都不能跳过口诀。快答和慢答用同一条进度线。
['mul','div'].forEach(function(op) {
  MT.progress=MT.storage.defaults();
  var a=MT.skyAdaptive, p=a.normalizeProfile({tiers:{mul:10,div:10,all:10},gems:99});
  var session=a.createSession(op);
  session.retryQueue.push({q:{op:op,expr:op==='mul'?'18 × 5':'90 ÷ 5'},wait:1});
  assert.equal(a.getDomainTier(p,op),1);
  for (var n=0;n<54;n++) {
    var q=a.nextQuestion(p,session);
    assert.equal(q.tier,1+Math.floor(n/6));
    if (op==='div' && n>=42 && n<48) assert.equal(q.answer===10,n%2===0);
    a.recordAnswer(p,session,q,true,n%2 ? 500 : 9500,false);
    if (n%6===5) p=a.normalizeProfile(p);
  }
  assert.equal(a.getDomainTier(p,op),10);
  assert.equal(a.getDomainTier(p,op==='mul'?'div':'mul'),1);
  MT.progress=MT.storage.defaults();
  var fresh=a.createProfile(), trial=a.createSession('all');
  var item=a.nextQuestion(fresh,a.createSession(op));
  a.recordAnswer(fresh,trial,item,true,300,true);
  assert.equal(fresh.tableProgress[op],0);
  a.recordAnswer(fresh,trial,item,true,300,false);
  assert.equal(fresh.tableProgress[op],1);
  a.recordAnswer(fresh,trial,item,false,300,false);
  a.recordAnswer(fresh,trial,item,true,300,false);
  assert.equal(fresh.tableProgress[op],0);
});
// 交换因数和互换除数、商只算一条。旧进度不能直接跳过乘 10 或商为 10。
['mul','div'].forEach(function(op) {
  var a=MT.skyAdaptive, t=MT.skyTables, other=op==='mul'?'div':'mul';
  MT.progress=MT.storage.defaults();
  var p=MT.progress.sky, session=a.createSession(op);
  p.taskScope=op;
  p.tableProgress[op]=60;
  fillFacts(MT.progress,op,40);
  if (op==='div') MT.progress.divMastered['6d2']=true;
  assert.equal(t.count(op),40);
  assert.equal(a.getDomainTier(p,op),7);
  assert.equal(t.count(other),0);
  assert.match(MT.skyUI.renderLobbyStatsHTML(p,op),/掌握口诀 40\/45/);
  var backup=MT.storage.backup();
  var q=a.nextQuestion(p,session);
  assert.equal(q.tier,7);
  assert.ok(q.syncKey);
  a.recordAnswer(p,session,q,true,500,true);
  a.recordAnswer(p,session,Object.assign({},q,{isBounty:true}),true,500,false);
  a.recordAnswer(p,session,Object.assign({},q,{isRetry:true}),true,500,false);
  assert.equal(t.count(op),40);
  assert.equal(p.tableProgress[op],42);
  var result=a.recordAnswer(p,session,q,true,500,false);
  assert.equal(result.nextTier,8);
  assert.equal(t.count(op),41);
  assert.match(MT.skyUI.renderEndRunHTML(1,10,p,op,'duel',[]),/掌握口诀 41\/45/);
  assert.equal(a.nextQuestion(p,session).resolved.split(' = ')[op==='mul'?0:1].split(' ')[0],'10');
  var restored=MT.storage.readBackup(backup);
  assert.equal(restored.sky.tier,7);
  assert.equal(restored.sky.tableProgress[op],42);
  assert.equal(t.count(op,restored),40);
  var unlocked=MT.storage.backup();
  MT.progress=MT.storage.defaults();
  assert.equal(MT.storage.readBackup(unlocked).sky.tier,8);

  // 答错后立即改对不算掌握，原方向需再独立答对两次。
  var first=a.createProfile(), trial=a.createSession(op);
  var k=op==='mul'?'2x3':'6d2';
  var item={op:op,id:op+':test',syncKey:k,expr:op==='mul'?'2 × 3':'6 ÷ 2'};
  if (op==='div') MT.progress.divMastered['6d3']=true;
  a.recordAnswer(first,trial,item,true,500,false);
  assert.equal(t.count(op),1);
  a.recordAnswer(first,trial,item,false,500,false);
  a.recordAnswer(first,trial,item,true,500,false);
  assert.equal(t.count(op),0);
  assert.equal(MT[op].bag(MT.progress).wrong[k].rightStreak,0);
  for (var j=0;j<2;j++) {
    trial=a.createSession(op);
    var pair=t.pick(first,trial,op,1);
    assert.equal(op==='mul'?MT.mul.canon(pair[0],pair[1]):pair[0]*pair[1]+'d'+pair[1],k);
    a.recordAnswer(first,trial,Object.assign({},item,{isRetry:false}),true,500,false);
    assert.equal(t.count(op),j);
  }
  assert.ok(!MT[op].bag(MT.progress).needs[k]);
  assert.equal(t.count(other),0);

  // 混合练习也按分科门槛过滤两位数题。答错后跌破 41 条，回到表内复习。
  MT.progress=MT.storage.readBackup(unlocked);
  p=MT.progress.sky;
  a.recordAnswer(p,a.createSession('all'),q,false,500,false);
  assert.equal(t.count(op),40);
  assert.equal(a.getDomainTier(p,op),7);
  var mixedSession=a.createSession('all');
  mixedSession.retryQueue.push({q:{op:op,expr:op==='mul'?'10 × 4':'40 ÷ 4'},wait:1});
  p.skyWrong=[{op:op,expr:op==='mul'?'10 × 4':'40 ÷ 4',answer:op==='mul'?40:10}];
  for (var m=0;m<100;m++) {
    var mixed=a.nextQuestion(p,mixedSession);
    if (mixed.op==='mul' || mixed.op==='div') assert.ok(mixed.syncKey);
  }

  // 从零开始多轮模拟，跨局也要优先出新题。每六题重建会话。
  for (var run=0;run<100;run++) {
    MT.progress=MT.storage.defaults();
    p=MT.progress.sky;
    var seen=new Set();
    for (var n=0;n<48;n++) {
      if (n%6===0) session=a.createSession(op);
      q=a.nextQuestion(p,session);
      if (n<42) {
        var nums=q.resolved.match(/\d+/g).map(Number);
        seen.add(MT.mul.canon(op==='mul'?nums[0]:nums[2],nums[1]));
        assert.equal(seen.size,n+1);
        assert.ok(q.tier<=7);
      }
      if (n===42) assert.equal(q.tier,8);
      a.recordAnswer(p,session,q,true,1300,false);
    }
    assert.equal(t.count(op),45);
    assert.equal(a.getDomainTier(p,op),9);
  }
});
var originalProgress=beforeTables;
MT.progress=MT.storage.defaults();
MT.progress.divWrong={'6d2':{},'81d9':{}};
var oldSky=MT.skyAdaptive.normalizeProfile({skyWrong:[{op:'mul',expr:'21 × 4',answer:84}]});
var gotBounty=false;
vm.runInContext('var savedRandom=Math.random; Math.random=function(){return 0.1;}',ctx);
for(var sample=0;sample<100;sample++) {
  var oldQ=MT.skyAdaptive.nextQuestion(oldSky,MT.skyAdaptive.createSession('div'));
  if (oldQ.isBounty) { assert.equal(oldQ.expr,'6 ÷ 2'); assert.equal(oldQ.answer,3); gotBounty=true; }
  var addQ=MT.skyAdaptive.nextQuestion(oldSky,MT.skyAdaptive.createSession('addsub'));
  assert.ok(['add','sub','addsub'].includes(addQ.op));
}
vm.runInContext('Math.random=savedRandom',ctx);
assert.ok(gotBounty);
MT.progress=originalProgress;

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
  if (mState.ball) {
    var striker = {x:0,z:4.3,y:0,ry:0};
    MT.skyModes.recoverPlayer(mState,striker,0,false);
    assert.equal(striker.x,mDef.spawnX);
    assert.equal(striker.z,mDef.spawnZ);
    assert.ok(Math.abs(striker.x-mState.ball.pos.x)>1.2);
    assert.ok(Math.hypot(striker.x-mState.ball.pos.x,striker.z-mState.ball.pos.z)<3.6);
  }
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

// 同一块数字只结算一次，飞到怪物时只触发一次震动。
var scene=MT.skyModes.setupQuestion(fakeRenderer,'critter',sampleQ,1);
var hitBlock=scene.targets.find(function(t){return t.isCorrect;});
var hitsOnFoe=0,scoreEvents=0;
Object.assign(fakeRenderer,{celebrate:function(){},removeLabel:function(){},triggerShake:function(){hitsOnFoe++;}});
Object.assign(hitBlock.entity,{mesh:MT.skyArt.block(1,2),ring:new ctx.THREE.Group(),tag:{el:{}}});
var runner={x:hitBlock.x,z:hitBlock.z,y:0,invuln:0};
for(var frame=0;frame<36;frame++) {
  MT.skyModes.updateMode(scene,fakeRenderer,runner,1/60,{onAnswer:function(){scoreEvents++;}});
  if(frame===9) assert.ok(hitBlock.entity.mesh.position.y>2);
}
assert.equal(scoreEvents,1);
assert.equal(hitsOnFoe,1);
assert.equal(hitBlock.entity.mesh.visible,false);
checkMesh(hitBlock.entity.mesh);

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
MT.progress.sky.avatar='dragon';
MT.progress.sky.daily=dailyProfile.daily;
MT.progress.sky.unlockedPets.push('fox');
MT.progress.sky.tableProgress={mul:42,div:17};
var backupStr = MT.storage.backup();
var restored = MT.storage.readBackup(backupStr);
assert.equal(restored.sky.gems, 88);
assert.equal(restored.sky.tableProgress.mul,42);
assert.equal(restored.sky.tableProgress.div,17);
var badCourse=JSON.parse(backupStr);
badCourse.progress.sky.tableProgress.div=61;
assert.throws(function(){MT.storage.readBackup(JSON.stringify(badCourse));});
assert.equal(restored.sky.pet, 'fox');
assert.equal(restored.sky.avatar,'dragon');
assert.ok(MT.skyDaily.valid(restored.sky.daily));
var invalid=JSON.parse(backupStr);
invalid.progress.sky.daily.list[0].id='constructor';
assert.throws(function(){MT.storage.readBackup(JSON.stringify(invalid));});
var legacy = JSON.parse(backupStr);
delete legacy.progress.sky.tableProgress;
assert.equal(MT.storage.readBackup(JSON.stringify(legacy)).sky.tableProgress.mul,0);
delete legacy.progress.sky.avatar;
delete legacy.progress.sky.daily;
assert.equal(MT.storage.readBackup(JSON.stringify(legacy)).sky.avatar,'scout');
delete legacy.progress.sky;
var restoredLegacy = MT.storage.readBackup(JSON.stringify(legacy));
assert.equal(restoredLegacy.sky.pet, 'bunny', '旧备份缺少 sky 字段时应自动补全默认值');

console.log('check-sky-3d: ok (' + totalChecked + ' generated problems across +-/*, 200 table runs, 40/41 mastery gate, adaptive up/down, 5 island modes, gate at 20/60/120 fps, backup compat)');

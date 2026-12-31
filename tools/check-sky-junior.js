#!/usr/bin/env node
/**
 * [INPUT]: 加载真实存档、题库、二年级规则和经典自适应入口。
 * [OUTPUT]: 验证课程边界、跨模式隔离、家长解锁、保护、奖励、跨日复习和备份。
 * [POS]: 无浏览器的学习规则回归。对战输入和画面另做浏览器验收。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const ctx={console,localStorage:{getItem(){return null;},setItem(){},removeItem(){}},
  setTimeout(){},clearTimeout(){},addEventListener(){},document:{addEventListener(){}}};
ctx.window=ctx;
vm.createContext(ctx);
for (const f of ['core','ops','mul','div','add','sub','storage','sky-daily','sky-tables','sky-junior','sky-adaptive','sky-modes']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/'+f+'.js'),'utf8'),ctx,{filename:f});
}
const M=ctx.MT, a=M.skyAdaptive, junior=M.skyJunior;
let p,j,s;
function reset(scope='mul') {
  M.progress=M.storage.defaults();
  p=M.progress.sky; j=p.junior;
  assert.equal(j.enabled,false);
  j.enabled=true;
  s=a.createSession(scope);
}
function take(ok=true,hint=false){
  const q=a.nextQuestion(p,s);
  const {op,a:x,b:y}=q.junior;
  assert.equal(q.answer,({add:x+y,sub:x-y,mul:x*y,div:x})[op]);
  assert.equal(new Set(q.choices).size,3);
  assert.ok(q.choices.includes(q.answer));
  if (!j.advanced && ['mul','div'].includes(op)) assert.ok(x<=9 && y<=9);
  if (op==='div') assert.equal(Number(q.expr.split(' ')[0]),x*y);
  const outcome=a.recordAnswer(p,s,q,ok,2700,hint);
  return {q,outcome};
}
reset();
assert.equal(junior.info(p).divOpen,false);
assert.equal(junior.relaxed(p),true);
assert.equal(take(true,true).q.op,'mul');
assert.equal(j.mul.length,0);
assert.equal(take().outcome.bonus,0);
assert.equal(take().outcome.bonus,5);
assert.equal(take().outcome.bonus,0);
reset();
for (let n=1;n<=45;n++) {
  const f=take().q.junior;
  if (n<=3) assert.ok(Math.max(f.a,f.b)<=2);
  else assert.equal(Math.max(f.a,f.b),Math.ceil((Math.sqrt(8*n+1)-1)/2));
  assert.equal(j.mul.length,n);
  assert.equal(junior.info(p).divOpen,n>=15);
  assert.equal(junior.info(p).index,[15,21,28,36].filter(limit=>n>=limit).length);
}
assert.equal(p.crates,5);
s=a.createSession('div');
for(let n=1;n<=45;n++) {
  take();
  assert.equal(j.div.length,n);
}
for(const op of ['mul','div','all','addsub','add','sub']){
  s=a.createSession(op);
  for(let i=0;i<300;i++){
    const q=take().q;
    if (op==='add'||op==='sub') assert.equal(q.op,op);
    if(q.op==='add') assert.ok(q.answer<=100);
    if(q.op==='sub') assert.ok(q.junior.a<=100 && q.answer>0);
  }
}
assert.equal(p.tableProgress.mul+p.tableProgress.div,0);
assert.deepEqual(Object.keys(M.progress.mastered),[]);
assert.deepEqual(Object.keys(M.progress.divMastered),[]);
j.advanced=true;
for(const op of ['mul','div']){
  s=a.createSession(op);
  assert.equal(take().q.junior.a,10);
  for(let k=0;k<20;k++) take();
  assert.equal(junior.tier(p,op),9);
}
j.advanced=false;
j.wrong=[{op:'mul',a:14,b:3,day:M.core.todayKey(),clean:0}];
s=a.createSession('mul');
s.retryQueue.push({q:{junior:j.wrong[0]},wait:1});
for(let i=0;i<35;i++) take();
j.enabled=false;
assert.equal(a.getDomainTier(p,'mul'),1);
assert.ok(!a.nextQuestion(p,s).junior);
j.enabled=true;
assert.equal(j.mul.length,45);

for(const op of ['add','sub']){
  reset(op);
  for(let i=0;i<12;i++){
    const q=take().q;
    assert.ok((op==='add'?q.answer:q.junior.a)<=20);
  }
  j[op]=40;
  const bad=take(false).q;
  a.recordAnswer(p,s,bad,false,3500,false);
  a.recordAnswer(p,s,bad,true,3500,false);
  assert.equal(j[op],40);
  assert.equal(s.easier,2);
  for(let k=0;k<2;k++){
    const q=take().q;
    assert.ok((op==='add'?q.answer:q.junior.a)<=10);
  }
}
reset('all');
for(let n=0;n<100;n++) {
  const q=take().q;
  assert.ok(['add','sub'].includes(q.op));
  assert.ok((q.op==='add'?q.answer:q.junior.a)<=10);
}
assert.equal(j.add+j.sub,0);
j.mul=['1x2'];
for(let n=0;n<100;n++) {
  const q=take().q;
  assert.equal(q.op,'mul');
  assert.equal(q.answer,2);
}
assert.equal(j.mul.length,1);
j.add=6;
j.wrong=[{op:'add',a:8,b:9,day:M.core.todayKey(),clean:0}];
for(let n=0;n<100;n++){
  const q=take().q;
  assert.ok(['mul','add'].includes(q.op) && q.answer<=10);
}
assert.equal(j.add,6);
s=a.createSession('div');
assert.notEqual(a.nextQuestion(p,s).op,'div');
j.division=true;
assert.equal(take().q.op,'div');

reset();
let day='2026-12-31';
M.core.todayKey=()=>day;
const failed=take(false).q;
const S={question:failed,player:{gift:'shield'},hearts:5};
assert.ok(junior.protect(S));
assert.equal(S.player.gift,'shield');
assert.equal(junior.protect(S),false);
assert.ok(M.skyModes.takeHit(S));
assert.equal(S.hearts,5);
assert.equal(S.player.gift,null);
a.recordAnswer(p,s,failed,true,700,false);
assert.equal(j.mul.length,0);
day='2027-01-01';
assert.equal(junior.info(p).rescues,1);
assert.equal(junior.info(p).rescueOp,'mul');
s=a.createSession('mul');
const rescue=take();
assert.equal(rescue.q.rescue,true);
assert.equal(rescue.q.expr,failed.expr);
assert.equal(rescue.outcome.bonus,3);
assert.equal(junior.info(p).rescues,0);
assert.equal(junior.info(p).rescueOp,null);
assert.equal(j.today,1);
s=a.createSession('mul');
take();
assert.equal(j.wrong.length,0);
assert.equal(j.mul.length,1);
for(let k=0;k<12;k++) junior.victory(p);
assert.equal(p.unlockedPets.filter(id=>id==='fox').length,1);
assert.ok(p.unlockedPets.includes('dragon') && p.unlockedHats.includes('astro') && p.unlockedTrails.includes('rainbow'));
const data=JSON.parse(M.storage.backup());
assert.equal(JSON.stringify(M.storage.readBackup(JSON.stringify(data)).sky.junior),JSON.stringify(j));
for (const bad of [{advanced:'true'},{scope:'other'},{today:4},{mul:['9x9','9x9']},{div:['1x10']},{wrong:[{op:'div',a:10,b:0,clean:0,day}]},{unknown:true}]){
  const clone=JSON.parse(JSON.stringify(data));
  Object.assign(clone.progress.sky.junior,bad);
  assert.throws(()=>M.storage.readBackup(JSON.stringify(clone)));
}
delete data.progress.sky.junior;
assert.equal(M.storage.readBackup(JSON.stringify(data)).sky.junior.enabled,false);
console.log('check-sky-junior: ok (5 islands, 45+45 facts, 6 scopes, 20/100 limits, guard, rescue, rewards, backup)');

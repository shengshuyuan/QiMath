/**
 * [INPUT]: 读取 MT.mul 口诀、MT.core 本地日期和冒险题目工厂。
 * [OUTPUT]: MT.skyJunior 提供二年级选题、学习记录、营救、奖励与小龙保护。
 * [POS]: 学习记录独立于经典段位。两种模式共用角色、宝石和营地收藏。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var keys = MT.mul.keys();
  var islands = ['嫩芽岛','蜜桃岛','珊瑚岛','月光岛','彩虹岛'];
  var ends = [15,21,28,36,45];
  var ops = ['add','sub','mul','div'];
  var scopes = ['addsub','add','sub','mul','div','all'];
  function fresh() {
    return { enabled:false, division:false, advanced:false, scope:'mul', relax:true,
      mul:[], div:[], add:0, sub:0, mulExtra:0, divExtra:0, wrong:[], day:'', today:0, wins:0 };
  }
  function active(p) { return !!(p && p.junior && p.junior.enabled); }
  function date(s) { return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function integer(n,max) { return Number.isSafeInteger(n) && n>=0 && n<=max; }
  function isTable(op) { return op==='mul' || op==='div'; }
  function validWrong(w) {
    if (!w || !ops.includes(w.op) || (w.day!=='' && !date(w.day)) || !integer(w.clean,1) ||
        !integer(w.a,100) || !integer(w.b,100) || !w.a || !w.b ||
        Object.keys(w).some(function(k){return !['op','a','b','clean','day'].includes(k);})) return false;
    if (isTable(w.op)) return w.a<=15 && w.b<=9;
    return w.op==='add' ? w.a+w.b<=100 : w.a>w.b;
  }
  function valid(j) {
    var model = fresh();
    return !!j && typeof j==='object' && !Array.isArray(j) &&
      Object.keys(j).every(function(k){return Object.hasOwn(model,k);}) &&
      ['enabled','division','advanced','relax'].every(function(k){return typeof j[k]==='boolean';}) &&
      scopes.includes(j.scope) && (j.day==='' || date(j.day)) && integer(j.today,3) &&
      ['add','sub','mulExtra','divExtra','wins'].every(function(k){return integer(j[k],100);}) &&
      ['mul','div'].every(function(op) {
        return Array.isArray(j[op]) && j[op].length<=45 && new Set(j[op]).size===j[op].length &&
          j[op].every(function(k){return keys.includes(k);});
      }) && Array.isArray(j.wrong) && j.wrong.length<=24 && j.wrong.every(validWrong);
  }
  function restore(j) { return valid(j) ? JSON.parse(JSON.stringify(j)) : fresh(); }

  // 每一组先补齐没学过的口诀，再开放下一组。交换因数只点亮一颗星。
  function limit(list) {
    var next = keys.find(function(k){return !list.includes(k);});
    return next ? Math.max(2,MT.mul.parse(next).b) : 9;
  }
  function completed(j) {
    var n = ends.findIndex(function(end){return !keys.slice(0,end).every(function(k){return j.mul.includes(k);});});
    return n<0 ? ends.length : n;
  }
  function relaxed(p) { return active(p) ? p.junior.relax : p.relaxMode; }
  function divOpen(j) { return j.division || completed(j)>0; }
  function maxFactor(j,op) {
    if (j.advanced && j[op].length===45 && (op!=='div' || j.division || j.mul.length===45)) return j[op+'Extra']<6 ? 10 : 15;
    var max=limit(j[op]);
    if (op==='div' && !j.division) max=Math.min(max,4+completed(j));
    return max;
  }
  function tier(p,scope) {
    var j=p.junior;
    if (!isTable(scope)) {
      var value=scope==='add'||scope==='sub' ? j[scope] : Math.min(j.add,j.sub);
      return Math.min(5,1+Math.floor(value/6));
    }
    var max=maxFactor(j,scope);
    return max>10 ? 9 : max===10 ? 8 : Math.max(1,max-2);
  }
  function label(p,scope) {
    var j=p.junior;
    if (scope==='all') return '复习学过的题';
    if (!isTable(scope)) return tier(p,scope)<3 ? '20 以内加减' : '100 以内加减';
    var max=maxFactor(j,scope);
    if (max>9) return MT.skyAdaptive.tierName(scope,max===10?8:9);
    return scope==='div' ? '表内除法' : max+' 的口诀';
  }
  function yesterday() {
    var d=new Date(MT.core.todayKey()+'T12:00:00Z');
    d.setUTCDate(d.getUTCDate()-1);
    return d.toISOString().slice(0,10);
  }
  function allowed(j,w) {
    if (w.op==='div' && !divOpen(j)) return false;
    if (isTable(w.op)) return Math.max(w.a,w.b)<=maxFactor(j,w.op);
    return (w.op==='add' ? w.a+w.b : w.a)<=(j[w.op]<12?20:100);
  }
  function info(p) {
    var j=p.junior, index=Math.min(4,completed(j)), start=ends[index-1]||0, prev=yesterday();
    var rescues=j.wrong.filter(function(w){return w.day===prev && allowed(j,w);});
    return {index:index, names:islands, island:islands[index], need:ends[index]-start,
      have:keys.slice(start,ends[index]).filter(function(k){return j.mul.includes(k);}).length,
      today:j.day===MT.core.todayKey()?j.today:0, divOpen:divOpen(j),
      rescues:rescues.length, rescueOp:rescues.length ? rescues[0].op : null};
  }

  function rand(a,b) {return a+Math.floor(Math.random()*(b-a+1));}
  function pick(list) {return list[rand(0,list.length-1)];}
  function arithmetic(j,op,easy,mixed) {
    // 综合复习只选已经练过的难度，首次体验从 10 以内开始。
    var n=easy ? 0 : mixed ? Math.max(0,j[op]-1) : j[op], a,b;
    if (n<6) {
      a=rand(1,9); b=rand(1,10-a);
    } else if (n<12) {
      a=rand(3,9); b=rand(11-a,9);
    } else if (n<18) {
      a=rand(1,8)*10; b=rand(1,9);
    } else if (n<24) {
      a=rand(1,8)*10+rand(2,9); b=rand(10-a%10,9);
    } else {
      a=rand(11,79); b=rand(10,100-a);
    }
    return op==='add' ? [a,b] : [a+b,b];
  }
  function factors(j,op,s,easy,mixed) {
    var max=maxFactor(j,op), known=j[op];
    if (!mixed && !easy && max>=10 && (op==='mul' || s.juniorTurns%2===0)) {
      return [max===10?10:rand(11,15),rand(2,5)];
    }
    if (easy) max=Math.min(max,3);
    var pool=keys.filter(function(k){return MT.mul.parse(k).b<=Math.min(max,9);});
    var learned=pool.filter(function(k){return known.includes(k);});
    var unseen=pool.filter(function(k){return !known.includes(k);});
    if (mixed && learned.length) pool=learned;
    else if (unseen.length && !easy) pool=unseen;
    var available=pool.filter(function(k){return !s.recentIds.includes(op+k);});
    var f=MT.mul.parse(pick(available.length?available:pool));
    return Math.random()<0.5 ? [f.a,f.b] : [f.b,f.a];
  }
  function next(p,s,makers) {
    var j=p.junior, mixed=s.scope==='all', easy=s.easier>0;
    s.juniorTurns=s.juniorTurns||0;
    var choices=mixed ? ops.slice() : s.scope==='addsub'?['add','sub']:[s.scope];
    if (!divOpen(j)) choices=choices.filter(function(op){return op!=='div';});
    if (mixed) {
      choices=choices.filter(function(op){return isTable(op) ? j[op].length : j[op]>0;});
      if (!choices.length) choices=['add','sub'];
    }
    if (!choices.length) choices=['mul'];
    var prev=yesterday(), queued=s.retryQueue.shift();
    var reviews=j.wrong.filter(function(w){
      if (!choices.includes(w.op) || !allowed(j,w)) return false;
      if (!mixed) return true;
      if (isTable(w.op)) return j[w.op].includes(MT.mul.canon(w.a,w.b));
      var max=j[w.op]<=6 ? 10 : j[w.op]<=12 ? 20 : 100;
      return (w.op==='add' ? w.a+w.b : w.a)<=max;
    });
    var w=queued && queued.q.junior && reviews.find(function(r){return same(r,queued.q.junior);});
    if (!w && !easy && s.juniorTurns%3===0) w=reviews.find(function(r){return r.day===prev;}) || pick(reviews);
    var op=w ? w.op : pick(choices);
    var pair=w ? [w.a,w.b] : isTable(op) ? factors(j,op,s,easy,mixed) : arithmetic(j,op,easy,mixed);
    var a=pair[0], b=pair[1];
    var level=tier(p,op);
    // 表内阶段先做直接运算，不穿插经典模式第七阶的逆向填空。
    var q=isTable(op) ? makers[op](level===7?6:level,false,null,[a,b]) : makers[op](a,b,null,level);
    q.tier=level;
    q.junior={op:op,a:a,b:b};
    q.warmup=easy;
    q.rescue=!!w && w.day===prev;
    q.isBounty=!!w;
    if (isTable(op) && a<=9) {
      q.hint=op==='mul' ? '数一数，'+a+' 组，每组 '+b+' 颗。' :
        '把 '+(a*b)+' 颗星星平均分成 '+b+' 组，每组有几颗？';
    }
    if (easy) s.easier--;
    s.juniorTurns++;
    s.recentIds.push(op+MT.mul.canon(a,b));
    if (s.recentIds.length>2) s.recentIds.shift();
    return q;
  }
  function same(x,y) {
    return x.op===y.op && ((x.a===y.a && x.b===y.b) ||
      (x.op==='mul' && x.a===y.b && x.b===y.a));
  }
  function miss(s) {
    s.wrongStreak++;
    if (s.wrongStreak>=2) s.easier=2;
  }
  function record(p,s,q,correct,hinted) {
    var j=p.junior, today=MT.core.todayKey(), op=q.op, fact=q.junior;
    var w=j.wrong.find(function(r){return same(r,fact);});
    var before=tier(p,s.scope), island=completed(j), notes=[], bonus=0;
    if (!correct) {
      miss(s);
      q.isRetry=true;
      if (!w) {
        w=Object.assign({},fact,{day:today,clean:0});
        j.wrong.unshift(w);
        if (j.wrong.length>24) j.wrong.pop();
      }
      if (!q.rescue) w.day=today;
      w.clean=0;
      if (!s.sessionWrongs.some(function(r){return r.resolved===q.resolved;})) {
        s.sessionWrongs.push({resolved:q.resolved,hint:q.hint});
      }
      if (s.easier) notes.push('小龙陪你练两道简单题');
    } else {
      if (!q.isRetry) s.wrongStreak=0;
      if (j.day!==today) { j.day=today; j.today=0; }
      if (j.today<3) {
        j.today++;
        if (j.today===3) {bonus=5; notes.push('今日目标完成 · +5 💎');}
      }
      if (q.rescue && w && w.day===yesterday()) {
        w.day=''; bonus+=3; notes.push('救出小兔 · +3 💎');
      }
      if (!hinted && !q.isRetry) {
        if (w && ++w.clean>=2) { j.wrong.splice(j.wrong.indexOf(w),1); w=null; }
        if (!w && !q.warmup && s.scope!=='all') {
          if (!isTable(op)) j[op]=Math.min(100,j[op]+1);
          else if (fact.a>9) j[op+'Extra']=Math.min(100,j[op+'Extra']+1);
          else {
            var key=MT.mul.canon(fact.a,fact.b);
            if (!j[op].includes(key)) j[op].push(key);
          }
        }
      }
      var done=completed(j);
      if (done>island) {
        notes.push((done===5?'点亮全部口诀岛':'解锁'+islands[done])+' · 盲盒 +1');
        p.crates++;
      }
    }
    var after=tier(p,s.scope);
    return {prevTier:before,nextTier:after,direction:after>before?'up':'same',tierName:label(p,s.scope),
      comfortTimeBonus:0, coachMsg:notes.join(' · '), bonus:bonus};
  }
  function victory(p) {
    if (!active(p)) return '';
    var j=p.junior;
    j.wins=Math.min(100,j.wins+1);
    var reward=({1:['unlockedPets','fox','橙尾小狐狸'],3:['unlockedHats','astro','星际宇航盔'],
      6:['unlockedTrails','rainbow','彩虹尾迹'],10:['unlockedPets','dragon','翡翠小飞龙']})[j.wins];
    if (!reward || p[reward[0]].includes(reward[1])) return '';
    p[reward[0]].push(reward[1]);
    if (reward[0]==='unlockedPets') p.petLevels[reward[1]]=1;
    return '营地解锁 · '+reward[2];
  }
  function guard(S) {return active(MT.progress.sky) && !S.question.dragonUsed;}
  function protect(S) {
    if (!guard(S)) return false;
    S.question.dragonUsed=S.question.isRetry=true;
    return true;
  }
  function hint(q,el) {
    el.textContent=(q.dragonUsed?'🐲 ':'💡 ')+q.hint;
    el.hidden=false;
    var f=q.junior;
    if (!f || !isTable(f.op) || f.a>9) return;
    var groups=document.createElement('span');
    groups.className='junior-groups';
    groups.setAttribute('aria-hidden','true');
    var count=f.op==='mul' ? f.a : f.b;
    for (var i=0;i<count;i++) {
      var row=document.createElement('i');
      row.textContent='●'.repeat(f.op==='mul'?f.b:f.a);
      groups.appendChild(row);
    }
    el.appendChild(groups);
  }
  MT.skyJunior={fresh:fresh,active:active,relaxed:relaxed,valid:valid,restore:restore,info:info,tier:tier,label:label,
    next:next,record:record,guard:guard,protect:protect,hint:hint,miss:miss,victory:victory};
})(window.MT);

/**
 * [INPUT]: 读取 MT.skyJunior 的范围、航线和每日任务，复用 MT.skyHUD 的按钮状态。
 * [OUTPUT]: MT.skyJuniorUI 输出模式选项、五岛路线、家长设置和大厅事件绑定。
 * [POS]: 大厅切换模式时只改变当前练习，经典段位与二年级路线分别保存。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';
  var junior=MT.skyJunior;
  function controls() {
    return '<div class="jr-head"><div class="jr-switch" role="group" aria-label="学习模式">'+
      '<button type="button" data-junior="off">经典模式</button>'+
      '<button type="button" data-junior="on"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">'+
      '<path fill="#27b380" d="M11 17Q2 16 2 7Q12 6 12 15Q12 2 22 3Q22 15 14 16L13 21H11Z"/>'+
      '<path d="M7 21H17" stroke="#c08237" stroke-width="2.8" stroke-linecap="round"/></svg>二年级</button></div>'+
      '<button type="button" class="jr-parent" aria-expanded="false" aria-controls="jr-settings" hidden>家长设置</button></div>'+
      '<form id="jr-settings" hidden><strong>调整学习范围</strong>'+
      '<label><input type="checkbox" name="division">提前开放表内除法</label>'+
      '<label><input type="checkbox" name="advanced">学完 45 条后，允许两位数乘除法</label>'+
      '<div class="jr-confirm"><label>家长确认　17 × 6 = <input name="check" autocomplete="off" inputmode="numeric" maxlength="3" required aria-label="17 乘 6 等于几"></label>'+
      '<button type="submit">保存</button></div><small role="status"></small></form>'+
      '<div class="jr-map" hidden></div>';
  }
  function island(n,i) {
    var open=i<=n.index, current=i===n.index;
    var colors=['#76bf43','#fc9665','#32b4bd','#9283eb','#e887b9'];
    var art=['<path fill="#298a59" d="M22 23Q9 22 9 11Q22 11 22 23M22 23Q22 7 34 7Q34 20 22 23"/>',
      '<path fill="#ea6443" d="M22 11C8 3 6 22 22 25C38 21 36 4 22 11"/><path fill="#439f50" d="M22 12Q21 2 32 5Q30 12 22 12"/>',
      '<path stroke="#f16a71" stroke-width="4" fill="none" stroke-linecap="round" d="M22 22V7M22 16Q13 16 13 11M22 19Q31 19 31 11"/>',
      '<path fill="#7451be" d="M25 5A10 10 0 1 0 34 18A11 11 0 0 1 25 5"/>',
      '<g fill="none" stroke-width="3.6"><path stroke="#fc7266" d="M8 22a14 14 0 1 1 28 0"/><path stroke="#ffc84c" d="M12 22a10 10 0 1 1 20 0"/><path stroke="#47bbba" d="M16 22a6 6 0 1 1 12 0"/></g>'];
    return '<div class="jr-stop '+(current?'here':open?'open':'locked')+'" aria-label="'+n.names[i]+(current?'，当前岛':open?'，已解锁':'，待解锁')+'">'+
      '<svg viewBox="0 0 44 40" width="44" height="40" aria-hidden="true"><path fill="#b78054" d="M4 23L13 35L22 39L33 34L40 23Z"/>'+
      '<path fill="#896344" d="M22 39L33 34L40 23L26 25Z"/><ellipse cx="22" cy="23" rx="19" ry="6" fill="'+colors[i]+'"/>'+art[i]+'</svg>'+
      '<span>'+n.names[i]+'</span></div>';
  }
  function render(S,dom) {
    var p=MT.progress.sky, j=p.junior, on=j.enabled, root=dom.lobby;
    var n=junior.info(p);
    root.classList.toggle('is-junior',on);
    if (on) S.scope=j.scope==='div' && !n.divOpen ? 'mul' : j.scope;
    dom.scopeRow.querySelector('[data-sky-scope="div"]').disabled=on && !n.divOpen;
    dom.scopeRow.querySelector('[data-sky-scope="all"]').textContent=on?'综合复习':MT.skyAdaptive.TASK_SCOPES.all.label;
    MT.skyHUD.syncPills(dom.scopeRow,'skyScope',S.scope);
    MT.skyHUD.syncPills(root.querySelector('.sky-pace-row'),'skyPace',junior.relaxed(p)?'relax':'timed');
    root.querySelectorAll('[data-junior]').forEach(function(b){
      b.setAttribute('aria-pressed',String(on===(b.dataset.junior==='on')));
    });
    var map=root.querySelector('.jr-map'), side=root.querySelector('.jr-side');
    root.querySelector('.jr-parent').hidden=map.hidden=side.hidden=!on;
    dom.shell.classList.toggle('junior-play',on);
    if (!on) return;
    var all=n.index===4 && n.have===n.need;
    var prize=j.wins<1?'首胜得小狐狸':j.wins<3?'第 3 次通关得宇航盔':j.wins<6?'第 6 次通关得彩虹尾迹':j.wins<10?'第 10 次通关得小飞龙':'收集完成！';
    var next=all?'五岛全亮！':n.index===4?'点亮彩虹岛':'解锁'+n.names[n.index+1];
    side.innerHTML=map.innerHTML='<div class="jr-heading"><b>口诀探险</b><span>'+next+'　'+n.have+'/'+n.need+'</span></div>'+
      '<div class="jr-route">'+n.names.map(function(_,i){return island(n,i);}).join('')+'</div>'+
      '<div class="jr-daily">'+(n.today===3?'✓ 今日已领 5 💎':'今天答对 '+n.today+'/3 题 · +5 💎')+
      '<span>'+(!n.divOpen?'学完 2～5 开放除法':j.advanced?'已允许进阶':'表内乘除法')+'</span></div>' +
      (n.rescues?'<button type="button" class="jr-rescue">🐰 营救小兔 · 昨天的 '+n.rescues+' 道题 →</button>':'')+
      '<div class="jr-prize">🎁 '+prize+'　·　已通关 '+j.wins+' 次</div>';
  }
  function mount(S,dom,refresh) {
    var p=MT.progress.sky, j=p.junior, root=dom.lobby;
    root.querySelector('.sky-record').insertAdjacentHTML('afterbegin','<div class="jr-map jr-side" hidden></div>');
    var parent=root.querySelector('.jr-parent'), form=root.querySelector('#jr-settings');
    root.addEventListener('click',function(e) {
      if (!j.enabled || !e.target.closest('.jr-rescue')) return;
      var op=junior.info(p).rescueOp;
      if (op) j.scope=op;
      refresh();
      if (op) dom.btnStart.click();
    });
    function toggle(show) {
      form.hidden=!show;
      parent.setAttribute('aria-expanded',String(show));
      form.elements.division.checked=j.division;
      form.elements.advanced.checked=j.advanced;
      form.elements.check.value='';
      form.querySelector('small').textContent='';
    }
    root.querySelector('.jr-switch').onclick=function(e) {
      var button=e.target.closest('[data-junior]');
      if (!button) return;
      var enable=button.dataset.junior==='on';
      if (j.enabled===enable) return;
      j.enabled=enable;
      if (!enable) S.scope=p.taskScope;
      toggle(false);
      refresh();
    };
    parent.onclick=function(){toggle(form.hidden);};
    form.onsubmit=function(e) {
      e.preventDefault();
      if (form.elements.check.value.trim()!=='102') {
        form.querySelector('small').textContent='请再算一次，设置还没有改变。';
        form.elements.check.select();
        return;
      }
      j.division=form.elements.division.checked;
      j.advanced=form.elements.advanced.checked;
      if (!junior.info(p).divOpen && j.scope==='div') j.scope='mul';
      toggle(false);
      refresh();
      parent.focus();
    };
  }
  MT.skyJuniorUI={controls:controls,mount:mount,render:render};
})(window.MT);

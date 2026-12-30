/**
 * [INPUT]: 使用 MT.core.todayKey 的本地日期和关卡事件。
 * [OUTPUT]: MT.skyDaily 提供每日选题、计数、领奖和备份校验。
 * [POS]: 与长期悬赏分开保存。每项完成一次，立即到账。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
/*
 * Adapted from Wildblocks js/save.js (quests, bump)
 * https://github.com/a-better-life/wildblocks/tree/8bcd299e837c2d159eff400db7b9050f72bddc51
 * MIT License
 *
 * Copyright (c) 2026 Brandon Turner
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
(function (MT) {
  'use strict';
  // 只抽取本游戏能完成的目标。保留三个通用挑战，首日可从任意关卡起步。
  var pool=[
    ['free','净化 12 个目标',12],['stage','完成 2 座岛',2],['gem','收集 60 颗宝石',60],
    ['goal','踢进 3 球',3],['crate','打开 5 个宝箱',5],['duel','反弹 5 次光球',5],
    ['wild','发动 2 次狂热',2],['totem','跳上 4 个图腾',4],['boss','巨像挑战岛击败 1 次巨像',1]
  ];
  var definitions=new Map(pool.map(function (q) { return [q[0],q]; }));
  function valid(raw) {
    if (!raw || typeof raw.day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day) ||
        !Array.isArray(raw.list) || raw.list.length!==3) return false;
    var seen=new Set();
    return raw.list.every(function (q) {
      var def=q && definitions.get(q.id);
      if (!def || seen.has(q.id) || !Number.isInteger(q.c) || q.c<0 || q.c>def[2]) return false;
      seen.add(q.id);
      return q.got===(q.c===def[2]);
    });
  }
  function restore(raw) {
    if (!valid(raw)) return null;
    return {day:raw.day,list:raw.list.map(function(q){return {id:q.id,c:q.c,got:q.got};})};
  }
  function quests(profile) {
    var day=MT.core.todayKey(), last=profile.daily;
    if (last && last.day===day && valid(last)) return last.list;
    var old=valid(last) ? last.list.map(function(q){return q.id;}) : [];
    var choices=pool.filter(function(q) {
      return (q[0]!=='boss' || profile.bestIsland>=4) && old.indexOf(q[0])<0;
    });
    var seed=7;
    for (var i=0;i<day.length;i++) seed=(seed*31+day.charCodeAt(i))>>>0;
    function draw(list) {
      seed=(seed+0x6d2b79f5)>>>0;
      var m=Math.imul(seed^(seed>>>15),seed|1);
      m^=m+Math.imul(m^(m>>>7),m|61);
      var item=list[((m^(m>>>14))>>>0)%list.length];
      choices.splice(choices.indexOf(item),1);
      return {id:item[0],c:0,got:false};
    }
    var general=choices.filter(function(q) {return pool.indexOf(q)<3;});
    var first=draw(general.length ? general : choices);
    profile.daily={day:day,list:[first,draw(choices),draw(choices)]};
    return profile.daily.list;
  }
  function advance(profile,events) {
    var completed=[];
    quests(profile).forEach(function(q) {
      var amount=events[q.id], def=definitions.get(q.id);
      if (q.got || !Number.isInteger(amount) || amount<=0) return;
      q.c=Math.min(def[2],q.c+amount);
      if (q.c===def[2]) {
        q.got=true;
        profile.gems+=30;
        completed.push(def[1]+' (+💎30)');
      }
    });
    return completed;
  }
  function cards(profile) {
    return quests(profile).map(function(q) {
      var def=definitions.get(q.id);
      return {title:def[1],progress:q.c,target:def[2],reward:30,got:q.got};
    });
  }
  MT.skyDaily={advance:advance,cards:cards,valid:valid,restore:restore};
})(window.MT=window.MT||{});

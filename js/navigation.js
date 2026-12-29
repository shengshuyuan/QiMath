(function (MT) {
  'use strict';

  // 课程目录与地址共用一份定义，新增课程不再增加一排全局按钮。
  var courses = [
    { id: 'add', topic: 'basic', grade: '一年级', title: '加法', domain: '数与运算', mark: '＋', description: '20 以内，看图理解合起来有多少' },
    { id: 'sub', topic: 'basic', grade: '一年级', title: '减法', domain: '数与运算', mark: '−', description: '20 以内，看图理解去掉与相差' },
    { id: 'mul', topic: 'basic', grade: '二年级', title: '乘法', domain: '数与运算', mark: '×', description: '用分组与阵列理解九九乘法' },
    { id: 'div', topic: 'basic', grade: '二年级', title: '除法', domain: '数与运算', mark: '÷', description: '平均分与包含，练习表内除法' },
    { id: 'mixed', topic: 'mixed', grade: '二年级', title: '混合运算', domain: '数与运算', mark: '( )', description: '从左往右、先乘除后加减与小括号' },
    { id: 'length', topic: 'length', grade: '二年级', title: '长度单位', domain: '量与测量', mark: 'm / cm', description: '米厘米、读尺、线段和计算' },
    { id: 'angle', topic: 'angle', grade: '二年级', title: '角的初步认识', domain: '量与测量', mark: '∠', description: '找顶点、比开口，认识三种角' },
    { id: 'time', topic: 'time', grade: '二年级', title: '认识时间', domain: '量与测量', mark: '◷', description: '认钟面、读时分、换算经过时间' },
    { id: 'mass', topic: 'mass', grade: '二年级', title: '克和千克', domain: '量与测量', mark: 'g / kg', description: '克与千克、读秤、换算和比较' },
    { id: 'money', topic: 'money', grade: '一年级', title: '认识人民币', domain: '量与测量', mark: '¥', description: '面值换算、计算和购物找零' }
  ];

  function course(id) { return courses.filter(function (c) { return c.id === id; })[0] || null; }
  function model(id) {
    var c = course(id);
    return c && c.topic !== 'basic' ? (MT[id] || null) : null;
  }

  function normalize(route) {
    if (route && route.page === 'sky') return { page: 'sky' };
    var c = course(route && route.course);
    if (!c) return { page: 'catalog' };
    var mode = ['learn', 'practice', 'wrong'].indexOf(route.mode) !== -1 ? route.mode : 'learn';
    var result = { page: 'course', course: c.id, mode: mode };
    if (c.topic === 'basic') {
      var views = mode === 'learn' ? ['explore', 'table'] : mode === 'practice' ? ['quiz', 'games'] : ['quiz'];
      result.view = views.indexOf(route.view) !== -1 ? route.view : views[0];
    } else {
      var m = model(c.id);
      if (!m || !m.skills) return { page: 'catalog' };
      var skills = m.skills.map(function (s) { return s.id; });
      var saved = MT.progress && MT.progress.topics[c.id];
      var last = saved && saved.lastSkill;
      result.skill = skills.indexOf(route.skill) !== -1 ? route.skill : skills.indexOf(last) !== -1 ? last : skills[0];
      // 找错游戏对所有专题课开放；凑钱、收银员只属于人民币课。
      var games = c.id === 'money' ? ['combo', 'cashier', 'impostor'] : ['impostor'];
      if (mode === 'practice' && games.indexOf(route.game) !== -1) result.game = route.game;
    }
    return result;
  }

  function parse(hash) {
    var parts = String(hash || '').replace(/^#\/?/, '').split('/');
    if (parts[0] === 'sky') return { page: 'sky' };
    if (parts[0] !== 'course') return { page: 'catalog' };
    var c = course(parts[1]);
    if (!c) return { page: 'catalog' };
    return normalize({
      course: c.id,
      mode: parts[3],
      view: c.topic === 'basic' ? parts[2] : '',
      skill: c.topic === 'basic' ? '' : parts[2],
      game: parts[4] || ''
    });
  }

  function hash(route) {
    var r = normalize(route);
    if (r.page === 'sky') return '#/sky';
    if (r.page === 'catalog') return '#/catalog';
    if (r.game) return '#/course/' + r.course + '/' + (r.skill || r.view) + '/' + r.mode + '/' + r.game;
    return '#/course/' + r.course + '/' + (r.skill || r.view) + '/' + r.mode;
  }

  MT.navigation = { courses: courses, course: course, normalize: normalize, parse: parse, hash: hash };
})(window.MT = window.MT || {});

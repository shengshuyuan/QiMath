#!/usr/bin/env node
/**
 * [INPUT]: 在独立上下文加载 sw.js 与首页资源表。
 * [OUTPUT]: 校验安装和导航重新验证、断网回退与缓存清理。
 * [POS]: 离线缓存的发布回归测试。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
'use strict';

var assert = require('assert');
var fs = require('fs');
var path = require('path');
var vm = require('vm');

var stored = {}, installed, navCache;
var handlers = {}, deleted = [];

function reqUrl(request) {
  return typeof request === 'string' ? request : request.url;
}

var fakeCache = {
  match: function (request) {
    var url = reqUrl(request);
    return Promise.resolve(stored[url] || null);
  },
  put: function (request, response) {
    stored[reqUrl(request)] = response;
    return Promise.resolve();
  },
  addAll: function (requests) { installed = requests; return Promise.resolve(); }
};

var g = {
  CACHE_NAME: '',
  Request: function (url, options) { this.url = url; this.cache = options.cache; },
  caches: {
    open: function () { return Promise.resolve(fakeCache); },
    match: function (request) { return fakeCache.match(request); },
    keys: function () { return Promise.resolve(['mt99-cache-v1', g.CACHE_NAME, 'mt99-audio-v1', 'other-app-cache']); },
    delete: function (key) { deleted.push(key); return Promise.resolve(true); }
  },
  fetch: function (request, options) { navCache = options && options.cache; return Promise.reject(new Error('offline')); },
  console: console,
  skipWaiting: function () { return Promise.resolve(); },
  clients: { claim: function () { return Promise.resolve(); } },
  addEventListener: function (event, handler) { handlers[event] = handler; }
};
g.self = g;
vm.createContext(g);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), g, { filename: 'sw.js' });

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
var codeAssets = html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)(?:\?[^\"]*)?"/g);
for (var item of codeAssets) {
  assert.ok(g.ASSETS.indexOf('./' + item[1]) !== -1, '页面代码必须预缓存：' + item[1]);
  assert.ok(fs.existsSync(path.join(root, item[1])), '预缓存文件必须存在：' + item[1]);
}

var origin = 'https://qimath.example';
stored[origin + '/js/add.js'] = { url: origin + '/js/add.js', body: 'add' };
stored[origin + '/'] = { url: origin + '/', body: 'home' };

new Promise(function (resolve) {
  handlers.install({ waitUntil: resolve });
}).then(function () {
  assert.strictEqual(installed.length, g.ASSETS.length);
  installed.forEach(function (request, i) {
    assert.strictEqual(request.url, g.ASSETS[i]);
    assert.strictEqual(request.cache, 'no-cache');
  });
  return new Promise(function (resolve) {
    handlers.fetch({request: {method:'GET', mode:'navigate', url:origin+'/?play=duel'}, respondWith:resolve});
  });
}).then(function (page) {
  assert.strictEqual(navCache, 'no-cache');
  assert.strictEqual(page.body, 'home');
  return g.matchCached({ url: origin + '/js/add.js?v=2.3.4' });
}).then(function (hit) {
  assert.ok(hit, '带版本的脚本应回退到预缓存');
  assert.strictEqual(hit.body, 'add');
  return g.matchCached({ url: origin + '/js/missing.js?v=2.3.4' });
}).then(function (miss) {
  assert.strictEqual(miss, null);
  return g.matchCached({ url: origin + '/js/add.js' });
}).then(function (exact) {
  assert.strictEqual(exact.body, 'add');
  return new Promise(function (resolve, reject) {
    handlers.activate({ waitUntil: function (promise) { promise.then(resolve, reject); } });
  });
}).then(function () {
  assert.deepStrictEqual(deleted, ['mt99-cache-v1'], '只清理本应用的旧代码缓存，保留当前缓存、音频缓存和同源其他应用缓存');
  console.log('check-sw-precache: ok');
}).catch(function (err) {
  console.error(err);
  process.exit(1);
});

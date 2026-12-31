/**
 * [INPUT]: 读取本站静态资源与音频请求。
 * [OUTPUT]: 安装时重新校验预缓存资源。导航时校验入口。音频按需缓存。
 * [POS]: 离线入口，版本号控制静态资源更新。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
var CACHE_NAME = 'mt99-cache-v86';
var AUDIO_CACHE = 'mt99-audio-v1';
var ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './css/base.css',
  './css/layout.css',
  './css/visuals.css',
  './css/quiz.css',
  './css/games.css',
  './css/print.css',
  './css/topics.css',
  './css/money.css',
  './css/navigation.css',
  './css/sky.css',
  './css/sky-duel.css',
  './css/sky-junior.css',
  './css/sky.webp',
  './css/sky-clouds.webp',
  './css/sky-turf.webp',
  './css/sky-path.webp',
  './css/sky-cliff.webp',
  './js/core.js',
  './js/ops.js',
  './js/mul.js',
  './js/div.js',
  './js/add.js',
  './js/sub.js',
  './js/storage.js',
  './js/vendor/three.min.js',
  './js/sky-daily.js',
  './js/sky-tables.js',
  './js/sky-junior.js',
  './js/sky-junior-ui.js',
  './js/sky-adaptive.js',
  './js/sky-dragon.js',
  './js/sky-cast.js',
  './js/sky-scout.js',
  './js/sky-explorer.js',
  './js/sky-meshes.js',
  './js/sky-landscape.js',
  './js/sky-art.js',
  './js/sky-motion.js',
  './js/sky-renderer.js',
  './js/sky-modes.js',
  './js/sky-ui.js',
  './js/sky-hud.js',
  './js/sky-duel-art.js',
  './js/sky-duel.js',
  './js/sky-game.js',
  './js/voice-clips.js',
  './js/speech.js',
  './js/sound.js',
  './js/confetti.js',
  './js/badges.js',
  './js/visuals.js',
  './js/explore.js',
  './js/table.js',
  './js/quiz.js',
  './js/games.js',
  './js/print.js',
  './js/mixed.js',
  './js/length.js',
  './js/angle.js',
  './js/time.js',
  './js/mass.js',
  './js/money.js',
  './js/money-games.js',
  './js/topic-games.js',
  './js/topic-widgets.js',
  './js/topics.js',
  './js/navigation.js',
  './js/insights.js',
  './js/app.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // 更新预缓存时校验服务器版本，避免继承上个版本的 HTTP 缓存。
      return cache.addAll(ASSETS.map(function (url) {
        return new Request(url, { cache: 'no-cache' });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key.indexOf('mt99-cache-') === 0 && key !== CACHE_NAME) return caches.delete(key);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function bareUrl(url) {
  var q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

// 页面请求带 ?v=，安装时预缓存的是不带参数的地址。断网且没有历史请求缓存时，回退到预缓存。
function matchCached(request) {
  return caches.match(request).then(function (hit) {
    if (hit) return hit;
    var url = request.url || String(request);
    var bare = bareUrl(url);
    if (bare === url) return hit;
    return caches.match(bare);
  });
}

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = e.request.url;
  if (!url.startsWith('http://') && !url.startsWith('https://')) return;

  var isCodeAsset = e.request.mode === 'navigate' ||
    url.indexOf('.html') !== -1 ||
    url.indexOf('.js') !== -1 ||
    url.indexOf('.css') !== -1 ||
    url.indexOf('?v=') !== -1;

  if (isCodeAsset) {
    // Network-First for code assets so updates are immediate
    e.respondWith(
      fetch(e.request, e.request.mode === 'navigate' ? { cache: 'no-cache' } : undefined).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic' && url.indexOf(self.location.origin) === 0) {
          var clone = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(e.request, clone);
          });
        }
        return res;
      }).catch(function () {
        return matchCached(e.request);
      })
    );
    return;
  }

  // Cache-First for static media assets (audio, icons) with on-demand caching
  e.respondWith(
    caches.match(e.request).then(function (cached) {
      if (cached) return cached;
      return fetch(e.request).then(function (res) {
        if (!res || res.status !== 200 || (res.type !== 'basic' && res.type !== 'cors')) return res;
        var clone = res.clone();
        var targetCache = (url.indexOf('/audio/') !== -1 || /\.mp3(\?|$)/i.test(url)) ? AUDIO_CACHE : CACHE_NAME;
        caches.open(targetCache).then(function (cache) {
          cache.put(e.request, clone);
        });
        return res;
      }).catch(function () {
        return cached;
      });
    })
  );
});

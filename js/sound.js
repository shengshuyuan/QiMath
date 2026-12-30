/**
 * [INPUT]: 读取 Web Audio 和 MT.progress 的声音设置。
 * [OUTPUT]: MT.sound 提供解锁与力度可调的短音效，按动作控制重叠。
 * [POS]: 各游戏在事件发生时调用。静音或无音频设备时跳过。
 * [PROTOCOL]: Update this header on change, then check AGENTS.md
 */
(function (MT) {
  'use strict';

  var ctx = null;
  var supported = !!(window.AudioContext || window.webkitAudioContext);
  var failed = false;

  function ac() {
    if (!supported || failed) return null;
    if (!ctx) {
      try {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        ctx = new Ctor();
      } catch (e) {
        failed = true;
        return null;
      }
    }
    return ctx;
  }

  function enabled() {
    var st = MT.progress && MT.progress.settings;
    return !st || st.soundOn !== 'off';
  }

  // iOS 必须由用户手势解锁音频上下文
  function unlock() {
    var c = ac();
    if (!c) return;
    try {
      if (c.state === 'suspended' && c.resume) c.resume();
    } catch (e) {}
  }

  // 短噪声经带通滤波，产生破风、触地与碰撞的瞬态。
  var noise;
  function source(c, r) {
    if (!r.noise) {
      var osc = c.createOscillator();
      osc.type = r.type || 'sine';
      return osc;
    }
    if (!noise) {
      noise = c.createBuffer(1, Math.ceil(c.sampleRate*0.4), c.sampleRate);
      var samples = noise.getChannelData(0);
      for (var j = 0; j < samples.length; j++) samples[j] = Math.random()*2-1;
    }
    var buffer = c.createBufferSource();
    buffer.buffer = noise;
    return buffer;
  }

  // 声源经滤波与独立音量包络后输出。
  function tone(c, r, strength) {
    var t0 = c.currentTime + (r.at || 0);
    var osc = source(c,r);
    var filter = c.createBiquadFilter();
    var gain = c.createGain();

    filter.type = r.noise ? 'bandpass' : 'lowpass';
    filter.frequency.value = 5000;
    var pitch = r.noise ? filter.frequency : osc.frequency;
    pitch.setValueAtTime(r.freq, t0);
    if (r.to) pitch.exponentialRampToValueAtTime(r.to,t0+r.dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);

    // 包络：指数渐弱的终点不能是 0，否则抛错
    var peak = (r.peak || 0.08)*strength;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + (r.attack || 0.012));
    if (r.body) gain.gain.exponentialRampToValueAtTime(peak*0.38, t0 + r.body);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + r.dur);

    osc.start(t0);
    osc.stop(t0 + r.dur + 0.03);
  }

  // C5 / E5 / G5 / C6
  var C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5;

  var RECIPES = {
    click: [
      { freq: 660, dur: 0.06, peak: 0.05 }
    ],
    right: [
      { freq: C5, dur: 0.18, peak: 0.10, at: 0 },
      { freq: E5, dur: 0.18, peak: 0.10, at: 0.07 },
      { freq: G5, dur: 0.22, peak: 0.10, at: 0.14 }
    ],
    wrong: [
      { freq: 392, to: 311.13, dur: 0.24, peak: 0.08 }
    ],
    pop: [
      { freq: 880, to: 440, dur: 0.08, peak: 0.09 }
    ],
    // 鞋底擦草、起跳弹力和落地余振分开。脚步不与落地叠加。
    foot: [
      { noise:true, freq:1550, to:520, dur:0.085, attack:0.006, peak:0.045 },
      { freq:172, to:99, dur:0.063, attack:0.004, peak:0.036 }
    ],
    jump: [
      { noise:true, freq:940, to:310, dur:0.069, attack:0.003, peak:0.112 },
      { freq:252, to:760, dur:0.20, peak:0.063, at:0.017, body:0.086 },
      { noise: true, freq: 490, to: 2700, dur: 0.16, peak: 0.052, attack: 0.038 }
    ],
    land: [
      { freq: 172, to: 68, dur: 0.16, peak: 0.119, attack: 0.004, body:0.043 },
      { noise: true, freq: 1100, to: 230, dur: 0.11, peak: 0.105, attack: 0.004 },
      { noise:true, freq:2360, to:560, dur:0.155, peak:0.056, at:0.035, attack:0.014 }
    ],
    parry: [
      { noise:true, freq:3600, to:1100, dur:0.075, peak:0.143, attack:0.002 },
      { freq:385, to:175, dur:0.119, peak:0.093, attack:0.003 },
      { freq:935, to:1190, dur:0.248, at:0.006, peak:0.062, attack:0.004, body:0.066 },
      { freq:1760, to:1950, dur:0.183, at:0.014, peak:0.024 }
    ],
    surge: [
      { freq:304, to:88, dur:0.24, peak:0.132, attack:0.004, body:0.046 },
      { noise:true, freq:880, to:4600, dur:0.29, peak:0.15, attack:0.067 },
      { freq:658, to:1560, dur:0.204, peak:0.082, at:0.025, body:0.065 },
      { freq:1324, to:2580, dur:0.21, peak:0.026, at:0.048 }
    ],
    hurt: [
      { noise:true, freq:1670, to:190, dur:0.174, peak:0.141, attack:0.003 },
      { freq:192, to:81, dur:0.23, peak:0.118, attack:0.005, body:0.046 },
      { freq:441, to:222, dur:0.21, peak:0.045, at:0.047, type:'triangle' }
    ],
    dash: [
      { noise: true, freq: 380, to: 4200, dur: 0.22, peak: 0.14, attack: 0.055 },
      { freq: 330, to: 83, dur: 0.16, peak: 0.048, type: 'triangle' }
    ],
    kick: [
      { noise: true, freq: 2350, to: 550, dur: 0.088, peak: 0.17, attack: 0.003 },
      { freq: 195, to: 62, dur: 0.14, peak: 0.125, type: 'triangle', attack: 0.004 }
    ],
    strike: [
      { noise: true, freq: 3200, to: 370, dur: 0.12, peak: 0.175, attack: 0.003 },
      { freq: 240, to: 54, dur: 0.18, peak: 0.14, attack: 0.004 },
      { freq: 740, to: 1280, dur: 0.16, at: 0.085, peak: 0.055 }
    ],
    monster: [
      { noise: true, freq: 2200, to: 450, dur: 0.125, peak: 0.18, attack: 0.003 },
      { freq: 223, to: 64, dur: 0.215, peak: 0.16, attack: 0.004, body:0.051 },
      { freq: 720, to: 318, dur: 0.14, peak: 0.066, at: 0.055, type: 'triangle' },
      { freq: 315, to: 622, dur: 0.178, peak: 0.047, at: 0.116, body:0.048 }
    ],
    wave: [
      { freq: 138, to: 44, dur: 0.31, peak: 0.135, type: 'triangle' },
      { noise: true, freq: 780, to: 120, dur: 0.32, peak: 0.17 }
    ],
    gate: [
      { freq:134, to:63, dur:0.31, attack:0.019, body:0.087, peak:0.103, type:'triangle' },
      { noise: true, freq: 245, to: 1800, dur: 0.34, peak: 0.1, attack: 0.1 },
      { freq: 560, to: 1120, dur: 0.32, peak: 0.065, at: 0.06 }
    ],
    bridge: [
      { noise: true, freq: 440, to: 3500, dur: 0.38, peak: 0.12, attack: 0.082 },
      { freq: 380, to: 1320, dur: 0.29, peak: 0.056 }
    ],
    arrive: [
      { noise:true, freq:1260, to:248, dur:0.16, attack:0.004, peak:0.103 },
      { freq: 172, to: 63, dur: 0.15, peak: 0.1, attack: 0.005 },
      { freq: 1050, dur: 0.38, peak: 0.068, at: 0.02 },
      { freq: 1582, dur: 0.32, peak: 0.036, at: 0.028 }
    ],
    gem: [
      { freq: 880, dur: 0.08, peak: 0.07, at: 0 },
      { freq: 1318.5, dur: 0.14, peak: 0.08, at: 0.06 }
    ],
    goal: [
      { freq: C5, dur: 0.14, peak: 0.10, at: 0 },
      { freq: E5, dur: 0.14, peak: 0.10, at: 0.08 },
      { freq: G5, dur: 0.16, peak: 0.10, at: 0.16 },
      { freq: C6, dur: 0.32, peak: 0.11, at: 0.24 }
    ],
    wild: [
      { freq: C5, dur: 0.12, peak: 0.09, at: 0 },
      { freq: E5, dur: 0.12, peak: 0.09, at: 0.06 },
      { freq: G5, dur: 0.12, peak: 0.09, at: 0.12 },
      { freq: C6, dur: 0.24, peak: 0.11, at: 0.18 },
      { freq: 1567.98, dur: 0.34, peak: 0.10, at: 0.28 }
    ],
    win: [
      { freq: C5, dur: 0.18, peak: 0.09, at: 0 },
      { freq: E5, dur: 0.18, peak: 0.09, at: 0.14 },
      { freq: G5, dur: 0.18, peak: 0.09, at: 0.28 },
      { freq: C6, dur: 0.50, peak: 0.10, at: 0.42 }
    ]
  };

  var gap = {foot:0.11, land:0.08, dash:0.07, monster:0.06, strike:0.06, kick:0.055};
  var played = Object.create(null);
  MT.sound = {
    supported: supported,
    unlock: unlock,

    play: function (name, strength) {
      if (!enabled()) return;
      var c = ac();
      if (!c) return;
      try {
        if (c.state === 'suspended' && c.resume) c.resume();
      } catch (e) {}
      var recipe = RECIPES[name];
      if (!recipe) return;
      var now = c.currentTime;
      if (gap[name] && now-played[name]<gap[name]) return;
      if (name==='foot' && now-played.land<0.12) return;
      if (gap[name]) played[name]=now;
      var level=Number.isFinite(strength) ? Math.min(1.2,Math.max(0.1,strength)) : 1;
      try {
        for (var i = 0; i < recipe.length; i++) tone(c, recipe[i],level);
      } catch (e) {}
    }
  };
})(window.MT = window.MT || {});

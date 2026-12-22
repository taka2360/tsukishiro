/*
 * sound.js — 波の音と、月の出の鉦
 *
 * 録音は使わず、雑音と正弦波だけでつくる。
 * 波の間合いは絵の寄せ引きに合わせ、鉦は待っていた月が水平線を離れるときに一度だけ鳴る。
 * 自分から鳴りだすことはない。
 */
(function (root) {
  'use strict';

  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* 低い音ほど強い雑音。左右を別々につくり、終わりを始めに重ねて継ぎ目を消す */
  function noise(ctx, seconds) {
    const rate = ctx.sampleRate, n = Math.floor(rate * seconds), lap = Math.floor(rate * 0.6);
    const buffer = ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const raw = new Float32Array(n + lap), out = buffer.getChannelData(ch);
      let a = 0, b = 0, c = 0;
      for (let i = 0; i < raw.length; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.99765 * a + w * 0.0990460;
        b = 0.96300 * b + w * 0.2965164;
        c = 0.57000 * c + w * 1.0526913;
        raw[i] = (a + b + c + w * 0.1848) * 0.2;
      }
      for (let i = 0; i < n; i++) {
        const t = i < lap ? i / lap : 1;
        out[i] = t < 1 ? raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t) : raw[i];
      }
    }
    return buffer;
  }

  /* 海辺の夜の、ひらけた響き */
  function space(ctx) {
    const rate = ctx.sampleRate, n = Math.floor(rate * 3.4), buffer = ctx.createBuffer(2, n, rate);
    for (let ch = 0; ch < 2; ch++) {
      const out = buffer.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.55 - 0.47 * Math.sqrt(t));      // 遅れてくる音ほど、こもる
        out[i] = low * Math.pow(1 - t, 3.2) * Math.min(1, i / (rate * 0.012));
      }
    }
    return buffer;
  }

  /* ctx の上に海を一つつくる */
  function create(ctx) {
    const master = ctx.createGain(), echo = ctx.createConvolver(), wet = ctx.createGain();
    const grains = noise(ctx, 7);
    master.gain.value = 0;
    master.connect(ctx.destination);
    echo.buffer = space(ctx);
    wet.gain.value = 0.55;
    echo.connect(wet).connect(master);

    const filter = (type, frequency, q) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q || 0.4; return f; };
    const curve = (param, at, length, fn) => {
      const n = 96, c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = fn(i / (n - 1));
      param.setValueCurveAtTime(c, at, length);
    };
    const play = (at, length) => {
      const s = ctx.createBufferSource();
      s.buffer = grains;
      s.loop = true;
      s.start(at, Math.random() * 6);
      if (length) s.stop(at + length);
      return s;
    };

    /* 沖。ずっと低く鳴っている */
    {
      const g = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain();
      g.gain.value = 0.20;
      sway.frequency.value = 0.061;
      depth.gain.value = 0.05;
      sway.connect(depth).connect(g.gain);
      sway.start();
      play(ctx.currentTime).connect(filter('lowpass', 230)).connect(filter('highpass', 45)).connect(g).connect(master);
    }

    return {
      fade(to, seconds) {
        const g = master.gain, t = ctx.currentTime;
        g.cancelScheduledValues(t);
        g.setValueAtTime(g.value, t);
        g.linearRampToValueAtTime(to, t + seconds);
      },

      /* 寄せて、くずれ、砂の上を引いていく。turn は寄せから引きに変わるところ。from は途中から鳴らすときの始まり(0-1) */
      wave(at, size, period, from) {
        const turn = 0.42, pan = ctx.createStereoPanner(), side = Math.random() * 0.5 - 0.25, length = period * (1 - from);
        const shape = (param, fn) => curve(param, at, length, (u) => fn(from + (1 - from) * u));
        pan.pan.setValueAtTime(0.7 * from - 0.35 + side, at);
        pan.pan.linearRampToValueAtTime(0.35 + side, at + length);
        pan.connect(master);
        pan.connect(echo);

        const rush = ctx.createGain(), body = filter('lowpass', 300, 0.3);
        shape(rush.gain, (p) => 0.21 * size * Math.pow(smooth(0.02, 0.33, p), 1.8) * Math.pow(1 - smooth(0.31, 0.98, p), 1.7));
        shape(body.frequency, (p) => 260 + (900 + 1500 * size) * Math.pow(smooth(0.08, 0.34, p), 2) * (1 - 0.86 * smooth(0.34, 0.75, p)));
        play(at, length).connect(body).connect(rush).connect(pan);

        const hiss = ctx.createGain(), thin = filter('highpass', 1700);
        shape(hiss.gain, (p) => 0.075 * size * smooth(0.24, turn, p) * Math.pow(1 - smooth(turn, 0.94, p), 1.5));
        shape(thin.frequency, (p) => 1500 + 2100 * smooth(turn, 0.95, p));
        play(at, length).connect(thin).connect(filter('lowpass', 6800, 0.2)).connect(hiss).connect(pan);
      },

      /* 月の出。満ちた月ほど大きな鉢になる */
      bell(at, lit) {
        const root = 392 - 128 * lit, out = ctx.createGain(), dry = ctx.createGain();
        out.gain.value = 0.050 + 0.030 * lit;
        dry.gain.value = 0.6;
        out.connect(dry).connect(master);
        out.connect(echo);
        [[1, 1, 11, 0.42], [2.71, 0.42, 6.2, 0.9], [5.15, 0.15, 2.8, 1.5], [8.3, 0.045, 1.2, 2.2]].forEach(([ratio, gain, ring, beat]) => {
          for (const lean of [-0.5, 0.5]) {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.frequency.value = root * ratio + lean * beat;            // わずかにずれた二つの音が、うなりになる
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(gain * 0.5, at + 0.022);
            g.gain.setTargetAtTime(0, at + 0.022, ring / 4.6);
            o.connect(g).connect(out);
            o.start(at);
            o.stop(at + ring * 1.6);
          }
        });
      },
    };
  }

  let ctx = null, sea = null, on = false, sleep = 0;
  const awake = () => on && ctx && ctx.state === 'running';

  root.Sound = {
    create,
    start() {
      on = true;
      clearTimeout(sleep);
      if (!ctx) { ctx = new (root.AudioContext || root.webkitAudioContext)(); sea = create(ctx); }
      sea.fade(1, 2.4);
      return ctx.resume();
    },
    stop() {
      on = false;
      if (!ctx) return;
      sea.fade(0, 1.2);
      sleep = setTimeout(() => ctx.suspend(), 1400);
    },
    wave(size, period, from) { if (awake()) sea.wave(ctx.currentTime + 0.04, size, period, Math.min(0.9, from || 0)); },
    bell(lit) { if (awake()) sea.bell(ctx.currentTime + 0.04, lit); },
  };

  /* 頁を見ていないあいだは、海も止まる */
  document.addEventListener('visibilitychange', () => {
    if (ctx && on) { if (document.hidden) ctx.suspend(); else ctx.resume(); }
  });
})(window);

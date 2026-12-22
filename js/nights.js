/*
 * nights.js — 夜ごとの姿と、絵具の調合
 *
 * 三文字の名前を、岸にいる一人の人として置く。
 * 立待月は立ち、居待月は脚をのばして座り、寝待月は横になる。
 */
(function (root) {
  'use strict';

  /*
   * 姿勢。c は文字の配列、k は一文字の大きさ。足もとが原点で、x は右、y は下が正。
   * 顔は左(月のほう)を向いている。
   */
  const POSE = {
    stand: (c, k) => c.map((ch, i) => ({ ch, x: 0, y: -(c.length - 1 - i) * k * 1.04 - k * 0.5 })),

    /* ためらう。一歩出て、また戻る */
    waver: (c, k) => [
      { ch: c[0], x: -0.10 * k, y: -2.60 * k, rot: -5 },
      { ch: c[1], x: 0.12 * k, y: -1.55 * k, rot: 4 },
      { ch: c[2], x: -0.02 * k, y: -0.50 * k, rot: 0 },
    ],

    /* 座る。頭、胴、そして前にのばした脚 */
    sit: (c, k) => [
      { ch: c[0], x: 0.42 * k, y: -1.52 * k, rot: 3 },
      { ch: c[1], x: 0.38 * k, y: -0.48 * k },
      { ch: c[2], x: -0.70 * k, y: -0.44 * k },
    ],

    /* 仰向けに寝る。頭は右、足は月のほう */
    lie: (c, k) => c.map((ch, i) => ({ ch, x: (1 - i) * k * 1.05, y: -0.40 * k, rot: 90 })),

    /* 眠ってしまった。寝相が少しくずれている */
    sleep: (c, k) => [
      { ch: c[0], x: 1.04 * k, y: -0.52 * k, rot: 78 },
      { ch: c[1], x: -0.03 * k, y: -0.36 * k, rot: 95 },
      { ch: c[2], x: -1.12 * k, y: -0.46 * k, rot: 112 },
    ],

    /* 弓なり */
    bow: (c, k) => [
      { ch: c[0], x: 0.34 * k, y: -2.56 * k, rot: 15 },
      { ch: c[1], x: -0.08 * k, y: -1.53 * k },
      { ch: c[2], x: 0.30 * k, y: -0.50 * k, rot: -15 },
    ],

    /* 月という字が隠れている */
    hidden: (c, k) => POSE.stand(c, k).map((g, i) => Object.assign(g, i ? {} : { alpha: 0.24 })),

    /* 石に刻む */
    stone: (c, k) => c.map((ch, i) => ({ ch, x: -0.02 * k, y: -(2.50 - i * 0.80) * k, size: 0.76 * k })),
  };

  /* 道ばたの石。角のとれた、少し傾いだ自然石 */
  function stoneShape(x, y, k) {
    const p = new Path2D(), P = (a, b) => [x + a * k, y + b * k];
    p.moveTo(...P(-1.10, 0.30));
    p.bezierCurveTo(...P(-1.16, -0.50), ...P(-1.04, -1.24), ...P(-1.00, -1.96));
    p.bezierCurveTo(...P(-0.98, -2.44), ...P(-0.90, -2.74), ...P(-0.62, -2.98));
    p.bezierCurveTo(...P(-0.36, -3.18), ...P(-0.06, -3.32), ...P(0.22, -3.24));
    p.bezierCurveTo(...P(0.52, -3.14), ...P(0.74, -2.92), ...P(0.86, -2.56));
    p.bezierCurveTo(...P(0.98, -2.16), ...P(0.94, -1.70), ...P(1.02, -1.16));
    p.bezierCurveTo(...P(1.10, -0.62), ...P(1.12, -0.20), ...P(1.10, 0.30));
    p.closePath();
    return p;
  }

  /*
   * 夜の型
   *   dusk … 日の入りから暮れきるまで      rise … 日の入りから、月が海を離れるまで
   *   dawn … 夜明けまえから、月が白むまで  set  … 夜ふけ、月が海へ下りるところ
   *   dark … 月のない夜
   */
  const NIGHTS = {
    matsuyoi:   { chars: '待宵月', pose: 'stand', kind: 'dusk', until: -6.8, x: 0.37, slope: 0.046 },
    jugoya:     { chars: '十五夜', pose: 'stand', kind: 'dusk', until: -5.2, x: 0.38, slope: 0.050 },
    izayoi:     { chars: '十六夜', pose: 'waver', kind: 'rise', alt: 12, x: 0.35, slope: 0.050, cloud: [3, 0.62] },
    tachimachi: { chars: '立待月', pose: 'stand', kind: 'rise', alt: 13.5, x: 0.36, slope: 0.054, tint: [0, 0, 0, 0.03] },
    imachi:     { chars: '居待月', pose: 'sit', kind: 'rise', alt: 13, x: 0.34, slope: 0.046, tint: [0.05, 0.06, 0, 0.12] },
    nemachi:    { chars: '寝待月', pose: 'lie', kind: 'rise', alt: 13.5, x: 0.35, slope: 0.036, tint: [0.12, 0.05, 0.10, 0] },
    fukemachi:  { chars: '更待月', pose: 'sleep', kind: 'rise', alt: 14.5, x: 0.37, slope: 0.040, tint: [-0.10, 0.22, 0.16, 0] },
    nijusanya:  { chars: '廿三夜', pose: 'stone', kind: 'rise', alt: 14, x: 0.36, slope: 0.050, tint: [-0.05, 0.25, 0, 0.05] },
    ariake:     { chars: '有明月', pose: 'stand', kind: 'dawn', until: -4.6, x: 0.38, slope: 0.044 },
    tsugomori:  { chars: '月隠り', pose: 'hidden', kind: 'dark', until: -17.5, slope: 0.050, boats: 1 },
    tsuitachi:  { chars: '月立ち', pose: 'stand', kind: 'dusk', until: -6.4, x: 0.40, slope: 0.046 },
    mikazuki:   { chars: '三日月', pose: 'stand', kind: 'dusk', until: -7.4, x: 0.40, slope: 0.042 },
    yumihari:   { chars: '弓張月', pose: 'bow', kind: 'set', alt: 18, x: 0.40, slope: 0.050 },
    jusanya:    { chars: '十三夜', pose: 'stand', kind: 'set', alt: 17, x: 0.38, slope: 0.048, cloud: [7, 1.05] },
  };

  /* 名前のない夜は、旧暦の日付から型を決める */
  function plainNight(day, last) {
    const d = '〇一二三四五六七八九'.split('');
    const chars = day < 10 ? d[day] + '日月' : day === 10 ? '十日夜' : day < 20 ? '十' + d[day - 10] + '夜' : day === 20 ? '廿日月' : '廿' + d[day - 20] + '夜';
    const base = { chars, pose: 'stand', slope: 0.048, x: 0.37 };
    if (day <= 6) return Object.assign(base, { kind: 'dusk', until: -7.4 });
    if (day <= 13) return Object.assign(base, { kind: 'set', alt: 18 });
    if (day <= 25) return Object.assign(base, { kind: 'rise', alt: 13 });
    return Object.assign(base, { kind: 'dawn', until: -5.4, boats: day >= last - 1 ? 1 : 0 });
  }

  /* 旧暦の日 → 名前のある夜。弓張月は半月にいちばん近い夜なので別に決める */
  const BY_DAY = {
    1: 'tsuitachi', 3: 'mikazuki', 13: 'jusanya', 14: 'matsuyoi', 15: 'jugoya', 16: 'izayoi', 17: 'tachimachi',
    18: 'imachi', 19: 'nemachi', 20: 'fukemachi', 23: 'nijusanya', 26: 'ariake',
  };

  /* ---- 絵具の調合 ---- */

  /* 高さ(0 地平線, 1 天)ごとの [ベロ藍, 墨, 紅, 黄檗] */
  const HEIGHTS = [0, 0.08, 0.2, 0.4, 0.65, 0.86, 1];
  const mixInk = (b, s, r, k) => b.map((v, i) => [v, s[i], r[i], k[i]]);
  const O = [0, 0, 0, 0, 0, 0, 0];

  /* 太陽のある側の空。太陽の高度(度)順 */
  const TOWARD = [
    [5, mixInk([.03,.04,.06,.10,.18,.26,.34], O, [.03,.03,.02,.01,0,0,0], [.10,.08,.05,.02,0,0,0])],
    [0, mixInk([.04,.06,.12,.26,.50,.80,1.05], [0,0,0,0,.02,.08,.17], [.20,.24,.20,.12,.06,.03,.03], [.46,.34,.18,.08,.02,0,0])],
    [-5, mixInk([.05,.11,.33,.80,1.34,1.80,2.15], [0,0,.02,.08,.21,.46,.76], [.52,.48,.31,.14,.06,.05,.06], [.52,.34,.14,.04,0,0,0])],
    [-9, mixInk([.24,.44,.92,1.55,2.12,2.62,3.0], [.02,.05,.15,.36,.70,1.15,1.6], [.52,.42,.20,.08,.06,.09,.12], [.44,.25,.06,0,0,0,0])],
    [-14, mixInk([1.35,1.58,1.92,2.3,2.7,3.1,3.4], [.55,.68,.92,1.22,1.6,2.05,2.45], [.16,.10,.03,.02,.06,.11,.15], [.12,.05,0,0,0,0,0])],
    [-19, mixInk([2.0,2.1,2.32,2.62,2.95,3.3,3.6], [1.05,1.18,1.42,1.72,2.1,2.5,2.85], [0,0,0,.02,.06,.11,.15], O)],
  ];
  /* 反対側の空。地球の影と、その上の薄紅の帯 */
  const AWAY = [
    [5, mixInk([.05,.06,.08,.12,.20,.28,.36], O, [.04,.04,.03,.01,0,0,0], [.04,.03,.02,0,0,0,0])],
    [0, mixInk([.36,.29,.22,.30,.54,.80,1.05], [.03,.02,0,0,.03,.08,.17], [.10,.20,.27,.15,.05,.03,.03], [.02,.05,.08,.03,0,0,0])],
    [-5, mixInk([.80,.72,.74,1.05,1.50,1.90,2.22], [.13,.09,.07,.12,.27,.50,.80], [.24,.31,.31,.18,.08,.05,.06], [.05,.06,.05,0,0,0,0])],
    [-9, mixInk([1.28,1.36,1.52,1.86,2.28,2.7,3.05], [.34,.36,.42,.57,.86,1.25,1.65], [.17,.17,.13,.08,.06,.09,.12], O)],
    [-14, mixInk([1.66,1.80,2.04,2.36,2.74,3.1,3.42], [.72,.82,1.0,1.26,1.64,2.08,2.46], [.05,.04,.02,.02,.06,.11,.15], O)],
    [-19, TOWARD[5][1]],
  ];
  /* 月明かりの夜 */
  const MOONLIT = mixInk([1.0,1.14,1.42,1.84,2.3,2.82,3.35], [.10,.14,.24,.44,.74,1.2,1.85], [0,0,0,.01,.04,.10,.16], [.10,.07,.04,0,0,0,0]);

  const DEEP = [[5, [.9,.10,0,0]], [0, [1.35,.28,.02,0]], [-5, [2.2,.85,.02,0]], [-9, [2.75,1.35,.03,0]], [-14, [3.0,1.8,.04,0]], [-19, [3.15,2.15,.05,0]]];
  const DEEP_MOON = [2.9, 1.5, .06, 0];
  const SHORE = [[5, [.55,.60,.10,.12]], [0, [.95,.95,.10,.08]], [-5, [1.65,1.70,.05,0]], [-9, [2.1,2.2,.03,0]], [-14, [2.3,2.5,0,0]], [-19, [2.35,2.65,0,0]]];
  const SHORE_MOON = [2.2, 2.15, 0, 0];

  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mix4 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

  function keyed(table, sun, blend) {
    if (sun >= table[0][0]) return table[0][1];
    for (let i = 1; i < table.length; i++) {
      if (sun >= table[i][0]) return blend(table[i][1], table[i - 1][1], (sun - table[i][0]) / (table[i - 1][0] - table[i][0]));
    }
    return table[table.length - 1][1];
  }
  const mixSky = (a, b, t) => a.map((p, i) => mix4(p, b[i], t));

  /* 単調な三次補間。ぼかしに段がつかない */
  function curve(points, x, k) {
    const X = HEIGHTS, n = X.length;
    let i = 0;
    while (i < n - 2 && x > X[i + 1]) i++;
    const slope = (j) => (points[j + 1][k] - points[j][k]) / (X[j + 1] - X[j]);
    const tangent = (j) => {
      if (j === 0) return slope(0);
      if (j === n - 1) return slope(n - 2);
      const l = slope(j - 1), r = slope(j);
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
    };
    const h = X[i + 1] - X[i], t = Math.min(1, Math.max(0, (x - X[i]) / h)), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * points[i][k] + (t3 - 2 * t2 + t) * tangent(i) * h +
      (3 * t2 - 2 * t3) * points[i + 1][k] + (t3 - t2) * tangent(i + 1) * h;
  }

  const LUT = 96;
  /* 太陽の高度・向き・月明かりから、空と海の濃さの表をつくる */
  function blendInks(out, sun, toward, moonlight, tint) {
    const a = mixSky(keyed(AWAY, sun, mixSky), keyed(TOWARD, sun, mixSky), toward);
    const dark = smooth(-7, -14, sun);
    const sky = mixSky(a, MOONLIT, moonlight * dark);
    const deep = mix4(keyed(DEEP, sun, mix4), DEEP_MOON, moonlight * dark);
    for (let i = 0; i < LUT; i++) {
      const v = i / (LUT - 1), far = 0.80 * smooth(0, 1.05, v) + 0.08;
      for (let k = 0; k < 4; k++) {
        const extra = tint ? tint[k] * dark * (k === 3 ? 1 - v : 0.55 + 0.45 * v) : 0;      // 夜ごとの別摺り
        out[i * 4 + k] = Math.max(0, curve(sky, v, k) + extra);
        /* 海は空より少し濃い。藍に黄が重なると濁るので黄はほとんど抜き、紅だけを水平線の近くに残す */
        const warm = k < 2 ? 1.10 + 0.12 * v : k === 2 ? 1.08 * (1 - 0.84 * smooth(0, 0.5, v)) : 0.26 * (1 - smooth(0, 0.3, v));
        const seen = Math.max(0, curve(sky, 0.03 + 0.36 * v, k)) * warm + (k === 0 ? 0.13 * (1 - v) : 0);
        out[(LUT + i) * 4 + k] = lerp(seen, deep[k], k < 2 ? far : 0);
      }
    }
    return mix4(keyed(SHORE, sun, mix4), SHORE_MOON, moonlight * dark);
  }

  root.Nights = { POSE, NIGHTS, BY_DAY, plainNight, stoneShape, blendInks, smooth, lerp };
})(window);

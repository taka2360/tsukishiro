/*
 * main.js — 夜を送る
 *
 * 表紙のあと、今夜から次の月までの、名前のある夜をならべる。
 * 夜と夜のあいだには昼がある。昼はインクのない紙で、夜はその上に摺る。
 * 一夜は日の入りから始まり、月の出が遅い夜ほど長く待つ。
 *
 * ?date=2026-12-27 のように日付をつけると、その日を今夜として開く。
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const { POSE, NIGHTS, BY_DAY, plainNight, stoneShape, blendInks, smooth, lerp } = window.Nights;
  const Sound = window.Sound || null;
  const RAD = Math.PI / 180;
  const root = document.documentElement;
  const query = new URLSearchParams(location.search);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存できなくてもよい */ } } };

  /* ---- 今夜から次の月まで ---- */

  const asked = /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') ? Date.parse(query.get('date') + 'T18:00:00+09:00') : NaN;
  const now = () => (isNaN(asked) ? Date.now() : asked);
  /* 夜明けまえの五時までは、まだ前の晩とみなす */
  const tonight = Sky.dayOf(Sky.jdFromMs(now()) - 5 / 24);

  const cells = [];
  {
    const first = Sky.lunarDate(tonight);
    for (let day = tonight; cells.length < 30; day++) {
      const lunar = Sky.lunarDate(day);
      if (day > tonight && lunar.first !== first.first && lunar.day >= first.day) break;
      const look = Sky.look(Sky.midnight(day) + 21 / 24);
      cells.push({ day, lunar, look, waxing: lunar.day <= 15 });
    }
  }
  /* 弓張月は、半月にいちばん近い夜 */
  const half = cells.filter((c) => c.lunar.day >= 6 && c.lunar.day <= 10)
    .sort((a, b) => Math.abs(a.look.lit - 0.5) - Math.abs(b.look.lit - 0.5))[0];

  const stops = [{ id: 'tsukishiro', kind: 'cover' }];
  cells.forEach((cell, i) => {
    const d = cell.lunar.day;
    let id = d === cell.lunar.length ? 'tsugomori' : cell === half ? 'yumihari' : BY_DAY[d];
    if (id && stops.some((s) => s.id === id)) id = null;
    if (!id && i === 0) id = 'konya';
    if (id) stops.push(Object.assign({ id, cell: i, day: cell.day, lunar: cell.lunar }, NIGHTS[id] || plainNight(d, cell.lunar.length)));
  });
  stops.push({ id: 'okuzuke', kind: 'colophon' });

  /* ---- 暦のことば ---- */

  const DIGIT = '〇一二三四五六七八九';
  const kanji = (n) => (n < 10 ? DIGIT[n] : (n < 20 ? '' : DIGIT[Math.floor(n / 10)]) + '十' + (n % 10 ? DIGIT[n % 10] : ''));
  const MONTHS = ['睦月', '如月', '弥生', '卯月', '皐月', '水無月', '文月', '葉月', '長月', '神無月', '霜月', '師走'];
  const WEEK = '日月火水木金土';
  const EN_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const EN_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const EN_TERM = { 冬至: 'winter solstice', 夏至: 'summer solstice', 春分: 'spring equinox', 秋分: 'autumn equinox' };

  /* 日本時間の時・分。暦に合わせて分へ丸める */
  function clockOf(jd, step) {
    const m = Math.round((((jd + 0.5 + Sky.JST) % 1) * 1440) / (step || 1)) * (step || 1);
    return { h: Math.floor(m / 60) % 24, m: m % 60 };
  }
  const jaTime = ({ h, m }) => (h < 12 ? '午前' : '午後') + (h % 12 ? kanji(h % 12) : '零') + '時' + (m ? kanji(m) + '分' : '');
  const enTime = ({ h, m }) => `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;

  function describe(stop, table) {
    const { date, lunar, term } = table;
    const waxing = lunar.day < 14 && lunar.day > 1;
    const hidden = lunar.day === 1 || lunar.day === lunar.length;
    const event = hidden ? null : waxing ? table.moonset : table.moonrise;
    const next = event !== null && Sky.dayOf(event) > stop.day;
    const ja = [
      `${kanji(date.m)}月${kanji(date.d)}日　${WEEK[date.w]}曜${term === null ? '' : '　' + Sky.TERMS[term]}`,
      `旧暦　${lunar.leap ? '閏' : ''}${MONTHS[lunar.month - 1]}${lunar.day === lunar.length ? '晦日' : kanji(lunar.day) + '日'}`,
    ];
    const t = term === null ? '' : EN_TERM[Sky.TERMS[term]];
    const en = [`${EN_WEEK[date.w]} ${date.d} ${EN_MONTH[date.m - 1]}${t ? ', ' + t : ''}`];
    if (event !== null) {
      ja.push(`${waxing ? '月の入り' : '月の出'}　${next ? '翌' : ''}${jaTime(clockOf(event))}`);
      en.push(`${waxing ? 'Moonset' : 'Moonrise'} ${enTime(clockOf(event))}${next ? ' the next morning' : ''}, Tokyo`);
    }
    return { ja, en };
  }

  /* 十五夜でも、月の出が日の入りより遅い月がある。暮れきるまでに月が低ければ、待つ夜として扱う */
  function settle(s) {
    const n = s.table;
    if (s.kind !== 'dusk' || s.lunar.day < 12 || n.moonrise === null) return;
    if (Sky.look(Sky.sunAltitudeTime(n, s.until, -1)).alt < 9) Object.assign(s, { kind: 'rise', alt: 12 });
  }

  /* ---- 頁を組む ---- */

  const main = $('nights'), strip = $('strip');
  for (const s of stops) main.append($(s.id));
  for (const el of [...main.children]) if (!stops.some((s) => s.id === el.id)) el.remove();
  for (const s of stops) {
    s.el = $(s.id);
    s.el.hidden = false;
    if (s.day === undefined) continue;
    s.table = Sky.night(s.day);
    const { ja, en } = describe(s, s.table), box = s.el.querySelector('.data');
    const line = (text, cls, lang) => { const e = document.createElement('span'); e.className = cls; e.lang = lang; e.textContent = text; box.append(e); };
    ja.forEach((t) => line(t, 'ja', 'ja'));
    en.forEach((t) => line(t, 'en', 'en'));
    settle(s);
    if (s.id === 'konya') {
      const name = s.el.querySelector('.name');
      name.textContent = s.chars;
      name.append(Object.assign(document.createElement('rt'), { textContent: '今夜' }));
    }
    const a = document.createElement('a');
    a.href = '#' + s.id;
    a.className = 'cell';
    a.dataset.ja = `${kanji(s.table.date.m)}月${kanji(s.table.date.d)}日　${s.chars}`;
    a.dataset.en = `${s.table.date.d} ${EN_MONTH[s.table.date.m - 1]}: ${s.el.querySelector('.gloss').textContent}`;
    s.link = a;
    strip.append(a);
  }
  /* 帯のどこを押しても、いちばん近い名前の夜へ行けるように幅を分ける */
  {
    const named = stops.filter((s) => s.link), n = cells.length;
    named.forEach((s, i) => {
      const l = i ? (named[i - 1].cell + s.cell + 1) / 2 : 0;
      const r = i < named.length - 1 ? (named[i + 1].cell + s.cell + 1) / 2 : n;
      s.link.style.left = (l / n) * 100 + '%';
      s.link.style.width = ((r - l) / n) * 100 + '%';
    });
  }

  /* 月のかたちを線で書く。光る半円を、欠けぎわの楕円で閉じる */
  function moonPath({ look, waxing }, x, y, r) {
    const bulge = Math.max(0.01, Math.abs(r * look.cosPhase)).toFixed(2), gibbous = look.cosPhase > 0;
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="#2a5676"/><path fill="#ecf0f3" d="M${x} ${y - r}A${r} ${r} 0 0 ${waxing ? 1 : 0} ${x} ${y + r}` +
      `A${bulge} ${r} 0 0 ${gibbous === waxing ? 1 : 0} ${x} ${y - r}Z"/>`;
  }
  const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;
  /* 頁の印は、今夜の月 */
  $('icon').href = 'data:image/svg+xml,' + encodeURIComponent(svg(32, 32, '<rect width="32" height="32" rx="4" fill="#123a5c"/>' + moonPath(cells[0], 16, 16, 9)));

  /* ---- ことばの切りかえ ---- */

  function setLang(en) {
    root.classList.toggle('is-en', en);
    root.lang = en ? 'en' : 'ja';
    $('lang').textContent = en ? '日本語' : 'English';
    $('lang').lang = en ? 'ja' : 'en';
    $('sound').textContent = en ? 'Sound of waves' : '波の音';
    $('sound').lang = en ? 'en' : 'ja';
    for (const e of [$('frame'), strip, ...strip.querySelectorAll('a')]) {
      if (!e.dataset.ja) e.dataset.ja = e.getAttribute('aria-label');
      const name = en ? e.dataset.en : e.dataset.ja;
      e.setAttribute('aria-label', name);
      if (e.localName === 'a') e.title = name;
    }
    clockText = '';
  }
  let clockText = '';
  const saved = store.get('tsukishiro.lang');
  setLang(saved ? saved === 'en' : !/^ja\b/i.test(navigator.language || 'ja'));
  $('lang').addEventListener('click', () => {
    const en = !root.classList.contains('is-en');
    store.set('tsukishiro.lang', en ? 'en' : 'ja');
    setLang(en);
    layout();
  });

  /* ---- 摺り ---- */

  const canvas = $('canvas');
  let print = null;
  /* 摺れない環境では、あらかじめ摺った一枚を見せる */
  function plain(e) {
    print = null;
    root.classList.add('is-plain');
    strip.insertAdjacentHTML('afterbegin', svg(cells.length * 30, 26, cells.map((c, i) => moonPath(c, i * 30 + 15, 13, 8)).join('')));
    console.warn(e);
  }
  function setUp() {
    print = new window.Print(canvas);
    print.setStars(window.STARS);
  }
  try { setUp(); } catch (e) { plain(e); }

  const FONT = '"Yuji Syuku","Yu Mincho","Hiragino Mincho ProN",serif';
  const lut = new Float32Array(96 * 2 * 4);
  const phases = new Float32Array(31 * 4);
  cells.forEach((c, i) => phases.set([c.look.cosPhase, c.waxing ? 1 : -1, 0, 1], i * 4));

  /* 文が余白に入りきらない画面では、字と行を少しずつ詰める */
  function fit() {
    for (const s of stops) {
      const e = s.el.querySelector('.text');
      for (const [k, l] of [[1, 1], [0.97, 0.97], [0.94, 0.94], [0.91, 0.91], [0.89, 0.88], [0.87, 0.85], [0.87, 0.80], [0.87, 0.75]]) {
        e.style.setProperty('--k', k);
        e.style.setProperty('--l', l);
        if (e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1) break;
      }
    }
  }

  let quality = 1, layoutKey = '', drawn = '';   // drawn … いま見えている一枚。空なら、すぐに摺りなおす
  function layout(force) {
    fit();
    if (!print || !print.main) return;           // 版がまだ彫りあがっていない
    const box = (id) => { const r = $(id).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const W = canvas.clientWidth, H = canvas.clientHeight, f = box('frame'), s = box('strip');
    if (f.w < 40 || f.h < 40) return;            // まだ見えていない枠の中や、極端に小さい窓では摺らない
    const dpr = window.devicePixelRatio || 1;
    let scale = dpr < 1.75 ? dpr * 1.5 : Math.min(dpr, 2.2);
    const budget = matchMedia('(pointer: coarse)').matches ? 2.6e6 : 5.2e6;
    scale = Math.min(scale, Math.sqrt(budget / (W * H))) * quality;
    const key = [W, H, scale.toFixed(3), f.x, f.y, f.w, f.h, s.x, s.y, s.w].join();
    if (!force && key === layoutKey) return;
    layoutKey = key;
    print.resize(W, H, scale, f, s);
    aim();
    engrave();
  }

  /* 岸に文字の人を立たせる */
  function engrave() {
    const s = stops[at.now];
    if (!s) return;
    const V = print.view();
    const tall = V.h / V.w > 1;
    const k = Math.min(V.h * 0.112, V.w * (tall ? 0.175 : 0.12));
    const chars = [...(s.chars || '月白')], pose = s.pose || 'stand';
    const x = V.w * (tall ? 0.77 : 0.795), y = V.h * (pose === 'lie' || pose === 'sleep' ? 0.93 : 0.925);
    const glyphs = POSE[pose](chars, k).map((g) => Object.assign({ size: k }, g, { x: x + g.x, y: y + g.y }));
    print.setWords(glyphs, FONT, pose === 'stone' ? { path: stoneShape(x, y, k), x, y, k } : null);
    drawn = '';
  }

  /* 月が絵のどこへ来るか。終わりの時刻の月が stop.x に来るように向きを決める */
  function aim() {
    const s = stops[at.now];
    if (!s || !s.table) return;
    if (!s.span) s.span = spanOf(s);
    const V = print.view(), end = Sky.look(s.span.to);
    if (s.kind === 'dark') s.az = s.az || richest(s.span.to, V);
    else if (s.id === 'tsuitachi') s.az = end.sunAz + 6;
    else s.az = end.az - Math.atan(((s.x - 0.5) * V.w) / V.f) / RAD;
  }

  /* 月のない夜は、明るい星がいちばん多く見えるほうを向く */
  function richest(jd, V) {
    const M = Sky.starMatrix(jd), D = print.starData, stars = [];
    for (let i = 0; i < D.length && D[i + 2] < 3.2; i += 3) {
      const c = Math.cos(D[i + 1]), v = [c * Math.cos(D[i]), c * Math.sin(D[i]), Math.sin(D[i + 1])];
      const e = M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
      if (e[2] > 0.06) stars.push({ az: Math.atan2(e[0], e[1]), alt: Math.asin(e[2]), w: Math.pow(10, -0.28 * D[i + 2]) });
    }
    let best = 0, az = 110;
    for (let a = 70; a <= 290; a += 4) {
      let score = 0;
      for (const s of stars) {
        const d = Math.atan2(Math.sin(s.az - a * RAD), Math.cos(s.az - a * RAD));
        if (Math.abs(d) > 1) continue;
        const X = Math.tan(d) * V.f / (V.w / 2), Y = Math.tan(s.alt) / Math.cos(d) * V.f / V.hy;
        if (Math.abs(X) < 0.94 && Y < 0.93) score += s.w * (1 - 0.35 * X * X);
      }
      if (score > best) { best = score; az = a; }
    }
    return az;
  }

  /* 一夜の始まりと終わり。from … 始まり, turn … 月白のころ, to … 終わり */
  function spanOf(s) {
    const n = s.table, H = 1 / 24;
    const alt = (level, from, to, dir) => Sky.moonAltitudeTime(level, from, to, dir);
    if (s.kind === 'rise' && n.moonrise !== null) {
      const from = n.sunset + 0.03 * H;
      const to = alt(s.alt, n.moonrise, n.moonrise + 5 * H, 1) || n.moonrise + 1.3 * H;
      const dark = Sky.sunAltitudeTime(n, -9, -1);
      const turn = Math.max(from, n.moonrise - 0.42 * H);
      return { from, turn, to: Math.max(to, Math.min(dark, to + 1.2 * H), turn + 0.4 * H) };
    }
    if (s.kind === 'set' && n.moonset !== null) {
      const to = alt(s.alt, n.moonset - 5 * H, n.moonset, -1) || n.moonset - 1.5 * H;
      const from = Math.max(n.sunset, to - 0.75 * H);
      return { from, turn: from, to };
    }
    if (s.kind === 'dawn') {
      const to = Sky.sunAltitudeTime(n, s.until, 1), from = Sky.sunAltitudeTime(n, -16.5, 1);
      return { from, turn: from, to };
    }
    const from = n.sunset - (s.kind === 'dark' ? 0 : 0.05 * H);
    let to = Sky.sunAltitudeTime(n, s.until, -1);
    /* 秋の三日月は、暮れるとすぐに沈む。海に近づきすぎるまえに止める */
    const low = s.kind === 'dusk' && s.lunar.day > 1 && s.lunar.day < 9 && n.moonset !== null ? alt(8.5, n.sunset, n.moonset, -1) : null;
    if (low !== null && low < to) to = Math.max(low, Sky.sunAltitudeTime(n, -3.6, -1));
    return { from, turn: from, to };
  }

  /*
   * 待つ長さ(秒)。実際の月の出が遅い夜ほど長い。
   * 日暮れの 0.9 時間には DUSK 秒をかけ、そのあとは一時間をおよそ HOUR 秒で送る。
   */
  const DUSK = 4.2, HOUR = 2.55, RISE = 10.5;
  const waitOf = (p) => {
    const h = (p.turn - p.from) * 24;
    return h < 0.05 ? 0 : DUSK * Math.min(1, h / 0.9) + HOUR * Math.max(0, h - 0.9);
  };

  /* 夜が始まってから t 秒後の時刻 */
  function timeAt(p, t) {
    const wait = waitOf(p);
    const rest = p.to + Math.min(40 / 1440, (Math.max(0, t - wait - RISE) * 6) / 86400);
    if (t < wait) return p.from + (t < DUSK ? (t / DUSK) * 0.9 : 0.9 + (t - DUSK) / HOUR) / 24;
    const u = Math.min(1, (t - wait) / RISE);
    return u < 1 ? lerp(p.turn, p.to, 1 - Math.pow(1 - u, 1.75)) : rest;
  }

  const GALACTIC = [[-0.0548755604, -0.8734370902, -0.4838350155], [0.4941094279, -0.4448296300, 0.7469822445], [-0.8676661490, -0.1980763734, 0.4559837762]];

  const state = {
    time: 0, ink: 0, stripInk: 0, lut, phases, count: cells.length, stars: 0, sky3: null, gal: new Float32Array(9),
    moon: { x: 0, y: 0, r: 0.052, cosPhase: 1, dir: 0, earthshine: 0, on: 1 },
    glow: [0, 0, 0, 1], wave: [0.35, 0.05, 5], sea: [1, 1, 1, 0.155], cloud: [0, 0, 0, 1], lit: [1, 1, 0, 0], shore: [2, 2, 0, 0], tide: [0, 0.6, 1],
  };

  /* 時刻から、一枚分の指示をつくる */
  function compose(s, t) {
    const V = print.view(), m = state.moon;
    const tideWhite = (light) => { state.tide[2] = 0.26 + 0.74 * light; };
    if (!s.table) {                              // 表紙と奥付。いつでも満月
      state.shore = blendInks(lut, -19, 0, 1);
      Object.assign(m, { x: -0.14 * V.w, y: 0.275 * V.h, cosPhase: 1, dir: 0, earthshine: 0, on: 1 });
      state.glow = [0.32, 0.40, 0, 1];
      state.lit = [1, 1, 0, 0];
      state.cloud[0] = 0;
      state.stars = 0;
      state.wave[1] = 0.048;
      state.sea[1] = 1;
      tideWhite(1);
      return null;
    }
    const jd = timeAt(s.span, t), k = Sky.look(jd), da = (k.az - s.az) * RAD;
    const on = s.kind === 'dark' || s.id === 'tsuitachi' ? 0 : 1;
    const dark = smooth(-3, -13, k.sun), day = smooth(-9, -0.5, k.sun);
    /* 月明かりは、欠けかた以上に急に弱くなる */
    const moonlight = on * Math.pow(k.lit, 2.4) * smooth(-1.5, 8, k.alt);
    const toward = smooth(-0.35, 0.8, Math.cos((s.az - k.sunAz) * RAD));
    state.shore = blendInks(lut, k.sun, toward, moonlight, s.tint);

    m.x = Math.tan(da) * V.f;
    m.y = Math.min((Math.tan(k.alt * RAD) / Math.cos(da)) * V.f, V.hy * 0.80);
    m.cosPhase = k.cosPhase;
    m.dir = k.dir * RAD;
    m.on = on;
    m.earthshine = 0.22 * smooth(0.36, 0.05, k.lit) * smooth(-3, -8, k.sun);

    const bright = Math.pow(k.lit, 0.6), seen = smooth(-3.5, 1, k.alt);
    const rising = s.kind === 'rise' ? smooth(-7.5, -0.4, k.alt) * (1 - 0.72 * smooth(1, 9, k.alt)) * dark : 0;
    state.glow = [on * 0.33 * bright * seen * (0.35 + 0.65 * dark), on * 0.40 * bright * seen * dark, 0.86 * Math.pow(k.lit, 0.45) * rising, 0.50 + 0.36 * smooth(-7, 2, k.alt)];
    /* 文字を照らすもの。昼の名残、のぼった月、なければ星明かり */
    const words = Math.max(on * smooth(0, 7.5, k.alt), s.id === 'tsuitachi' ? 0.42 : day, s.kind === 'dark' ? 0.16 : s.kind === 'rise' ? 0 : 0.62);
    state.lit = [words, 1, (s.boats || 0) * smooth(-9.5, -14.5, k.sun), 0.9 * dark * dark * Math.max(0, 1 - moonlight * 1.7)];
    state.stars = 5.35 * smooth(-4.5, -15, k.sun) - 2.0 * moonlight;
    state.wave[1] = s.slope;
    state.sea[1] = on * smooth(-0.6, 0.8, k.alt);
    if (s.cloud) state.cloud = [s.cloud[0], s.cloud[1], (jd - s.span.from) * 46 + state.time * 0.035, 1];
    else state.cloud[0] = 0;
    tideWhite(Math.max(moonlight, day));

    const M = Sky.starMatrix(jd), a = s.az * RAD, ca = Math.cos(a), sa = Math.sin(a);
    const right = [0, 1, 2].map((j) => M[0][j] * ca - M[1][j] * sa), ahead = [0, 1, 2].map((j) => M[0][j] * sa + M[1][j] * ca);
    const cam = [right, M[2], ahead];
    state.sky3 = cam.flat();
    GALACTIC.forEach((g, i) => cam.forEach((c, j) => { state.gal[i * 3 + j] = g[0] * c[0] + g[1] * c[1] + g[2] * c[2]; }));
    return { jd, alt: k.alt, lit: k.lit };
  }

  /* ---- 夜を送る ---- */

  let wheel = 0, wheelLock = 0, wheelAt = -1e4;
  const at = { now: 0, want: 0, pull: 0, blank: 0, t: 0, rung: false };
  /* 開いてすぐは、まだ何も摺っていない紙を見せる */
  let holding = false, stripDelay = calm.matches ? 0 : 2.4, hush = calm.matches ? 0 : 1.1, heading = 0, headingAt = -1e4;

  function readScroll() {
    const h = main.offsetHeight / stops.length || 1;
    const p = Math.max(0, window.scrollY - main.offsetTop) / h;
    at.want = Math.min(stops.length - 1, Math.max(0, Math.round(p)));
    at.pull = p - at.want;
  }
  function go(i, instant) {
    i = Math.min(stops.length - 1, Math.max(0, i));
    const top = main.offsetTop + (main.offsetHeight / stops.length) * i;
    heading = i;
    headingAt = performance.now();
    window.scrollTo({ top, behavior: instant || calm.matches ? 'instant' : 'smooth' });
  }
  /* 続けて送ったときは、いま向かっている夜から数える */
  const step = (n) => go((performance.now() - headingAt < 700 ? heading : at.want) + n);

  function mark(i) {
    const s = stops[i], el = $('mark');
    stops.forEach((x, j) => x.link && (j === i ? x.link.setAttribute('aria-current', 'date') : x.link.removeAttribute('aria-current')));
    el.style.opacity = s.cell === undefined ? 0 : 1;
    if (s.cell !== undefined) el.style.left = ((s.cell + 0.5) / cells.length) * 100 + '%';
  }

  function enter(i) {
    at.now = i;
    at.t = 0;
    at.blank = 0;
    at.rung = false;
    if (print && print.ready) { aim(); engrave(); }
    stops.forEach((s, j) => s.el.classList.toggle('is-on', j === i));
  }

  function showClock(jd) {
    let text = '';
    if (jd !== null) {
      const c = clockOf(jd, 10), en = root.classList.contains('is-en');
      text = en ? enTime(c) : jaTime(c);
    }
    if (text !== clockText) $('clock').textContent = clockText = text;
  }

  /* 波の寄せ引き。一つごとに間合いと大きさが違う。音もここに合わせる。動きを減らす設定では、音だけが寄せ引きする */
  const tide = { phase: 0.2, period: 9.5, size: 0.8 };
  function lap(dt) {
    tide.phase += dt / tide.period;
    if (tide.phase >= 1) {
      tide.phase -= 1;
      tide.period = 8 + Math.random() * 4.5;
      tide.size = 0.55 + Math.random() * 0.45;
      if (Sound) Sound.wave(tide.size, tide.period);
    }
    if (calm.matches) return;
    /* 引いて(0)、寄せて、また引く。寄せるほうが少し速い */
    const p = tide.phase, x = p < 0.42 ? p / 0.42 : 1 + (p - 0.42) / 0.58;
    state.tide[0] = -Math.cos(Math.PI * x) * tide.size;
    state.tide[1] = 0.35 + 0.65 * Math.max(0, Math.sin(Math.PI * Math.min(1, x))) * tide.size;
  }

  let last = 0, slow = 0, seenFrames = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ts - last) / 1000 || 0);
    const s = stops[at.now];
    /* 速い画面でも一秒に六十枚ほどまで。動きが落ち着いたら、波だけを一秒三十枚で摺る */
    const resting = s && at.want === at.now && !holding && state.ink > 0.999 && (!s.span || at.t > waitOf(s.span) + RISE) && state.stripInk >= 1;
    if (drawn && ts - last < (resting ? 30 : 12)) return;
    last = ts;
    /* 重い端末では、摺りを少し粗くする */
    if (print && !document.hidden && dt < 0.09 && !resting) {
      slow += dt; seenFrames++;
      if (seenFrames >= 45) {
        if (slow / seenFrames > 0.026 && quality > 0.45) { quality *= 0.8; layout(); }
        slow = seenFrames = 0;
      }
    }
    readScroll();

    const quiet = calm.matches;
    let goal = 1;
    if (hush > 0) { hush -= dt; goal = 0; }
    else if (at.want !== at.now) goal = 0;
    else if (s.kind === 'colophon' || holding) goal = 0;
    else goal = 1 - Math.min(1, Math.max(0, Math.abs(at.pull) - 0.02) * 1.7 + (ts - wheelAt < 260 ? Math.min(0.4, Math.abs(wheel) / 130) : 0));
    const up = quiet ? 2.5 : at.now === 0 && at.t < 6 ? 0.30 : 0.44, down = quiet ? 2.5 : 1.35;
    state.ink = goal > state.ink ? Math.min(goal, state.ink + dt * up) : Math.max(goal, state.ink - dt * down);

    if (at.want !== at.now) {
      if (s) s.el.classList.remove('is-on');
      mark(at.want);
      if (state.ink <= 0.001) {
        at.blank += dt;
        if (at.blank > 0.22) enter(at.want);
      }
    } else if (!holding && (state.ink > 0.5 || !print)) at.t += dt;

    if (stripDelay > 0) stripDelay -= dt;
    else state.stripInk = Math.min(1, state.stripInk + dt * 0.5);
    lap(dt);
    if (!quiet) state.time += dt;

    const cur = stops[at.now];
    if (print && !print.ready) { layout(true); if (!print.ready) return; }
    if (cur.table && !cur.span) cur.span = spanOf(cur);
    const t = quiet && cur.span ? waitOf(cur.span) + RISE : at.t;
    if (!print) { showClock(cur.table ? timeAt(cur.span, t) : null); return; }
    const seen = compose(cur, t);
    showClock(seen && state.ink > 0.3 ? seen.jd : null);
    /* 鉦は、待たせた月が出たときだけ */
    if (cur.kind === 'rise' && !at.rung && seen.alt > 0.2) {
      at.rung = true;
      if (Sound) Sound.bell(seen.lit);
    }
    const key = [at.now, state.ink, state.stripInk, t].join();
    if (quiet && key === drawn) return;          // 動きを減らす設定では、変わったところがなければ摺りなおさない
    drawn = key;
    print.render(state);
  }

  /* ---- 手もと ---- */

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.closest && e.target.closest('button,a');
    const n = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key] || (e.key === ' ' && !onButton ? (e.shiftKey ? -1 : 1) : 0);
    if (n) { e.preventDefault(); if (!e.repeat) step(n); }
    else if (e.key === 'Home') { e.preventDefault(); go(0, true); }
    else if (e.key === 'End') { e.preventDefault(); go(stops.length - 1, true); }
  });

  /* 車輪。少し送れば夜がうすれ、送りきると次の夜へ。止めれば元の夜にもどる */
  addEventListener('wheel', (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    const t = performance.now(), d = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1);
    if (t < wheelLock) { wheelAt = t; if (Math.abs(d) > 2) wheelLock = Math.max(wheelLock, Math.min(t + 90, wheelLock + 20)); return; }
    if (t - wheelAt > 260) wheel = 0;
    wheelAt = t;
    wheel += d;
    if (Math.abs(wheel) >= 60) { step(Math.sign(wheel)); wheel = 0; wheelLock = t + 720; }
  }, { passive: false });

  strip.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    go(stops.findIndex((s) => s.link === a), true);
  });

  /* 押しているあいだ、夜をはずす */
  const frameEl = $('frame');
  let press = 0;
  const hold = (on) => { clearTimeout(press); holding = on; root.classList.toggle('is-lifted', on); };
  frameEl.addEventListener('pointerdown', (e) => { if (e.button === 0) { clearTimeout(press); press = setTimeout(() => hold(true), 110); } });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) frameEl.addEventListener(ev, () => hold(false));
  frameEl.addEventListener('contextmenu', (e) => { if (holding || e.pointerType === 'touch') e.preventDefault(); });
  frameEl.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hold(true); } });
  frameEl.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') hold(false); });

  if (Sound) $('sound').addEventListener('click', () => {
    const on = $('sound').getAttribute('aria-pressed') !== 'true';
    $('sound').setAttribute('aria-pressed', String(on));
    if (on) Sound.start().then(() => Sound.wave(tide.size, tide.period, tide.phase)); else Sound.stop();
  });
  else $('sound').hidden = true;

  /* ---- はじまり ---- */

  if (print) {
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => { try { setUp(); print.finish(); layout(true); } catch (e) { plain(e); } });
  }
  addEventListener('resize', () => layout());
  const fonts = document.fonts ? Promise.race([
    Promise.all([document.fonts.load('80px "Yuji Syuku"', '月白'), document.fonts.load('17px "Shippori Mincho"', '月')]),
    new Promise((r) => setTimeout(r, 4000)),
  ]) : Promise.resolve();
  /* 書体があとから届いたら、文字の版を彫りなおす */
  if (document.fonts) document.fonts.addEventListener('loadingdone', () => { fit(); if (print && print.ready) engrave(); });
  const carved = new Promise((done) => { (function look() { if (!print || print.carved()) done(); else setTimeout(look, 40); })(); });
  const open = () => { readScroll(); enter(at.want); mark(at.want); };

  /* 版を彫るあいだも頁は止めない。文は先に読める */
  if (location.hash) { const i = stops.findIndex((s) => '#' + s.id === location.hash); if (i > 0) go(i, true); }
  fit();
  open();
  Promise.all([fonts.catch(() => {}), carved]).then(() => {
    root.dataset.ready = '';
    if (!root.classList.contains('js')) { root.classList.add('js'); go(at.now, true); }      // よそのエラーで外れていたら、もどす
    try { if (print) print.finish(); layout(true); } catch (e) { plain(e); }
    open();
    /* 確かめるための入口: ?t=秒 で、その夜の途中から始める */
    if (query.has('t')) { at.t = +query.get('t'); state.ink = 1; state.stripInk = 1; stripDelay = hush = 0; }
    requestAnimationFrame(frame);
  });
})();

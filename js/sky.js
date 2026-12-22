/*
 * sky.js — 東京の空の計算
 *
 * 月と太陽の位置、出入り、旧暦の日付、星空の向きを求める。
 * 月は Meeus "Astronomical Algorithms" 47章の主要項、太陽は25章の低精度式。
 * 出入りの定義は国立天文台の暦に合わせた(月は中心、太陽は上辺が地平線に一致する時刻)。
 */
(function (root) {
  'use strict';

  const RAD = Math.PI / 180;
  const DEG = 180 / Math.PI;
  const DAY = 86400000;
  const JST = 9 / 24;
  const TOKYO = { lat: 35.6581, lon: 139.7414 };

  const mod = (a, n) => ((a % n) + n) % n;
  const sin = (d) => Math.sin(d * RAD);
  const cos = (d) => Math.cos(d * RAD);

  const jdFromMs = (ms) => ms / DAY + 2440587.5;
  const msFromJd = (jd) => (jd - 2440587.5) * DAY;

  /* 地球時と世界時の差(日)。2020年代から数十年はこの一次式で足りる。 */
  const deltaT = (jd) => (69.2 + 0.35 * ((jd - 2461041.5) / 365.25)) / 86400;
  const centuries = (jd) => (jd + deltaT(jd) - 2451545) / 36525;

  const obliquity = (T) => 23.4392911 - 0.0130042 * T + 0.00256 * cos(125.04 - 1934.136 * T);

  function toEquatorial(lon, lat, eps) {
    const sl = sin(lon), cl = cos(lon), sb = sin(lat), cb = cos(lat), se = sin(eps), ce = cos(eps);
    return {
      ra: mod(Math.atan2(sl * ce - (sb / cb) * se, cl) * DEG, 360),
      dec: Math.asin(sb * ce + cb * se * sl) * DEG,
    };
  }

  function sun(jd) {
    const T = centuries(jd);
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T) * sin(M) + (0.019993 - 0.000101 * T) * sin(2 * M) + 0.000289 * sin(3 * M);
    const lon = mod(L0 + C - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * T), 360);
    const e = 0.016708634 - 0.000042037 * T;
    const dist = (1.000001018 * (1 - e * e)) / (1 + e * cos(M + C)) * 149597870.7;
    return Object.assign({ lon, lat: 0, dist }, toEquatorial(lon, 0, obliquity(T)));
  }

  /* D, M, M', F, 黄経(1e-6度), 距離(m) */
  const LR = [
    0,0,1,0,6288774,-20905355, 2,0,-1,0,1274027,-3699111, 2,0,0,0,658314,-2955968, 0,0,2,0,213618,-569925,
    0,1,0,0,-185116,48888, 0,0,0,2,-114332,-3149, 2,0,-2,0,58793,246158, 2,-1,-1,0,57066,-152138,
    2,0,1,0,53322,-170733, 2,-1,0,0,45758,-204586, 0,1,-1,0,-40923,-129620, 1,0,0,0,-34720,108743,
    0,1,1,0,-30383,104755, 2,0,0,-2,15327,10321, 0,0,1,2,-12528,0, 0,0,1,-2,10980,79661,
    4,0,-1,0,10675,-34782, 0,0,3,0,10034,-23210, 4,0,-2,0,8548,-21636, 2,1,-1,0,-7888,24208,
    2,1,0,0,-6766,30824, 1,0,-1,0,-5163,-8379, 1,1,0,0,4987,-16675, 2,-1,1,0,4036,-12831,
    2,0,2,0,3994,-10445, 4,0,0,0,3861,-11650, 2,0,-3,0,3665,14403, 0,1,-2,0,-2689,-7003,
    2,0,-1,2,-2602,0, 2,-1,-2,0,2390,10056, 1,0,1,0,-2348,6322, 2,-2,0,0,2236,-9884,
    0,1,2,0,-2120,5751, 0,2,0,0,-2069,0, 2,-2,-1,0,2048,-4950, 2,0,1,-2,-1773,4130,
    2,0,0,2,-1595,0, 4,-1,-1,0,1215,-3958, 0,0,2,2,-1110,0, 3,0,-1,0,-892,3258,
    2,1,1,0,-810,2616, 4,-1,-2,0,759,-1897, 0,2,-1,0,-713,-2117, 2,2,-1,0,-700,2354,
    2,1,-2,0,691,0, 2,-1,0,-2,596,0, 4,0,1,0,549,-1423, 0,0,4,0,537,-1117,
    4,-1,0,0,520,-1571, 1,0,-2,0,-487,-1739, 2,1,0,-2,-399,0, 0,0,2,-2,-381,-4421,
    1,1,1,0,351,0, 3,0,-2,0,-340,0, 4,0,-3,0,330,0, 2,-1,2,0,327,0, 0,2,1,0,-323,1165,
    1,1,-1,0,299,0, 2,0,3,0,294,0, 2,0,-1,-2,0,8752,
  ];
  /* D, M, M', F, 黄緯(1e-6度) */
  const B = [
    0,0,0,1,5128122, 0,0,1,1,280602, 0,0,1,-1,277693, 2,0,0,-1,173237, 2,0,-1,1,55413, 2,0,-1,-1,46271,
    2,0,0,1,32573, 0,0,2,1,17198, 2,0,1,-1,9266, 0,0,2,-1,8822, 2,-1,0,-1,8216, 2,0,-2,-1,4324,
    2,0,1,1,4200, 2,1,0,-1,-3359, 2,-1,-1,1,2463, 2,-1,0,1,2211, 2,-1,-1,-1,2065, 0,1,-1,-1,-1870,
    4,0,-1,-1,1828, 0,1,0,1,-1794, 0,0,0,3,-1749, 0,1,-1,1,-1565, 1,0,0,1,-1491, 0,1,1,1,-1475,
    0,1,1,-1,-1410, 0,1,0,-1,-1344, 1,0,0,-1,-1335, 0,0,3,1,1107, 4,0,0,-1,1021, 4,0,-1,1,833,
  ];

  function moon(jd) {
    const T = centuries(jd), T2 = T * T, T3 = T2 * T;
    const Lp = 218.3164477 + 481267.88123421 * T - 0.0015786 * T2 + T3 / 538841;
    const D = 297.8501921 + 445267.1114034 * T - 0.0018819 * T2 + T3 / 545868;
    const M = 357.5291092 + 35999.0502909 * T - 0.0001536 * T2;
    const Mp = 134.9633964 + 477198.8675055 * T + 0.0087414 * T2 + T3 / 69699;
    const F = 93.272095 + 483202.0175233 * T - 0.0036539 * T2;
    const A1 = 119.75 + 131.849 * T, A2 = 53.09 + 479264.29 * T, A3 = 313.45 + 481266.484 * T;
    const E = 1 - 0.002516 * T - 0.0000074 * T2;
    let l = 0, r = 0, b = 0;
    for (let i = 0; i < LR.length; i += 6) {
      const k = Math.pow(E, Math.abs(LR[i + 1]));
      const a = LR[i] * D + LR[i + 1] * M + LR[i + 2] * Mp + LR[i + 3] * F;
      l += LR[i + 4] * k * sin(a);
      r += LR[i + 5] * k * cos(a);
    }
    for (let i = 0; i < B.length; i += 5) {
      b += B[i + 4] * Math.pow(E, Math.abs(B[i + 1])) * sin(B[i] * D + B[i + 1] * M + B[i + 2] * Mp + B[i + 3] * F);
    }
    l += 3958 * sin(A1) + 1962 * sin(Lp - F) + 318 * sin(A2);
    b += -2235 * sin(Lp) + 382 * sin(A3) + 175 * sin(A1 - F) + 175 * sin(A1 + F) + 127 * sin(Lp - Mp) - 115 * sin(Lp + Mp);
    const lon = mod(Lp + l * 1e-6 - 0.00478 * sin(125.04 - 1934.136 * T), 360);
    const lat = b * 1e-6;
    return Object.assign({ lon, lat, dist: 385000.56 + r / 1000 }, toEquatorial(lon, lat, obliquity(T)));
  }

  /* グリニッジ恒星時(度) */
  function gmst(jd) {
    const T = (jd - 2451545) / 36525;
    return mod(280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * T * T, 360);
  }

  /* 地心の赤経・赤緯 → 観測地での東・北・天頂方向の単位ベクトル。月には視差が効く。 */
  function horizontal(body, jd, obs) {
    const H = gmst(jd) + obs.lon - body.ra;
    const cd = cos(body.dec), sd = sin(body.dec), sp = sin(obs.lat), cp = cos(obs.lat);
    let e = -cd * sin(H);
    let n = sd * cp - cd * sp * cos(H);
    let u = sd * sp + cd * cp * cos(H);
    if (body.dist) u -= 6371.0 / body.dist;
    const q = Math.hypot(e, n, u);
    e /= q; n /= q; u /= q;
    return { e, n, u, alt: Math.asin(u) * DEG, az: mod(Math.atan2(e, n) * DEG, 360) };
  }

  const sunAt = (jd, obs) => horizontal(sun(jd), jd, obs || TOKYO);
  const moonAt = (jd, obs) => horizontal(moon(jd), jd, obs || TOKYO);

  /* 二分法。f の符号が変わる瞬間を返す。 */
  function bisect(f, a, b) {
    let fa = f(a);
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2, fm = f(m);
      if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
    }
    return (a + b) / 2;
  }

  /* [from, to] のあいだで高度が level を下から(dir=1)または上から(dir=-1)横切る最初の時刻 */
  function crossing(altitude, level, from, to, dir) {
    const step = 1 / 144;
    let prev = altitude(from) - level;
    for (let t = from + step; t <= to + step; t += step) {
      const cur = altitude(t) - level;
      if (dir > 0 ? prev < 0 && cur >= 0 : prev >= 0 && cur < 0) {
        return bisect((x) => altitude(x) - level, t - step, t);
      }
      prev = cur;
    }
    return null;
  }

  const HORIZON_MOON = -35.13 / 60;
  const HORIZON_SUN = -51.1 / 60;

  /* 朔(月と太陽の黄経が一致する瞬間) */
  function newMoonNear(jd) {
    const g = (t) => mod(moon(t).lon - sun(t).lon + 180, 360) - 180;
    let t = jd;
    for (let i = 0; i < 12; i++) {
      const d = g(t) / 12.190749;
      t -= d;
      if (Math.abs(d) < 1e-6) break;
    }
    return t;
  }

  /* 日本時間の暦日。通し日番号で扱う(その日の正午のユリウス日)。 */
  const dayOf = (jd) => Math.floor(jd + JST + 0.5);
  const midnight = (day) => day - 0.5 - JST;

  function civil(day) {
    const d = new Date((day - 2440588) * DAY);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay() };
  }
  const dayFromCivil = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY) + 2440588;

  /* 旧暦。朔をふくむ日を一日とし、中気で月の名を決める。 */
  function lunarDate(day) {
    const noon = midnight(day) + 0.5;
    let nm = newMoonNear(noon - mod(moon(noon).lon - sun(noon).lon, 360) / 12.190749);
    while (dayOf(nm) > day) nm = newMoonNear(nm - 29.53);
    for (let next = newMoonNear(nm + 29.53); dayOf(next) <= day; next = newMoonNear(nm + 29.53)) nm = next;
    const first = dayOf(nm);
    if (!months.has(first)) months.set(first, Object.assign({ length: dayOf(newMoonNear(nm + 29.53)) - first }, monthOf(first)));
    const { length, month, leap } = months.get(first);
    return { day: day - first + 1, first, length, month, leap };
  }
  const months = new Map();

  /*
   * 冬至を含む月を十一月とする。つぎの十一月までに十三か月あるときは、
   * 太陽が30度の区切り(中気)を越えない最初の月を閏月にする。
   */
  function monthOf(first) {
    const start = (day) => {
      let f = dayOf(newMoonNear(midnight(day)));
      if (f > day) f = dayOf(newMoonNear(midnight(f) - 29));
      return f;
    };
    const solstice = (year) => {
      let day = dayFromCivil(year, 12, 19);
      while (sun(midnight(day + 1)).lon < 270) day++;
      return day;
    };
    const year = civil(first).y;
    let from = start(solstice(year)), to = from;
    if (first < from) from = start(solstice(year - 1)); else to = start(solstice(year + 1));
    const count = (a, b) => Math.round((b - a) / 29.53), at = count(from, first);
    let leap = 0;
    if (count(from, to) === 13) {
      let f = from;
      for (let i = 0; i < 13 && !leap; i++) {
        const next = dayOf(newMoonNear(midnight(f) + 29.53 + 0.5));
        if (i && Math.floor(sun(midnight(f)).lon / 30) === Math.floor(sun(midnight(next)).lon / 30)) leap = i;
        f = next;
      }
    }
    return { month: ((10 + at - (leap && at >= leap ? 1 : 0)) % 12) + 1, leap: !!leap && at === leap };
  }

  /* 二十四節気がその日にあれば名前を返す */
  const TERMS = ['春分','清明','穀雨','立夏','小満','芒種','夏至','小暑','大暑','立秋','処暑','白露',
    '秋分','寒露','霜降','立冬','小雪','大雪','冬至','小寒','大寒','立春','雨水','啓蟄'];
  function solarTerm(day) {
    const a = Math.floor(sun(midnight(day)).lon / 15), b = Math.floor(sun(midnight(day + 1)).lon / 15);
    return a === b ? null : b;
  }

  /*
   * その夜の見え方。dir は光っている側の向き(画面上、右を0度・上を90度)。
   * lit は光っている割合。
   */
  function look(jd, obs) {
    const m = moonAt(jd, obs), s = sunAt(jd, obs);
    const dot = m.e * s.e + m.n * s.n + m.u * s.u;
    const t = [s.e - dot * m.e, s.n - dot * m.n, s.u - dot * m.u];
    const ca = cos(m.az), sa = sin(m.az), ch = cos(m.alt), sh = sin(m.alt);
    const x = t[0] * ca - t[1] * sa;
    const y = -t[0] * sh * sa - t[1] * sh * ca + t[2] * ch;
    const gm = moon(jd), gs = sun(jd);
    const cosE = sin(gs.dec) * sin(gm.dec) + cos(gs.dec) * cos(gm.dec) * cos(gs.ra - gm.ra);
    const i = Math.atan2(gs.dist * Math.sqrt(1 - cosE * cosE), gm.dist - gs.dist * cosE);
    return { alt: m.alt, az: m.az, sun: s.alt, sunAz: s.az, cosPhase: Math.cos(i), lit: (1 + Math.cos(i)) / 2, dir: Math.atan2(y, x) * DEG };
  }

  /* 一夜ぶんの時刻表 */
  function night(day, obs) {
    obs = obs || TOKYO;
    const noon = day - JST;
    const moonAlt = (t) => moonAt(t, obs).alt;
    const sunAlt = (t) => sunAt(t, obs).alt;
    const sunset = crossing(sunAlt, HORIZON_SUN, noon, noon + 0.5, -1);
    const sunrise = crossing(sunAlt, HORIZON_SUN, noon + 0.5, noon + 1, 1);
    return {
      day, date: civil(day), lunar: lunarDate(day), term: solarTerm(day),
      sunset, sunrise,
      moonrise: crossing(moonAlt, HORIZON_MOON, noon, noon + 1, 1),
      moonset: crossing(moonAlt, HORIZON_MOON, sunset, noon + 1, -1),
    };
  }

  /* 日の入り後(dir=-1)・日の出前(dir=1)に太陽高度が level になる時刻 */
  const sunAltitudeTime = (n, level, dir) => {
    const f = (t) => sunAt(t).alt;
    const noon = n.day - JST;
    return dir < 0 ? crossing(f, level, noon, noon + 0.5, -1) : crossing(f, level, noon + 0.5, noon + 1, 1);
  };
  const moonAltitudeTime = (level, from, to, dir) => crossing((t) => moonAt(t).alt, level, from, to, dir);

  /* J2000の赤道座標 → 地平座標(東・北・天頂)の回転行列。星に使う。行優先。 */
  function starMatrix(jd, obs) {
    obs = obs || TOKYO;
    const T = centuries(jd);
    const zeta = (2306.2181 * T + 0.30188 * T * T) / 3600;
    const z = (2306.2181 * T + 1.09468 * T * T) / 3600;
    const th = (2004.3109 * T - 0.42665 * T * T) / 3600;
    const cz = cos(zeta), sz = sin(zeta), cZ = cos(z), sZ = sin(z), ct = cos(th), st = sin(th);
    const P = [
      [cz * ct * cZ - sz * sZ, -sz * ct * cZ - cz * sZ, -st * cZ],
      [cz * ct * sZ + sz * cZ, -sz * ct * sZ + cz * cZ, -st * sZ],
      [cz * st, -sz * st, ct],
    ];
    const lst = gmst(jd) + obs.lon, cl = cos(lst), sl = sin(lst), sp = sin(obs.lat), cp = cos(obs.lat);
    const H = [[-sl, cl, 0], [-sp * cl, -sp * sl, cp], [cp * cl, cp * sl, sp]];
    return H.map((row) => [0, 1, 2].map((j) => row[0] * P[0][j] + row[1] * P[1][j] + row[2] * P[2][j]));
  }

  root.Sky = {
    TOKYO, TERMS, jdFromMs, msFromJd, sun, moon, sunAt, moonAt, look, night, lunarDate, newMoonNear,
    dayOf, dayFromCivil, civil, midnight, sunAltitudeTime, moonAltitudeTime, starMatrix, JST,
  };
})(typeof window !== 'undefined' ? window : globalThis);

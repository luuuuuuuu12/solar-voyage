/* ===========================================================
   tianwen.js —— 算行星的真实位置
   根数取 JPL「Approximate Positions of the Major Planets」（J2000 平根数 + 每世纪变化率，
   适用 1800–2050，这段区间误差在角分量级）。流程：
   平近点角 M = L − ϖ  →  解开普勒方程 E − e·sinE = M  →  真近点角 ν  →  轨道平面坐标
   →  按 ω / i / Ω 转到黄道坐标  →  乘上场景的压缩比例。
   场景里 1 个 AU 的距离不等长（外太阳系压缩过），所以每个天体单独用 dist / a 做缩放，
   这样「方向和偏心率是真实的，绝对距离仍是压缩的」。
   =========================================================== */
var Tianwen = (function () {

  var RAD = Math.PI / 180;

  /* [a, ȧ, e, ė, I, İ, L, L̇, ϖ, ϖ̇, Ω, Ω̇]
     a 单位 AU；I/L/ϖ/Ω 单位度；带点的是一世纪的变化量 */
  var GEN = {
    shuixing:  [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749,
                252.25032350, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
    jinxing:   [0.72333566, 0.00000390, 0.00677672, -0.00004107, 3.39467605, -0.00078890,
                181.97909950, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
    diqiu:     [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668,
                100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0.0, 0.0],
    huoxing:   [1.52371034, 0.00001847, 0.09339410, 0.00007882, 1.84969142, -0.00813131,
                -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
    muxing:    [5.20288700, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714,
                34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
    tuxing:    [9.53667594, -0.00125060, 0.05386179, -0.00050991, 2.48599187, 0.00193609,
                49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
    tianwangxing: [19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939,
                313.23810451, 428.48202785, 170.95427630, 0.40805281, 74.01692503, 0.04240589],
    haiwangxing: [30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372,
                -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664]
  };

  /* 公历日期 → 儒略日（含 1900 年后的闰年规则，够用了） */
  function jd(nian, yue, ri) {
    var y = nian, m = yue;
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100);
    var B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + ri + B - 1524.5;
  }

  /* 儒略日 → 年月日（只用来显示） */
  function riQi(j) {
    var z = Math.floor(j + 0.5), f = j + 0.5 - z;
    var A = z;
    if (z >= 2299161) {
      var al = Math.floor((z - 1867216.25) / 36524.25);
      A = z + 1 + al - Math.floor(al / 4);
    }
    var B = A + 1524;
    var C = Math.floor((B - 122.1) / 365.25);
    var D = Math.floor(365.25 * C);
    var E = Math.floor((B - D) / 30.6001);
    var ri = B - D - Math.floor(30.6001 * E);
    var yue = E < 14 ? E - 1 : E - 13;
    var nian = yue > 2 ? C - 4716 : C - 4715;
    return nian + ' 年 ' + yue + ' 月 ' + ri + ' 日';
  }

  /* 解 E − e·sinE = M：牛顿迭代，e 最大 0.21，三四步就够 */
  function kaiPuLe(M, e) {
    var E = M + e * Math.sin(M);
    for (var i = 0; i < 6; i++) {
      var d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= d;
      if (Math.abs(d) < 1e-10) break;
    }
    return E;
  }

  function gen(id, T) {
    var g = GEN[id];
    if (!g) return null;
    return {
      a: g[0] + g[1] * T,
      e: g[2] + g[3] * T,
      I: (g[4] + g[5] * T) * RAD,
      L: g[6] + g[7] * T,
      w: g[8] + g[9] * T,        // 近日点经度 ϖ
      om: g[10] + g[11] * T      // 升交点经度 Ω
    };
  }

  /* 黄道坐标下的日心位置，单位 AU；z 是黄道北 */
  function riXin(id, j) {
    var T = (j - 2451545.0) / 36525;
    var k = gen(id, T);
    if (!k) return null;
    var M = (k.L - k.w) * RAD;
    var w = (k.w - k.om) * RAD;          // 近日点幅角 ω
    M = M % (Math.PI * 2);
    var E = kaiPuLe(M, k.e);
    var nu = 2 * Math.atan2(Math.sqrt(1 + k.e) * Math.sin(E / 2), Math.sqrt(1 - k.e) * Math.cos(E / 2));
    var r = k.a * (1 - k.e * Math.cos(E));
    var xp = r * Math.cos(nu), yp = r * Math.sin(nu);
    var cw = Math.cos(w), sw = Math.sin(w);
    var ci = Math.cos(k.I), si = Math.sin(k.I);
    var co = Math.cos(k.om * RAD), so = Math.sin(k.om * RAD);
    return {
      x: (cw * co - sw * so * ci) * xp + (-sw * co - cw * so * ci) * yp,
      y: (cw * so + sw * co * ci) * xp + (-sw * so + cw * co * ci) * yp,
      z: (sw * si) * xp + (cw * si) * yp,
      r: r, a: k.a, e: k.e, I: k.I / RAD
    };
  }

  /* AU → 场景单位：a 映射到该天体在场景里的 dist，偏心率因此按真实比例露出来 */
  function weiZhi(d, j) {
    if (!d || !d.dist) return null;
    var p = riXin(d.id, j);
    if (!p) return null;
    var k = d.dist / p.a;
    // 黄道平面 → 场景：黄道 x 朝右、y 朝里、z 朝上（three 里 y 是上）
    return { x: p.x * k, y: p.z * k, z: -p.y * k, r: p.r * k, e: p.e, I: p.I };
  }

  /* 轨道线：按真近点角采一圈，形状和倾角都是真的 */
  function guiDao(d, j, n) {
    if (!d || !d.dist) return [];
    var p = riXin(d.id, j);
    if (!p) return [];
    var k = d.dist / p.a;
    var T = (j - 2451545.0) / 36525;
    var g = gen(d.id, T);
    var w = (g.w - g.om) * RAD;
    var ci = Math.cos(g.I), si = Math.sin(g.I);
    var co = Math.cos(g.om * RAD), so = Math.sin(g.om * RAD);
    var cw = Math.cos(w), sw = Math.sin(w);
    var pts = [];
    var m = n || 240;
    for (var i = 0; i <= m; i++) {
      var nu = i / m * Math.PI * 2;
      var r = g.a * (1 - g.e * g.e) / (1 + g.e * Math.cos(nu));
      var xp = r * Math.cos(nu), yp = r * Math.sin(nu);
      var X = (cw * co - sw * so * ci) * xp + (-sw * co - cw * so * ci) * yp;
      var Y = (cw * so + sw * co * ci) * xp + (-sw * so + cw * co * ci) * yp;
      var Z = (sw * si) * xp + (cw * si) * yp;
      pts.push({ x: X * k, y: Z * k, z: -Y * k });
    }
    return pts;
  }

  function you(id) { return !!GEN[id]; }

  return {
    jd: jd, riQi: riQi, riXin: riXin, weiZhi: weiZhi, guiDao: guiDao, you: you
  };
})();

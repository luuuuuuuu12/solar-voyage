/* ===========================================================
   texture.js —— 程序化星球纹理
   思路：
   1. 先写一个「值噪声」函数，输入坐标输出 0~1 的随机值；
   2. 把几层不同频率的噪声叠加起来（fbm），就得到云、岩石、气体的感觉；
   3. 把噪声结果映射成颜色，画到 canvas 上；
   4. 再用 canvas 生成 THREE.CanvasTexture 贴到球体表面。
   现在八大行星、月球、太阳、土星环已经换成实拍贴图（textures-earth.js / textures-planets.js），
   这里负责剩下的：卫星、矮行星、光晕、星点，以及它们要用的法线图。
   =========================================================== */

var Wenli = (function () {

  var huanCun = {};   // 生成过的纹理缓存，避免重复计算

  /* ---------------- 基础数学工具 ---------------- */

  // 伪随机：同样的输入永远返回同样的结果（保证每次打开纹理一样）
  // 用整数散列代替 Math.sin，速度快好几倍，贴图才能开到更高分辨率
  function rand2(x, y, seed) {
    var n = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // 二维值噪声：格子四角取随机值，中间做平滑插值
  // W 是格子宽度，用来让 x 方向首尾相接（纹理左右无缝）
  function noise(x, y, seed, W) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf);
    var v = yf * yf * (3 - 2 * yf);
    var x0 = ((xi % W) + W) % W;
    var x1 = (x0 + 1) % W;
    var a = rand2(x0, yi, seed), b = rand2(x1, yi, seed);
    var c = rand2(x0, yi + 1, seed), d = rand2(x1, yi + 1, seed);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  // 分形噪声：叠加 oct 层，每层频率翻倍、权重减半
  function fbm(x, y, seed, oct, W) {
    var sum = 0, amp = 0.5, f = 1, norm = 0;
    for (var i = 0; i < oct; i++) {
      sum += amp * noise(x * f, y * f, seed + i * 31, W * f);
      norm += amp;
      amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }

  function hc(hex) {
    return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  }

  function mix(a, b, t) {
    t = Math.max(0, Math.min(1, t));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function cvs(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function tex(c) {
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }

  // 法线贴图：从一张已经画好的贴图里，用相邻像素的明暗差算出「坡面朝向」
  // 这样光照扫过星球表面时，坑、山脊、云带会真的挡光，不是一张平贴纸
  function zaoFaXian(canvas, qiang) {
    var w = Math.max(2, Math.floor(canvas.width / 2));
    var h = Math.max(2, Math.floor(canvas.height / 2));
    var src = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    var sw = canvas.width;
    var out = cvs(w, h), ctx = out.getContext('2d');
    var img = ctx.createImageData(w, h), d = img.data;
    qiang = qiang || 2.2;
    function liang(x, y) {
      x = (x + sw) % sw;
      var i = ((y * sw) + x) * 4;
      return (src[i] * 0.3 + src[i + 1] * 0.59 + src[i + 2] * 0.11) / 255;
    }
    for (var y = 0; y < h; y++) {
      var sy = y * 2;
      for (var x = 0; x < w; x++) {
        var sx = x * 2;
        var dx = liang(sx + 2, sy) - liang(sx - 2, sy);
        var dy = liang(sx, sy + 2) - liang(sx, sy - 2);
        var nx = -dx * qiang, ny = -dy * qiang, nz = 1;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var i2 = (y * w + x) * 4;
        d[i2] = (nx / len * 0.5 + 0.5) * 255;
        d[i2 + 1] = (ny / len * 0.5 + 0.5) * 255;
        d[i2 + 2] = (nz / len * 0.5 + 0.5) * 255;
        d[i2 + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(out);   // 法线图不能做 sRGB 转换，保持线性
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  }


  // 岩石行星：底色 + 明暗噪声 + 陨石坑
  function zaoYanshi(seed, cBase, cDark, cLight, keng, w, h, kengDa, jiguan) {
    var c = cvs(w, h), ctx = c.getContext('2d');
    var img = ctx.createImageData(w, h), d = img.data;
    var c1 = hc(cBase), c2 = hc(cDark), c3 = hc(cLight);
    for (var y = 0; y < h; y++) {
      var v = y / h;
      for (var x = 0; x < w; x++) {
        var u = x / w;
        var n1 = fbm(u * 8, v * 4, seed, 5, 8);
        var n2 = fbm(u * 26, v * 13, seed + 7, 3, 26);
        var t = n1 * 0.76 + n2 * 0.24;
        var col = t < 0.5 ? mix(c2, c1, t * 2) : mix(c1, c3, (t - 0.5) * 2);
        var i = (y * w + x) * 4;
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // 陨石坑：暗坑底 + 亮坑缘
    var k = w / 512;
    for (var n = 0; n < keng; n++) {
      var cx = rand2(n, 1, seed) * w;
      var cy = (0.1 + rand2(n, 2, seed) * 0.8) * h;
      var rr = (2 + Math.pow(rand2(n, 3, seed), 2) * (kengDa || 26)) * k;
      var g = ctx.createRadialGradient(cx, cy, rr * 0.06, cx, cy, rr);
      g.addColorStop(0, 'rgba(0,0,0,0.34)');
      g.addColorStop(0.7, 'rgba(0,0,0,0.1)');
      g.addColorStop(0.88, 'rgba(255,255,255,0.16)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 极冠：火星两端的白色冰盖
    if (jiguan) {
      var g1 = ctx.createLinearGradient(0, 0, 0, h * 0.1);
      g1.addColorStop(0, 'rgba(255,252,246,0.95)');
      g1.addColorStop(1, 'rgba(255,252,246,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, w, h * 0.1);
      var g2 = ctx.createLinearGradient(0, h, 0, h * 0.9);
      g2.addColorStop(0, 'rgba(255,252,246,0.95)');
      g2.addColorStop(1, 'rgba(255,252,246,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, h * 0.9, w, h * 0.1);
    }
    return tex(c);
  }

  // 卫星：先用岩石那套打底，再按每颗的样子补特征。
  // 这些天体没有公开的全表面大图，只能照着探测器照片的印象画：
  // 木卫一的硫黄底配暗红火山斑、木卫二的冰面裂纹、土卫六的橙雾、火卫一的大坑……
  function zaoWeiXing(seed, base, dark, light, keng, te) {
    var w = 512, h = 256;
    var t = zaoYanshi(seed, base, dark, light, keng, w, h, 12);
    var ctx = t.image.getContext('2d');
    var n, cx, cy, rr, g, yy;

    if (te === 'huoshan') {
      // 木卫一：几百个火山口，暗红和硫黄白交替
      for (n = 0; n < 300; n++) {
        cx = rand2(n, 11, seed) * w;
        cy = (0.1 + rand2(n, 12, seed) * 0.8) * h;
        rr = 2 + Math.pow(rand2(n, 13, seed), 2.4) * 24;
        g = ctx.createRadialGradient(cx, cy, rr * 0.1, cx, cy, rr);
        if (rand2(n, 14, seed) > 0.5) {
          g.addColorStop(0, 'rgba(92,26,16,0.55)');
          g.addColorStop(0.72, 'rgba(126,52,24,0.16)');
        } else {
          g.addColorStop(0, 'rgba(255,240,168,0.5)');
          g.addColorStop(0.72, 'rgba(238,206,96,0.14)');
        }
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (te === 'liewen') {
      // 木卫二：冰壳被拉开又冻上，留下一张红褐色的裂纹网
      ctx.lineCap = 'round';
      for (n = 0; n < 110; n++) {
        var x0 = rand2(n, 21, seed) * w, y0 = rand2(n, 22, seed) * h;
        var len = 50 + rand2(n, 23, seed) * 300;
        var aa = (rand2(n, 24, seed) - 0.5) * 1.7;
        ctx.strokeStyle = 'rgba(146,88,60,' + (0.14 + rand2(n, 25, seed) * 0.3).toFixed(2) + ')';
        ctx.lineWidth = 0.7 + rand2(n, 26, seed) * 1.7;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (var s = 0; s < 7; s++) {
          aa += (rand2(n * 13 + s, 31, seed) - 0.5) * 0.55;
          x0 += Math.cos(aa) * len / 7;
          y0 += Math.sin(aa) * len / 7;
          ctx.lineTo(x0, y0);
        }
        ctx.stroke();
      }
    } else if (te === 'goucao') {
      // 木卫三：古老的暗区里切出一片片亮的沟槽地形
      for (n = 0; n < 26; n++) {
        cx = rand2(n, 41, seed) * w;
        cy = (0.12 + rand2(n, 42, seed) * 0.76) * h;
        rr = 20 + rand2(n, 43, seed) * 60;
        g = ctx.createRadialGradient(cx, cy, rr * 0.2, cx, cy, rr);
        g.addColorStop(0, 'rgba(46,42,38,0.34)');
        g.addColorStop(1, 'rgba(46,42,38,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(238,236,228,0.13)';
      for (n = 0; n < 120; n++) {
        cx = rand2(n, 45, seed) * w;
        cy = rand2(n, 46, seed) * h;
        ctx.lineWidth = 0.6 + rand2(n, 47, seed) * 1.2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 40 + rand2(n, 48, seed) * 90, cy + (rand2(n, 49, seed) - 0.5) * 18);
        ctx.stroke();
      }
    } else if (te === 'wuyi') {
      // 土卫六：整颗星是个橙色的雾球，看不见地面，只有一条条很淡的明暗
      for (n = 0; n < 9; n++) {
        yy = (0.1 + n * 0.1) * h;
        g = ctx.createLinearGradient(0, yy - h * 0.06, 0, yy + h * 0.06);
        g.addColorStop(0, 'rgba(255,214,150,0)');
        g.addColorStop(0.5, 'rgba(255,206,140,0.16)');
        g.addColorStop(1, 'rgba(255,214,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, yy - h * 0.06, w, h * 0.12);
      }
      // 北极那顶偏暗的雾罩，有它整颗球才不是一个纯色气球
      g = ctx.createLinearGradient(0, 0, 0, h * 0.34);
      g.addColorStop(0, 'rgba(120,74,30,0.34)');
      g.addColorStop(1, 'rgba(120,74,30,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h * 0.34);
      g = ctx.createLinearGradient(0, h, 0, h * 0.72);
      g.addColorStop(0, 'rgba(255,232,186,0.2)');
      g.addColorStop(1, 'rgba(255,232,186,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
    } else if (te === 'liangkeng') {
      // 木卫四 / 海卫一：暗面上撒一把亮色的小撞击坑和溅射斑
      for (n = 0; n < 220; n++) {
        cx = rand2(n, 51, seed) * w;
        cy = (0.08 + rand2(n, 52, seed) * 0.84) * h;
        rr = 1.2 + Math.pow(rand2(n, 53, seed), 2) * 9;
        ctx.fillStyle = 'rgba(244,240,232,' + (0.2 + rand2(n, 54, seed) * 0.4).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (te === 'dagou') {
      // 火卫一：斯蒂克尼坑，几乎占了它体宽的三分之一，边上还有一道道长沟
      cx = w * 0.36;
      cy = h * 0.42;
      rr = 26;
      g = ctx.createRadialGradient(cx, cy, rr * 0.1, cx, cy, rr);
      g.addColorStop(0, 'rgba(0,0,0,0.45)');
      g.addColorStop(0.8, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.92, 'rgba(255,255,255,0.1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.14)';
      for (n = 0; n < 13; n++) {
        cy = (0.25 + rand2(n, 61, seed) * 0.5) * h;
        var cx0 = rand2(n, 64, seed) * w * 0.5;
        var cx1 = cx0 + w * (0.3 + rand2(n, 65, seed) * 0.5);
        ctx.lineWidth = 0.8 + rand2(n, 62, seed) * 2.0;
        ctx.beginPath();
        ctx.moveTo(cx0, cy);
        ctx.lineTo(cx1, cy + (rand2(n, 63, seed) - 0.5) * 16);
        ctx.stroke();
      }
    }

    t.needsUpdate = true;
    return t;
  }

  // 冰巨星：柔和的渐变 + 很淡的条纹
  function zaoBing(seed, cA, cB, cC, w, h) {
    var c = cvs(w, h), ctx = c.getContext('2d');
    var img = ctx.createImageData(w, h), d = img.data;
    var a = hc(cA), b = hc(cB), e = hc(cC);
    for (var y = 0; y < h; y++) {
      var v = y / h;
      for (var x = 0; x < w; x++) {
        var u = x / w;
        var n = fbm(u * 5, v * 3, seed, 4, 5);
        var tiao = 0.5 + 0.5 * Math.sin(v * Math.PI * 9 + n * 2.2);
        var t = tiao * 0.22 + n * 0.78;
        var col = t < 0.5 ? mix(a, b, t * 2) : mix(b, e, (t - 0.5) * 2);
        var i = (y * w + x) * 4;
        d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return tex(c);
  }

  // 地球那套程序化贴图（海洋/大陆/高度/云）已经删了：现在地球用内嵌的实拍影像，
  // 见 textures-earth.js 与 world.js 里的 zaoDiqiuQiu / zaoYunqiao。

  // 土星环：横向是半径方向，纵向随便画，靠 uv 重映射拉到环上
  function zaoXinghuan() {
    var w = 512, h = 8;
    var c = cvs(w, h), ctx = c.getContext('2d');
    var img = ctx.createImageData(w, h), d = img.data;
    for (var x = 0; x < w; x++) {
      var u = x / w;
      var n1 = noise(u * 24, 0.5, 5, 24);
      var n2 = noise(u * 92, 0.5, 9, 92);
      var n3 = noise(u * 230, 0.5, 13, 230);
      // 三层粗细不同的环带叠在一起，才不会是一条平滑的渐变
      var ban = 0.45 + 0.24 * Math.sin(u * 22 + n1 * 6) + 0.19 * n2 + 0.12 * n3;
      var a = 0.42 + 0.44 * ban;
      // 几条缝：卡西尼缝最明显，另外两条窄一些
      a *= 1 - 0.78 * Math.exp(-Math.pow((u - 0.63) / 0.03, 2));
      a *= 1 - 0.34 * Math.exp(-Math.pow((u - 0.3) / 0.014, 2));
      a *= 1 - 0.28 * Math.exp(-Math.pow((u - 0.86) / 0.012, 2));
      // 内外边缘柔和收掉
      a *= Math.min(1, u * 9) * Math.min(1, (1 - u) * 14) * 0.88;
      a = Math.max(0, Math.min(1, a));
      for (var y = 0; y < h; y++) {
        var i = (y * w + x) * 4;
        d[i] = 232; d[i + 1] = 221; d[i + 2] = 198; d[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return tex(c);
  }

  // 圆形光晕（太阳辉光、引擎尾焰、星空光点都用它）
  function zaoGuang(ruan) {
    var s = 256;
    var c = cvs(s, s), ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,' + (ruan ? 0.55 : 0.85) + ')');
    g.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return tex(c);
  }

  // 日晕：中间挖空，只在星球边缘一圈发亮，贴上去才像有大气在发光
  function zaoRiyu() {
    var s = 256;
    var c = cvs(s, s), ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.4)');
    g.addColorStop(0.78, 'rgba(255,255,255,0.1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return tex(c);
  }

  // 星点：极小的圆点
  function zaoDian() {
    var s = 32;
    var c = cvs(s, s), ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return tex(c);
  }

  /* ---------------- 对外接口 ---------------- */

  // 一次性把所有纹理生成好（加载页会调用它）
  // 八大行星、月球、太阳、土星环都换成实拍贴图了（textures-planets.js），这里只画剩下的：
  // 卫星（月球除外）、矮行星、以及光晕这类小元素。
  // mercury / mars / uranus 留着，是因为几颗卫星借用了它们的表面。
  function prepare() {
    huanCun.mercury = zaoYanshi(17, 0xa39a90, 0x665e56, 0xc6beb2, 110, 448, 224);
    huanCun.mars = zaoYanshi(37, 0x9c4a2c, 0x5f2a19, 0xc07a52, 26, 448, 224, 11, true);
    huanCun.uranus = zaoBing(61, 0x77c6d4, 0xa6e2ea, 0x8fd6e0, 448, 224);

    // 八颗卫星：每颗按自己的样子画（月球用实拍图，见 world.js）
    huanCun.muwei1 = zaoWeiXing(101, 0xd9c04a, 0x7d4c1c, 0xf7e8a6, 26, 'huoshan');
    huanCun.muwei2 = zaoWeiXing(103, 0xd9cfc0, 0xa79a88, 0xf5eee2, 8, 'liewen');
    huanCun.muwei3 = zaoWeiXing(107, 0x8b8279, 0x4a433d, 0xcbc5bb, 70, 'goucao');
    huanCun.muwei4 = zaoWeiXing(109, 0x5c544c, 0x2f2a25, 0x968c82, 110, 'liangkeng');
    huanCun.tuwei6 = zaoWeiXing(113, 0xc08a3e, 0x9a6a26, 0xdcaa62, 0, 'wuyi');
    huanCun.huowei1 = zaoWeiXing(127, 0x6f6459, 0x3a332c, 0x9a8e80, 90, 'dagou');
    huanCun.tianwei3 = zaoWeiXing(131, 0x8e8b86, 0x4c4844, 0xc6c2bc, 80, 'liewen');
    huanCun.haiwei1 = zaoWeiXing(137, 0xc9bfb6, 0x877a72, 0xefe9e1, 30, 'liangkeng');

    // 五个矮行星（谷神星、冥王星、妊神星、鸟神星、赛德娜）第十三轮删掉了，贴图一起删

    huanCun.ring = zaoXinghuan();
    huanCun.glow = zaoGuang(false);
    huanCun.guangRuan = zaoGuang(true);
    huanCun.riyu = zaoRiyu();
    huanCun.dot = zaoDian();

    // 给岩石/冰质天体配一张法线图（卫星用得上；行星现在走实拍贴图）
    var lie = [
      ['mercury', 2.6], ['mars', 2.2], ['uranus', 0.4],
      ['muwei1', 3.2], ['muwei2', 1.4], ['muwei3', 3.0], ['muwei4', 3.4],
      ['tuwei6', 0.5], ['huowei1', 4.0], ['tianwei3', 3.0], ['haiwei1', 2.4]
    ];
    for (var i = 0; i < lie.length; i++) {
      var tu = huanCun[lie[i][0]];
      if (tu && tu.image) huanCun[lie[i][0] + 'N'] = zaoFaXian(tu.image, lie[i][1]);
    }

    return huanCun;
  }

  function get(name) {
    return huanCun[name];
  }

  return {
    prepare: prepare,
    get: get,
    fbm: fbm
  };
})();



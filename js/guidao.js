/* 轨道总览（2D 俯视示意）
   一张会动的太阳系轨道图：八大行星按真实周期比跑，外加哈雷彗星的扁椭圆。
   它不是 3D 场景的替代品，是「整体看一遍」的视角——3D 里你贴着一颗星球，
   看不出谁快谁慢；这一层专门用来看节奏和规律。 */
var Guidao = (function () {

  // id 用来和 Shijie.list 对上，点了能跃迁过去
  var XING = [
    { id: 'shuixing',    name: '水星',  au: 0.39,  T: 0.241,  e: 0.206, tai: 'lei',  color: '#b6ada2', r: 3.2, qi: 0.4 },
    { id: 'jinxing',     name: '金星',  au: 0.72,  T: 0.615,  e: 0.007, tai: 'lei',  color: '#e8cf9a', r: 4.6, qi: 2.1 },
    { id: 'diqiu',       name: '地球',  au: 1.00,  T: 1.000,  e: 0.017, tai: 'lei',  color: '#4f9de8', r: 4.8, qi: 4.2 },
    { id: 'huoxing',     name: '火星',  au: 1.52,  T: 1.881,  e: 0.093, tai: 'lei',  color: '#d1733d', r: 3.8, qi: 5.4 },
    { id: 'muxing',      name: '木星',  au: 5.20,  T: 11.86,  e: 0.048, tai: 'ju',   color: '#d9b489', r: 8.4, qi: 1.2 },
    { id: 'tuxing',      name: '土星',  au: 9.58,  T: 29.46,  e: 0.054, tai: 'ju',   color: '#e4d5a6', r: 7.2, qi: 3.3 },
    { id: 'tianwangxing',name: '天王星', au: 19.20, T: 84.01, e: 0.047, tai: 'yuan', color: '#9fe4e8', r: 5.6, qi: 5.0 },
    { id: 'haiwangxing', name: '海王星', au: 30.05, T: 164.8, e: 0.009, tai: 'yuan', color: '#5b7fe0', r: 5.4, qi: 0.9 }
  ];

  // 哈雷彗星：a=17.8 AU，e=0.967，周期 76 年，逆行
  var HUI = { a: 17.8, e: 0.967, T: 76, qing: 62 * Math.PI / 180, M0: 2.5 };

  var hua, bi, kaiZhe = false, pai = null, tui = null;
  var shi = 0;          // 仿真时间（地球日）
  var su = 0.3;         // 时间流速
  var ting = false;     // 暂停
  var leixing = 'quan';
  var texing = { xiang: false, mian: false, yuan: false };
  var jiao = null;      // 焦点天体名字
  var dian = [];        // 这一帧天体的屏幕坐标，用来点选
  var cun = 0;          // 演示累计秒数
  var shang = 0;
  var bili = 1;

  function $(id) { return document.getElementById(id); }

  /* 距离映射：AU 压成屏幕半径。
     真实比例下海王星会是水星的 77 倍远，画出来内圈四个挤成一点；
     用 log 压缩，既保住「越外越远」的顺序，又能一眼看全。 */
  function ban(au, R) {
    return 26 + (R - 26) * Math.log10(1 + au) / Math.log10(31);
  }

  function chi() {
    var w = hua.clientWidth, h = hua.clientHeight;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    hua.width = Math.round(w * dpr);
    hua.height = Math.round(h * dpr);
    bi.setTransform(dpr, 0, 0, dpr, 0, 0);
    bili = Math.max(0.7, Math.min(1.45, Math.min(w, h) / 640));
    return { w: w, h: h };
  }

  /* 椭圆轨道上的点：由平近点角解偏近点角（牛顿迭代三步就够） */
  function huiWei(M, aPx, bPx, e) {
    var E = M;
    for (var i = 0; i < 4; i++) {
      E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
    }
    return { x: aPx * (Math.cos(E) - e), y: bPx * Math.sin(E) };
  }

  function miao() {
    var g = chi();
    var w = g.w, h = g.h;
    var cx = w / 2, cy = h / 2;
    var R = Math.min(w, h) * 0.44;

    bi.clearRect(0, 0, w, h);

    // 背景：一点暗角，别让画布是一块死黑板
    var bg = bi.createRadialGradient(cx, cy, 10, cx, cy, R * 1.25);
    bg.addColorStop(0, 'rgba(22, 34, 54, 0.95)');
    bg.addColorStop(1, 'rgba(6, 9, 16, 0.98)');
    bi.fillStyle = bg;
    bi.fillRect(0, 0, w, h);

    // 共面性：拉一条「黄道面」参考线
    if (texing.mian) {
      bi.save();
      bi.strokeStyle = 'rgba(110, 231, 255, 0.35)';
      bi.setLineDash([6, 8]);
      bi.beginPath();
      bi.moveTo(8, cy);
      bi.lineTo(w - 8, cy);
      bi.stroke();
      bi.setLineDash([]);
      bi.fillStyle = 'rgba(110, 231, 255, 0.75)';
      bi.font = '12px system-ui, sans-serif';
      bi.fillText('所有行星轨道几乎落在同一平面（倾角 < 7°）', 18, cy - 10);
      bi.restore();
    }

    // 太阳先画：光晕铺在最底下，行星才能压在上面，不然内圈行星被光吃掉了
    var rg = bi.createRadialGradient(cx, cy, 0, cx, cy, 46 * bili);
    rg.addColorStop(0, 'rgba(255, 246, 214, 1)');
    rg.addColorStop(0.18, 'rgba(255, 206, 110, 0.96)');
    rg.addColorStop(0.45, 'rgba(255, 158, 52, 0.35)');
    rg.addColorStop(1, 'rgba(255, 140, 40, 0)');
    bi.fillStyle = rg;
    bi.beginPath();
    bi.arc(cx, cy, 46 * bili, 0, Math.PI * 2);
    bi.fill();
    bi.fillStyle = '#fff8e0';
    bi.beginPath();
    bi.arc(cx, cy, 9 * bili, 0, Math.PI * 2);
    bi.fill();
    bi.fillStyle = 'rgba(255, 240, 205, 0.9)';
    bi.font = (11 * bili).toFixed(1) + 'px system-ui, sans-serif';
    bi.fillText('太阳', cx + 12 * bili, cy - 12 * bili);

    // 轨道圈 + 行星
    dian = [];
    for (var i = 0; i < XING.length; i++) {
      var p = XING[i];
      var r = ban(p.au, R);
      var liang = leixing === 'quan' || leixing === p.tai;

      bi.beginPath();
      bi.arc(cx, cy, r, 0, Math.PI * 2);
      bi.strokeStyle = liang ? 'rgba(126, 168, 214, 0.30)' : 'rgba(126, 168, 214, 0.10)';
      bi.lineWidth = 1;
      bi.stroke();

      // 同向性：轨道上画三个箭头，全是逆时针
      if (texing.xiang) {
        bi.save();
        bi.fillStyle = liang ? 'rgba(110, 231, 255, 0.55)' : 'rgba(110, 231, 255, 0.16)';
        for (var k = 0; k < 3; k++) {
          var a = k * Math.PI * 2 / 3 + Math.PI * 0.15;
          var ax = cx + Math.cos(a) * r, ay = cy + Math.sin(a) * r;
          bi.save();
          bi.translate(ax, ay);
          bi.rotate(a + Math.PI / 2);
          bi.beginPath();
          bi.moveTo(0, -4);
          bi.lineTo(3.4, 3);
          bi.lineTo(-3.4, 3);
          bi.closePath();
          bi.fill();
          bi.restore();
        }
        bi.restore();
      }

      // 位置：3D 场景里怎么摆，这张图就怎么摆（方向、远近都对齐），
      // 找不到就把原来的周期仿真当兜底
      var ang = p.qi + Math.PI * 2 * (shi / 365.25) / p.T;
      var rr = r;
      if (window.Shijie) {
        for (var q = 0; q < Shijie.list.length; q++) {
          var o = Shijie.list[q];
          if (o.shuju.id !== p.id) continue;
          var sx = o.pos.x, sz = o.pos.z;
          var dan = Math.sqrt(sx * sx + sz * sz) * (p.au / o.shuju.dist);   // 场景单位换回 AU
          ang = Math.atan2(sz, sx);
          rr = ban(dan, R);
          break;
        }
      }
      var px = cx + Math.cos(ang) * rr;
      var py = cy + Math.sin(ang) * rr;
      var pr = p.r * bili;

      if (liang) {
        var gu = bi.createRadialGradient(px, py, 0, px, py, pr * 3.6);
        gu.addColorStop(0, p.color);
        gu.addColorStop(0.28, p.color);
        gu.addColorStop(1, 'rgba(0, 0, 0, 0)');
        bi.globalAlpha = 0.55;
        bi.fillStyle = gu;
        bi.beginPath();
        bi.arc(px, py, pr * 3.6, 0, Math.PI * 2);
        bi.fill();
        bi.globalAlpha = 1;
      }

      bi.globalAlpha = liang ? 1 : 0.32;
      bi.fillStyle = p.color;
      bi.beginPath();
      bi.arc(px, py, pr, 0, Math.PI * 2);
      bi.fill();

      // 近圆性：在轨道右上方标出偏心率
      if (texing.yuan) {
        bi.fillStyle = 'rgba(160, 186, 214, 0.75)';
        bi.font = '10px system-ui, sans-serif';
        bi.fillText('e=' + p.e.toFixed(3), cx + r * 0.72, cy - r * 0.72);
      }

      bi.fillStyle = liang ? 'rgba(226, 240, 255, 0.92)' : 'rgba(190, 208, 228, 0.45)';
      bi.font = (11 * bili).toFixed(1) + 'px system-ui, sans-serif';
      bi.fillText(p.name, px + pr + 4, py + 4);
      bi.globalAlpha = 1;

      dian.push({ id: p.id, name: p.name, x: px, y: py, r: Math.max(12, pr + 6) });
    }

    // 哈雷彗星：扁椭圆，太阳在一个焦点上。
    // 画的时候按「近日点 / 远日点」各自换算成屏幕半径，再倒推椭圆的长半轴，
    // 这样两头的距离和上面那把对数尺子是一致的，也不会撑出画布。
    var rJin = ban(HUI.a * (1 - HUI.e), R);
    var rYuan = ban(HUI.a * (1 + HUI.e), R);
    var aPx = (rJin + rYuan) / 2;
    var cPx = (rYuan - rJin) / 2;
    var eV = cPx / aPx;
    var bPx = Math.sqrt(aPx * aPx - cPx * cPx);
    var M = Math.PI * 2 * (shi / 365.25) / HUI.T + HUI.M0;
    var hp = huiWei(M, aPx, bPx, eV);
    var chh = Math.cos(HUI.qing), shh = Math.sin(HUI.qing);
    var hx = cx + hp.x * chh - hp.y * shh;
    var hy = cy + hp.x * shh + hp.y * chh;

    bi.save();
    bi.translate(cx, cy);
    bi.rotate(HUI.qing);
    bi.beginPath();
    bi.ellipse(-cPx, 0, aPx, bPx, 0, 0, Math.PI * 2);
    bi.strokeStyle = 'rgba(150, 200, 255, 0.22)';
    bi.setLineDash([4, 6]);
    bi.stroke();
    bi.setLineDash([]);
    bi.restore();

    bi.fillStyle = 'rgba(207, 232, 255, 0.92)';
    bi.beginPath();
    bi.arc(hx, hy, 2.6 * bili, 0, Math.PI * 2);
    bi.fill();
    bi.fillStyle = 'rgba(190, 216, 240, 0.7)';
    bi.font = (10 * bili).toFixed(1) + 'px system-ui, sans-serif';
    bi.fillText('哈雷彗星', hx + 6, hy + 13);

    // 比例说明写在左下角，省得有人拿尺子量
    bi.fillStyle = 'rgba(150, 174, 200, 0.65)';
    bi.font = '11px system-ui, sans-serif';
    bi.fillText('水星 0.39 AU → 海王星 30.05 AU（对数压缩）', 18, h - 16);
  }

  function dong(ts) {
    if (!kaiZhe) return;
    var dt = shang ? (ts - shang) / 1000 : 0;
    shang = ts;
    if (dt > 0.12) dt = 0.12;
    cun += dt;
    if (!ting) shi += dt * 78 * su;   // 1 秒 = 78 地球日（1× 时）

    // 行星类型高亮：让被选中的那类一闪一闪，好认
    miao();
    if (leixing !== 'quan') {
      var c = bi, shan = 0.5 + 0.5 * Math.sin(cun * 4);
      for (var i = 0; i < dian.length; i++) {
        var d = dian[i];
        var p = null;
        for (var j = 0; j < XING.length; j++) if (XING[j].id === d.id) p = XING[j];
        if (p && p.tai === leixing) {
          c.beginPath();
          c.arc(d.x, d.y, d.r + 6 + shan * 4, 0, Math.PI * 2);
          c.strokeStyle = 'rgba(110, 231, 255, ' + (0.12 + shan * 0.35).toFixed(3) + ')';
          c.lineWidth = 1.2;
          c.stroke();
        }
      }
    }

    shu();
    pai = requestAnimationFrame(dong);
  }

  function shu() {
    if (!$('gd-d1')) return;
    $('gd-d1').textContent = ting ? '已暂停' : '运行中';
    $('gd-d2').textContent = (shi / 365.25).toFixed(2) + ' 太阳年';
    $('gd-d3').textContent = Math.round(shi).toLocaleString('en-US') + ' 地球日';
    $('gd-d4').textContent = su.toFixed(1) + 'x';
    $('gd-d5').textContent = Math.round(cun) + ' 秒';
    $('gd-d6').textContent = jiao || '—';
  }

  function kai() {
    if (kaiZhe) return;
    kaiZhe = true;
    // 游戏里是按 G 叫出来的，鼠标还锁在画面里，先松开，不然点不到图上的星球
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    $('guidao').classList.remove('yin');
    shang = 0;
    miao();
    pai = requestAnimationFrame(dong);
  }

  function guan() {
    if (!kaiZhe) return;
    kaiZhe = false;
    if (pai) cancelAnimationFrame(pai);
    pai = null;
    $('guidao').classList.add('yin');
  }

  function huan() {
    if (kaiZhe) { miao(); shu(); }
  }

  /* ---------------- 初始化 ---------------- */
  function init(hui) {
    hua = $('gd-hua');
    bi = hua.getContext('2d');
    tui = hui || {};

    window.addEventListener('resize', huan);

    // 速度滑杆
    $('gd-su').addEventListener('input', function () {
      su = parseFloat(this.value);
      $('gd-su-zhi').textContent = su.toFixed(1) + 'x';
      shu();
    });

    // 暂停 / 继续
    $('gd-zanting').addEventListener('click', function () {
      ting = !ting;
      this.textContent = ting ? '继续' : '暂停';
      this.classList.toggle('on', ting);
      shu();
    });

    // 行星类型
    var tai = document.querySelectorAll('#guidao .gd-xuan[data-tai]');
    for (var i = 0; i < tai.length; i++) {
      (function (b) {
        b.addEventListener('click', function () {
          leixing = b.getAttribute('data-tai');
          for (var k = 0; k < tai.length; k++) tai[k].classList.toggle('on', tai[k] === b);
          miao();
        });
      })(tai[i]);
    }

    // 三大共性
    var xing = document.querySelectorAll('#guidao .gd-xuan[data-xing]');
    var huaWen = {
      xiang: '同向性：八颗行星都朝同一个方向（自北极看是逆时针）绕太阳转，图上箭头就是这个方向。',
      mian: '共面性：轨道几乎都在同一个平面上，倾角最大的是水星 7°，所以太阳系看起来像一张薄盘。',
      yuan: '近圆性：轨道都是接近圆的椭圆，偏心率 e 大多小于 0.05（地球 0.017）；火星 0.093 已经算明显了。'
    };
    for (var j = 0; j < xing.length; j++) {
      (function (b) {
        b.addEventListener('click', function () {
          var k = b.getAttribute('data-xing');
          texing[k] = !texing[k];
          b.classList.toggle('on', texing[k]);
          var you = false;
          for (var q in texing) if (texing[q]) you = true;
          $('gd-zhushi').textContent = you ? huaWen[k] : '点一下上面的词，图里会把对应的特征标出来。';
          miao();
        });
      })(xing[j]);
    }

    // 点天体：直接跃迁
    hua.addEventListener('click', function (e) {
      var kuang = hua.getBoundingClientRect();
      var mx = e.clientX - kuang.left, my = e.clientY - kuang.top;
      var zui = null, zuiJu = 1e9;
      for (var i = 0; i < dian.length; i++) {
        var dian0 = dian[i];
        var ju = Math.sqrt((dian0.x - mx) * (dian0.x - mx) + (dian0.y - my) * (dian0.y - my));
        if (ju < dian0.r + 8 && ju < zuiJu) { zuiJu = ju; zui = dian0; }
      }
      if (!zui) return;
      jiao = zui.name;
      shu();
      if (!tui.yueqian) return;
      if (tui.kaiShi) tui.kaiShi();
      guan();
      // 找它在 Shijie.list 里的位置
      for (var k = 0; k < Shijie.list.length; k++) {
        if (Shijie.list[k].shuju.id === zui.id) { tui.yueqian(k); break; }
      }
    });

    hua.addEventListener('mousemove', function (e) {
      var kuang = hua.getBoundingClientRect();
      var mx = e.clientX - kuang.left, my = e.clientY - kuang.top;
      var ming = false;
      for (var i = 0; i < dian.length; i++) {
        var dian0 = dian[i];
        if (Math.sqrt((dian0.x - mx) * (dian0.x - mx) + (dian0.y - my) * (dian0.y - my)) < dian0.r + 8) ming = true;
      }
      hua.style.cursor = ming ? 'pointer' : 'default';
    });
  }

  return {
    init: init,
    kai: kai,
    guan: guan,
    huan: huan,
    kaiZhe: function () { return kaiZhe; },
    dian: function () { return dian; }
  };
})();

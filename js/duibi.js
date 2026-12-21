/* ===========================================================
   duibi.js —— 天体对比
   两个球按真实半径比摆在一起，一个大一个小，比例尺直接算出来。
   贴图按需加载（复用 js/tu/tu-*.js），没加载到就用颜色兜底。
   =========================================================== */
var Duibi = (function () {

  var hua = null, r = null, changjing = null, xiangji = null;
  var zu = [], qiu = [], ke = [];          // 两组：容器 / 球 / 材质
  var jiA = null, jiB = null;
  var zhuan = 0, tuo = false, shangX = 0;

  function $(id) { return document.getElementById(id); }

  /* 能对比的天体：行星、矮行星、卫星，凡是有真实半径的都算 */
  function mingDan() {
    var lie = [];
    function jia(arr) {
      for (var i = 0; i < arr.length; i++) {
        var d = arr[i];
        if (!d || !d.rKm) continue;
        lie.push({ id: d.id, name: d.name, rKm: d.rKm, tex: d.tex, lei: d.lei || '',
          shu: d.shuju || d.sj || [] });
      }
    }
    if (window.XINGQIU) jia(XINGQIU);
    if (window.AIXINGXING) jia(AIXINGXING);
    if (window.WEIXING) jia(WEIXING);
    return lie;
  }

  function zhao(id) {
    for (var i = 0; i < ren.length; i++) if (ren[i].id === id) return ren[i];
    return ren[0];
  }

  var ren = [];

  /* ---------- 建场景 ---------- */
  function jian() {
    hua = $('db-hua');
    if (!hua || !window.THREE) return false;
    r = new THREE.WebGLRenderer({ canvas: hua, antialias: true, alpha: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;

    changjing = new THREE.Scene();
    xiangji = new THREE.PerspectiveCamera(30, 2, 0.1, 200);
    xiangji.position.set(0, 0.1, 6.4);

    // 主光从左上打，副光补个冷色轮廓，球才有立体感
    var zhu = new THREE.DirectionalLight(0xffffff, 1.15);
    zhu.position.set(-2.4, 1.1, 1.6);
    changjing.add(zhu);
    var bu = new THREE.DirectionalLight(0x6f88a8, 0.32);
    bu.position.set(2.2, -0.9, -2.0);
    changjing.add(bu);
    changjing.add(new THREE.AmbientLight(0x1f2c3f, 0.4));

    for (var i = 0; i < 2; i++) {
      var g = new THREE.Group();
      var m = new THREE.MeshStandardMaterial({ color: 0x9aa6b6, roughness: 0.92, metalness: 0 });
      var q = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), m);
      g.add(q);
      changjing.add(g);
      zu.push(g); qiu.push(q); ke.push(m);
    }

    chiHua();
    window.addEventListener('resize', chiHua);
    bangZhu();
    xun();
    return true;
  }

  function chiHua() {
    var w = hua.clientWidth || 900, h = hua.clientHeight || 420;
    r.setSize(w, h, false);
    xiangji.aspect = w / h;
    xiangji.updateProjectionMatrix();
    bai();
  }

  /* ---------- 按选中的两个天体重摆 ---------- */
  function bai() {
    if (!r || !zu.length || !jiA || !jiB) return;
    var a = jiA, b = jiB;
    var da = Math.max(a.rKm, b.rKm);
    // 大的半径固定成 1，小的按真实比例缩，位置按两者半径让开
    var ra = a.rKm / da, rb = b.rKm / da;
    qiu[0].scale.setScalar(ra);
    qiu[1].scale.setScalar(rb);
    // 两个球各靠一侧，中间留一条缝，谁也不挡谁
    var ge = ra + rb + 0.18;
    zu[0].position.set(-ge, 0, 0);
    zu[1].position.set(ge, 0, 0);
    tuZhi(0, a.tex, a.name);
    tuZhi(1, b.tex, b.name);
    xie(a, b, ra, rb);
  }

  function tuZhi(i, tex, ming) {
    ke[i].color.set(0x8fa0b4);
    // 地球的贴图不在 tu-*.js 里，是单独一份 1.3MB 的 textures-earth.js，用到才去拿
    if (tex === 'earth') {
      if (window.DIQIU_TU && DIQIU_TU.day) { zhi(i, DIQIU_TU.day); return; }
      var sc = document.createElement('script');
      sc.src = 'js/textures-earth.js';
      sc.onload = function () { if (window.DIQIU_TU && DIQIU_TU.day) zhi(i, DIQIU_TU.day); };
      document.head.appendChild(sc);
      return;
    }
    if (!tex || !window.Qiu3D) return;
    Qiu3D.tu(tex, function (url) {
      if (url) zhi(i, url);
    });
  }

  function zhi(i, url) {
    var im = new Image();
    im.onload = function () {
      var t = new THREE.Texture(im);
      t.needsUpdate = true;
      t.encoding = THREE.sRGBEncoding;
      t.anisotropy = 4;
      ke[i].map = t;
      ke[i].color.set(0xffffff);
      ke[i].needsUpdate = true;
    };
    im.src = url;
  }

  /* ---------- 文字：倍数、比例尺 ---------- */
  function xie(a, b, ra, rb) {
    var da = Math.max(ra, rb), xiao = Math.min(ra, rb);
    var ti = da / xiao;                              // 半径比
    var tiWen = ti >= 100 ? ti.toFixed(0) : ti.toFixed(2);
    var tiJuan = (ti * ti * ti);
    var juanWen = tiJuan >= 1000 ? Math.round(tiJuan).toLocaleString('zh-CN') : tiJuan.toFixed(1);
    var daMing = ra >= rb ? a.name : b.name;
    var xiaoMing = ra >= rb ? b.name : a.name;

    $('db-zhu').textContent = '两个球按真实半径画：' + daMing + ' 的半径是 ' + xiaoMing + ' 的 ' +
      tiWen + ' 倍，体积差 ' + juanWen + ' 倍。拖动画面可以转着看。';

    // 比例尺：画布高度里能装下约 3.43 个单位（fov 30、相机在 6.4 处），据此换成公里
    var h = hua.clientHeight || 420;
    var pi = h / 3.43;                                // 1 个场景单位 ≈ 多少像素
    var meiXiang = Math.round(daMing === a.name ? a.rKm : b.rKm) / Math.max(1, pi);

    var biao = '';
    biao += '<div class="db-ka"><b>' + a.name + '</b><span>' + (a.rKm * 2).toLocaleString('zh-CN') + ' 公里（直径）</span><em>' + a.lei + '</em></div>';
    biao += '<div class="db-ka"><b>' + b.name + '</b><span>' + (b.rKm * 2).toLocaleString('zh-CN') + ' 公里（直径）</span><em>' + b.lei + '</em></div>';
    biao += '<p class="db-chi">这张图里 1 个像素约 ' + Math.round(meiXiang).toLocaleString('zh-CN') +
      ' 公里（按 ' + h + ' 像素高的画布估算，窗口一变就跟着变）。</p>';
    document.querySelector('#db-jie').innerHTML = biao;

    // 并排数字：按标签对齐，缺的补「—」
    var la = a.shu, lb = b.shu, jian2 = {}, shun = [];
    function shou(l) {
      for (var i = 0; i < l.length; i++) {
        if (!jian2[l[i][0]]) { jian2[l[i][0]] = { a: '—', b: '—' }; shun.push(l[i][0]); }
      }
    }
    function tian(l, ce) {
      for (var i = 0; i < l.length; i++) {
        if (!jian2[l[i][0]]) { jian2[l[i][0]] = { a: '—', b: '—' }; shun.push(l[i][0]); }
        jian2[l[i][0]][ce] = l[i][1];
      }
    }
    shou(la); tian(la, 'a'); tian(lb, 'b');

    var hang = '<div class="db-hang db-tou-hang"><span></span><b>' + a.name + '</b><b>' + b.name + '</b></div>';
    for (var k = 0; k < shun.length; k++) {
      var t2 = shun[k];
      hang += '<div class="db-hang"><span>' + t2 + '</span><b>' + jian2[t2].a + '</b><b>' + jian2[t2].b + '</b></div>';
    }
    hang += '<div class="db-hang"><span>半径比</span><b>1</b><b>' + (b.rKm / a.rKm).toFixed(3) + '</b></div>';
    hang += '<div class="db-hang"><span>体积比</span><b>1</b><b>' + Math.pow(b.rKm / a.rKm, 3).toFixed(3) + '</b></div>';
    $('db-biao').innerHTML = hang;
  }

  /* ---------- 交互：拖动转球 ---------- */
  function bangZhu() {
    hua.addEventListener('pointerdown', function (e) { tuo = true; shangX = e.clientX; hua.setPointerCapture(e.pointerId); });
    hua.addEventListener('pointermove', function (e) {
      if (!tuo) return;
      var dx = e.clientX - shangX;
      shangX = e.clientX;
      for (var i = 0; i < zu.length; i++) zu[i].rotation.y += dx * 0.006;
    });
    hua.addEventListener('pointerup', function () { tuo = false; });

    $('db-a').addEventListener('change', function () { jiA = zhao(this.value); bai(); });
    $('db-b').addEventListener('change', function () { jiB = zhao(this.value); bai(); });
  }

  /* ---------- 每帧 ---------- */
  function xun() {
    requestAnimationFrame(xun);
    if (!tuo) zhuan += 0.0016;
    for (var i = 0; i < zu.length; i++) {
      if (!tuo) zu[i].rotation.y = zhuan * (i ? 1 : 1.1);
    }
    r.render(changjing, xiangji);
  }

  /* ---------- 起 ---------- */
  function kai() {
    ren = mingDan();
    if (!ren.length) return;
    if (!jian()) return;

    var xuan = '<option value="">请选择</option>';
    for (var i = 0; i < ren.length; i++) {
      xuan += '<option value="' + ren[i].id + '">' + ren[i].name + '（' +
        (ren[i].rKm * 2).toLocaleString('zh-CN') + ' km）</option>';
    }
    $('db-a').innerHTML = xuan;
    $('db-b').innerHTML = xuan;

    // 默认给一对最有反差、最有话说的：地球 / 木星
    jiA = zhao('diqiu');
    jiB = zhao('muxing');
    $('db-a').value = jiA.id;
    $('db-b').value = jiB.id;
    bai();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', kai);
  else kai();

  return { kai: kai, bai: bai };
})();

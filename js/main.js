/* ===========================================================
   main.js —— 总装
   负责：渲染器与相机、分步加载、主循环、键盘事件、跃迁调度。
   =========================================================== */

var Youxi = (function () {

  var scene, camera, renderer, clock;
  var nearbody = null;        // 离飞船最近的天体
  var neardist = Infinity;    // 到该天体中心的距离
  var sudu = 0;               // 当前航速
  var zhen = 0;               // 帧计数（用来算帧率）
  var zhenShi = 0;            // 帧率计时
  var zhenLv = 60;
  var huiZhi = 0;        // 场景这一遍的 draw call 数（泛光开着时 info 会被后面的 pass 重置）
  var dir = new THREE.Vector3();
  var vZan = new THREE.Vector3();
  var started = false;
  var kaishi = false;         // 有没有点过「开始星际航行」（标题屏上不接管操作）
  var dongGuo = false;        // 有没有真正开过船（没开过就不弹卡片）

  /* ---------------- 启动 ---------------- */
  function init() {
    var cv = document.getElementById('changjing');

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: cv, antialias: true, powerPreference: 'high-performance'
      });
    } catch (err) {
      document.getElementById('jindu-wen').textContent = '当前浏览器不支持 WebGL，请换用 Chrome / Edge 打开';
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, biZhi()));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 26000);
    clock = new THREE.Clock();

    window.addEventListener('resize', tiaozheng);
    jianpan();

    // 纹理生成是同步计算，拆成几步并更新进度条，避免白屏
    var tiao = document.getElementById('jindu-tiao');
    var wen = document.getElementById('jindu-wen');
    var steps = [
      ['正在生成恒星与行星纹理…', 12, function () { Wenli.prepare(); }],
      ['正在搭建太阳系…', 62, function () { Shijie.init(scene, renderer); }],
      ['正在组装飞船…', 86, function () {
        Feichuan.init(scene, camera, cv);
        Jiemian.init(Shijie.list, { yueqian: yueqian });
        var diqiu = null;
        for (var i = 0; i < Shijie.list.length; i++) {
          if (Shijie.list[i].shuju.id === 'diqiu') diqiu = Shijie.list[i];
        }
        if (diqiu) {
          // 把出生点放在地球的向阳面，一睁眼就能看清地球
          var chaoRi = diqiu.pos.clone().negate().normalize();
          var qi = diqiu.pos.clone().addScaledVector(chaoRi, 2.4).add(new THREE.Vector3(0, 0.36, 0));
          Feichuan.fangzhi(qi, diqiu.pos);
          Feichuan.gensuiZhi(diqiu);
          Jiemian.setActive('diqiu');
        }
        zaoTujian();
        zaoShouye();
        Guidao.init({ yueqian: yueqian, kaiShi: kaiShi });
      }],
      ['准备就绪', 100, function () {
        if (renderer.capabilities.isWebGL2) jianBloom();
      }]
    ];

    var i = 0;
    function next() {
      if (i >= steps.length) { qidong(); return; }
      var s = steps[i++];
      wen.textContent = s[0];
      tiao.style.width = s[1] + '%';
      setTimeout(function () { s[2](); next(); }, 60);
    }
    next();
  }

  /* ---------------- 首页：导航 + 天体图鉴 ---------------- */
  // 图鉴里一格一个天体，点一下就直接跃迁过去（顺便把首页收起来）
  function zaoTujian() {
    var lie = document.getElementById('tujian-lie');
    if (!lie || lie.children.length) return;
    for (var i = 0; i < Shijie.list.length; i++) {
      (function (i) {
        var o = Shijie.list[i];
        var b = document.createElement('button');
        b.className = 'tj-xiang';
        b.innerHTML = '<i>' + (i + 1 > 9 ? i + 1 : '0' + (i + 1)) + '</i>' +
          '<b>' + o.shuju.name + '</b>' +
          '<em>' + (o.shuju.en || '') + '</em>' +
          '<span>' + (o.shuju.lei || '') + '</span>';
        b.addEventListener('click', function () {
          kaiShi();
          yueqian(i);
        });
        lie.appendChild(b);
      })(i);
    }
  }

  /* ---------------- 首页后半段：大图标题板 / 九张卡 / 分类清单 ---------------- */
  // 卡片上的星球用的是场景里那几张实拍贴图，不额外下一张文件
  function tianTu(name) {
    if (name === 'earth') return (typeof DIQIU_TU !== 'undefined' && DIQIU_TU.day) || '';
    return (typeof XINGQIU_TU !== 'undefined' && XINGQIU_TU[name]) || '';
  }

  function zaoShouye() {
    var lie = document.getElementById('jie-ka');
    if (lie && !lie.children.length) {
      for (var i = 0; i < 9 && i < Shijie.list.length; i++) {
        (function (i) {
          var d = Shijie.list[i].shuju;
          var b = document.createElement('button');
          b.className = 'ka-xiang';
          b.innerHTML = '<i style="background-image:url(' + tianTu(d.tex) + ')"></i>' +
            '<span class="ka-ming"><b>' + d.name + '</b><em>' + (d.en || '') + '</em></span>' +
            '<span class="ka-ju">' + (d.au ? d.au.toFixed(2) + ' AU' : '中心') + '</span>';
          b.addEventListener('click', function () {
            kaiShi();
            yueqian(i);
          });
          lie.appendChild(b);
        })(i);
      }
    }

    zaoChi();
  }

  // 第四屏：按真实直径画横条，太阳铺满一行，地球只剩几个像素。
  // 卫星缩进挂在它母行星下面，这样 18 个目标一个不少，又不再是「把名字再列一遍」。
  function zaoChi() {
    var chi = document.getElementById('jie-chi');
    if (!chi || chi.children.length) return;

    var zhu = [0, 5, 6, 7, 8, 3, 2, 4, 1];       // 按大小排：太阳、四巨行星、地球、金星、火星、水星
    var wei = { 3: [9], 4: [10], 5: [11, 12, 13, 14], 6: [15], 7: [16], 8: [17] };
    var tai = 696000;                             // 太阳半径，横条 100% 的基准

    function tiao(n, shiWei) {
      var s = Shijie.list[n].shuju;
      var bei = s.rKm / 6371;                     // 相对地球半径
      var zhi = s.rKm * 2;                        // 直径（公里）
      var b = document.createElement('button');
      b.className = 'chi-tiao' + (shiWei ? ' chi-wei' : '');
      b.setAttribute('data-tian', n);
      b.innerHTML =
        '<span class="chi-ming">' + (shiWei ? '└ ' : '') + s.name +
          '<em>' + (s.en || '') + '</em></span>' +
        '<span class="chi-tu"><i style="width:' + (s.rKm / tai * 100).toFixed(3) + '%"></i></span>' +
        '<span class="chi-ju">' + (zhi >= 10000 ? (zhi / 10000).toFixed(2) + ' 万公里' : zhi + ' 公里') +
          '<i>×' + (bei >= 10 ? bei.toFixed(0) : bei.toFixed(2)) + '</i></span>';
      return b;
    }

    for (var i = 0; i < zhu.length; i++) {
      chi.appendChild(tiao(zhu[i], false));
      var zi = wei[zhu[i]] || [];
      for (var j = 0; j < zi.length; j++) chi.appendChild(tiao(zi[j], true));
    }

    chi.addEventListener('click', function (e) {
      var b = e.target.closest('.chi-tiao');
      if (!b) return;
      kaiShi();
      yueqian(parseInt(b.getAttribute('data-tian'), 10));
    });
  }

  /* ---------------- 顶栏搜索：中文 / 英文 / 拼音都能搜，点结果直奔那颗星 ---------------- */
  // 顺序跟 Shijie.list 一致，索引就是天体编号
  var SOU_PIN = ['taiyang', 'shuixing', 'jinxing', 'diqiu', 'huoxing', 'muxing', 'tuxing',
    'tianwangxing', 'haiwangxing', 'yue', 'huoweiyi', 'muweiyi', 'muweier', 'muweisan',
    'muweisi', 'tuweiliu', 'tianweisan', 'haiweiyi'];

  function zaoSou() {
    var kuang = document.getElementById('sou-kuang');
    var lie = document.getElementById('sou-lie');
    if (!kuang || !lie) return;

    function hua(kw) {
      kw = (kw || '').trim().toLowerCase();
      var html = '';
      for (var i = 0; i < Shijie.list.length && i < SOU_PIN.length; i++) {
        var d = Shijie.list[i].shuju;
        if (kw && d.name.indexOf(kw) < 0 &&
            (d.en || '').toLowerCase().indexOf(kw) < 0 &&
            SOU_PIN[i].indexOf(kw) < 0) continue;
        html += '<a class="sou-xiang" href="xingqiu.html?id=' + d.id + '">' +
          '<i class="sou-qiu" style="background-image:url(' + tianTu(d.tex) + ')"></i>' +
          '<span class="sou-ming">' + d.name + '<em>' + (d.en || '') + '</em></span>' +
          '<span class="sou-lei">' + (d.lei || '') +
            (d.au ? ' · ' + d.au.toFixed(2) + ' AU' : ' · 中心') + '</span>' +
          '</a>';
      }
      lie.innerHTML = html || '<p class="sou-kong">没找到。试试「火星」，或者打 huoxing。</p>';
      lie.classList.add('kai');
    }

    kuang.addEventListener('focus', function () { hua(kuang.value); });
    kuang.addEventListener('input', function () { hua(kuang.value); });
    kuang.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { lie.classList.remove('kai'); kuang.blur(); }
      if (e.key === 'Enter') {
        var b = lie.querySelector('.sou-xiang');
        if (b) b.click();
      }
    });
    // 结果本身就是链接，点一下直接开详情页，不用再挂点击
    lie.addEventListener('click', function () {
      lie.classList.remove('kai');
      kuang.value = '';
    });
    // 点别处就收起来
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.jie-sou')) lie.classList.remove('kai');
    });
  }

  // 首页那几个导航项：首页 / 天体图鉴 / 操作说明 / 关于
  function guanLianJiemian() {
    var dao = document.querySelectorAll('.jie-caidan button, .jiao-lian button, .fen-kai');

    function guanTan() {
      var a = document.getElementById('tujian');
      var b = document.getElementById('guanyu');
      if (a) a.classList.add('yin');
      if (b) b.classList.add('yin');
      var h = document.getElementById('bangzhu');
      if (h) h.classList.add('yin');
      document.getElementById('zhujie').classList.remove('meng');
    }

    function kaiTan(id) {
      guanTan();
      var t = document.getElementById(id);
      if (t) t.classList.remove('yin');
      document.getElementById('zhujie').classList.add('meng');
    }

    function dianLiang(na) {
      for (var i = 0; i < dao.length; i++) {
        dao[i].classList.toggle('on', dao[i].getAttribute('data-kai') === na);
      }
    }

    for (var i = 0; i < dao.length; i++) {
      (function (b) {
        b.addEventListener('click', function () {
          var na = b.getAttribute('data-kai');
          if (na === 'shouye') { dianLiang('shouye'); guanTan(); return; }
          if (na === 'bangzhu') {
            // 说明面板是在游戏里也能叫出来的那块，这里只管开
            dianLiang('shouye');
            var h = document.getElementById('bangzhu');
            if (h.classList.contains('yin')) kaiTan('bangzhu');
            else guanTan();
            return;
          }
          dianLiang(na);
          if (na === 'guidao') { guanTan(); Guidao.kai(); return; }
          kaiTan(na);
        });
      })(dao[i]);
    }

    // 浮层右上角的叉
    var cha = document.querySelectorAll('.tan-guan');
    for (var k = 0; k < cha.length; k++) {
      (function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-guan');
          var t = document.getElementById(id);
          if (t) t.classList.add('yin');
          if (id === 'guidao') Guidao.guan();
          dianLiang('shouye');
          guanTan();
        });
      })(cha[k]);
    }

    // 中间的「开始」「查看图鉴」两个大按钮
    document.getElementById('btn-jinru').addEventListener('click', kaiShi);
  var chuFa = document.getElementById('btn-chufa');
  if (chuFa) chuFa.addEventListener('click', kaiShi);
    document.getElementById('btn-tujian').addEventListener('click', function () {
      dianLiang('tujian');
      kaiTan('tujian');
    });
  }

  function qidong() {
    var zhe = document.getElementById('jiazai');
    zhe.classList.add('wancheng');
    // 兜底：就算淡出动画没跑，也把遮罩彻底摘掉
    setTimeout(function () { zhe.style.display = 'none'; }, 1000);

    // 加载完不直接进驾驶舱，先停在首页：背景的星空和星球照样在动
    document.body.classList.add('ting');
    setTimeout(function () {
      document.getElementById('zhujie').classList.remove('yin');
    }, 700);
    zaoSou();
    document.getElementById('btn-fanhui').addEventListener('click', fanHui);
    var byy = document.getElementById('btn-shengyin');
    if (byy) byy.addEventListener('click', function () {
      if (!window.ShengYin) return;
      ShengYin.kai();
      var j = ShengYin.qie();
      byy.textContent = j ? '声音 关' : '声音 开';
    });
    guanLianJiemian();

    // 从详情页点「在 3D 里看它」过来会带 index.html?go=6，直接进驾驶舱并跃迁
    var go = (location.search.match(/[?&]go=(\d+)/) || [])[1];
    if (go !== undefined) {
      setTimeout(function () { kaiShi(); yueqian(parseInt(go, 10)); }, 1200);
    }

    started = true;
    clock.start();
    xunhuan();
  }

  // 点了「开始星际航行」：收起标题屏、放出 HUD、顺手把鼠标锁进画面
  function kaiShi() {
    if (kaishi) return;
    kaishi = true;
    document.getElementById('zhujie').classList.add('yin');
    document.getElementById('zhujie').classList.remove('meng');
    // 顺手把首页那几块浮层收掉，回来的时候不带着
    var tan = ['tujian', 'guanyu', 'bangzhu'];
    for (var i = 0; i < tan.length; i++) {
      var t = document.getElementById(tan[i]);
      if (t) t.classList.add('yin');
    }
    document.body.classList.remove('ting');
    if (window.ShengYin) ShengYin.kai();     // 点过按钮才有声音，这是浏览器规矩
    var cv = document.getElementById('changjing');
    if (cv.requestPointerLock) {
      try { cv.requestPointerLock(); } catch (err) { /* 浏览器不给就算了，点画面还能锁 */ }
    }
  }

  // 点左上角「返回首页」：收起驾驶舱，回到标题屏。船留在原地，再进去接着开
  function fanHui() {
    if (!kaishi) return;
    kaishi = false;
    document.body.classList.add('ting');
    document.getElementById('zhujie').classList.remove('yin');
    var p = document.getElementById('panel');
    if (p) p.classList.add('yin');
    var h = document.getElementById('bangzhu');
    if (h) h.classList.add('yin');
    // 手上还按着的键全松开，回来不会自己往前冲
    var fang = ['w', 's', 'a', 'd', 'q', 'e', 'shift', ' '];
    for (var q = 0; q < fang.length; q++) Feichuan.anjian(fang[q], false);
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (err) { } }
    var gun = document.querySelector('.jie-gun');
    if (gun) gun.scrollTop = 0;
  }

  /* ---------------- 主循环 ---------------- */
  function xunhuan() {
    requestAnimationFrame(xunhuan);
    buzhou(Math.min(0.05, clock.getDelta()));
  }

  // 推进一帧。抽成独立函数，方便单独调用（也方便调试时手动推进）
  function buzhou(dt) {
    Shijie.update(dt);
    Feichuan.update(dt, Shijie.list);

    // 选「正在看的天体」：谁在画面正中且个头大，就介绍谁；
    // 一个都没对着的时候，退回到距离最近的那个
    var chuan = Feichuan.chuan();
    var qian = new THREE.Vector3(0, 0, -1).applyQuaternion(chuan.quaternion);
    var pos = chuan.position;
    var kan = null, kanDa = 0, jin = null, jinJu = Infinity;
    for (var i = 0; i < Shijie.list.length; i++) {
      var o = Shijie.list[i];
      var ju = pos.distanceTo(o.pos);
      if (ju < jinJu) { jinJu = ju; jin = o; }
      var fang = Math.max(0, qian.dot(vZan.copy(o.pos).sub(pos).normalize()));
      if (fang > 0.55) {
        var da = o.shuju.r / ju * fang;
        if (da > kanDa) { kanDa = da; kan = o; }
      }
    }
    var who = kan || jin;
    // 伴飞的时候以「停靠的这颗」为准：像火卫一这种小卫星，
    // 只按视觉大小比会永远输给背后的火星，卡片就永远弹成火星
    var banTi = Feichuan.banfeiTi ? Feichuan.banfeiTi() : null;
    if (banTi && pos.distanceTo(banTi.pos) < Math.max(banTi.shuju.r * 9, 4)) who = banTi;
    var juShi = pos.distanceTo(who.pos);
    if (!Feichuan.zaiyueqian() && who !== nearbody) {
      nearbody = who;
      if (who && juShi < Math.max(who.shuju.r * 9, 4)) Jiemian.setActive(who.shuju.id);
    }
    neardist = juShi;
    sudu = Feichuan.sudu();

    // 靠近某颗天体就把场景时间压慢 20 倍：不然它以 0.05 天/秒 也还在爬，
    // 想绕着转一圈看细节根本追不上；飞远了自己恢复。
    if (Shijie.jinFang) {
      var man = (nearbody && juShi < Math.max(nearbody.shuju.r * 22, 40)) ? 0.05 : 1;
      if (Shijie.jinFang() !== man) Shijie.jinFang(man);
    }

    // 开着船的时候不弹卡片：停下来（或跃迁到站）再看。
    // 刚出生的那一刻也不算「停下来看」，不然一进页面就被卡片挡住地球
    if (sudu > 2) dongGuo = true;
    Jiemian.kaoqin(nearbody, neardist, dongGuo ? sudu : 99);

    // 界面刷新：标签每帧、星图每三帧、顶栏每六帧，省一点性能
    Jiemian.biaoqian(camera, Shijie.list);
    if (Math.floor(zhen) % 6 === 0) {
      Jiemian.hud(sudu, nearbody, neardist);
      dir.set(0, 0, -1).applyQuaternion(Feichuan.chuan().quaternion);
      Jiemian.xingtu(pos, dir, Shijie.list, nearbody);
    }

    // 帧率
    zhen++;
    zhenShi += dt;
    if (zhenShi >= 0.5) {
      zhenLv = zhen / zhenShi;
      Jiemian.fps(zhenLv, huiZhi);
      zhen = 0;
      zhenShi = 0;

      // 泛光吃显卡，掉帧就自动关掉：先保流畅，再谈好看
      if (bloomKai && started && zhenLv < 40) {
        manZhen++;
        if (manZhen >= 4) {
          bloomKai = false; ban = null;
          if (scene.background && scene.background.convertLinearToSRGB) scene.background.convertLinearToSRGB();
        }
      } else if (zhenLv >= 45) {
        manZhen = 0;
      }
    }

    hua(scene, camera);
    if (window.ShengYin) ShengYin.gen(sudu, Feichuan.jiali ? Feichuan.jiali() : false);
    if (chuTu) { chuTu = false; cunTu(); }
  }

  /* ---------------- 泛光（bloom） ----------------
     直接画到画布做不到「亮的东西往外洇」，所以分三步：
     场景先画进离屏缓冲 → 把亮度超过阈值的部分抽出来，横竖各模糊一次 → 叠回画布。
     太阳、飞船尾焰、星球受光面都会带出光晕，画面才不像纯色的 3D 模型。
     性能不够时自动关掉（见 checkBloom）。 */
  var ban = null;
  var bloomKai = !(window.Huazhi && Huazhi.dengji() === 2);   // 低画质默认不开泛光
  var manZhen = 0;            // 连续掉帧次数

  function mkRT(w, h, yang) {
    // HalfFloat：太阳这种超过 1 的高光能留下来，泛光才有得取
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      samples: yang || 0
    });
  }

  function jianBloom() {
    var W = Math.max(2, window.innerWidth), H = Math.max(2, window.innerHeight);
    // 画到离屏缓冲时 three 不做 sRGB 转换，背景色得先转成线性，最后一步再转回来
    if (scene && scene.background && scene.background.convertSRGBToLinear) {
      scene.background.convertSRGBToLinear();
    }
    var bw = Math.max(64, Math.floor(W * 0.25)), bh = Math.max(64, Math.floor(H * 0.25));
    var yang = renderer.capabilities.isWebGL2 ? 4 : 0;   // WebGL2 才给多重采样，边缘才不锯齿

    var chang = mkRT(W, H, yang);
    var a = mkRT(bw, bh, 0);
    var b = mkRT(bw, bh, 0);

    // 全屏四边形：两套着色器轮流穿在同一块网格上
    var ping = new THREE.PlaneGeometry(2, 2);
    var wang = new THREE.Mesh(ping, null);
    var changjing2 = new THREE.Scene();
    changjing2.add(wang);
    var zheng = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    var caiLiang = new THREE.ShaderMaterial({
      uniforms: { tu: { value: null }, yu: { value: 1.0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tu;',
        'uniform float yu;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec4 c = texture2D(tu, vUv);',
        '  float l = max(c.r, max(c.g, c.b));',
        '  float k = max(0.0, l - yu) / max(0.0001, 1.0 - yu);',
        '  gl_FragColor = vec4(min(c.rgb * k, vec3(32.0)), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    var caiMo = new THREE.ShaderMaterial({
      uniforms: { tu: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tu;',
        'uniform vec2 dir;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec3 s = texture2D(tu, vUv).rgb * 0.227027;',
        '  s += texture2D(tu, vUv + dir * 1.3846).rgb * 0.316216;',
        '  s += texture2D(tu, vUv - dir * 1.3846).rgb * 0.316216;',
        '  s += texture2D(tu, vUv + dir * 3.2308).rgb * 0.070270;',
        '  s += texture2D(tu, vUv - dir * 3.2308).rgb * 0.070270;',
        '  gl_FragColor = vec4(s, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    var caiHe = new THREE.ShaderMaterial({
      uniforms: { tu: { value: null }, hui: { value: null }, qiang: { value: 0.30 }, bao: { value: 1.0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tu;',
        'uniform sampler2D hui;',
        'uniform float qiang;',
        'uniform float bao;',
        'varying vec2 vUv;',
        // 渲染到离屏缓冲时 three 不做色调映射和 sRGB 转换，所以这一步自己补上：
        // 曝光 → ACES 压缩 → sRGB。补完画面才和不开泛光时一致，高光也不会直接爆成白块。
        'vec3 aces(vec3 x) {',
        // 先把输入夹到正常范围：太阳那种极亮的像素在 half float 里可能溢出成 Inf，
        // Inf 进这个式子会算出 NaN，屏幕上就会出现一块死黑的方块
        '  x = clamp(x, vec3(0.0), vec3(64.0));',
        '  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);',
        '}',
        'void main() {',
        '  vec3 c = texture2D(tu, vUv).rgb;',
        '  vec3 g = texture2D(hui, vUv).rgb;',
        '  c = aces((c + g * qiang) * bao);',
        '  gl_FragColor = vec4(pow(c, vec3(0.4545)), 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });

    function huaPass(cai, rt) {
      wang.material = cai;
      renderer.setRenderTarget(rt);
      renderer.render(changjing2, zheng);
    }

    ban = {
      chang: chang, a: a, b: b, bw: bw, bh: bh,
      caiLiang: caiLiang, caiMo: caiMo, caiHe: caiHe, huaPass: huaPass
    };
  }

  // 每帧：有没有泛光分别走两条路
  function hua(scene, camera) {
    if (!bloomKai || !ban) { renderer.render(scene, camera); huiZhi = renderer.info.render.calls; return; }
    var b = ban;
    renderer.setRenderTarget(b.chang);
    renderer.render(scene, camera);
    // 泛光开着的时候 info 会被后面几次全屏 pass 重置成 1，所以场景这一遍就得记下来
    huiZhi = renderer.info.render.calls;

    b.caiLiang.uniforms.tu.value = b.chang.texture;
    b.huaPass(b.caiLiang, b.a);

    b.caiMo.uniforms.tu.value = b.a.texture;
    b.caiMo.uniforms.dir.value.set(1 / b.bw, 0);
    b.huaPass(b.caiMo, b.b);

    b.caiMo.uniforms.tu.value = b.b.texture;
    b.caiMo.uniforms.dir.value.set(0, 1 / b.bh);
    b.huaPass(b.caiMo, b.a);

    b.caiHe.uniforms.tu.value = b.chang.texture;
    b.caiHe.uniforms.hui.value = b.a.texture;
    b.huaPass(b.caiHe, null);
  }

  /* ---------------- 出图 ----------------
     画布没开 preserveDrawingBuffer（开了每帧都要多存一份，白吃显存），
     所以只能在 render 完的同一个任务里立刻取像素，隔一帧就成黑图了。 */
  var chuTu = false;

  function cunTu() {
    var cv = renderer.domElement;
    var shu = cv.toDataURL('image/png');
    // 空的画布压出来只有几十 KB，真画面不会；万一取到黑图就直说，别让人存个黑图回去
    if (shu.length < 40000) {
      if (window.Jiemian && Jiemian.tishiShe) Jiemian.tishiShe('出图失败：画面还没画完，停一秒再按 O');
      return;
    }
    var a = document.createElement('a');
    var n = new Date();
    function ling(v) { return v < 10 ? '0' + v : '' + v; }
    a.download = '太阳系航行-' + n.getFullYear() + ling(n.getMonth() + 1) + ling(n.getDate()) +
      '-' + ling(n.getHours()) + ling(n.getMinutes()) + ling(n.getSeconds()) + '.png';
    a.href = shu;
    a.click();
    if (window.Jiemian && Jiemian.tishiShe) Jiemian.tishiShe('已存 PNG ' + cv.width + '×' + cv.height +
      ' · ' + Math.round(shu.length / 1024) + 'KB');
  }

  function chuYiZhang() { chuTu = true; }

  /* ---------------- 窗口缩放 ---------------- */
  function tiaozheng() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, biZhi()));
    renderer.setSize(window.innerWidth, window.innerHeight);
    // 泛光的缓冲是按窗口尺寸开的，窗口一变就得重建
    if (ban) {
      ban.chang.dispose(); ban.a.dispose(); ban.b.dispose();
      ban = null;
      if (bloomKai) jianBloom();
    }
  }

  /* ---------------- 画质档位 ---------------- */
  function biZhi() {
    return (window.Huazhi) ? Huazhi.bi() : 1.7;
  }

  function huanHuazhi() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, biZhi()));
    renderer.setSize(window.innerWidth, window.innerHeight);
    bloomKai = Huazhi.dengji() < 2;         // 低档干脆不上泛光
    manZhen = 0;
    if (Shijie && Shijie.huazhi) Shijie.huazhi(Huazhi.dengji());   // 段数/星点/大气壳
    if (ban) {
      ban.chang.dispose(); ban.a.dispose(); ban.b.dispose();
      ban = null;
    }
    if (bloomKai) {
      jianBloom();
    } else if (scene.background && scene.background.convertLinearToSRGB) {
      scene.background.convertLinearToSRGB();
    }
  }

  if (window.Huazhi) Huazhi.gao = huanHuazhi;

  /* ---------------- 键盘 ---------------- */
  function jianpan() {
    var fei = ['w', 's', 'a', 'd', 'q', 'e', 'shift', ' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

    document.addEventListener('keydown', function (e) {
      var k = e.key.toLowerCase();
      // 在搜索框里打字不算开船
      if (e.target && e.target.tagName === 'INPUT') return;
      if (!kaishi) return;      // 还停在标题屏，别让按键把船开跑
      // 开着轨道总览时只认 G（关掉），不然 W 一按船就跑，图上还在看，脚下已经飞了
      if (Guidao.kaiZhe()) { if (k === 'g') Guidao.guan(); return; }
      if (fei.indexOf(k) >= 0) {
        Feichuan.anjian(k, true);
        if (k === ' ' || k.indexOf('arrow') === 0) e.preventDefault();
      }
      if (k === 'b') { fanHui(); return; }
      if (k === 'h') Jiemian.toggleHelp();
      if (k === 'p') { if (window.Huazhi) Huazhi.xia(); }   // 鼠标锁着时点不到顶栏，用 P 切画质
      if (k === 't') { if (window.Shijian) Shijian.ting(); }
      if (k === 'm') {
        if (window.ShengYin) {
          var jing = ShengYin.qie();
          var byy = document.getElementById('btn-shengyin');
          if (byy) byy.textContent = jing ? '声音 关' : '声音 开';
        }
      }
      if (k === 'o') chuYiZhang();
      if (k === '[') { if (window.Shijian) Shijian.tiao(-30); }
      if (k === ']') { if (window.Shijian) Shijian.tiao(30); }
      if (k === 'g') { if (Guidao.kaiZhe()) Guidao.guan(); else Guidao.kai(); }
      if (k === 'r') Feichuan.fuzheng();
      if (k >= '1' && k <= '9') yueqian(parseInt(k, 10) - 1);
    });

    document.addEventListener('keyup', function (e) {
      Feichuan.anjian(e.key.toLowerCase(), false);
    });

    // 切走窗口时松开所有键，回来不会一直往前冲
    window.addEventListener('blur', function () {
      for (var i = 0; i < fei.length; i++) Feichuan.anjian(fei[i], false);
    });
  }

  /* ---------------- 跃迁 ---------------- */
  function yueqian(i) {
    var o = Shijie.list[i];
    if (!o || Feichuan.zaiyueqian()) return;
    dongGuo = true;
    nearbody = null;          // 跃迁途中不跟着周围天体乱改航线高亮
    if (window.ShengYin) ShengYin.yueqian();
    Feichuan.yueqian(o);
    Jiemian.setActive(o.shuju.id);
    Jiemian.navSuoding(true);
    setTimeout(function () { Jiemian.navSuoding(false); }, 3600);
  }

  return { init: init, step: buzhou };
})();

// 页面元素都解析完再启动
window.addEventListener('DOMContentLoaded', Youxi.init);



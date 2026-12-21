/* ===========================================================
   qiu3d.js —— 详情页那颗球，用 three.js 真渲一个球体
   为什么不用 css 贴图：css 只能看半个面，转不动。
   半径 1 的球 + 实拍贴图，鼠标拖动转、滚轮缩放；
   贴图是 textures-planets.js / textures-earth.js 里那几张 base64，
   所以 file:// 下也能读。
   Qiu3D.kai(天体的 d)，返回 false 表示这台机器没有 WebGL，调用方退回旧写法。
   =========================================================== */
var Qiu3D = (function () {
  var rd, sc, cam, wai, zhou, ball, yunCeng, huan, sprite, zhu, zhuang;
  var z = 4.15, zw = 4.15;                            // 相机距离，zw 是目标值，走缓动
  var pan = false, qx = 0, qy = 0, vx = 0, vy = 0;    // 拖动状态与惯性
  var cuoZhuang = false;                              // 当前是不是那个歪球
  var ziZhuan = 0.0016;                               // 当前天体的自转速度（弧度/帧）
  var qingJiao = 0;                                   // 当前天体的轴倾角（弧度）
  var guangXiang = new THREE.Vector3(-2.6, 1.2, 1.3); // 主光方向，和灯光保持一致

  /* 各天体的轴倾角（度）与自转速度倍率。
     自转一律以地球为 1，按真实自转周期折算，再压到一个能看清的范围里：
     金星 243 天转一圈，真按比例就是「一动不动」了，这里留一点，让它能看出在转。 */
  var BIAO = {
    taiyang:      { qing: 7.25,  zi: 0.04 },
    shuixing:     { qing: 0.03,  zi: 0.02 },
    jinxing:      { qing: 177.4, zi: 0.02 },
    diqiu:        { qing: 23.44, zi: 1.00 },
    huoxing:      { qing: 25.19, zi: 0.97 },
    muxing:       { qing: 3.13,  zi: 2.41 },
    tuxing:       { qing: 26.73, zi: 2.24 },
    tianwangxing: { qing: 97.77, zi: 1.39 },
    haiwangxing:  { qing: 28.32, zi: 1.49 },
    yueqiu:       { qing: 6.68,  zi: 0.04 },
    huowei1:      { qing: 0,     zi: 0.30 },
    muwei1:       { qing: 0,     zi: 0.05 },
    muwei2:       { qing: 0,     zi: 0.04 },
    muwei3:       { qing: 0,     zi: 0.03 },
    muwei4:       { qing: 0,     zi: 0.02 },
    tuwei6:       { qing: 0,     zi: 0.03 },
    tianwei3:     { qing: 0,     zi: 0.06 },
    haiwei1:      { qing: 0,     zi: 0.07 }
  };

  /* 有大气层的天体：边缘那圈光的颜色和强度 */
  var DAQI = {
    diqiu:        [0x4a86d8, 0.62],
    jinxing:      [0xffe3b0, 0.52],
    huoxing:      [0xd08a5a, 0.26],
    muxing:       [0xd8c39a, 0.30],
    tuxing:       [0xd8c9a0, 0.26],
    tianwangxing: [0x8fd8e0, 0.32],
    haiwangxing:  [0x5f8fe0, 0.38],
    tuwei6:       [0xe0a050, 0.40]
  };

  function dengji() {
    return (window.Huazhi && Huazhi.dengji) ? Huazhi.dengji() : 0;   // 0 高 1 中 2 低
  }

  function fenDuan() {
    var d = dengji();
    return d === 2 ? [40, 24] : d === 1 ? [64, 40] : [96, 64];
  }

  function tuJian(d) {
    if (d.tex === 'earth') return null;                 // 地球单独处理
    return d.tex === 'yueqiu' ? 'moon' : d.tex;
  }

  /* 贴图按天体拆成了 js/tu/tu-xx.js，进到哪颗才加载哪张，不再一次吃下 2.4MB */
  function yaoTu(k, cb) {
    if (window.XINGQIU_TU && XINGQIU_TU[k]) { cb(XINGQIU_TU[k]); return; }
    var s = document.createElement('script');
    s.src = 'js/tu/tu-' + k + '.js';
    s.onload = function () {
      var u = (window.XINGQIU_TU && XINGQIU_TU[k]) || null;
      if (u || k === 'moon') cb(u);
      else yaoTu('moon', cb);                            // 关键图不在就退回月球那张
    };
    s.onerror = function () { if (k !== 'moon') yaoTu('moon', cb); else cb(null); };
    document.head.appendChild(s);
  }

  function tuZhi(url, cb) {
    var im = new Image();
    im.onload = function () {
      var t = new THREE.Texture(im);
      t.needsUpdate = true;
      t.anisotropy = 4;
      cb(t);
    };
    im.src = url;
  }

  /* 着色器里加两样东西：夜面灯光、大气边缘光。
     不写自定义 ShaderMaterial 是因为还想留着 Phong 的漫反射和凹凸，
     所以在原有的片元着色器末尾插一段——这样 bump 和光照都不受影响。 */
  function chaRu(mat, yeTu, bianSe, bianQiang) {
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.yeTu = { value: yeTu };
      sh.uniforms.yeYou = { value: yeTu ? 1 : 0 };
      sh.uniforms.bianSe = { value: new THREE.Color(bianSe || 0x000000) };
      sh.uniforms.bianQiang = { value: bianQiang || 0 };
      sh.uniforms.guangXiang = { value: guangXiang.clone().normalize() };

      sh.vertexShader = [
        'varying vec3 vShiJie;',
        'varying vec3 vFaXian;',
        sh.vertexShader.replace('#include <worldpos_vertex>', [
          '#include <worldpos_vertex>',
          'vShiJie = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          'vFaXian = normalize(mat3(modelMatrix) * objectNormal);'
        ].join('\n'))
      ].join('\n');

      sh.fragmentShader = [
        'uniform sampler2D yeTu;',
        'uniform float yeYou;',
        'uniform vec3 bianSe;',
        'uniform float bianQiang;',
        'uniform vec3 guangXiang;',
        'varying vec3 vShiJie;',
        'varying vec3 vFaXian;',
        sh.fragmentShader.replace('#include <encodings_fragment>', [
          'vec3 nl = normalize(vFaXian);',
          'float ye = smoothstep(0.14, -0.24, dot(nl, guangXiang));',
          'if (yeYou > 0.5) gl_FragColor.rgb += texture2D(yeTu, vUv).rgb * ye * 1.9;',
          'vec3 shiXian = normalize(cameraPosition - vShiJie);',
          'float bian = pow(1.0 - max(dot(nl, shiXian), 0.0), 3.0);',
          'gl_FragColor.rgb += bianSe * bian * bianQiang;',
          '#include <encodings_fragment>'
        ].join('\n'))
      ].join('\n');
    };
    mat.customProgramCacheKey = function () {
      return 'q' + (yeTu ? 'y' : 'n') + (bianQiang ? 'b' : 'n');
    };
  }

  // 太阳外面那圈光晕：现画一张径向渐变当贴图，省得再引图片
  function guangYun() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var g = c.getContext('2d');
    var r = g.createRadialGradient(128, 128, 40, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,196,110,0.5)');
    r.addColorStop(0.3, 'rgba(255,150,60,0.12)');
    r.addColorStop(0.58, 'rgba(255,120,30,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 256, 256);
    var t = new THREE.CanvasTexture(c);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: t, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
    }));
    s.scale.set(2.5, 2.5, 1);
    return s;
  }

  // 土星环的贴图：现画一条 1024×4 的横条，u 方向 = 从内圈到外圈。
  // 现成那张 ring 贴图是「俯看整个环」的方图，贴上去会露四个角，所以自己画。
  function huanTu() {
    var c = document.createElement('canvas');
    c.width = 1024; c.height = 4;
    var g = c.getContext('2d');
    var dai = [                 // [起点, 终点, 亮度, 透明度]
      [0.00, 0.06, 0.55, 0.20],
      [0.08, 0.30, 0.86, 0.72],
      [0.30, 0.44, 0.94, 0.92],
      [0.44, 0.47, 0.40, 0.10],   // 卡西尼缝
      [0.47, 0.62, 0.80, 0.66],
      [0.62, 0.70, 0.72, 0.45],
      [0.70, 0.72, 0.35, 0.12],
      [0.72, 0.86, 0.76, 0.40],
      [0.86, 0.94, 0.62, 0.16]
    ];
    dai.forEach(function (b) {
      var x0 = b[0] * 1024, x1 = b[1] * 1024;
      var v = Math.round(b[2] * 255);
      g.fillStyle = 'rgba(' + v + ',' + Math.round(v * 0.93) + ',' + Math.round(v * 0.78) + ',' + b[3] + ')';
      g.fillRect(x0, 0, Math.max(1, x1 - x0), 4);
    });
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  }

  // 土星环：RingGeometry 默认 uv 按外接方形算，贴上去是一条横纹，
  // 得按「离圆心的距离」重写成 u 方向
  function huanQuan() {
    var nei = 1.28, wai2 = 2.26;
    var g = new THREE.RingGeometry(nei, wai2, 200, 1);
    var pos = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    for (var i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - nei) / (wai2 - nei), 0.5);
    }
    var m = new THREE.MeshBasicMaterial({
      map: huanTu(), transparent: true, side: THREE.DoubleSide,
      depthWrite: false, opacity: 0.95, alphaTest: 0.02
    });
    var h = new THREE.Mesh(g, m);
    // 环面本来在 xy 平面上正对镜头，绕 x 转过去才躺平；
    // 少转 0.3 弧度留一点倾角，才看得出是个环（转满就成一条线了）
    h.rotation.x = -Math.PI / 2 + 0.3;
    h.castShadow = true;                    // 环要在球面上压出一条暗带
    return h;
  }

  // 不规则小天体（火卫一那种「被啃过的土豆」）：把球面顶点按几个正弦
  // 叠起来推一推，出来是个歪的石头，不是标准球
  function cuoQiu() {
    var f = fenDuan();
    var g = new THREE.SphereGeometry(1, f[0], f[1]);
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var n = 1
        + 0.075 * Math.sin(x * 7.1 + y * 3.3) * Math.cos(z * 5.9 - x * 2.1)
        + 0.045 * Math.sin(z * 11.3 + y * 6.1);
      p.setXYZ(i, x * n, y * n, z * n);
    }
    g.computeVertexNormals();
    return g;
  }

  function jian() {
    var el = document.getElementById('qiu3d');
    rd = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true });
    rd.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    rd.shadowMap.enabled = true;              // 只为土星环投影，别的都不用
    rd.shadowMap.type = THREE.PCFSoftShadowMap;
    sc = new THREE.Scene();
    cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    cam.position.set(0, 0, z);

    zhu = new THREE.DirectionalLight(0xfff4e2, 1.1);
    zhu.position.copy(guangXiang);
    zhu.castShadow = true;
    zhu.shadow.mapSize.set(1024, 1024);
    zhu.shadow.camera.left = -3; zhu.shadow.camera.right = 3;
    zhu.shadow.camera.top = 3; zhu.shadow.camera.bottom = -3;
    zhu.shadow.camera.near = 0.5; zhu.shadow.camera.far = 14;
    zhu.shadow.bias = -0.0016;
    sc.add(zhu);
    var fu = new THREE.DirectionalLight(0x6f88a8, 0.3);
    fu.position.set(2.4, -1.2, -2.2);
    sc.add(fu);
    sc.add(new THREE.AmbientLight(0x1f2c3f, 0.34));

    wai = new THREE.Group();                    // 外层：鼠标拖动带来的上下倾
    sc.add(wai);
    zhou = new THREE.Group();                   // 内层：自转轴本身的倾角
    wai.add(zhou);
    var f = fenDuan();
    ball = new THREE.Mesh(
      new THREE.SphereGeometry(1, f[0], f[1]),
      new THREE.MeshPhongMaterial({ color: 0x16222f, shininess: 12, specular: 0x334455 })
    );
    ball.receiveShadow = true;
    zhou.add(ball);

    // 云层：比地表大半圈，单独一层，转得比地表快一点点
    yunCeng = new THREE.Mesh(
      new THREE.SphereGeometry(1.012, f[0], f[1]),
      new THREE.MeshPhongMaterial({
        transparent: true, opacity: 0.92, depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    yunCeng.visible = false;
    zhou.add(yunCeng);

    el.addEventListener('pointerdown', function (e) {
      pan = true;
      qx = e.clientX; qy = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    });
    el.addEventListener('pointermove', function (e) {
      if (!pan) return;
      var dx = e.clientX - qx, dy = e.clientY - qy;
      qx = e.clientX; qy = e.clientY;
      ball.rotation.y += dx * 0.006;
      yunCeng.rotation.y = ball.rotation.y;
      wai.rotation.x = Math.max(-1.15, Math.min(1.15, wai.rotation.x + dy * 0.005));
      vy = dx * 0.006; vx = dy * 0.005;
    });
    function ting(e) {
      pan = false;
      el.style.cursor = 'grab';
      if (e && e.pointerId !== undefined && el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    }
    el.addEventListener('pointerup', ting);
    el.addEventListener('pointercancel', ting);
    el.addEventListener('pointerleave', function () { if (pan) ting(); });

    el.addEventListener('wheel', function (e) {          // 滚轮缩放，别让页面跟着滚
      e.preventDefault();
      zw = Math.max(3.0, Math.min(9.6, zw + e.deltaY * 0.003));
    }, { passive: false });

    el.addEventListener('dblclick', function () {         // 双击回正
      wai.rotation.x = 0; zw = 4.15; vx = vy = 0;
    });

    function liang() {
      var w = el.clientWidth || 460, h = el.clientHeight || w;
      rd.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    liang();
    window.addEventListener('resize', liang);

    function dong() {
      requestAnimationFrame(dong);
      if (!pan) {
        ball.rotation.y += vy;
        wai.rotation.x = Math.max(-1.15, Math.min(1.15, wai.rotation.x + vx));
        vy *= 0.95; vx *= 0.9;
        ball.rotation.y += ziZhuan;
        yunCeng.rotation.y = ball.rotation.y + (yunCeng.visible ? ziZhuan * 6 : 0);
        if (Math.abs(vx) < 0.0006) wai.rotation.x *= 0.995;
        if (Math.abs(vy) < 0.0004) vy = 0;
        if (Math.abs(vx) < 0.0004) vx = 0;
      }
      z += (zw - z) * 0.12;
      cam.position.z = z;
      rd.render(sc, cam);
    }
    dong();
    return true;
  }

  function kai(d) {
    if (!window.THREE) return false;
    if (!document.getElementById('qiu3d')) return false;
    if (!zhuang) {
      try {
        if (!jian()) return false;
      } catch (e) {
        return false;
      }
      zhuang = 1;
    }

    var taiyang = d.tex === 'sun';
    var b = BIAO[d.id] || BIAO.diqiu;
    qingJiao = b.qing * Math.PI / 180;
    ziZhuan = 0.0016 * b.zi;
    zhou.rotation.z = taiyang ? 0 : -qingJiao;     // 让自转轴真的歪着

    // 换了个天体就换几何：不规则的给歪球，其余给标准球
    var bu = d.lei && d.lei.indexOf('不规则') >= 0;
    if (bu !== cuoZhuang) {
      var f = fenDuan();
      ball.geometry.dispose();
      ball.geometry = bu ? cuoQiu() : new THREE.SphereGeometry(1, f[0], f[1]);
      yunCeng.geometry.dispose();
      yunCeng.geometry = new THREE.SphereGeometry(1.012, f[0], f[1]);
      cuoZhuang = bu;
    }

    yunCeng.visible = false;

    function tie(t, bump, yeTu) {
      if (taiyang) {
        ball.material = new THREE.MeshBasicMaterial({ map: t });
        return;
      }
      var dq = DAQI[d.id];
      var m = new THREE.MeshPhongMaterial({
        map: t,
        bumpMap: bump || null,
        bumpScale: bump ? 0.032 : 0,
        shininess: 0,
        specular: 0x000000
      });
      chaRu(m, yeTu || null, dq ? dq[0] : null, dq ? dq[1] : 0);
      ball.material = m;
      ball.material.needsUpdate = true;
    }

    if (huan) { wai.remove(huan); huan = null; }
    if (d.id === 'tuxing') {
      huan = huanQuan();
      zhou.add(huan);
      // 环外沿 2.26 倍行星半径，不拉远就会顶出画面、露四个直角
      zw = 7.9;
    } else {
      zw = 4.15;
    }
    z = zw;

    if (sprite) { sc.remove(sprite); sprite = null; }
    if (taiyang) {
      sprite = guangYun();
      sc.add(sprite);
    }

    // 地球那张 day / night / cloud / bump 在单独一个文件里，用到才加载
    if (d.tex === 'earth') {
      var s = document.createElement('script');
      s.src = 'js/textures-earth.js';
      s.onload = function () {
        if (typeof DIQIU_TU === 'undefined' || !DIQIU_TU.day) return;
        function qiCeng() {
          if (DIQIU_TU.cloud) {
            tuZhi(DIQIU_TU.cloud, function (ct) {
              yunCeng.material.map = ct;
              yunCeng.material.needsUpdate = true;
              yunCeng.visible = true;
            });
          }
        }
        tuZhi(DIQIU_TU.day, function (t) {
          var yeT = null, bumpT = null;
          var yao = (DIQIU_TU.night ? 1 : 0) + (DIQIU_TU.bump ? 1 : 0);
          var ready = 0;
          function ba() {
            ready++;
            if (ready < yao) return;
            tie(t, bumpT, yeT);
            qiCeng();
          }
          if (DIQIU_TU.night) tuZhi(DIQIU_TU.night, function (n) { yeT = n; ba(); });
          if (DIQIU_TU.bump) tuZhi(DIQIU_TU.bump, function (bb) { bumpT = bb; ba(); });
          if (!yao) { tie(t, null, null); qiCeng(); }
        });
      };
      document.head.appendChild(s);
      return true;
    }

    var kk = tuJian(d);
    if (!kk) return false;
    yaoTu(kk, function (url) {
      if (url) tuZhi(url, function (t) { tie(t, null, null); });
    });
    return true;
  }

  return { kai: kai, tu: yaoTu };
})();






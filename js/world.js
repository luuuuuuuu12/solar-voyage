/* ===========================================================
   world.js —— 太阳系场景
   负责：星空、太阳、八大行星、土星环、地球云层与大气、
        轨道线、小行星带，以及每帧的公转 / 自转更新。
   =========================================================== */

var Shijie = (function () {

  var list = [];        // 所有天体（含太阳），每个元素见下方 obj
  var belt = null;      // 小行星带
  var taiyangMesh = null;
  var qun = [];         // 所有点云（星空、柯伊伯带、奥尔特云…），画质低档按比例少画一些
  var daqiKe = [];      // 大气辉光壳，画质低档摘掉

  /* ---------------- 场景时间 ----------------
     行星位置由 Tianwen 按儒略日解出来，所以「今天几号」是画面的一部分，
     不是装饰。默认从今天开始，每秒推进 6 天。 */
  var jinTian = new Date();
  var shiKe = window.Tianwen ? Tianwen.jd(jinTian.getFullYear(), jinTian.getMonth() + 1, jinTian.getDate()) : 0;
  var suDu = 0.05;      // 每秒推进多少天（0.05 = 20 秒一天，原来 1 天/秒 实在太快，绕不了圈）
  var jinFang = 1;      // 靠近天体时由 main.js 调低，让目标几乎停住，方便绕着看
  var tingZhu = false;

  /* ---------------- 大气辉光（菲涅尔着色器） ----------------
     原理：视线越贴着球体边缘，越亮；正对球心的地方几乎透明。
     这样就能得到一个「包在星球外面的一圈光」。            */
  function zaoDaqi(r, yanse, qiang, wai) {
    var cai = new THREE.ShaderMaterial({
      uniforms: {
        yanse: { value: new THREE.Color(yanse) },
        qiangdu: { value: qiang || 2.5 },
        rNei: { value: r },
        rWai: { value: r * (wai || 1.14) }
      },
      vertexShader: [
        'varying vec3 vFa;',
        'varying vec3 vShi;',
        'varying vec3 vWei;',
        'varying vec3 vZhong;',
        'void main() {',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vFa = normalize(normalMatrix * normal);',
        '  vShi = normalize(-mv.xyz);',
        '  vWei = mv.xyz;',
        // 球心在视图空间的位置：片元着色器里拿不到 modelViewMatrix，只能在这里算好传下去
        '  vZhong = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 yanse;',
        'uniform float qiangdu;',
        'uniform float rNei;',
        'uniform float rWai;',
        'varying vec3 vWei;',
        'varying vec3 vZhong;',
        'void main() {',
        // 视线方向（相机在原点）到球心的垂距：边缘一圈最亮，越往外越淡
        '  vec3 dir = normalize(vWei);',
        '  float ju = length(cross(dir, vZhong));',
        '  float a = 1.0 - smoothstep(rNei, rWai, ju);',
        '  a = pow(clamp(a, 0.0, 1.0), 5.0);',
        '  gl_FragColor = vec4(yanse, a * qiangdu * 0.04);',
        '}'
      ].join('\n'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide
    });
    var m = new THREE.Mesh(new THREE.SphereGeometry(r * (wai || 1.14), 72, 48), cai);
    daqiKe.push(m);            // 画质低档要把这圈光摘掉
    return m;
  }

  /* ---------------- 地球的实拍贴图 ----------------
     贴图是 base64 内嵌的（见 textures-earth.js）：双击 file:// 打开时，
     浏览器不让人读本地图片当贴图，只有 data URI 不受这个限制。
     day / night / cloud 是 sRGB 色彩，采样后手动做一次 gamma。       */
  var diqiuTu = null;
  function quDiqiuTu() {
    if (diqiuTu) return diqiuTu;
    var zai = new THREE.TextureLoader();
    function jia(src) {
      var t = zai.load(src);
      t.anisotropy = 4;
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    }
    diqiuTu = {
      ri: jia(DIQIU_TU.day),      // 昼面
      ye: jia(DIQIU_TU.night),    // 夜面城市灯
      tu: jia(DIQIU_TU.bump),     // 高程
      shui: jia(DIQIU_TU.water),  // 海洋掩膜
      yun: jia(DIQIU_TU.cloud)    // 云
    };
    return diqiuTu;
  }

  /* ---------------- 地球本体（自定义着色器） ----------------
     一张实拍昼面贴图是撑不起「照片感」的，得让光真的参与计算：
     凹凸扰动法线 → 海面高光 → 夜面城市灯 → 边缘大气散射 → 晨昏线暖色。 */
  function zaoDiqiuQiu(r) {
    var T = quDiqiuTu();
    var cai = new THREE.ShaderMaterial({
      uniforms: {
        tuRi: { value: T.ri },
        tuYe: { value: T.ye },
        tuTu: { value: T.tu },
        tuShui: { value: T.shui },
        riWei: { value: new THREE.Vector3(0, 0, 0) },
        qiang: { value: 1 }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 w = modelMatrix * vec4(position, 1.0);',
        '  vW = w.xyz;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  gl_Position = projectionMatrix * viewMatrix * w;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tuRi;',
        'uniform sampler2D tuYe;',
        'uniform sampler2D tuTu;',
        'uniform sampler2D tuShui;',
        'uniform vec3 riWei;',
        'uniform float qiang;',
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }',
        'void main() {',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  vec3 L = normalize(riWei - vW);',
        '  float ndl = dot(N, L);',
        // 高程图当凹凸：采样四个邻居求坡度，再把法线掰弯（只影响明暗，不改几何）
        '  float du = 0.0035;',
        '  float h0 = texture2D(tuTu, vUv).r;',
        '  float h1 = texture2D(tuTu, vUv + vec2(du, 0.0)).r;',
        '  float h2 = texture2D(tuTu, vUv + vec2(0.0, du)).r;',
        '  vec3 Tt = normalize(cross(vec3(0.0, 1.0, 0.0), N));',
        '  vec3 Bt = cross(N, Tt);',
        '  vec3 Np = normalize(N - Tt * (h1 - h0) * 7.0 - Bt * (h2 - h0) * 7.0);',
        '  vec3 ri = srgb(texture2D(tuRi, vUv).rgb);',
        '  vec3 ye = srgb(texture2D(tuYe, vUv).rgb);',
        '  float shui = texture2D(tuShui, vUv).r;',
        // 漫反射：过渡带放宽，晨昏线不是一刀切
        '  float lam = pow(clamp((ndl + 0.04) / 1.04, 0.0, 1.0), 0.9);',
        // 海面压暗偏蓝，陆地保持本色
        '  vec3 dim = mix(ri, ri * vec3(0.74, 0.87, 1.06), shui * 0.7);',
        '  vec3 c = dim * (0.004 + 1.02 * lam);',
        // 海面反光：太阳直射时海面那一小片刺眼的高光
        '  vec3 H = normalize(L + V);',
        '  float spec = pow(max(dot(Np, H), 0.0), 2400.0) * shui * smoothstep(0.0, 0.32, ndl);',
        '  c += vec3(1.0, 0.94, 0.84) * spec * 0.55;',
        // 夜面城市灯：只取「真的亮起来的点」，否则夜里会糊成一片紫
        '  float yeQ = 1.0 - smoothstep(-0.12, 0.04, ndl);',
        '  float yeL = smoothstep(0.16, 0.55, max(max(ye.r, ye.g), ye.b));',
        '  c += vec3(1.0, 0.74, 0.42) * yeL * 2.1 * yeQ;',
        // 边缘大气散射：贴着一圈蓝，这就是「有大气」的直观证据
        '  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);',
        '  c += vec3(0.20, 0.44, 0.86) * fres * (0.1 + 0.9 * smoothstep(-0.2, 0.4, ndl)) * 1.0 * qiang;',
        // 晨昏线暖色：只在很窄的一条里出现，宽了就变成一层褐
        '  float chen = smoothstep(0.06, 0.0, abs(ndl)) * 0.06;',
        '  c += vec3(1.0, 0.36, 0.14) * chen * qiang;',
        // 边缘压暗：贴着轮廓那圈会稍微暗一点，球才不会看着像一张圆贴图
        '  c *= 0.86 + 0.14 * pow(clamp(dot(N, V), 0.0, 1.0), 0.6);',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
    return new THREE.Mesh(new THREE.SphereGeometry(r, 128, 80), cai);
  }

  /* ---------------- 其余天体的实拍贴图 ----------------
     和地球一样是 base64 内嵌的（见 textures-planets.js），按名字懒加载一次。 */
  var shiPaiTu = {};
  function quTu(name) {
    if (shiPaiTu[name]) return shiPaiTu[name];
    var t = new THREE.TextureLoader().load(XINGQIU_TU[name]);
    t.anisotropy = 4;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    // 图是 sRGB 的。不给它这个标记，标准材质的图会被当成线性值再转一次，
    // 亮度直接顶到白（土星环就是这么白成一片的）。我们自己的着色器不走这条转换，不受影响。
    t.encoding = THREE.sRGBEncoding;
    shiPaiTu[name] = t;
    return t;
  }

  /* ---------------- 实拍星球（通用着色器） ----------------
     和地球同一套思路，只是不带海面高光和城市灯：
     昼面贴图当颜色，同一张图的亮度当高度算凹凸，临边压暗做出球感，
     边缘再补一圈本体色的大气辉光（气态行星给得重，岩质行星给得轻）。 */
  var SHIPAI = {
    mercury: { gao: 5.0, ruan: 0.00, bian: 0xb9a898, bianQ: 0.06, bao: 1.00 },
    venus:   { gao: 1.4, ruan: 0.22, bian: 0xffd9a0, bianQ: 0.14, bao: 0.78 },
    mars:    { gao: 4.2, ruan: 0.02, bian: 0xff9d6b, bianQ: 0.07, bao: 0.58 },
    jupiter: { gao: 1.6, ruan: 0.26, bian: 0xffe4c4, bianQ: 0.18, bao: 0.96 },
    saturn:  { gao: 1.0, ruan: 0.26, bian: 0xffeed2, bianQ: 0.18, bao: 0.96 },
    uranus:  { gao: 0.4, ruan: 0.30, bian: 0x9fe6f0, bianQ: 0.30, bao: 0.90 },
    neptune: { gao: 0.5, ruan: 0.30, bian: 0x6f9cff, bianQ: 0.30, bao: 0.90 }
  };

  function zaoShiPai(r, name, p) {
    p = p || {};
    var cai = new THREE.ShaderMaterial({
      uniforms: {
        tu: { value: quTu(name) },
        riWei: { value: new THREE.Vector3(0, 0, 0) },
        gao: { value: p.gao === undefined ? 4 : p.gao },
        ruan: { value: p.ruan === undefined ? 0.02 : p.ruan },
        bian: { value: new THREE.Color(p.bian || 0xffffff) },
        bianQ: { value: p.bianQ === undefined ? 0.1 : p.bianQ },
        // 贴图为了好看都调得偏艳，这里按天体真实观感回收一点
        bao: { value: p.bao === undefined ? 1 : p.bao }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 w = modelMatrix * vec4(position, 1.0);',
        '  vW = w.xyz;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  gl_Position = projectionMatrix * viewMatrix * w;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tu;',
        'uniform vec3 riWei;',
        'uniform float gao;',
        'uniform float ruan;',
        'uniform vec3 bian;',
        'uniform float bianQ;',
        'uniform float bao;',
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }',
        'void main() {',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(cameraPosition - vW);',
        '  vec3 L = normalize(riWei - vW);',
        '  vec3 c0 = texture2D(tu, vUv).rgb;',
        // 降到线性空间，顺便把过艳的调色收一收（火星的图红得发紫）
        '  c0 = pow(c0, vec3(2.2));',
        '  c0 = mix(vec3(dot(c0, vec3(0.299, 0.587, 0.114))), c0, bao);',
        // 拿同一张贴图的亮度当高度：坑、山脊、云带扫光时会真的亮暗起伏
        '  float du = 0.0035;',
        '  float h0 = dot(c0, vec3(0.34));',
        '  float h1 = dot(texture2D(tu, vUv + vec2(du, 0.0)).rgb, vec3(0.34));',
        '  float h2 = dot(texture2D(tu, vUv + vec2(0.0, du)).rgb, vec3(0.34));',
        '  vec3 Tt = normalize(cross(vec3(0.0, 1.0, 0.0), N));',
        '  vec3 Bt = cross(N, Tt);',
        '  vec3 Np = normalize(N - Tt * (h1 - h0) * gao - Bt * (h2 - h0) * gao);',
        // ruan 越大，晨昏线越糊：气态行星有大气，不该有一条硬边
        '  float lam = pow(clamp((dot(N, L) + ruan) / (1.0 + ruan), 0.0, 1.0), 0.95);',
        '  vec3 c = c0 * (0.002 + 1.16 * lam);',
        // 临边压暗
        '  c *= 0.87 + 0.13 * pow(clamp(dot(N, V), 0.0, 1.0), 0.5);',
        // 本体色的边缘辉光
        '  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);',
        '  c += bian * fres * bianQ * smoothstep(-0.25, 0.5, dot(N, L));',
        '  gl_FragColor = vec4(c, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n')
    });
    return new THREE.Mesh(new THREE.SphereGeometry(r, r > 3 ? 128 : 96, r > 3 ? 80 : 64), cai);
  }

  /* ---------------- 地球的云层 ----------------
     云得自己算光，不能交给 Phong：Phong 会把环境光也算进去，
     夜面的云就变成一层蓝灰的脏斑。这里只在被太阳照到的地方给它颜色。 */
  function zaoYunqiao(r) {
    var T = quDiqiuTu();
    var cai = new THREE.ShaderMaterial({
      uniforms: {
        tuYun: { value: T.yun },
        riWei: { value: new THREE.Vector3(0, 0, 0) }
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 w = modelMatrix * vec4(position, 1.0);',
        '  vW = w.xyz;',
        '  vN = normalize(mat3(modelMatrix) * normal);',
        '  gl_Position = projectionMatrix * viewMatrix * w;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D tuYun;',
        'uniform vec3 riWei;',
        'varying vec2 vUv;',
        'varying vec3 vN;',
        'varying vec3 vW;',
        'void main() {',
        '  vec3 N = normalize(vN);',
        '  vec3 L = normalize(riWei - vW);',
        '  float ndl = dot(N, L);',
        // 云图是「白云 + 黑底」，直接拿亮度当透明度
        '  float a = dot(texture2D(tuYun, vUv).rgb, vec3(0.34));',
        '  a = pow(clamp(a, 0.0, 1.0), 0.85);',
        '  float lam = pow(clamp((ndl + 0.03) / 1.03, 0.0, 1.0), 0.85);',
        // 亮度只跟太阳走，暖色只改色相：否则晨昏线那边会糊成一条褐色的脏云
        '  vec3 c = vec3(0.02 + 0.98 * lam);',
        '  c = mix(c, vec3(1.0, 0.72, 0.45) * lam, smoothstep(0.3, 0.02, abs(ndl)) * 0.6);',
        '  float tou = smoothstep(-0.05, 0.2, ndl);',
        '  gl_FragColor = vec4(c, a * tou * 0.95);',
        '  #include <tonemapping_fragment>',
        '  #include <encodings_fragment>',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false
    });
    return new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), cai);
  }

  /* ---------------- 星空 ----------------
     按真实星空的规律铺：大部分星集中在一条「银河带」上（银道面相对场景倾斜），
     亮度是长尾分布（暗星极多、亮星极少），颜色按光谱型从蓝白到橙色。 */
  function zaoXingkong(scene) {
    var qing = 1.02;                      // 银道面倾角
    var zhou = new THREE.Vector3(1, 0, 0);
    var dian = new THREE.Vector3();

    function ceng(shu, daxiao, dai) {
      var pos = new Float32Array(shu * 3);
      var col = new Float32Array(shu * 3);
      for (var i = 0; i < shu; i++) {
        if (Math.random() < dai) {
          // 银河带：纬度集中在很窄的一条，经度均匀
          var lat = (Math.random() + Math.random() + Math.random() - 1.5) * 0.17;
          var lon = Math.random() * Math.PI * 2;
          dian.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
        } else {
          var u = Math.random() * 2 - 1;
          var th = Math.random() * Math.PI * 2;
          var s = Math.sqrt(1 - u * u);
          dian.set(Math.cos(th) * s, u, Math.sin(th) * s);
        }
        dian.applyAxisAngle(zhou, qing);
        var rr = 6200 + Math.random() * 1300;
        pos[i * 3] = dian.x * rr;
        pos[i * 3 + 1] = dian.y * rr;
        pos[i * 3 + 2] = dian.z * rr;

        // 光谱型配色：O/B 蓝白、A/F 白、G 黄白、K 橙、M 红
        var t = Math.random(), r0, g0, b0;
        if (t < 0.09) { r0 = 0.6; g0 = 0.74; b0 = 1.0; }
        else if (t < 0.3) { r0 = 0.86; g0 = 0.92; b0 = 1.0; }
        else if (t < 0.64) { r0 = 1.0; g0 = 0.97; b0 = 0.9; }
        else if (t < 0.87) { r0 = 1.0; g0 = 0.84; b0 = 0.62; }
        else { r0 = 1.0; g0 = 0.7; b0 = 0.48; }

        // 星等长尾：暗星占绝大多数，偶尔来一颗特别亮的
        var liang = 0.22 + Math.pow(Math.random(), 3.2) * 1.0;
        col[i * 3] = r0 * liang;
        col[i * 3 + 1] = g0 * liang;
        col[i * 3 + 2] = b0 * liang;
      }
      var g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      var m = new THREE.PointsMaterial({
        size: daxiao,
        sizeAttenuation: false,
        map: Wenli.get('dot'),
        transparent: true,
        depthWrite: false,
        vertexColors: true,
        blending: THREE.AdditiveBlending
      });
      var px = new THREE.Points(g, m);
      qun.push(px);
      scene.add(px);
    }

    ceng(7800, 1.5, 0.55);     // 暗星，多数躲在银河带里
    ceng(1400, 2.4, 0.5);      // 中等的星
    ceng(160, 4.2, 0.45);      // 肉眼最亮的那一批
  }

  /* 银河本体：一条淡淡的雾带，把星点串起来 */
  function zaoYinhe(scene) {
    var zhou = new THREE.Vector3(1, 0, 0);
    for (var i = 0; i < 9; i++) {
      var lon = i / 9 * Math.PI * 2;
      var p = new THREE.Vector3(Math.cos(lon), (Math.random() - 0.5) * 0.1, Math.sin(lon))
        .applyAxisAngle(zhou, 1.02).multiplyScalar(6600);
      var s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: Wenli.get('guangRuan'),
        color: i % 3 === 0 ? 0xd9e6ff : 0xa8c4f0,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      s.position.copy(p);
      s.scale.set(3600, 1600, 1);
      scene.add(s);
    }
  }

  /* ---------------- 远处的星云（纯装饰，撑住背景） ---------------- */
  function zaoXingyun(scene) {
    var pei = [
      { c: 0x2a4b8f, p: [-5200, 1800, -3600], s: 11000, o: 0.07 },
      { c: 0x6a2f7a, p: [4400, -2200, 4800], s: 10000, o: 0.055 },
      { c: 0x1c5470, p: [3600, 2800, -5200], s: 9200, o: 0.05 }
    ];
    pei.forEach(function (x) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: Wenli.get('guangRuan'),
        color: x.c,
        transparent: true,
        opacity: x.o,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      s.position.set(x.p[0], x.p[1], x.p[2]);
      s.scale.set(x.s, x.s, 1);
      scene.add(s);
    });
  }

  /* ---------------- 轨道线 ----------------
     不再画圆：按该天体的 J2000 根数采样真椭圆，偏心率和水星那种 7° 的倾角都是算出来的。 */
  function zaoGuidao(d) {
    var pts = [];
    if (window.Tianwen) {
      var g = Tianwen.guiDao(d, shiKe, 260);
      for (var i = 0; i < g.length; i++) pts.push(new THREE.Vector3(g[i].x, g[i].y, g[i].z));
    } else {
      for (var j = 0; j <= 240; j++) {
        var a = j / 240 * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * d.dist, 0, Math.sin(a) * d.dist));
      }
    }
    var g2 = new THREE.BufferGeometry().setFromPoints(pts);
    var m = new THREE.LineBasicMaterial({
      color: 0x3f7fa8, transparent: true, opacity: 0.16
    });
    return new THREE.Line(g2, m);
  }

  /* ---------------- 小行星带 ---------------- */
  function zaoXiaoxingdai(scene) {
    var n = 1400;
    var geo = new THREE.IcosahedronGeometry(0.55, 0);
    var mat = new THREE.MeshLambertMaterial({ color: 0x3a332c, flatShading: true });
    var im = new THREE.InstancedMesh(geo, mat, n);
    var dummy = new THREE.Object3D();
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var rr = 470 + Math.random() * 90;
      dummy.position.set(Math.cos(a) * rr, (Math.random() - 0.5) * 14, Math.sin(a) * rr);
      // 绝大多数是碎屑，偶尔来一块大一点的
      var s = Math.random() < 0.03 ? 0.16 + Math.random() * 0.2 : 0.012 + Math.random() * 0.06;
      dummy.scale.set(s, s * (0.7 + Math.random() * 0.6), s);
      dummy.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    belt = im;
    scene.add(im);
  }

  /* ---------------- 卫星 ----------------
     真实距离比这远得多（月球在 60 个地球半径外），全照真实摆会小到看不见，
     所以轨道半径压缩到 1.5~4 个行星半径，卫星本身的半径是真实的。 */
  /* 卫星数据挪到 js/weixing.js 了，全局 var WEIXING，这里直接用 */
  var weis = [];

  function zaoWeixing(scene) {
    var biao = {};
    list.forEach(function (o) { biao[o.shuju.id] = o; });

    WEIXING.forEach(function (w) {
      var fu = biao[w.of];
      if (!fu) return;

      var tu = Wenli.get(w.id);
      var fa = Wenli.get(w.id + 'N');
      var mesh;
      if (w.id === 'yueqiu') {
        // 月球是唯一有大图可用的卫星，其余八颗还是程序化纹理（换个色调和坑密度）
        mesh = zaoShiPai(w.r, 'moon', { gao: 6.0, ruan: 0.0, bian: 0xbfb6ad, bianQ: 0.05 });
      } else {
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(w.r, 48, 32),
          new THREE.MeshPhongMaterial({
            map: tu,
            normalMap: fa || null,
            normalScale: new THREE.Vector2(1, 1),
            bumpMap: fa ? null : tu,
            bumpScale: Math.min(0.005, w.r * 0.02),
            shininess: 1, specular: 0x090b0e
          })
        );
      }

      // 土卫六那层橙色的雾：贴着球面加一圈，边缘才不会是一条硬边
      if (w.id === 'tuwei6') mesh.add(zaoDaqi(w.r, 0xffb765, 2.2, 1.15));

      var bq = document.createElement('div');
      bq.className = 'bq bq-wei';
      bq.textContent = w.name;
      document.getElementById('biaoqian').appendChild(bq);

      var o = {
        shuju: {
          id: w.id, name: w.name, en: w.en, lei: w.lei,
          r: w.r, rKm: w.rKm, dist: 0, au: 0, se: w.se, wei: true,
          fu: fu.shuju.name,
          qiyuan: w.qiyuan, tedian: w.tedian, leng: w.leng, shuju: w.sj
        },
        mesh: mesh,
        pos: new THREE.Vector3(),
        jiao: Math.random() * Math.PI * 2,
        yun: null,
        bq: bq,
        fu: fu,
        ju: w.ju,
        su: w.su
      };
      scene.add(mesh);
      list.push(o);
      weis.push(o);
    });
  }

  /* ---------------- 柯伊伯带 / 日球层顶 / 奥尔特云 ----------------
     这三层在真实比例下根本进不了同一个画面：奥尔特云最远到 10 万 AU，
     是水星轨道的 25 万倍。所以外太阳系统一用压缩刻度——
     柯伊伯带接在海王星轨道之外，日球层顶、奥尔特云再一层层往外排，
     界面上的 AU 读数照实写，尺度上是「示意」而不是「等比」。 */
  var kuiper = null, oort = null, riqiu = null;

  function zaoDianqun(n, r0, r1, hou, cA, cB, daxiao, tou) {
    var pos = new Float32Array(n * 3);
    var cai = new Float32Array(n * 3);
    var a1 = new THREE.Color(cA), a2 = new THREE.Color(cB), tmp = new THREE.Color();
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var rr = r0 + Math.pow(Math.random(), 0.75) * (r1 - r0);
      pos[i * 3] = Math.cos(a) * rr;
      pos[i * 3 + 1] = (Math.random() - 0.5) * hou;
      pos[i * 3 + 2] = Math.sin(a) * rr;
      tmp.copy(a1).lerp(a2, Math.random());
      cai[i * 3] = tmp.r; cai[i * 3 + 1] = tmp.g; cai[i * 3 + 2] = tmp.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cai, 3));
    var mat = new THREE.PointsMaterial({
      size: daxiao, sizeAttenuation: false, vertexColors: true,
      map: Wenli.get('dot'), transparent: true, opacity: tou,
      depthWrite: false, blending: THREE.AdditiveBlending
    });
    var dianqun = new THREE.Points(geo, mat);
    qun.push(dianqun);
    return dianqun;
  }

  function zaoWaiyuan(scene) {
    // 柯伊伯带：30~50 AU 的冰质碎屑盘，冥王星、妊神星、鸟神星就住在这里
    kuiper = zaoDianqun(4800, 4050, 5300, 150, 0x74899f, 0x2f3b4d, 1.0, 0.22);
    scene.add(kuiper);

    // 奥尔特云：太阳引力最外层的球壳，长周期彗星的老家
    oort = zaoDianqun(9000, 9600, 11600, 3600, 0x5f6d82, 0x232a36, 0.9, 0.16);
    scene.add(oort);

    // 日球层顶：太阳风和星际介质顶住的那层边界，做成一层极淡的蓝壳
    var c = new THREE.Color(0x2a5a8c);
    var cai = new THREE.ShaderMaterial({
      uniforms: { c: { value: c } },
      vertexShader: [
        'varying vec3 vN;',
        'varying vec3 vP;',
        'void main() {',
        '  vN = normalize(normalMatrix * normal);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vP = mv.xyz;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 c;',
        'varying vec3 vN;',
        'varying vec3 vP;',
        'void main() {',
        '  float f = 1.0 - abs(dot(normalize(vN), normalize(-vP)));',
        '  gl_FragColor = vec4(c, pow(f, 4.5) * 0.05);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });
    riqiu = new THREE.Mesh(new THREE.SphereGeometry(7300, 48, 32), cai);
    riqiu.renderOrder = -1;
    scene.add(riqiu);
  }

  /* ---------------- 初始化 ---------------- */
  function init(scene, renderer) {
    scene.background = new THREE.Color(0x03050a);

    // 太阳光：decay 设为 0，保证海王星那里也看得清
    var guang = new THREE.PointLight(0xfff2dd, 1.05, 0, 0);
    scene.add(guang);
    scene.add(new THREE.AmbientLight(0x2b3f5e, 0.5));

    zaoXingkong(scene);
    zaoYinhe(scene);
    zaoXingyun(scene);

    // 造一颗天体：行星和外太阳系小天体走同一套代码
    function zaoYiKe(d) {
      if (d.dist > 0) scene.add(zaoGuidao(d));

      var mesh;
      if (d.tex === 'sun') {
        // 太阳自己发光的球，用着色器做临边昏暗，边缘压暗中间亮，才有球感
        var riCai = new THREE.ShaderMaterial({
          uniforms: { tu: { value: quTu('sun') } },
          vertexShader: [
            'varying vec2 vUv;',
            'varying vec3 vN;',
            'varying vec3 vP;',
            'void main() {',
            '  vUv = uv;',
            '  vN = normalize(normalMatrix * normal);',
            '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
            '  vP = mv.xyz;',
            '  gl_Position = projectionMatrix * mv;',
            '}'
          ].join('\n'),
          fragmentShader: [
            'uniform sampler2D tu;',
            'varying vec2 vUv;',
            'varying vec3 vN;',
            'varying vec3 vP;',
            'void main() {',
            // 实拍光球贴图铺一层，再叠一层放大的细节，颗粒才不会被拉成条纹
            // 贴图是 sRGB 的，先转成线性再算，否则整张图会被顶到头，中间糊成一块白
            '  vec3 c = pow(texture2D(tu, vUv).rgb, vec3(2.2)) * 0.74',
            '         + pow(texture2D(tu, vUv * 2.3 + vec2(0.41, 0.27)).rgb, vec3(2.2)) * 0.26;',
            '  float d = clamp(dot(normalize(vN), normalize(-vP)), 0.0, 1.0);',
            // 贴图本身偏橙（那是紫外/极紫外波段的假色），压掉一半饱和，才是肉眼看到的偏白的光球
            '  c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.52) * vec3(1.26, 1.18, 1.05);',
            '  c *= 0.42 + 0.72 * pow(d, 0.55);',
            '  c += vec3(1.0, 0.46, 0.12) * pow(d, 8.0) * 0.16;',
            '  gl_FragColor = vec4(c, 1.0);',
            '  #include <tonemapping_fragment>',
            '  #include <encodings_fragment>',
            '}'
          ].join('\n')
        });
        mesh = new THREE.Mesh(new THREE.SphereGeometry(d.r, 96, 64), riCai);
        // 贴着星球边缘的一圈日晕
        var h1 = new THREE.Sprite(new THREE.SpriteMaterial({
          map: Wenli.get('riyu'), color: 0xffa94a,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8
        }));
        h1.scale.set(d.r * 3.2, d.r * 3.2, 1);
        mesh.add(h1);
        var h2 = new THREE.Sprite(new THREE.SpriteMaterial({
          map: Wenli.get('guangRuan'), color: 0xff8a3c,
          transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.1
        }));
        h2.scale.set(d.r * 5.2, d.r * 5.2, 1);
        mesh.add(h2);
        taiyangMesh = mesh;
      } else if (d.id === 'diqiu') {
        // 地球单开一条路：有大洋高光和城市灯，用的是专门那套着色器
        mesh = zaoDiqiuQiu(d.r);
      } else if (SHIPAI[d.tex]) {
        // 其余行星：同一套实拍贴图 + 通用着色器
        mesh = zaoShiPai(d.r, d.tex, SHIPAI[d.tex]);
      } else {
        // Phong + 法线贴图：表面凹凸是真的会被光打亮/压暗，不是一张平贴图
        var tu = Wenli.get(d.tex);
        var fa = Wenli.get(d.tex + 'N');
        var cai = new THREE.MeshPhongMaterial({
          map: tu,
          normalMap: fa || null,
          normalScale: new THREE.Vector2(1, 1),
          // 跟详情页那颗球对齐参数，免得同一个天体在场景里发闷、在详情页里有光泽
          shininess: 12, specular: 0x1b2733
        });
        if (!fa) { cai.bumpMap = tu; cai.bumpScale = Math.min(0.05, Math.max(0.004, d.r * 0.01)); }
        mesh = new THREE.Mesh(
          // 段数也提到详情页那一档：大行星 128×80，其余 96×64
          new THREE.SphereGeometry(d.r, d.r > 4 ? 128 : 96, d.r > 4 ? 80 : 64),
          cai
        );
      }

      var obj = {
        shuju: d,
        mesh: mesh,
        // 建模时的段数记下来，切档位时往低处重建，切回高档还能还原
        duan: (mesh.geometry && mesh.geometry.parameters && mesh.geometry.parameters.radius !== undefined)
          ? [mesh.geometry.parameters.widthSegments, mesh.geometry.parameters.heightSegments] : null,
        pos: new THREE.Vector3(),
        jiao: Math.random() * Math.PI * 2,
        yun: null,
        bq: null
      };

      // 地球：加云层 + 大气
      if (d.id === 'diqiu') {
        var yun = zaoYunqiao(d.r * 1.018);
        mesh.add(yun);
        obj.yun = yun;
        mesh.add(zaoDaqi(d.r, 0x6fb8ff, 5.5, 1.22));
      }
      if (d.id === 'tianwangxing') mesh.add(zaoDaqi(d.r, 0x8fe6f0));
      if (d.id === 'haiwangxing') mesh.add(zaoDaqi(d.r, 0x5f86ff));
      if (d.id === 'jinxing') mesh.add(zaoDaqi(d.r, 0xffd48a, 4.0, 1.16));
      if (d.id === 'huoxing') mesh.add(zaoDaqi(d.r, 0xffb189, 1.1, 1.07));
      if (d.id === 'tuxing') mesh.add(zaoDaqi(d.r, 0xffeccf, 2.2, 1.12));
      // 土卫六是太阳系里唯一有浓雾大气的卫星，补一层橙雾才不像块石头
      if (d.id === 'tuwei6') mesh.add(zaoDaqi(d.r, 0xff9d4d, 3.0, 1.10));

      // 土星环
      if (d.id === 'tuxing') {
        var rIn = d.r * 1.24, rOut = d.r * 2.36;
        var huanGeo = new THREE.RingGeometry(rIn, rOut, 160, 1);
        // 把 uv 的 u 换成「半径方向」，环的纹理才能一圈圈铺开
        var posA = huanGeo.attributes.position;
        var uvA = huanGeo.attributes.uv;
        var v3 = new THREE.Vector3();
        for (var i = 0; i < posA.count; i++) {
          v3.fromBufferAttribute(posA, i);
          var rr = v3.length();
          uvA.setXY(i, (rr - rIn) / (rOut - rIn), i % 2 === 0 ? 0 : 1);
        }
        var huan = new THREE.Mesh(huanGeo, new THREE.MeshBasicMaterial({
          map: quTu('ring'), transparent: true, side: THREE.DoubleSide,
          depthWrite: false, opacity: 1
        }));
        huan.rotation.x = Math.PI / 2 - 0.42;   // 像真实土星那样斜着 24°
        mesh.add(huan);
      }

      // 星球名字标签（HTML 元素，每帧按投影坐标移动）
      var bq = document.createElement('div');
      bq.className = 'bq';
      bq.textContent = d.name;
      document.getElementById('biaoqian').appendChild(bq);
      obj.bq = bq;

      if (d.dist > 0) {
        var p0 = window.Tianwen ? Tianwen.weiZhi(d, shiKe) : null;
        if (p0) mesh.position.set(p0.x, p0.y, p0.z);
        else mesh.position.set(Math.cos(obj.jiao) * d.dist, 0, Math.sin(obj.jiao) * d.dist);
        obj.pos.copy(mesh.position);
      }
      scene.add(mesh);
      list.push(obj);
    }

    XINGQIU.forEach(zaoYiKe);
    zaoWeixing(scene);
    AIXINGXING.forEach(zaoYiKe);     // 矮行星排在卫星之后，底部按钮顺序才跟着「由内向外」
    zaoXiaoxingdai(scene);
    zaoWaiyuan(scene);

    // 打开时是什么档，建完就按这个档落一次
    if (window.Huazhi) huazhi(Huazhi.dengji());
  }

  /* ---------------- 每帧更新 ---------------- */
  function update(dt) {
    if (!tingZhu && suDu) shiKe += suDu * jinFang * dt;

    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      var d = o.shuju;
      if (d.wei) continue;
      if (d.dist > 0) {
        var p = window.Tianwen ? Tianwen.weiZhi(d, shiKe) : null;
        if (p) {
          o.mesh.position.set(p.x, p.y, p.z);
        } else {
          o.jiao += d.gong * dt;
          o.mesh.position.set(Math.cos(o.jiao) * d.dist, 0, Math.sin(o.jiao) * d.dist);
        }
        o.pos.copy(o.mesh.position);
      }
      // 自转也得跟着时间流速走：不然时间调慢/暂停了星球还在原地转，看着就不对
      o.mesh.rotation.y += d.zi * suDu * jinFang * dt;
      if (o.yun) o.yun.rotation.y += dt * 0.014 * suDu * jinFang;
    }

    // 卫星绕着自己的行星转
    for (var m = 0; m < weis.length; m++) {
      var w = weis[m];
      w.jiao += w.su * 0.45 * suDu * jinFang * dt;   // 0.45：卫星也放慢，不然绕着父星转得眼花
      w.mesh.position.set(
        w.fu.pos.x + Math.cos(w.jiao) * w.ju,
        w.fu.pos.y + Math.sin(w.jiao * 0.7) * w.ju * 0.1,
        w.fu.pos.z + Math.sin(w.jiao) * w.ju
      );
      w.pos.copy(w.mesh.position);
      w.mesh.rotation.y += dt * 0.35 * suDu * jinFang;
    }

    if (belt) belt.rotation.y += dt * 0.007 * suDu * jinFang;
    if (kuiper) kuiper.rotation.y += dt * 0.0016 * suDu * jinFang;
    if (oort) oort.rotation.y += dt * 0.0007 * suDu * jinFang;
  }

  /* ---------------- 画质档位 ----------------
     低档要真能看出差别，不能只是改个数字：行星球体少切几刀（棱数得出来）、
     星点和小行星只画一部分、大气辉光壳先摘掉。            */
  function huazhi(n) {
    var f = n === 2 ? 0.35 : n === 1 ? 0.72 : 1;

    qun.forEach(function (p) {
      var g = p.geometry;
      if (!g || !g.attributes || !g.attributes.position) return;
      if (p.userData.zong === undefined) p.userData.zong = g.attributes.position.count;
      g.setDrawRange(0, Math.ceil(p.userData.zong * f));
    });

    daqiKe.forEach(function (m) { m.visible = n < 2; });

    list.forEach(function (o) {
      if (!o.duan || !o.mesh || !o.mesh.geometry) return;
      var g = o.mesh.geometry;
      if (!g.parameters || g.parameters.radius === undefined) return;
      var s1 = n === 2 ? Math.min(o.duan[0], 32) : n === 1 ? Math.min(o.duan[0], 64) : o.duan[0];
      var s2 = n === 2 ? Math.min(o.duan[1], 24) : n === 1 ? Math.min(o.duan[1], 48) : o.duan[1];
      if (g.parameters.widthSegments === s1 && g.parameters.heightSegments === s2) return;
      o.mesh.geometry = new THREE.SphereGeometry(g.parameters.radius, s1, s2);
      g.dispose();
    });

    if (belt) {
      if (belt.userData.zong === undefined) belt.userData.zong = belt.count;
      belt.count = Math.max(1, Math.round(belt.userData.zong * f));
    }
  }

  return {
    list: list,
    init: init,
    update: update,
    huazhi: huazhi,
    // 场景时间：给时间轴用
    shiJian: function () { return shiKe; },
    sheShiJian: function (j) { shiKe = j; },
    suDu: function (v) { if (v !== undefined) suDu = v; return suDu; },
    // 观测减速：靠近某颗天体时把它压到 0.05，离开恢复 1
    jinFang: function (f) { if (f !== undefined) jinFang = f; return jinFang; },
    tingZhu: function (b) { if (b !== undefined) tingZhu = b; return tingZhu; },
    taiyang: function () { return taiyangMesh; }
  };
})();








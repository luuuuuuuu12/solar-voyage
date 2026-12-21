/* ===========================================================
   ship.js —— 飞船模型与飞行控制
   操控方式：
     鼠标      改变航向（先点画面锁定鼠标）
     W / S     主引擎前进 / 反向推进
     A / D     左右滚转
     Q / E     左右平移
     Shift     加力     空格 紧急制动
     R         姿态回正（把机身翻平）
     1-9       跃迁到指定天体
   相机采用第三人称追尾视角，位置做平滑跟随，速度越快视野越广。
   =========================================================== */

var Feichuan = (function () {

  var mesh = null;
  var camera = null;
  var canvas = null;

  var su = new THREE.Vector3();       // 速度向量（世界坐标）
  var jian = {};                      // 键盘按下状态
  var chumo = { qian: false, chong: false, sha: false };
  var shu = 0, zong = 0;              // 鼠标累积位移（左右 / 上下）
  var yao = { x: 0, y: 0 };           // 方向轮盘：-1~1，松手回 0
  var suoding = false;                // 鼠标是否已锁定
  var yan = [];                       // 尾焰光团
  var yanTui = [];                    // 尾焰锥体（会被拉长）
  var warp = null;                    // 跃迁状态
  var jiaLi = false;                  // 这一帧是否按着 Shift 加力（声音要跟着变调）
  var gensui = null;                  // 伴飞：跟着某颗星球一起公转

  // 飞行参数
  var TUI = 7;          // 基础推力
  var JIA = 2.9;        // 加力倍数
  var MAX1 = 26;        // 常规最大速度
  var MAX2 = 80;        // 加力最大速度

  // 复用的临时对象，避免每帧 new 出一堆垃圾
  var T = {
    v1: new THREE.Vector3(),
    v2: new THREE.Vector3(),
    v3: new THREE.Vector3(),
    v4: new THREE.Vector3(),
    v5: new THREE.Vector3(),
    q1: new THREE.Quaternion(),
    m1: new THREE.Matrix4(),
    shang: new THREE.Vector3(0, 1, 0)
  };

  /* ---------------- 用基础几何体拼一艘飞船 ----------------
     第二十一轮换船：从截击机换成参考图那种重巡洋舰——
     细长船首 + 两根前伸探针、分层装甲甲板、舰桥塔楼、
     两侧各一具长引擎舱（青色环 + 橙色环 + 尾部喷口）、满身青色灯带。
     1 单位 ≈ 十几米，最后整体缩到 0.016，
     这样飞船在行星旁边才是一粒小点，比例才对。 */
  function zaoChuan() {
    var g = new THREE.Group();

    // 材质：银蓝主装甲 / 浅灰白面板 / 深色骨架 / 青色灯带 / 橙色检修灯
    // 用 Phong 不用 Standard：场景里没有环境贴图，Standard 的金属会发灰发白
    var ti = new THREE.MeshPhongMaterial({ color: 0x8fa3b6, emissive: 0x1b2634, shininess: 70, specular: 0xcfe4f5, side: THREE.DoubleSide });
    var mian = new THREE.MeshPhongMaterial({ color: 0xa9bccd, emissive: 0x1b2430, shininess: 32, specular: 0x93a9bd });
    var an = new THREE.MeshPhongMaterial({ color: 0x33404d, emissive: 0x0d141c, shininess: 44, specular: 0x3d4c5c, side: THREE.DoubleSide });
    var guang = new THREE.MeshBasicMaterial({ color: 0x0a7592 });
    var guangH = new THREE.MeshBasicMaterial({ color: 0x2ec4e6 });
    var cheng = new THREE.MeshBasicMaterial({ color: 0x8a4512 });
    var cang = new THREE.MeshPhongMaterial({ color: 0x061a20, emissive: 0x0a6274, shininess: 140, specular: 0xd8f6ff });

    // 船体俯视轮廓：船首尖、腰部最宽、船尾收窄（形状的 y 轴朝船首）
    var wai = new THREE.Shape();
    wai.moveTo(0, 2.62);
    wai.lineTo(0.15, 2.12);
    wai.lineTo(0.32, 1.55);
    wai.lineTo(0.54, 0.72);
    wai.lineTo(0.78, -0.18);
    wai.lineTo(0.87, -0.95);
    wai.lineTo(0.74, -1.72);
    wai.lineTo(0.46, -2.24);
    wai.lineTo(0.22, -2.36);
    wai.lineTo(-0.22, -2.36);
    wai.lineTo(-0.46, -2.24);
    wai.lineTo(-0.74, -1.72);
    wai.lineTo(-0.87, -0.95);
    wai.lineTo(-0.78, -0.18);
    wai.lineTo(-0.54, 0.72);
    wai.lineTo(-0.32, 1.55);
    wai.lineTo(-0.15, 2.12);
    wai.closePath();

    // 主船体：轮廓挤出 0.3 厚，带一圈倒角，边缘才有金属的通透感
    var shenJi = new THREE.ExtrudeGeometry(wai, {
      depth: 0.3, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04,
      bevelSegments: 1, steps: 1, curveSegments: 8
    });
    shenJi.rotateX(-Math.PI / 2);
    var shen = new THREE.Mesh(shenJi, ti);
    g.add(shen);

    // 上层甲板：同一轮廓缩小一点、抬起来，形成第二层
    var jiaJi = new THREE.ExtrudeGeometry(wai, {
      depth: 0.1, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03,
      bevelSegments: 1, steps: 1, curveSegments: 8
    });
    jiaJi.rotateX(-Math.PI / 2);
    var jia = new THREE.Mesh(jiaJi, mian);
    jia.scale.set(0.5, 1, 0.66);
    jia.position.y = 0.35;
    g.add(jia);

    // 甲板两侧的斜面：把平顶破成三块，不再是块白板
    [-1, 1].forEach(function (s) {
      var jianMian = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 2.2), mian);
      jianMian.position.set(s * 0.37, 0.5, 0.05);
      jianMian.rotation.z = -s * 0.42;
      g.add(jianMian);
    });

    // 甲板中脊：一条从船首拉到船尾的凸台，正面看才有厚度
    var ji = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 2.5), mian);
    ji.position.set(0, 0.5, 0.1);
    g.add(ji);

    // 分段装甲带：横跨甲板的薄板，深浅交替，像一块块焊上去的
    [[-1.55, 0.5], [-1.05, 0.72], [-0.55, 0.92], [0, 1.12], [0.55, 1.06], [1.05, 0.92], [1.5, 0.68]]
      .forEach(function (p, n) {
        var ban = new THREE.Mesh(new THREE.BoxGeometry(p[1] * 0.4, 0.06, 0.16), n % 2 ? mian : an);
        ban.position.set(0, 0.48, p[0]);
        g.add(ban);
      });

    // 船首探针：两根细长前伸的天线，参考图最显眼的那对
    [-1, 1].forEach(function (s) {
      var zhen = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, 1.02, 6), an);
      zhen.rotation.x = Math.PI / 2;
      zhen.position.set(s * 0.135, 0.04, -3.52);
      g.add(zhen);
      var zhenJian = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.2, 6), an);
      zhenJian.rotation.x = -Math.PI / 2;
      zhenJian.position.set(s * 0.135, 0.04, -4.12);
      g.add(zhenJian);
      var zhenDeng = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), guang);
      zhenDeng.position.set(s * 0.135, 0.04, -4.1);
      g.add(zhenDeng);
    });

    // 船首传感器罩：一块压扁的白色罩子，前面一圈青灯
    var zhao = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 12), mian);
    zhao.scale.set(1, 0.45, 1.5);
    zhao.position.set(0, 0.3, -2.3);
    g.add(zhao);
    var zhaoHuan = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 8, 24), guang);
    zhaoHuan.rotation.x = Math.PI / 2;
    zhaoHuan.scale.set(1, 1.5, 1);
    zhaoHuan.position.set(0, 0.3, -2.37);
    g.add(zhaoHuan);

    // 舰桥塔楼：两级圆台 + 玻璃罩 + 青环 + 四根天线
    var ta0 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.12, 22), mian);
    ta0.position.set(0, 0.52, 0.55);
    g.add(ta0);
    var ta1 = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.14, 22), ti);
    ta1.position.set(0, 0.63, 0.55);
    g.add(ta1);
    var taHuan = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.022, 8, 26), guang);
    taHuan.rotation.x = Math.PI / 2;
    taHuan.position.set(0, 0.7, 0.55);
    g.add(taHuan);
    var qiong = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 14), cang);
    qiong.scale.set(1, 0.58, 1);
    qiong.position.set(0, 0.74, 0.55);
    g.add(qiong);
    [[-0.1, 0.06, 0.34], [0.1, -0.05, 0.3], [0, 0.13, 0.46], [0.02, -0.13, 0.3]]
      .forEach(function (a) {
        var tian = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, a[2], 6), an);
        tian.position.set(a[0], 0.8 + a[2] / 2, 0.55 + a[1]);
        tian.rotation.z = a[0] * 1.4;
        tian.rotation.x = a[1] * 0.8;
        g.add(tian);
        var ding = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), guang);
        ding.position.set(a[0] + a[2] * 0.07, 0.8 + a[2], 0.55 + a[1]);
        g.add(ding);
      });
    [-1, 1].forEach(function (s) {
      var jia0 = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), mian);
      jia0.position.set(s * 0.17, 0.82, 0.4);
      g.add(jia0);
    });

    // 甲板上的小设备：传感器罩、检修口、缆线盒，远看是细碎的高光点
    [[-0.3, 0.56, -1.1, 0.22, 0.1, 0.3], [0.3, 0.56, -1.1, 0.22, 0.1, 0.3],
     [-0.24, 0.56, 1.15, 0.18, 0.08, 0.24], [0.24, 0.56, 1.15, 0.18, 0.08, 0.24],
     [0, 0.58, 1.6, 0.3, 0.1, 0.2], [-0.42, 0.5, 0.2, 0.12, 0.06, 0.5],
     [0.42, 0.5, 0.2, 0.12, 0.06, 0.5]].forEach(function (b, n) {
      var k = new THREE.Mesh(new THREE.BoxGeometry(b[3], b[4], b[5]), n % 2 ? mian : an);
      k.position.set(b[0], b[1], b[2]);
      g.add(k);
    });
    [-1, 1].forEach(function (s) {
      var xian = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 3.0), guangH);
      xian.position.set(s * 0.09, 0.555, -0.2);
      g.add(xian);
    });

    // 两侧引擎舱：长筒 + 整流锥 + 发光进气口 + 三青两橙 + 尾部喷口
    [-1.15, 1.15].forEach(function (x) {
      var s = x > 0 ? 1 : -1;
      var yq = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 2.24, 20), ti);
      yq.rotation.x = Math.PI / 2;
      yq.position.set(x, 0.12, 0.6);
      g.add(yq);

      var zhui = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.62, 20), mian);
      zhui.rotation.x = -Math.PI / 2;
      zhui.position.set(x, 0.12, -0.83);
      g.add(zhui);

      var jin = new THREE.Mesh(new THREE.CircleGeometry(0.2, 22), guangH);
      jin.rotation.y = Math.PI;
      jin.position.set(x, 0.12, -1.1);
      g.add(jin);

      [-0.45, 0.15, 0.72].forEach(function (z) {
        var h = new THREE.Mesh(new THREE.TorusGeometry(0.315, 0.028, 8, 26), guang);
        h.position.set(x, 0.12, z);
        g.add(h);
      });
      [1.12, 1.4].forEach(function (z) {
        var h = new THREE.Mesh(new THREE.TorusGeometry(0.288, 0.022, 8, 24), cheng);
        h.position.set(x, 0.12, z);
        g.add(h);
      });

      // 侧挂短舱 + 一条青灯，剪影不至于是一根光筒
      var gua = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.95), an);
      gua.position.set(x + s * 0.34, 0.1, 0.35);
      g.add(gua);
      var guaDeng = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.62), guang);
      guaDeng.position.set(x + s * 0.415, 0.16, 0.35);
      g.add(guaDeng);

      // 尾部喷口：外圈 + 发光盘（尾焰从 z≈1.84 起）
      var kou = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 8, 26), an);
      kou.position.set(x, 0.12, 1.72);
      g.add(kou);
      var pen = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), guangH);
      pen.position.set(x, 0.12, 1.73);
      g.add(pen);

      // 与船体之间的连接臂，前后各一根
      [-0.05, 0.78].forEach(function (z) {
        var bi = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.32), an);
        bi.position.set(x * 0.56, 0.08, z);
        g.add(bi);
      });
    });

    // 灯带与小翼：左右对称
    [-1, 1].forEach(function (s) {
      var dao = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 2.2), guang);
      dao.position.set(s * 0.42, 0.55, 0.1);
      g.add(dao);

      var v = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.95), guang);
      v.position.set(s * 0.22, 0.5, -1.95);
      v.rotation.y = s * 0.42;
      g.add(v);

      for (var k = 0; k < 4; k++) {
        var chuang = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.05, 0.14), guangH);
        chuang.position.set(s * (0.6 - k * 0.03), 0.3, -0.85 + k * 0.52);
        g.add(chuang);
      }

      var fuDeng = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 1.6), guang);
      fuDeng.position.set(s * 0.3, -0.06, 0.2);
      g.add(fuDeng);

      var wei = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.5), ti);
      wei.position.set(s * 0.5, 0.36, 1.95);
      wei.rotation.z = -s * 0.28;
      g.add(wei);
      var weiDeng = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), cheng);
      weiDeng.position.set(s * 0.55, 0.55, 1.95);
      weiDeng.rotation.z = -s * 0.28;
      g.add(weiDeng);
    });

    // 尾部动力舱：一块横向的厚板，把两具引擎连起来
    var dong = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.26, 0.34), an);
    dong.position.set(0, 0.2, 2.18);
    g.add(dong);
    [-1, 1].forEach(function (s) {
      var pai = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.04), cheng);
      pai.position.set(s * 0.3, 0.2, 2.36);
      g.add(pai);
    });

    // 尾部喷焰：一个会被拉长的锥体 + 一团加法混合的光球
    [-1.15, 1.15].forEach(function (x) {
      var tui = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 1, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x5ec8ff, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
      );
      tui.rotation.x = Math.PI / 2;      // 锥尖朝后
      tui.position.set(x, 0.12, 2.4);
      g.add(tui);
      yanTui.push(tui);

      var huo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: Wenli.get('glow'), color: 0x8fd8ff,
        transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.2
      }));
      huo.position.set(x, 0.12, 1.88);
      huo.scale.set(0.42, 0.42, 1);
      g.add(huo);
      yan.push(huo);
    });

    g.scale.setScalar(0.016);
    return g;
  }

  /* ---------------- 鼠标：指针锁定 + 视角控制 ---------------- */
  function shezhiShubiao() {
    canvas.addEventListener('click', function () {
      if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
        canvas.requestPointerLock();
      }
    });
    document.addEventListener('pointerlockchange', function () {
      suoding = document.pointerLockElement === canvas;
    });
    document.addEventListener('mousemove', function (e) {
      if (!suoding) return;
      shu += e.movementX;
      zong += e.movementY;
    });
  }

  /* ---------------- 手机触控：拖屏幕转向 ---------------- */
  function shezhiChumo() {
    var shang = null;
    canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        shang = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
    }, { passive: true });

    canvas.addEventListener('touchmove', function (e) {
      if (!shang || e.touches.length !== 1) return;
      var t = e.touches[0];
      shu += (t.clientX - shang.x) * 2.4;
      zong += (t.clientY - shang.y) * 2.4;
      shang = { x: t.clientX, y: t.clientY };
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchend', function () { shang = null; });

    // 右下角三个按钮
    [['qian', 'qian'], ['chong', 'chong'], ['sha', 'sha']].forEach(function (p) {
      var b = document.getElementById('btn-' + p[0]);
      if (!b) return;
      var kai = function (e) { e.preventDefault(); chumo[p[1]] = true; };
      var guan = function (e) { e.preventDefault(); chumo[p[1]] = false; };
      b.addEventListener('touchstart', kai, { passive: false });
      b.addEventListener('touchend', guan);
      b.addEventListener('touchcancel', guan);
      b.addEventListener('mousedown', kai);
      b.addEventListener('mouseup', guan);
      b.addEventListener('mouseleave', guan);
    });

    /* 左下角方向轮盘：拖到哪儿船就往哪儿匀着转，推得越远转得越快，松手回中。
       用 pointer 事件，手指和鼠标走同一套；setPointerCapture 保证手指滑出底盘
       也不会丢掉这根手指。 */
    var pan = document.getElementById('yaogan');
    var tou = pan && pan.querySelector('.yao-tou');
    if (pan && tou) {
      var zhongX = 0, zhongY = 0, ban = 42, anZhe = false;

      var baiHui = function () {
        anZhe = false;
        yao.x = 0;
        yao.y = 0;
        pan.classList.remove('zai-dong');
        tou.style.transform = '';
      };

      var tui = function (e) {
        var dx = e.clientX - zhongX;
        var dy = e.clientY - zhongY;
        var ju = Math.sqrt(dx * dx + dy * dy);
        if (ju > ban) { dx = dx / ju * ban; dy = dy / ju * ban; }   // 拖出盘外就贴着边
        yao.x = dx / ban;
        yao.y = dy / ban;
        tou.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      };

      pan.addEventListener('pointerdown', function (e) {
        var r = pan.querySelector('.yao-pan').getBoundingClientRect();
        zhongX = r.left + r.width / 2;
        zhongY = r.top + r.height / 2;
        ban = r.width * 0.36;
        anZhe = true;
        pan.classList.add('zai-dong');
        if (pan.setPointerCapture) { try { pan.setPointerCapture(e.pointerId); } catch (err) {} }
        tui(e);
        e.preventDefault();
      }, { passive: false });

      pan.addEventListener('pointermove', function (e) {
        if (!anZhe) return;
        tui(e);
        e.preventDefault();
      }, { passive: false });

      pan.addEventListener('pointerup', baiHui);
      pan.addEventListener('pointercancel', baiHui);
      // 手指滑到别处才松开时，pointerup 不一定落在盘上
      pan.addEventListener('lostpointercapture', baiHui);
    }
  }

  /* ---------------- 初始化 ---------------- */
  function init(scene, cam, cv) {
    camera = cam;
    canvas = cv;
    mesh = zaoChuan();
    scene.add(mesh);
    shezhiShubiao();
    shezhiChumo();
  }

  // 放置飞船并让它朝向某个点
  function fangzhi(pos, kan) {
    mesh.position.copy(pos);
    T.m1.lookAt(pos, kan, T.shang);
    mesh.quaternion.setFromRotationMatrix(T.m1);
    su.set(0, 0, 0);
    // 相机直接摆到位（不平滑，第一帧就得对准飞船）
    gengxinShexiangji();
  }

  /* ---------------- 键盘 ---------------- */
  function anjian(k, an) {
    jian[k] = an;
  }

  /* ---------------- 姿态回正 ---------------- */
  function fuzheng() {
    if (warp) return;
    var qian = T.v5.set(0, 0, -1).applyQuaternion(mesh.quaternion);
    T.m1.lookAt(mesh.position, T.v4.copy(mesh.position).add(qian), T.shang);
    T.q1.setFromRotationMatrix(T.m1);
    mesh.quaternion.slerp(T.q1, 0.85);
  }

  /* ---------------- 跃迁 ----------------
     注意：星球是在公转的。如果只在起飞时算一次落点，
     飞过去的时候星球早跑偏了。所以落点每帧按目标当前位置重算。 */
  function yueqian(mubiao) {
    var from = mesh.position.clone();
    var cha = new THREE.Vector3().subVectors(mubiao.pos, from);
    var ju = cha.length();
    if (ju < 1) return;

    // 停靠点尽量选在「被太阳照亮的那一侧」，
    // 否则飞过去只能看到星球的黑夜面，科普卡片也没法对照着看。
    var chaDan = cha.clone().normalize();                    // 飞船 → 星球
    var chaoRi = mubiao.pos.clone().negate().normalize();    // 星球 → 太阳
    var ce;

    if (mubiao.shuju.wei && mubiao.fu) {
      // 卫星小、离母星又近：停靠点必须落在「背对母星」那一侧，
      // 否则会停在卫星和火星中间，等于一头扎进火星里（火卫一就是这么出的事）
      var beiFu = mubiao.pos.clone().sub(mubiao.fu.pos).normalize();
      ce = beiFu.multiplyScalar(0.62).addScaledVector(chaoRi, 0.38).normalize();
    } else {
      ce = chaoRi.clone().multiplyScalar(0.82).addScaledVector(chaDan, -0.18).normalize();
    }

    gensui = null;
    // 太阳比行星大得多，停靠距离单独算；土星的环铺得很开，得站远一点才看得清整圈
    // 注意不能拿 dist === 0 当「是太阳」：卫星的 dist 也是 0，会被误判成太阳
    var shiTai = mubiao.shuju.id === 'taiyang';
    var bei = shiTai ? 2.2 : (mubiao.shuju.id === 'tuxing' ? 4.6 : 2.9);
    warp = {
      from: from,
      target: mubiao,
      dir: ce,                                             // 星球 → 停靠点
      ting: Math.max(0.45, mubiao.shuju.r * bei) + (shiTai ? 0.5 : 0.12),
      t: 0,
      dur: Math.min(3.4, 1.1 + ju / 750)
    };
    su.set(0, 0, 0);
  }

  function gengxinYueqian(dt) {
    warp.t += dt;
    var k = Math.min(1, warp.t / warp.dur);
    // easeInOutCubic：起步慢、中间快、到站前减速
    var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

    // 落点 = 目标当前位置 + 朝向太阳那侧的方向 × 停靠距离（每帧重算）
    var dao = T.v1.copy(warp.target.pos).addScaledVector(warp.dir, warp.ting);
    mesh.position.lerpVectors(warp.from, dao, e);

    // 全程朝向目标
    T.m1.lookAt(mesh.position, warp.target.pos, T.shang);
    T.q1.setFromRotationMatrix(T.m1);
    mesh.quaternion.slerp(T.q1, Math.min(1, dt * 6));

    if (k >= 1) {
      mesh.quaternion.copy(T.q1);
      gensui = { body: warp.target, last: warp.target.pos.clone() };
      warp = null;
      su.set(0, 0, 0);
    }
  }

  /* ---------------- 伴飞 ----------------
     到站之后每帧把星球的位移补给飞船，人就能稳稳停在那儿看科普。 */
  function gensuiZhi(body) {
    gensui = { body: body, last: body.pos.clone() };
  }

  /* ---------------- 碰撞：别开进星球里 ---------------- */
  function pengzhuang(list) {
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      var d = T.v4.subVectors(mesh.position, o.pos);
      var ju = d.length();
      var min = o.shuju.r * 1.35 + 0.05;
      if (ju < min && ju > 0.001) {
        d.setLength(min);
        mesh.position.copy(o.pos).add(d);
        su.multiplyScalar(0.12);
      }
    }
  }

  /* ---------------- 每帧更新 ---------------- */
  function update(dt, list) {
    if (warp) {
      gengxinYueqian(dt);
      gengxinShexiangji(dt);
      return;
    }

    // 伴飞：把目标天体这一帧的位移补给飞船，人就能相对静止地看着它
    if (gensui) {
      var dong = T.v3.subVectors(gensui.body.pos, gensui.last);
      mesh.position.add(dong);
      gensui.last.copy(gensui.body.pos);
      // 解除伴飞的门槛给个地板值：火卫一半径才 0.03，26 倍也只有 0.78，
      // 一停就超过门槛，刚锁定就掉，镜头当然会飘
      if (mesh.position.distanceTo(gensui.body.pos) > Math.max(gensui.body.shuju.r * 26, 2)) gensui = null;
    }

    // 鼠标转向：绕机身自己的轴转，滚转之后手感依然正确
    if (shu || zong) {
      mesh.rotateY(-shu * 0.0021);
      mesh.rotateX(-zong * 0.0021);
      shu = 0;
      zong = 0;
    }

    // 方向轮盘：按推杆幅度给转速，小幅微调、大幅快转（平方根曲线比线性好控）
    if (yao.x || yao.y) {
      var qing = function (v) { return (v < 0 ? -1 : 1) * Math.sqrt(Math.abs(v)); };
      mesh.rotateY(-qing(yao.x) * dt * 1.5);
      mesh.rotateX(-qing(yao.y) * dt * 1.1);
    }

    // 滚转
    if (jian['a']) mesh.rotateZ(dt * 1.3);
    if (jian['d']) mesh.rotateZ(-dt * 1.3);

    // 方向键也能转向：不方便锁定鼠标时用这个
    if (jian['arrowleft']) mesh.rotateY(dt * 1.1);
    if (jian['arrowright']) mesh.rotateY(-dt * 1.1);
    if (jian['arrowup']) mesh.rotateX(dt * 1.1);
    if (jian['arrowdown']) mesh.rotateX(-dt * 1.1);

    var qian = T.v1.set(0, 0, -1).applyQuaternion(mesh.quaternion);
    var you = T.v2.set(1, 0, 0).applyQuaternion(mesh.quaternion);

    var jia = !!(jian['shift'] || chumo.chong);
    jiaLi = jia;
    var tui = TUI * (jia ? JIA : 1);

    if (jian['w'] || chumo.qian) su.addScaledVector(qian, tui * dt);
    if (jian['s']) su.addScaledVector(qian, -tui * 0.55 * dt);
    if (jian['q']) su.addScaledVector(you, -3 * dt);
    if (jian['e']) su.addScaledVector(you, 3 * dt);

    // 阻尼：松开油门会慢慢滑行，而不是立刻停住
    if (jian[' '] || chumo.sha) su.multiplyScalar(Math.pow(0.02, dt));
    else su.multiplyScalar(Math.pow(0.72, dt));

    var max = jia ? MAX2 : MAX1;
    if (su.length() > max) su.setLength(max);

    // 接近天体自动收油：离得越近限速越低，不然全速冲过去根本停不下来
    if (list) {
      var zuiJin = 1e9, zuiTi = null;
      for (var z = 0; z < list.length; z++) {
        var dt2 = T.v4.subVectors(mesh.position, list[z].pos).length();
        if (dt2 < zuiJin) { zuiJin = dt2; zuiTi = list[z]; }
      }
      if (zuiTi && zuiJin < 40) {
        var bian = zuiJin * 0.6 + 1.5;
        if (su.length() > bian) su.setLength(bian);
      }
    }

    mesh.position.addScaledVector(su, dt);

    // 太阳系边界，防止飞丢（柯伊伯带、奥尔特云都在里面，界画在更外层）
    if (mesh.position.length() > 12000) {
      mesh.position.setLength(12000);
      su.multiplyScalar(0.5);
    }

    pengzhuang(list);

    // 停在星球旁边就自动跟着它公转：不然读卡片的时候星球会一点点滑走，
    // 自己开过来的人会以为「位置又跑了」。一推油门就脱开
    if (gensui) {
      if (su.length() > 8) gensui = null;
    } else if (list && su.length() < 1) {
      for (var g = 0; g < list.length; g++) {
        var o = list[g];
        if (mesh.position.distanceTo(o.pos) < Math.max(o.shuju.r * 3.6, 0.7)) {
          gensui = { body: o, last: o.pos.clone() };
          break;
        }
      }
    }

    // 尾焰：油门越大喷得越长，速度越快越亮，加力时变成白蓝色
    var suDang = su.length() / MAX2;
    var kai = (jian['w'] || chumo.qian) ? (jia ? 1 : 0.55) : 0.06;
    var shan = 0.9 + Math.sin(performance.now() * 0.03) * 0.1;
    for (var i = 0; i < yan.length; i++) {
      var len = (0.5 + kai * 3.0 + suDang * 2.2) * shan;
      var t = yanTui[i];
      t.scale.set(1, len, 1);
      t.position.z = 1.84 + len * 0.5;
      t.material.opacity = 0.12 + kai * 0.42;
      t.material.color.setHex(jia && kai > 0.5 ? 0xa8e6ff : 0x4fb0ff);
      var m = yan[i].material;
      m.opacity += ((0.05 + kai * 0.22) - m.opacity) * Math.min(1, dt * 6);
      var s = (0.22 + kai * 0.5 + suDang * 0.22) * shan;
      yan[i].scale.set(s, s, 1);
    }

    gengxinShexiangji(dt);
  }

  /* ---------------- 第三人称相机 ----------------
     尺度很小（相机离飞船才 0.2 个单位），所以位置必须硬跟，
     一平滑就会被飞船甩开、把飞船丢出画面；要柔和只柔和旋转。 */
  function gengxinShexiangji(dt) {
    var pian = T.v1.set(0, 0.085, 0.28).applyQuaternion(mesh.quaternion);
    camera.position.copy(mesh.position).add(pian);

    // 机身滚转时，相机一起压坡度
    var shang = T.v3.set(0, 1, 0).applyQuaternion(mesh.quaternion);
    camera.up.copy(shang);

    var kan = T.v4.set(0, 0.004, -0.05).applyQuaternion(mesh.quaternion).add(mesh.position);
    T.q1.setFromRotationMatrix(T.m1.lookAt(camera.position, kan, shang));
    if (dt === undefined) camera.quaternion.copy(T.q1);
    else camera.quaternion.slerp(T.q1, 1 - Math.exp(-dt * 14));

    // 跃迁时视野拉大 + 轻微抖动
    var fov = 62 + Math.min(14, su.length() / MAX2 * 14);
    if (warp) {
      fov = 94;
      camera.position.x += (Math.random() - 0.5) * 0.008;
      camera.position.y += (Math.random() - 0.5) * 0.008;
    }
    camera.fov += (fov - camera.fov) * Math.min(1, dt ? dt * 3.5 : 1);
    camera.updateProjectionMatrix();
  }

  return {
    init: init,
    update: update,
    anjian: anjian,
    fangzhi: fangzhi,
    yueqian: yueqian,
    gensuiZhi: gensuiZhi,
    fuzheng: fuzheng,
    chuan: function () { return mesh; },
    xiangji: function () { return camera; },
    sudu: function () { return su.length(); },
    jiali: function () { return jiaLi; },
    zaiyueqian: function () { return !!warp; },
    banfei: function () { return gensui ? gensui.body.shuju.name : ''; },
    banfeiTi: function () { return gensui ? gensui.body : null; }
  };
})();
















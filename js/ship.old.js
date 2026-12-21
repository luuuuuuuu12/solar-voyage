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
  var suoding = false;                // 鼠标是否已锁定
  var yan = [];                       // 尾焰光团
  var yanTui = [];                    // 尾焰锥体（会被拉长）
  var warp = null;                    // 跃迁状态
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
     第十三轮把船换成了科幻向的截击机：六棱锥机头 + 后掠三角翼 +
     两侧引擎舱 + 翼尖小翼，机体是深蓝灰装甲、亮银色蒙皮、青色发光条。
     模型按 1 单位 ≈ 十几米来做，最后整体缩到 0.016，
     这样飞船在行星旁边才是一粒小点，比例才对。 */
  function zaoChuan() {
    var g = new THREE.Group();

    // 材质：深蓝灰装甲 / 近黑结构件 / 亮银蒙皮 / 青色发光 / 橙色警示
    // 用 Phong 不用 Standard：场景里没有环境贴图，Standard 的金属会发灰发白
    var ti = new THREE.MeshPhongMaterial({ color: 0x141c29, emissive: 0x05080d, shininess: 46, specular: 0x1a2331, side: THREE.DoubleSide });
    var an = new THREE.MeshPhongMaterial({ color: 0x06080c, emissive: 0x04060a, shininess: 36, specular: 0x0e141c, side: THREE.DoubleSide });
    var liang = new THREE.MeshPhongMaterial({ color: 0x1f2934, shininess: 120, specular: 0x3d4c59 });
    var guang = new THREE.MeshBasicMaterial({ color: 0x07323e });
    var cheng = new THREE.MeshBasicMaterial({ color: 0x9c4a18 });
    var cang = new THREE.MeshPhongMaterial({
      color: 0x04161c, emissive: 0x07505f, shininess: 130, specular: 0xc8f2ff
    });

    // 机身：六棱柱，正前方是六棱锥机头（锥尖朝 -Z）
    var shen = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 1.9, 6), ti);
    shen.rotation.x = -Math.PI / 2;
    shen.position.z = 0.05;
    g.add(shen);

    var bi = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.7, 6), ti);
    bi.rotation.x = -Math.PI / 2;
    bi.position.z = -1.75;
    g.add(bi);

    // 机头那圈亮银蒙皮，前脸不至于一片深色
    var jian0 = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.95, 6), liang);
    jian0.rotation.x = -Math.PI / 2;
    jian0.position.z = -2.12;
    g.add(jian0);

    // 机腹装甲板（比机身略宽，剪影更硬）
    var fu = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.18, 1.9), an);
    fu.position.set(0, -0.22, 0.2);
    g.add(fu);

    // 座舱：一块被压扁的泪滴形玻璃罩，嵌在机背前段
    var cang0 = new THREE.Mesh(new THREE.SphereGeometry(0.3, 22, 16), cang);
    cang0.scale.set(0.82, 0.6, 1.7);
    cang0.position.set(0, 0.24, -0.42);
    g.add(cang0);
    // 舱盖框：一圈亮银，玻璃才有「嵌在机身里」的感觉
    var kuang = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.022, 8, 26), liang);
    kuang.rotation.x = Math.PI / 2;
    kuang.scale.set(1, 1.45, 1);
    kuang.position.set(0, 0.3, -0.42);
    g.add(kuang);

    // 后掠三角翼：一个挤出的薄片，翼根宽、翼尖窄，向后斜掠
    var xing = new THREE.Shape();
    xing.moveTo(0.16, 1.15);
    xing.lineTo(1.46, -0.34);
    xing.lineTo(1.46, -0.98);
    xing.lineTo(0.16, -0.85);
    xing.closePath();
    var yiJi = new THREE.ExtrudeGeometry(xing, { depth: 0.075, bevelEnabled: false });
    yiJi.rotateX(-Math.PI / 2);

    [-1, 1].forEach(function (s) {
      var yi = new THREE.Mesh(yiJi, ti);
      yi.scale.x = s;
      yi.position.set(0, -0.02, 0.1);
      yi.rotation.z = s * 0.08;
      g.add(yi);

      // 翼根那道青色发光条
      var tiao = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.018, 0.05), guang);
      tiao.position.set(s * 0.52, 0.03, 0.02);
      g.add(tiao);

      // 翼尖小翼：向外上翻，端着一条橙色警示灯
      var xiaoyi = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.5, 0.62), an);
      xiaoyi.position.set(s * 1.44, 0.2, 0.5);
      xiaoyi.rotation.z = -s * 0.3;
      g.add(xiaoyi);
      var deng = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.5), cheng);
      deng.position.set(s * 1.51, 0.44, 0.5);
      deng.rotation.z = -s * 0.3;
      g.add(deng);

      // 翼下挂舱：一枚短舱，给剪影加厚度
      var gua = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.62, 4, 10), an);
      gua.rotation.x = Math.PI / 2;
      gua.position.set(s * 0.95, -0.16, 0.28);
      g.add(gua);
      var guaDeng = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), guang);
      guaDeng.position.set(s * 0.95, -0.16, -0.16);
      g.add(guaDeng);
    });

    // 引擎舱：两侧各一个短筒，尾部是喷口（喷口留在 z≈1.85，尾焰逻辑靠这个位置）
    [-0.47, 0.47].forEach(function (x) {
      var yq = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 1.3, 12), an);
      yq.rotation.x = Math.PI / 2;
      yq.position.set(x, -0.08, 1.05);
      g.add(yq);

      // 筒身上的两道散热环
      [0.7, 1.2].forEach(function (z) {
        var huan = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.02, 8, 20), an);
        huan.position.set(x, -0.08, z);
        g.add(huan);
      });

      // 喷口外圈 + 发光盘
      var kou = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.035, 8, 20), ti);
      kou.position.set(x, -0.08, 1.76);
      g.add(kou);
      var pen = new THREE.Mesh(new THREE.CircleGeometry(0.15, 18), guang);
      pen.position.set(x, -0.08, 1.78);
      g.add(pen);

      // 引擎舱与机身的连接臂
      var bi0 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.7), ti);
      bi0.position.set(x * 0.75, -0.06, 0.85);
      g.add(bi0);
    });

    // 垂尾：一片后掠的立尾，顶端一点青灯
    var weiShape = new THREE.Shape();
    weiShape.moveTo(0, 0);
    weiShape.lineTo(0.46, 0);
    weiShape.lineTo(0.46, 0.2);
    weiShape.lineTo(0.06, 0.56);
    weiShape.closePath();
    var weiJi = new THREE.ExtrudeGeometry(weiShape, { depth: 0.06, bevelEnabled: false });
    weiJi.rotateY(Math.PI / 2);
    var wei = new THREE.Mesh(weiJi, ti);
    wei.position.set(-0.03, 0.2, 1.22);
    g.add(wei);
    var weiDeng = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), guang);
    weiDeng.position.set(0, 0.78, 1.3);
    g.add(weiDeng);

    // 机背脊线：一块从前舱一直拉到尾巴的凸起，正面看才有厚度
    var ji = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 1.5), ti);
    ji.position.set(0, 0.16, 0.62);
    g.add(ji);

    // 机背中线的橙色检修条：深色机身里的一点暖色
    var jianXiu = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 1.2), cheng);
    jianXiu.position.set(0, 0.09, 0.62);
    g.add(jianXiu);

    // 两侧腰线的青色灯带：远处也能一眼看出机身的朝向和滚转
    [-1, 1].forEach(function (s) {
      var yao = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 1.5), guang);
      yao.position.set(s * 0.3, 0.02, 0.1);
      yao.rotation.z = -s * 0.12;
      g.add(yao);
    });

    // 尾部喷焰：一个会被拉长的锥体 + 一团加法混合的光球
    [-0.47, 0.47].forEach(function (x) {
      var tui = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 1, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x5ec8ff, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        })
      );
      tui.rotation.x = Math.PI / 2;      // 锥尖朝后
      tui.position.set(x, -0.08, 2.4);
      g.add(tui);
      yanTui.push(tui);

      var huo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: Wenli.get('glow'), color: 0x8fd8ff,
        transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.2
      }));
      huo.position.set(x, -0.08, 1.88);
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
    zaiyueqian: function () { return !!warp; },
    banfei: function () { return gensui ? gensui.body.shuju.name : ''; },
    banfeiTi: function () { return gensui ? gensui.body : null; }
  };
})();







/* ===========================================================
   ui.js —— 界面层
   包括：顶部数据、星球名称标签、左下俯视星图、右侧科普卡片、
        底部跃迁航线、操作说明。
   3D 场景负责「看」，这里负责「读」，两者靠每帧传入的状态同步。
   =========================================================== */

var Jiemian = (function () {

  var yuan = {};        // 缓存的 DOM 元素
  var anniu = [];       // 底部航线按钮
  var dqId = null;      // 当前科普卡片显示的是谁
  var guanbiId = null;  // 用户手动关掉的卡片，离开范围前不再自动弹出
  var xd, xctx;         // 星图 canvas 与画布上下文

  var T1 = new THREE.Vector3();
  var T2 = new THREE.Vector3();
  var T3 = new THREE.Vector3();
  var T4 = new THREE.Vector3();

  var MAXJU = 12000;     // 场景边界，用来做星图缩放基准

  /* ---------------- 初始化 ---------------- */
  function init(list, hui) {
    yuan = {
      sudu: document.getElementById('sudu'),
      mubiao: document.getElementById('mubiao'),
      juli: document.getElementById('juli'),
      zhenlv: document.getElementById('zhenlv'),
      panel: document.getElementById('panel'),
      pName: document.getElementById('p-name'),
      pEn: document.getElementById('p-en'),
      pLei: document.getElementById('p-lei'),
      pAu: document.getElementById('p-au'),
      pQiyuan: document.getElementById('p-qiyuan'),
      pTedian: document.getElementById('p-tedian'),
      pShuju: document.getElementById('p-shuju'),
      pLeng: document.getElementById('p-leng'),
      pClose: document.getElementById('p-close'),
      hangxian: document.getElementById('hangxian'),
      bangzhu: document.getElementById('bangzhu')
    };

    xd = document.getElementById('xiaoditu');
    xctx = xd.getContext('2d');

    // 生成底部航线按钮
    list.forEach(function (o, i) {
      var b = document.createElement('button');
      b.innerHTML = '<i>' + (i + 1) + '</i>' + o.shuju.name;
      b.setAttribute('data-id', o.shuju.id);
      b.addEventListener('click', function () {
        if (hui && hui.yueqian) hui.yueqian(i);
      });
      yuan.hangxian.appendChild(b);
      anniu.push(b);
    });

    yuan.pClose.addEventListener('click', function () {
      guanbiId = dqId;
      hide();
    });
  }

  /* ---------------- 顶栏数据 ---------------- */
  function hud(sudu, o, ju) {
    yuan.sudu.textContent = Math.round(sudu);
    if (o) {
      yuan.mubiao.textContent = o.shuju.name;
      // 距离按该天体的真实半径换算成公里：靠近它的时候读数是准的
      var gongli = ju * (o.shuju.rKm / o.shuju.r);
      yuan.juli.textContent = gongli >= 1e8
        ? (gongli / 1e8).toFixed(2) + ' 亿公里'
        : (gongli >= 1e4 ? Math.round(gongli / 1e4) + ' 万公里' : Math.round(gongli) + ' 公里');
    } else {
      yuan.mubiao.textContent = '—';
      yuan.juli.textContent = '—';
    }
  }

  function fps(v, hua) {
    yuan.zhenlv.textContent = Math.round(v);
    var h = document.getElementById('huizhi');
    if (h && hua !== undefined) h.textContent = hua;
  }

  /* ---------------- 星球名称标签 ---------------- */
  function biaoqian(camera, list) {
    var w = window.innerWidth, h = window.innerHeight;
    for (var i = 0; i < list.length; i++) {
      var o = list[i], el = o.bq;
      var ju = o.pos.distanceTo(camera.position);
      T2.copy(o.pos).project(camera);

      // 卫星只有凑近才显示名字，不然满屏都是小标签
      if (T2.z > 1 || ju > 9000 || (o.shuju.wei && ju > 150) || Math.abs(T2.x) > 1.5 || Math.abs(T2.y) > 1.5) {
        el.style.display = 'none';
        continue;
      }

      var x = (T2.x * 0.5 + 0.5) * w;
      var y = (-T2.y * 0.5 + 0.5) * h;

      // 被更近的大天体挡住时不挂标签，否则标签会浮在星球表面上
      var zhe = false;
      for (var j = 0; j < list.length; j++) {
        var qian = list[j];
        if (qian === o || qian.shuju.r < 0.15) continue;
        var juQian = qian.pos.distanceTo(camera.position);
        if (ju <= juQian) continue;
        T3.copy(qian.pos).project(camera);
        if (T3.z >= 1) continue;
        var sx = (T3.x * 0.5 + 0.5) * w, sy = (-T3.y * 0.5 + 0.5) * h;
        var rQian = qian.shuju.r / juQian * (h * 0.5) / Math.tan(camera.fov * Math.PI / 360);
        var dx = x - sx, dy = y - sy;
        if (dx * dx + dy * dy < rQian * rQian * 0.94) { el.style.display = 'none'; zhe = true; break; }
      }
      if (zhe) { zhe = false; continue; }

      // 把「球心」和「球顶」都投影到屏幕上，两点距离就是星球在屏幕上的半径
      T3.copy(o.pos).add(T4.set(0, o.shuju.r, 0)).project(camera);
      var ry = Math.abs((-T3.y * 0.5 + 0.5) * h - y);

      el.style.display = 'block';
      el.style.left = x.toFixed(1) + 'px';
      el.style.top = (y - ry - 14).toFixed(1) + 'px';
      el.style.opacity = ju > 5200 ? '0.3' : '1';
    }
  }

  /* ---------------- 左下角星图 ---------------- */
  function xingtu(shipPos, shipDir, list, mubiao) {
    var w = xd.width, h = xd.height;
    var cx = w / 2, cy = h / 2;
    xctx.clearRect(0, 0, w, h);

    // 使用对数压缩，否则水星、金星、地球会挤在圆心
    var k = 168 / Math.log(1 + MAXJU / 40);
    function rmap(d) { return Math.log(1 + Math.max(0, d) / 40) * k; }

    // 外圈
    xctx.strokeStyle = 'rgba(110,231,255,0.12)';
    xctx.lineWidth = 1;
    xctx.beginPath();
    xctx.arc(cx, cy, 168, 0, Math.PI * 2);
    xctx.stroke();

    // 轨道
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.shuju.dist <= 0) continue;
      xctx.strokeStyle = 'rgba(63,127,168,0.32)';
      xctx.beginPath();
      xctx.arc(cx, cy, rmap(o.shuju.dist), 0, Math.PI * 2);
      xctx.stroke();
    }

    // 天体
    for (var j = 0; j < list.length; j++) {
      var b = list[j];
      if (b.shuju.dist <= 0) continue;
      var rr = rmap(b.shuju.dist);
      var x = cx + Math.cos(b.jiao) * rr;
      var y = cy + Math.sin(b.jiao) * rr;
      var shi = mubiao && mubiao.shuju.id === b.shuju.id;
      xctx.fillStyle = '#' + ('000000' + b.shuju.se.toString(16)).slice(-6);
      xctx.beginPath();
      xctx.arc(x, y, shi ? 6 : 3.4, 0, Math.PI * 2);
      xctx.fill();
      if (shi) {
        xctx.strokeStyle = 'rgba(110,231,255,0.9)';
        xctx.beginPath();
        xctx.arc(x, y, 11, 0, Math.PI * 2);
        xctx.stroke();
      }
    }

    // 太阳
    var gu = xctx.createRadialGradient(cx, cy, 0, cx, cy, 12);
    gu.addColorStop(0, 'rgba(255,220,150,1)');
    gu.addColorStop(1, 'rgba(255,180,87,0)');
    xctx.fillStyle = gu;
    xctx.beginPath();
    xctx.arc(cx, cy, 12, 0, Math.PI * 2);
    xctx.fill();

    // 飞船
    var sr = rmap(shipPos.length());
    var ang = Math.atan2(shipPos.z, shipPos.x);
    var sx = cx + Math.cos(ang) * sr;
    var sy = cy + Math.sin(ang) * sr;
    var hd = Math.atan2(shipDir.z, shipDir.x);

    xctx.save();
    xctx.translate(sx, sy);
    xctx.rotate(hd);
    xctx.fillStyle = '#ffb457';
    xctx.shadowColor = '#ffb457';
    xctx.shadowBlur = 8;
    xctx.beginPath();
    xctx.moveTo(8, 0);
    xctx.lineTo(-5, 5);
    xctx.lineTo(-5, -5);
    xctx.closePath();
    xctx.fill();
    xctx.restore();
  }

  /* ---------------- 科普卡片 ---------------- */
  function tianPanel(d) {
    yuan.pName.textContent = d.name;
    yuan.pEn.textContent = d.en;
    yuan.pLei.textContent = d.lei;
    yuan.pAu.textContent = d.au > 0 ? '距日 ' + d.au.toFixed(2) + ' AU' : (d.fu ? '绕' + d.fu + '运行' : '太阳系中心');
    yuan.pQiyuan.textContent = d.qiyuan;
    yuan.pTedian.textContent = d.tedian;
    yuan.pLeng.textContent = d.leng;

    var html = '';
    for (var i = 0; i < d.shuju.length; i++) {
      html += '<div><dt>' + d.shuju[i][0] + '</dt><dd>' + d.shuju[i][1] + '</dd></div>';
    }
    yuan.pShuju.innerHTML = html;
  }

  function hide() {
    yuan.panel.classList.add('yin');
  }

  // 根据「离谁最近、有多远、开得有多快」决定卡片显示还是收起
  function kaoqin(o, ju, sudu) {
    if (guanbiId && (!o || guanbiId !== o.shuju.id)) guanbiId = null;
    // 正在开船的时候不打扰：速度降下来才把卡片推出来
    var ting = (sudu === undefined) || sudu < 4.5;
    var ying = !!(o && ting && ju < (o.shuju.wei ? o.shuju.r * 2.9 + 2.4 : o.shuju.r * 8.5) && guanbiId !== o.shuju.id);

    if (ying && dqId !== o.shuju.id) {
      tianPanel(o.shuju);
      dqId = o.shuju.id;
      yuan.panel.classList.remove('yin');
    } else if (!ying && dqId) {
      hide();
      dqId = null;
    }
  }

  /* ---------------- 航线高亮 ---------------- */
  function setActive(id) {
    for (var i = 0; i < anniu.length; i++) {
      if (anniu[i].getAttribute('data-id') === id) anniu[i].classList.add('on');
      else anniu[i].classList.remove('on');
    }
  }

  function navSuoding(kaiguan) {
    for (var i = 0; i < anniu.length; i++) anniu[i].disabled = !!kaiguan;
  }

  /* ---------------- 操作说明 ---------------- */
  function toggleHelp() {
    yuan.bangzhu.classList.toggle('yin');
  }

  return {
    init: init,
    hud: hud,
    fps: fps,
    biaoqian: biaoqian,
    xingtu: xingtu,
    kaoqin: kaoqin,
    setActive: setActive,
    navSuoding: navSuoding,
    toggleHelp: toggleHelp
  };
})();


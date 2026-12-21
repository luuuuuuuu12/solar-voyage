/* ===========================================================
   xingqiu.js —— 天体详情页
   地址：xingqiu.html?id=diqiu   也认 xingqiu.html?id=3（按编号）
   基础信息来自 data.js / weixing.js；长文来自 xiangqing.js / xiangqing-wei.js
   =========================================================== */
(function () {
  // 顺序跟 3D 场景里的编号一致：先九颗行星，再九颗卫星
  var QUAN = XINGQIU.concat(WEIXING);

  function cha(id) {
    for (var i = 0; i < QUAN.length; i++) {
      if (QUAN[i].id === id || String(i) === id) return i;
    }
    return -1;
  }

  var can = location.search.replace(/^\?/, '');
  var pei = {};
  can.split('&').forEach(function (s) {
    var p = s.split('=');
    if (p[0]) pei[p[0]] = decodeURIComponent(p[1] || '');
  });

  var i = cha(pei.id || 'diqiu');
  if (i < 0) i = 3;                       // 参数不认识就给地球
  var d = QUAN[i];
  var liang = QUAN.length;

  var X = {};
  if (typeof XIANG !== 'undefined' && XIANG[d.id]) X = XIANG[d.id];
  else if (typeof XIANG_WEI !== 'undefined' && XIANG_WEI[d.id]) X = XIANG_WEI[d.id];

  function $(id) { return document.getElementById(id); }
  function hao(n) { return n < 10 ? '0' + n : '' + n; }

  /* ---------- 某一段没内容就把整节连目录一起收起来 ---------- */
  function xie(qiang, wen) {
    var el = $(qiang);
    if (!el) return;
    if (wen) { el.textContent = wen; return; }
    var jie = el.closest('section');
    if (jie && jie.id) {
      jie.style.display = 'none';
      var mu = document.querySelector('.mu a[href="#' + jie.id + '"]');
      if (mu) mu.style.display = 'none';
    }
  }

  /* ---------- 文字 ---------- */
  document.title = d.name + ' · 太阳系航行';
  $('hao').textContent = '天体 ' + hao(i + 1);
  $('hao-ding').textContent = hao(i + 1) + ' / ' + liang;
  $('ming').textContent = d.name;
  $('ying').textContent = d.en || '';
  $('lei').textContent = d.lei || '';
  $('qiyuan').textContent = d.qiyuan || '';
  $('leng').textContent = d.leng || '';

  if (X.lead) $('lead').textContent = X.lead;
  else $('lead').style.display = 'none';

  xie('dao', X.dao);
  xie('nei-bu', X.nei);
  xie('qi', X.qi);
  xie('wei', X.wei);
  xie('wen', X.wen);

  // 副标题：距离 + 直径。卫星没有 AU，就说绕谁转
  var fu = [];
  if (d.au) fu.push('离太阳 ' + d.au.toFixed(2) + ' AU');
  if (d.of) {
    for (var m = 0; m < XINGQIU.length; m++) {
      if (XINGQIU[m].id === d.of) fu.push('绕着' + XINGQIU[m].name + '转');
    }
  }
  if (d.rKm) fu.push('直径 ' + (d.rKm >= 10000 ? (d.rKm * 2 / 10000).toFixed(2) + ' 万公里' : (d.rKm * 2) + ' 公里'));
  $('yin').textContent = fu.join(' · ');

  /* ---------- 关键数据：行星是 shuju（6 条），卫星是 sj（4 条） ---------- */
  var shu = d.shuju || d.sj || [];
  var kuang = $('shu-lie');
  shu.forEach(function (tiao) {
    var ka = document.createElement('div');
    ka.className = 'shu-ka';
    var a = document.createElement('em');
    a.textContent = tiao[0];
    var b = document.createElement('b');
    b.textContent = tiao[1];
    ka.appendChild(a);
    ka.appendChild(b);
    kuang.appendChild(ka);
  });
  // 卫星只有 4 条关键数据，两行更整齐
  if (shu.length <= 4) kuang.style.gridTemplateColumns = 'repeat(2, 1fr)';

  /* ---------- 完整物理参数 ---------- */
  // 和地球比一下：参数表里一串数字，不如「地球的 0.53 倍」直观。
  // 只换算认识单位的几项，认不出来就不加，不硬凑。
  var DIQIU = {
    zhi: 12742, ban: 6371, zhong: 9.81, mi: 5.51, tao: 11.19, nian: 365.25, ri: 23.934
  };
  function biDui(ming, zhi) {
    var n = parseFloat(String(zhi).replace(/[^\d.\-]/g, ''));
    if (!isFinite(n) || n <= 0) return '';
    var b = 0;
    if (ming.indexOf('直径') >= 0 && /公里/.test(zhi)) b = n / DIQIU.zhi;
    else if (ming.indexOf('半径') >= 0 && /公里/.test(zhi)) b = n / DIQIU.ban;
    else if (/重力/.test(ming) && /(米|m)\s*\/?\s*(秒|s)/i.test(zhi)) b = n / DIQIU.zhong;
    else if (/密度/.test(ming)) b = n / DIQIU.mi;
    else if (/逃逸速度/.test(ming)) b = n / DIQIU.tao;
    else if (/公转周期/.test(ming)) {
      var nian = /年/.test(zhi) ? parseFloat(zhi) : (/天/.test(zhi) ? n / 365.25 : 0);
      if (nian > 0) b = nian;
    } else if (/自转周期/.test(ming)) {
      if (/小时/.test(zhi)) b = n / DIQIU.ri;
      else if (/天/.test(zhi)) b = n * 24 / DIQIU.ri;
    }
    if (!b || Math.abs(b - 1) < 0.005) return '';
    return '地球的 ' + (b >= 10 ? b.toFixed(0) : b >= 1 ? b.toFixed(2) : b.toFixed(2)) + ' 倍';
  }

  if (X.biao && X.biao.length) {
    var ge = $('biao-ge');
    X.biao.forEach(function (hang) {
      var k = document.createElement('div');
      k.className = 'biao-hang';
      var a = document.createElement('span');
      a.className = 'biao-yao';
      a.textContent = hang[0];
      var b = document.createElement('span');
      b.className = 'biao-zhi';
      b.textContent = hang[1];
      var bb = d.id === 'diqiu' ? '' : biDui(hang[0], hang[1]);
      if (bb) {
        var i0 = document.createElement('i');
        i0.className = 'bi';
        i0.textContent = bb;
        b.appendChild(i0);
      }
      k.appendChild(a);
      k.appendChild(b);
      ge.appendChild(k);
    });
  } else {
    var jie = $('p-biao');
    jie.style.display = 'none';
    var mu0 = document.querySelector('.mu a[href="#p-biao"]');
    if (mu0) mu0.style.display = 'none';
  }

  /* ---------- 探测史 ---------- */
  if (X.tan && X.tan.length) {
    var ul = $('shi');
    X.tan.forEach(function (tiao, n) {
      var li = document.createElement('li');
      var t = document.createElement('b');
      t.textContent = tiao[0];
      var s = document.createElement('span');
      s.textContent = tiao[1];
      li.appendChild(t);
      li.appendChild(s);
      if (n === X.tan.length - 1) li.className = 'shi-mo';
      ul.appendChild(li);
    });
  } else {
    var jie2 = $('p-06');
    jie2.style.display = 'none';
    var mu1 = document.querySelector('.mu a[href="#p-06"]');
    if (mu1) mu1.style.display = 'none';
  }

  /* ---------- 参考文献 ---------- */
  if (X.yuan && X.yuan.length && typeof CANKAO !== 'undefined') {
    var ol = $('cankao-lie');
    var shu0 = 0;
    var ji = [];
    X.yuan.forEach(function (n) {
      var c = CANKAO[n];
      if (!c) return;
      shu0++;
      var li = document.createElement('li');
      var hao0 = document.createElement('i');
      hao0.className = 'ck-hao';
      hao0.textContent = '[' + shu0 + ']';
      var wen0 = document.createElement('span');
      wen0.innerHTML = '';
      var a0 = document.createElement('span');
      a0.textContent = c.a + '. ';
      var t0 = document.createElement('span');
      t0.className = 'ck-ti';
      t0.textContent = c.t + '. ';
      var y0 = document.createElement('span');
      y0.textContent = c.y + '. ';
      wen0.appendChild(a0);
      wen0.appendChild(t0);
      wen0.appendChild(y0);
      if (/^https?:/.test(c.u)) {
        var lk = document.createElement('a');
        lk.className = 'ck-u';
        lk.href = c.u;
        lk.target = '_blank';
        lk.rel = 'noopener';
        lk.textContent = c.u;
        wen0.appendChild(lk);
      } else {
        var p0 = document.createElement('span');
        p0.className = 'ck-u';
        p0.textContent = c.u;
        wen0.appendChild(p0);
      }
      li.appendChild(hao0);
      li.appendChild(wen0);
      ol.appendChild(li);
      ji.push({ n: shu0, g: n });
    });
    if (!shu0) $('p-cankao').style.display = 'none';

    // 每条文献归到它真正讲的那一节，在节末标出编号，读者不用来回翻
    // （下标 = CANKAO 里的顺序：0 数据表 1 任务页 2 命名 3 大碰撞 4 木星磁场 5 木卫二海洋 6 木卫三磁场
    //   7 旅行者2天王星 8 旅行者2海王星 9 海卫一喷流 10 土卫六大气 11 朱诺木星内部 12 信使号
    //   13 金星气候 14 火星盖尔 15 MAVEN 16 水星表面 17 木卫一喷发）
    var GUI_SHU = {
      0: ['p-02', 'p-biao'], 1: ['p-06'], 2: ['p-03'], 3: ['p-01'], 4: ['p-03'],
      5: ['p-03'], 6: ['p-03'], 7: ['p-06'], 8: ['p-06'], 9: ['p-04'], 10: ['p-04'],
      11: ['p-03'], 12: ['p-06'], 13: ['p-04'], 14: ['p-03'], 15: ['p-04'],
      16: ['p-03'], 17: ['p-04']
    };
    var gui = {};
    ji.forEach(function (o) {
      (GUI_SHU[o.g] || []).forEach(function (sid) {
        if (!gui[sid]) gui[sid] = [];
        if (gui[sid].indexOf(o.n) < 0) gui[sid].push(o.n);
      });
    });
    Object.keys(gui).forEach(function (sid) {
      var jie0 = $(sid);
      if (!jie0 || jie0.style.display === 'none') return;
      var p1 = document.createElement('p');
      p1.className = 'yin-zhu';
      p1.textContent = '本节来源';
      gui[sid].forEach(function (n0) {
        var a1 = document.createElement('a');
        a1.href = '#p-cankao';
        a1.textContent = '[' + n0 + ']';
        p1.appendChild(a1);
      });
      jie0.appendChild(p1);
    });
  } else {
    $('p-cankao').style.display = 'none';
    var mu2 = document.querySelector('.mu a[href="#p-cankao"]');
    if (mu2) mu2.style.display = 'none';
  }

  /* ---------- 球：真 3D 球体，转不动就退回原来那张贴图 ---------- */
  var qiu = $('qiu');
  if (d.id === 'taiyang') qiu.className = 'qiu taiyang';

  function shangTu(url) {
    if (!url) return;
    qiu.hidden = false;
    $('qiu3d').style.display = 'none';
    qiu.style.backgroundImage = 'radial-gradient(circle at 33% 27%, rgba(255,255,255,0.20), rgba(255,255,255,0) 46%), url(' + url + ')';
  }

  if (!window.Qiu3D || !Qiu3D.kai(d)) {
    if (d.tex === 'earth') {
      // 地球那张 day 图单独一个文件，用到才加载，别拖慢别的页面
      var sc = document.createElement('script');
      sc.src = 'js/textures-earth.js';
      sc.onload = function () {
        if (typeof DIQIU_TU !== 'undefined' && DIQIU_TU.day) shangTu(DIQIU_TU.day);
      };
      document.head.appendChild(sc);
    } else if (window.Qiu3D && Qiu3D.tu) {
      // 卫星用的是行星贴图（月球单独有一张 moon），拿不到就退回月球的
      Qiu3D.tu(d.tex === 'yueqiu' ? 'moon' : d.tex, shangTu);
    }
  }

  /* ---------- 位置标尺：按真实 AU，0 → 海王星 30.06 ---------- */
  var HAI = 30.06;
  if (d.au) {
    var bai = Math.min(100, d.au / HAI * 100);
    $('wei-dian').style.left = bai + '%';
    var biao = $('wei-biao');
    biao.style.left = bai + '%';
    biao.textContent = d.name + ' ' + d.au.toFixed(2) + ' AU';
  } else {
    $('wei-kuang').style.display = 'none';
  }

  /* ---------- 去 3D 里看它：带上编号，首页会自己跃迁 ---------- */
  $('qu3d').href = 'index.html?go=' + i;

  /* ---------- 上一个 / 下一个 ---------- */
  var qian = QUAN[(i - 1 + liang) % liang];
  var hou = QUAN[(i + 1) % liang];
  $('shang').href = 'xingqiu.html?id=' + qian.id;
  $('shang').querySelector('b').textContent = qian.name;
  $('xiayige').href = 'xingqiu.html?id=' + hou.id;
  $('xiayige').querySelector('b').textContent = hou.name;
})();

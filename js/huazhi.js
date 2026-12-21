/* ===========================================================
   huazhi.js —— 画质档位
   高：像素比 2.0 + 泛光 + 球体 全段（128×80 / 96×64）
   中：像素比 1.2 + 泛光 + 球体 64 段
   低：像素比 1.0 + 关泛光 + 球体 40 段
   先按机器猜一个，再让用户自己切；选了记在本地，下次打开还是这个档。
   =========================================================== */
var Huazhi = (function () {
  var MING = ['高', '中', '低'];
  var BI = [2.0, 1.2, 1.0];
  var SHUOMING = [
    '球体 全段数 · 星点 100% · 大气 开 · 泛光 开',
    '球体 64 段 · 星点 72% · 大气 开 · 泛光 开',
    '球体 32 段 · 星点 35% · 大气 关 · 泛光 关'
  ];

  function ziDong() {
    var he = navigator.hardwareConcurrency || 4;
    var r = '';
    try {
      var c = document.createElement('canvas');
      var g = c.getContext('webgl') || c.getContext('experimental-webgl');
      var e = g && g.getExtension('WEBGL_debug_renderer_info');
      if (e) r = g.getParameter(e.UNMASKED_RENDERER_WEBGL) || '';
    } catch (e1) {}
    // 手机/核显先降一档，独显台式机给满。
    // 以前手机直接判到「低」（32 段、没大气、没泛光），跟详情页那颗球差太远，
    // 所以手机只降到「中」，真跑不动的再自己按 P 往下切。
    if (/Mali|Adreno|PowerVR/i.test(r)) return 1;
    if (/Intel\(R\) HD Graphics 4/i.test(r) || he <= 2) return 2;
    if (he <= 4) return 1;
    return 0;
  }

  var k = null;
  try {
    var s = localStorage.getItem('huazhi');
    if (s !== null) k = parseInt(s, 10);
  } catch (e2) {}
  // null >= 0 是 true，所以这里不能用大小比较，得明确认 0/1/2
  if (!(k === 0 || k === 1 || k === 2)) k = ziDong();

  function she(n) {
    k = Math.max(0, Math.min(2, n));
    try { localStorage.setItem('huazhi', k); } catch (e3) {}
    document.documentElement.setAttribute('data-huazhi', k);
    var b = document.getElementById('btn-huazhi');
    if (b) b.textContent = '画质 ' + MING[k];
    tiShi();
    if (Huazhi.gao) Huazhi.gao(k);
  }

  var o = {
    dengji: function () { return k; },
    ming: function () { return MING[k]; },
    bi: function () { return BI[k]; },
    she: she,
    xia: function () { she((k + 1) % 3); },
    tishiShe: function (wen) {       // 借这一条提示条报别的事（比如截图已保存）
      var d = document.createElement('div');
      d.className = 'hz-tishi';
      var s = document.createElement('span');
      s.textContent = wen;
      d.appendChild(s);
      document.body.appendChild(d);
      setTimeout(function () { d.className = 'hz-tishi out'; }, 1700);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2400);
    },
    gao: null            // 页面自己接：档位变了要重设什么
  };
  document.documentElement.setAttribute('data-huazhi', k);

  /* 切完给一行提示，写明这一档到底改了什么，免得看着像只换了个名字 */
  function tiShi() {
    var d = document.createElement('div');
    d.className = 'hz-tishi';
    var b = document.createElement('b');
    b.textContent = '画质 ' + MING[k];
    var s = document.createElement('span');
    s.textContent = SHUOMING[k];
    d.appendChild(b);
    d.appendChild(s);
    document.body.appendChild(d);
    setTimeout(function () { d.className = 'hz-tishi out'; }, 1700);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2400);
  }

  /* 顶栏那个「画质 高」按钮：点一下切一档 */
  function gua() {
    var b = document.getElementById('btn-huazhi');
    if (!b) return;
    b.textContent = '画质 ' + MING[k];
    b.onclick = function () {
      o.xia();
      // 详情页球体的段数是建模时定死的，改档得重来一遍
      if (document.getElementById('qiu3d')) {
        setTimeout(function () { location.reload(); }, 900);
      }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', gua);
  else gua();

  return o;
})();

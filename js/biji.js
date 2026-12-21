/* ===========================================================
   biji.js —— 我的观测笔记
   覆盖的课程点：form / label / select / textarea / 自定义校验 /
   submit 事件与 preventDefault / DOM 生成 / 事件委托 / localStorage / JSON / Date
   数据只存在本机浏览器里，不上传、不联网。
   =========================================================== */
(function () {
  var kuang = document.getElementById('bj-form');
  if (!kuang) return;

  var KUANG = document.getElementById('bj-lie');
  var WEN = document.getElementById('bj-wen');
  var LAI = document.getElementById('bj-lai');
  var CUO = document.getElementById('bj-cuo');
  var TIP = document.getElementById('bj-tip');
  var SHU = document.getElementById('bj-shu');
  var ZUI = 200;                      // 一条最多 200 字
  var KEY = 'biji';

  /* 地址里的天体 id：?id=diqiu 或 ?id=3，和 xingqiu.js 用的是同一套 */
  var pei = {};
  location.search.replace(/^\?/, '').split('&').forEach(function (s) {
    var p = s.split('=');
    if (p[0]) pei[p[0]] = decodeURIComponent(p[1] || '');
  });
  var id = pei.id || 'diqiu';

  /* ---------- 存取：读坏了就当空的，别让页面卡死 ---------- */
  function du() {
    try {
      var o = JSON.parse(localStorage.getItem(KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }
  function cun(o) {
    try {
      localStorage.setItem(KEY, JSON.stringify(o));
      return true;
    } catch (e) {
      return false;                   // 隐私模式或存满了
    }
  }

  function shiJian(t) {
    var d = new Date(t);
    function l(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '-' + l(d.getMonth() + 1) + '-' + l(d.getDate()) +
      ' ' + l(d.getHours()) + ':' + l(d.getMinutes());
  }

  /* ---------- 提示：一处红字报错，一处灰字报状态 ---------- */
  function cuo(wen) {
    CUO.textContent = wen || '';
    WEN.setAttribute('aria-invalid', wen ? 'true' : 'false');
    kuang.classList.toggle('cuo', !!wen);
  }
  function tiShi(wen) {
    TIP.textContent = wen || '';
  }

  /* ---------- 字数 ---------- */
  function ziShu() {
    var n = WEN.value.trim().length;
    SHU.textContent = n + ' / ' + ZUI;
    SHU.classList.toggle('man', n > ZUI);
  }

  /* ---------- 校验：空、太长、全是空格 ---------- */
  function jiao() {
    var w = WEN.value.trim();
    if (!w) { cuo('写两句再存，空的存进去没意义。'); WEN.focus(); return null; }
    if (w.length > ZUI) { cuo('太长了，压到 ' + ZUI + ' 字以内（现在 ' + w.length + ' 字）。'); WEN.focus(); return null; }
    cuo('');
    return w;
  }

  /* ---------- 列表 ---------- */
  function hua() {
    var quan = du();
    var wo = quan[id] || [];
    KUANG.innerHTML = '';
    if (!wo.length) {
      var kong = document.createElement('li');
      kong.className = 'bj-kong';
      kong.textContent = '还没有笔记。上面写第一条。';
      KUANG.appendChild(kong);
      return;
    }
    // 新的在上
    wo.slice().reverse().forEach(function (tiao, k) {
      var n = wo.length - 1 - k;
      var li = document.createElement('li');
      li.className = 'bj-tiao';

      var tou = document.createElement('p');
      tou.className = 'bj-tou';
      var lai = document.createElement('b');
      lai.textContent = tiao.l || '笔记';
      var shi = document.createElement('span');
      shi.textContent = shiJian(tiao.t);
      tou.appendChild(lai);
      tou.appendChild(shi);

      var wen = document.createElement('p');
      wen.className = 'bj-wen';
      wen.textContent = tiao.w;

      var shan = document.createElement('button');
      shan.type = 'button';
      shan.className = 'bj-shan';
      shan.setAttribute('data-shan', n);
      shan.setAttribute('aria-label', '删除这条笔记');
      shan.textContent = '删除';

      li.appendChild(tou);
      li.appendChild(wen);
      li.appendChild(shan);
      KUANG.appendChild(li);
    });
  }

  /* ---------- 提交 ---------- */
  kuang.addEventListener('submit', function (e) {
    e.preventDefault();               // 不刷新页面，自己处理
    var w = jiao();
    if (!w) return;
    var quan = du();
    if (!quan[id]) quan[id] = [];
    quan[id].push({ t: Date.now(), w: w, l: LAI.value });
    if (!cun(quan)) {
      cuo('这台浏览器不让存（可能是隐私模式），换个窗口再试。');
      return;
    }
    kuang.reset();
    ziShu();
    hua();
    tiShi('已存到本机，这颗天体一共 ' + quan[id].length + ' 条。');
  });

  /* 清空按钮：只清表单，不动已存的 */
  kuang.addEventListener('reset', function () {
    setTimeout(function () { cuo(''); ziShu(); tiShi(''); }, 0);
  });

  WEN.addEventListener('input', function () { ziShu(); if (CUO.textContent) cuo(''); });

  /* ---------- 删除：事件委托，一个监听管所有条目 ---------- */
  KUANG.addEventListener('click', function (e) {
    var b = e.target.closest('[data-shan]');
    if (!b) return;
    var n = parseInt(b.getAttribute('data-shan'), 10);
    var quan = du();
    if (!quan[id] || !quan[id][n]) return;
    quan[id].splice(n, 1);
    if (!quan[id].length) delete quan[id];
    cun(quan);
    hua();
    tiShi('删掉了一条。');
  });

  ziShu();
  hua();
})();

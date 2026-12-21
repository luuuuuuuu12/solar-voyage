/* ===========================================================
   wuzhangai.js —— 弹层的可访问性（无障碍）
   做四件事：
   1) 弹层打开时标成对话框（role="dialog" + aria-modal + aria-label）
   2) 把焦点移进去，关闭后还原到原来的按钮
   3) Tab / Shift+Tab 在弹层内部循环，不会跑到背后看不见的地方
   4) 不在 JS 里改任何原逻辑：只观察 class="yin" 的有无
   =========================================================== */
(function () {
  var KUANG = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function keJian(e) {
    if (e.offsetParent === null) return false;
    var s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity || '1') > 0.05;
  }

  function lie(t) {
    return Array.prototype.filter.call(t.querySelectorAll(KUANG), keJian);
  }

  function ming(t) {
    var h = t.querySelector('h1, h2, h3');
    if (h) {
      // 标题里常带一行英文（<span>CATALOG</span>），只取前半段中文
      var s = h.firstChild && h.firstChild.nodeType === 3 ? h.firstChild.textContent : h.textContent;
      s = s.replace(/\s+/g, ' ').trim();
      if (s) return s;
    }
    return t.getAttribute('aria-label') || '对话框';
  }

  /* 只挑初始隐藏的整块（section / aside），这些就是本站在用的弹层 */
  var tan = document.querySelectorAll('section[id].yin, aside[id].yin');

  Array.prototype.forEach.call(tan, function (t) {
    var jiu = null;                 // 打开前焦点在哪

    new MutationObserver(function () {
      var kai = !t.classList.contains('yin');
      if (kai && t.getAttribute('data-tan') !== '1') {
        t.setAttribute('data-tan', '1');
        t.setAttribute('role', 'dialog');
        t.setAttribute('aria-modal', 'true');
        if (!t.hasAttribute('aria-label')) t.setAttribute('aria-label', ming(t));
        jiu = document.activeElement;
        // 等过渡开始后再移焦点，否则隐藏元素 focus 不上；
        // 弹层有 0.3s 淡入，所以隔几个时间点各试一次，成功就停
        var shi = [80, 220, 420];
        function juCi() {
          var guan = t.querySelector('.tan-guan, #p-close');
          var dao = guan || lie(t)[0];
          if (dao) {
            dao.focus();
            if (document.activeElement === dao) return true;
          }
          t.setAttribute('tabindex', '-1');
          t.focus();
          return document.activeElement === t;
        }
        shi.forEach(function (yan) {
          setTimeout(function () {
            if (!t.contains(document.activeElement)) juCi();
          }, yan);
        });
      } else if (!kai && t.getAttribute('data-tan') === '1') {
        t.removeAttribute('data-tan');
        t.removeAttribute('aria-modal');
        if (jiu && jiu.focus && document.contains(jiu)) jiu.focus();
        jiu = null;
      }
    }).observe(t, { attributes: true, attributeFilter: ['class'] });
  });

  /* Tab 在弹层里循环 */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var kai = document.querySelector('[data-tan="1"]');
    if (!kai) return;
    var l = lie(kai);
    if (!l.length) return;
    var a = l[0];
    var z = l[l.length - 1];
    if (!kai.contains(document.activeElement)) { e.preventDefault(); a.focus(); return; }
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  });
})();

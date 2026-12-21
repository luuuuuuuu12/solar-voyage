/* ===========================================================
   qingqiu.js —— 一次真实的异步请求，带失败兜底
   课程点：fetch / Promise / then-catch / 状态判断
   为什么这么小：本站只有这一个数据敢放到文件里请求。
   原因是 file:// 协议下浏览器把本地文件当成不透明来源，fetch 本地 JSON 会被拦，
   所以在双击打开时这一步直接跳过，用页面里内嵌的文案；部署到 http(s) 之后才会真的走网络。
   =========================================================== */
(function () {
  var el = document.getElementById('banben');
  if (!el) return;

  var NEI = '数据版本 2026-12 · 内嵌';          // 兜底：先写死，任何人打开都能看到
  el.textContent = NEI;

  if (!/^https?:$/.test(location.protocol)) return;   // file:// 下不试，免得控制台一片红

  fetch('data/banben.json', { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (o) {
      if (!o || !o.ban) throw new Error('字段不对');
      el.textContent = '数据版本 ' + o.ban + ' · ' + (o.lai || '联网读取');
    })
    .catch(function () {
      el.textContent = NEI;                     // 拿不到就退回兜底，不给用户看报错
    });
})();

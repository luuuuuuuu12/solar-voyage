/* ===========================================================
   shijian.js —— 时间轴
   场景里的行星位置是算出来的（js/tianwen.js），这里给一根能拨的滑杆：
   拖到任意日期，行星就回到那一天的真实位置。飞行中鼠标被锁住时，
   用 T 暂停 / 继续，用 [ ] 前后跳 30 天。
   =========================================================== */
var Shijian = (function () {
  var JI = window.Tianwen ? Tianwen.jd(2000, 1, 1) : 2451544.5;   // 滑杆起点
  var MO = window.Tianwen ? Tianwen.jd(2051, 1, 1) : 0;          // 滑杆终点
  var ZONG = Math.round(MO - JI);

  var hua = null, riqi = null, zan = null, tianshu = null;
  var tuo = false;          // 正在拖滑杆，别让计时器抢回去

  function $(id) { return document.getElementById(id); }

  function biao() {
    if (!window.Shijie) return;
    var j = Shijie.shiJian();
    if (riqi) riqi.textContent = Tianwen.riQi(j);
    if (!tuo && hua) hua.value = Math.round(j - JI);
  }

  function cha() {
    hua = $('sj-hua');
    riqi = $('sj-riqi');
    zan = $('sj-zan');
    tianshu = $('sj-tianshu');
    if (!hua || !window.Shijie) return;

    hua.min = 0;
    hua.max = ZONG;
    hua.value = Math.round(Shijie.shiJian() - JI);
    biao();

    hua.addEventListener('input', function () {
      Shijie.sheShiJian(JI + Number(hua.value));
      biao();
    });
    hua.addEventListener('pointerdown', function () { tuo = true; });
    window.addEventListener('pointerup', function () { tuo = false; });

    zan.addEventListener('click', function () {
      var t = !Shijie.tingZhu();
      Shijie.tingZhu(t);
      zan.textContent = t ? '继续' : '暂停';
    });

    var jin = $('sj-jintian');
    if (jin) jin.addEventListener('click', function () {
      var n = new Date();
      Shijie.sheShiJian(Tianwen.jd(n.getFullYear(), n.getMonth() + 1, n.getDate()));
      biao();
    });

    var su = document.querySelectorAll('#shijian .sj-su button');
    for (var i = 0; i < su.length; i++) {
      su[i].addEventListener('click', function () {
        var v = Number(this.getAttribute('data-su'));
        Shijie.suDu(v);
        if (tianshu) tianshu.textContent = v;
        for (var k = 0; k < su.length; k++) su[k].className = '';
        this.className = 'on';
      });
    }

    setInterval(biao, 200);
  }

  function tiao(tian) {          // 键盘用：前后跳几天
    if (!window.Shijie) return;
    Shijie.sheShiJian(Shijie.shiJian() + tian);
    biao();
  }

  function ting() {              // 键盘用：暂停 / 继续
    if (!window.Shijie) return;
    var t = !Shijie.tingZhu();
    Shijie.tingZhu(t);
    if (zan) zan.textContent = t ? '继续' : '暂停';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', cha);
  } else {
    cha();
  }

  return { biao: biao, tiao: tiao, ting: ting };
})();

/* ===========================================================
   shengyin.js —— 声音
   没有音频文件，全部用 WebAudio 现场合成：
   引擎是一对锯齿波过低通滤波，推力越大越尖越响；跃迁是一段上扫的啸叫。
   浏览器不让自动出声，所以必须等用户点过「开始星际航行」才初始化。
   =========================================================== */
var ShengYin = (function () {
  var ctx = null, zong = null;          // zong：总音量，按住 M 静音就是把它拉到 0
  var yin1 = null, yin2 = null, lv = null, qiang = null;
  var kaiZhe = false, jing = false;
  var ji = 0;

  function qi() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      zong = ctx.createGain();
      zong.gain.value = 0.9;
      zong.connect(ctx.destination);

      // 引擎：两个锯齿波差一个八度半，混在一起才不像电子表报警
      lv = ctx.createBiquadFilter();
      lv.type = 'lowpass';
      lv.frequency.value = 320;
      lv.Q.value = 6;

      qiang = ctx.createGain();
      qiang.gain.value = 0;
      lv.connect(qiang);
      qiang.connect(zong);

      yin1 = ctx.createOscillator();
      yin1.type = 'sawtooth';
      yin1.frequency.value = 48;
      yin1.connect(lv);
      yin1.start();

      yin2 = ctx.createOscillator();
      yin2.type = 'sawtooth';
      yin2.frequency.value = 74;
      var g2 = ctx.createGain();
      g2.gain.value = 0.5;
      yin2.connect(g2);
      g2.connect(lv);
      yin2.start();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  // 开始航行时调：这时候一定有用户手势，音频上下文才能起来
  function kai() {
    if (qi()) kaiZhe = true;
  }

  /* 每帧跟着航速改音色：0 → 几乎听不见的低鸣，满速 → 尖锐的推力声 */
  function gen(su, jia) {
    if (!ctx || !kaiZhe) return;
    ji += 1;
    if (ji % 3) return;                     // 每三帧改一次参数，省点开销
    if (jing) { qiang.gain.value = 0; return; }
    var s = Math.min(1, su / 42);
    var t = ctx.currentTime;
    qiang.gain.setTargetAtTime(s > 0.02 ? 0.045 + s * 0.055 : 0.006, t, 0.12);
    yin1.frequency.setTargetAtTime(42 + s * 34 + (jia ? 16 : 0), t, 0.15);
    yin2.frequency.setTargetAtTime(70 + s * 58 + (jia ? 30 : 0), t, 0.15);
    lv.frequency.setTargetAtTime(240 + s * 900 + (jia ? 500 : 0), t, 0.15);
  }

  /* 跃迁：一段从 180Hz 扫到 1500Hz 的啸叫 + 短促的低频轰 */
  function yueqian() {
    if (!ctx || !kaiZhe) return;
    var t = ctx.currentTime;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(1500, t + 0.55);
    o.frequency.exponentialRampToValueAtTime(120, t + 1.35);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(jing ? 0 : 0.16, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    o.connect(g); g.connect(zong);
    o.start(t); o.stop(t + 1.55);

    var b = ctx.createOscillator();
    var gb = ctx.createGain();
    b.type = 'sine';
    b.frequency.setValueAtTime(90, t);
    b.frequency.exponentialRampToValueAtTime(40, t + 0.9);
    gb.gain.setValueAtTime(jing ? 0 : 0.22, t);
    gb.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    b.connect(gb); gb.connect(zong);
    b.start(t); b.stop(t + 1.05);
  }

  /* 界面上的小咔哒：点面板、开关图 */
  function dian() {
    if (!ctx || !kaiZhe || jing) return;
    var t = ctx.currentTime;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.06);
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(zong);
    o.start(t); o.stop(t + 0.1);
  }

  function qie() {
    jing = !jing;
    if (ctx && qiang) qiang.gain.value = jing ? 0 : qiang.gain.value;
    return jing;
  }

  function an() { return jing; }

  return { kai: kai, gen: gen, yueqian: yueqian, dian: dian, qie: qie, jing: an };
})();

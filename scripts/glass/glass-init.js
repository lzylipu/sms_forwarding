// ─────────────────────────────────────────────────────────────────────────────
// 液态玻璃外壳：WebGL 折射层画材质，DOM 只负责排版。
// 这段代码接在 liquidglass.js 后面当同一个 ES module 用（固件里一起 gzip，一次请求）。
// ─────────────────────────────────────────────────────────────────────────────
(function () {
  const root = document.getElementById("lgRoot");
  const stageImg = document.getElementById("lgStage");
  if (!root || !stageImg) return;

  const L = {
    aside: document.getElementById("lgAside"),
    pane: document.getElementById("lgPane"),
    bar: document.getElementById("lgBar"),
    nav: document.getElementById("lgNav"),
    btn: document.getElementById("lgBtn"),
  };
  // 主控制台、登录页、配网页共用这一个模块：
  // 控制台有 aside/nav/pane；登录和配网只有一个居中的 .box，没有侧栏和导航。
  const layers = Object.keys(L).map(k => L[k]).filter(Boolean);
  const touchMode = () => window.matchMedia("(max-width:960px)").matches;
  const findPane = () => document.querySelector(".pane.on") || document.querySelector(".box");
  const findPrimary = pane => pane ? (pane.querySelector("button.primary") || pane.querySelector("button[type=submit]")) : null;

  // ── 舞台背景 ────────────────────────────────────────────────────────────────
  // 固件只有 4MB flash、app 区只剩 ~390KB，塞不下一张壁纸。
  // 所以背景图在浏览器里用 canvas 现画一张（0 字节固件成本），再当成真 <img> 交给库采样。
  // 关键是画面里必须有结构（斜向光带、亮斑、颗粒）：纯平滑渐变上透镜看不出折射，
  // 看上去就还是"半透明卡片"。
  const PALETTE = {
    light: {
      stops: ["#0b2a4a", "#1d5c8f", "#3f6fa8", "#8a7fb8", "#e0a97a", "#f6e0c0"],
      beams: [["#2f7cf6", 0.55], ["#7a5cf0", 0.42], ["#ff8a3d", 0.55], ["#26d0e0", 0.36], ["#ffd08a", 0.5]],
    },
    dark: {
      stops: ["#03060f", "#0a1730", "#152a52", "#2a2350", "#4d2b46", "#7a3f33"],
      beams: [["#1d4ed8", 0.45], ["#5b2fd8", 0.4], ["#c2410c", 0.4], ["#0891b2", 0.3], ["#f59e0b", 0.35]],
    },
  };

  function paintStage(dark) {
    const w = 1600, h = 1000;
    const pal = dark ? PALETTE.dark : PALETTE.light;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const x = c.getContext("2d");

    let g = x.createLinearGradient(0, 0, w, h);
    pal.stops.forEach((col, i) => g.addColorStop(i / (pal.stops.length - 1), col));
    x.fillStyle = g; x.fillRect(0, 0, w, h);

    // 斜向光带：先画硬边的条，再轻微虚化，透镜扫过时边缘会扭，才看得出是液态玻璃
    x.save();
    x.translate(w / 2, h / 2);
    x.rotate(-0.42);
    x.globalCompositeOperation = "screen";
    const bands = [
      [-w * 0.46, w * 0.16, pal.beams[0][0], 0.55],
      [-w * 0.20, w * 0.09, pal.beams[3][0], 0.40],
      [w * 0.04, w * 0.22, pal.beams[1][0], 0.42],
      [w * 0.34, w * 0.07, pal.beams[4][0], 0.50],
      [w * 0.52, w * 0.20, pal.beams[2][0], 0.52],
    ];
    for (const [off, bw, col, a] of bands) {
      const bg = x.createLinearGradient(off, 0, off + bw, 0);
      bg.addColorStop(0, "rgba(0,0,0,0)");
      bg.addColorStop(0.45, col);
      bg.addColorStop(1, "rgba(0,0,0,0)");
      x.globalAlpha = a; x.fillStyle = bg;
      x.fillRect(off, -h * 1.2, bw, h * 2.4);
    }
    x.restore();

    // 两团亮斑：玻璃滑过时高光有落点
    x.globalCompositeOperation = "screen";
    const spots = [[w * 0.72, h * 0.18, w * 0.30, pal.beams[2][0], 0.55],
                   [w * 0.14, h * 0.78, w * 0.34, pal.beams[0][0], 0.45]];
    for (const [cx, cy, r, col, a] of spots) {
      const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, col); rg.addColorStop(1, "rgba(0,0,0,0)");
      x.globalAlpha = a; x.fillStyle = rg;
      x.beginPath(); x.ellipse(cx, cy, r, r * 0.7, -0.5, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1; x.globalCompositeOperation = "source-over";

    // 山脊剪影：硬边是折射的"显影剂"。纯平滑渐变上透镜位移看不出来，
    // 一旦压到这种硬边上，玻璃里的山脊会跟着弧度弯，才像液态玻璃。
    function ridge(baseY, amp, color, seed) {
      x.beginPath();
      x.moveTo(-20, h + 20);
      let y = baseY;
      for (let px = -20; px <= w + 20; px += 40) {
        y = baseY + Math.sin((px + seed) * 0.0031) * amp + Math.sin((px + seed) * 0.0113) * amp * 0.42;
        x.lineTo(px, y);
      }
      x.lineTo(w + 20, h + 20);
      x.closePath();
      x.fillStyle = color;
      x.fill();
    }
    ridge(h * 0.70, 34, "rgba(10,22,44,.34)", 120);
    ridge(h * 0.78, 26, "rgba(6,14,30,.48)", 900);
    ridge(h * 0.87, 18, "rgba(3,8,18,.62)", 2400);

    // 一轮低太阳：边缘清楚，透镜扫过时会被推一下。
    // 放在右上角外面一点、亮度压低——它一旦落进面板，白字压在上面就看不清了。
    const sunX = w * 0.90, sunY = h * 0.16, sunR = h * 0.055;
    const sg = x.createRadialGradient(sunX, sunY, sunR * 0.2, sunX, sunY, sunR * 2.6);
    sg.addColorStop(0, "rgba(255,240,205,.80)");
    sg.addColorStop(0.34, "rgba(255,186,130,.38)");
    sg.addColorStop(1, "rgba(255,150,90,0)");
    x.fillStyle = sg;
    x.beginPath(); x.arc(sunX, sunY, sunR * 2.6, 0, Math.PI * 2); x.fill();
    x.fillStyle = "rgba(255,246,225,.80)";
    x.beginPath(); x.arc(sunX, sunY, sunR, 0, Math.PI * 2); x.fill();

    // 几条细亮线：更像玻璃里能看见的"液面"
    x.strokeStyle = "rgba(255,255,255,.18)";
    for (let i = 0; i < 5; i++) {
      x.lineWidth = i % 2 ? 1.2 : 2.4;
      x.beginPath();
      x.moveTo(-40, h * (0.16 + i * 0.055));
      x.bezierCurveTo(w * 0.3, h * (0.10 + i * 0.06), w * 0.62, h * (0.30 + i * 0.05), w + 40, h * (0.20 + i * 0.058));
      x.stroke();
    }

    // 细颗粒：压掉渐变色带，也给透镜一点高频细节
    const img = x.getImageData(0, 0, w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 10;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    x.putImageData(img, 0, 0);
    return c.toDataURL("image/jpeg", 0.86);
  }
  let stageDark = null;
  function ensureStage(dark) {
    if (stageDark === dark) return Promise.resolve();
    stageDark = dark;
    stageImg.src = paintStage(dark);
    return (stageImg.decode ? stageImg.decode() : Promise.resolve()).catch(() => {});
  }

  // ── 材质参数 ────────────────────────────────────────────────────────────────
  // zRadius 是"斜面"宽度：shader 只在距边缘 zRadius 以内做折射，中间是平的。
  // 大面板想看出整块玻璃在弯，就得把 zRadius 拉到 200 上下（默认 40 只够小按钮）。
  // 折射只作用在采到的背景上，文字在 DOM 层，不会被拉歪。
  const BASE = {
    aside: { floating: false, cornerRadius: 22, blurAmount: 0.16, zRadius: 190, refraction: 2.6, edgeHighlight: 0.20, specular: 0.6, brightness: 0.02, shadowOpacity: 0.26, shadowSpread: 14 },
    pane: { floating: false, cornerRadius: 22, blurAmount: 0.16, zRadius: 220, refraction: 3.0, edgeHighlight: 0.18, specular: 0.55, brightness: 0.02, shadowOpacity: 0.24, shadowSpread: 16 },
    bar: { floating: false, cornerRadius: 18, blurAmount: 0.18, zRadius: 60, refraction: 2.2, edgeHighlight: 0.20, specular: 0.5, brightness: 0.02, shadowOpacity: 0.24 },
  };
  // 暗色下壁纸已经被 CSS filter 压暗（库会把 filter 一并画进采样纹理），
  // 所以 brightness 要往上抬，不然黑上加黑变成实心卡片。
  const DARK = {
    aside: { brightness: 1.0, blurAmount: 0.20, shadowOpacity: 0.30 },
    pane: { brightness: 1.0, blurAmount: 0.20, shadowOpacity: 0.28 },
    bar: { brightness: -0.10, blurAmount: 0.22, shadowOpacity: 0.30 },
  };
  const NAV_DESKTOP = { cornerRadius: 22, zRadius: 16, blurAmount: 0, chromAberration: 0.20, refraction: 1.2, edgeHighlight: 0.20, shadowOpacity: 0.25, tintStrength: 0.35, brightness: 0.08 };
  const NAV_TOUCH = { cornerRadius: 22, zRadius: 14, blurAmount: 0, chromAberration: 0.34, refraction: 1.55, edgeHighlight: 0.42, shadowOpacity: 0.24, tintStrength: 0.14, brightness: 0.14 };
  const BTN = { button: true, cornerRadius: 12 };

  function cfgFor(kind, dark) {
    const base = BASE[kind];
    return JSON.stringify(dark ? Object.assign({}, base, DARK[kind]) : base);
  }

  let navMode = null;
  function ensureNavCfg(touch) {
    if (!L.nav) return;
    const mode = touch ? "touch" : "desktop";
    if (mode === navMode) return;
    navMode = mode;
    L.nav.dataset.config = JSON.stringify(touch ? NAV_TOUCH : NAV_DESKTOP);
    L.nav.configCacheKey = null;
    window.__lg && window.__lg.markChanged && window.__lg.markChanged();
  }

  function applyThemeCfg() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    if (L.aside) L.aside.dataset.config = cfgFor("aside", dark);
    if (L.pane) L.pane.dataset.config = cfgFor("pane", dark);
    if (L.bar) L.bar.dataset.config = cfgFor("bar", dark);
    Object.keys(L).forEach(k => { if (L[k]) L[k].configCacheKey = null; });
    window.__lg && window.__lg.markChanged && window.__lg.markChanged();
    // 换壁纸和压暗都是异步的（重画 + img decode + .45s 过渡），玻璃是"那一刻的快照"：
    // 两处都补一次失效，否则暗色下会把过渡初期的亮图烤进画布，之后不再刷新。
    const resync = () => { window.__lg && window.__lg.markChanged && window.__lg.markChanged(); };
    ensureStage(dark).then(resync);
    let done = false;
    const once = () => { if (done) return; done = true; resync(); };
    stageImg.addEventListener("transitionend", once, { once: true });
    setTimeout(once, 560);
  }

  // ── 摆放 ────────────────────────────────────────────────────────────────────
  function clear(el) {
    if (!el) return;
    el.style.width = "0px"; el.style.height = "0px";
    el.style.left = "0px"; el.style.top = "0px";
    el.style.transform = ""; el.style.clipPath = "inset(0px)";
  }
  function rect(el) {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  function place(el, r, useTransform) {
    if (!r || r.width < 1 || r.height < 1) return;
    el.style.width = r.width + "px";
    el.style.height = r.height + "px";
    if (useTransform) {           // 只有导航指示器用 transform，它要滑过去
      el.style.left = "0px"; el.style.top = "0px";
      el.style.transform = "translate(" + r.left + "px," + r.top + "px)";
    } else {                      // 大框必须用 left/top：transform 会让采样区与绘制区错位
      el.style.left = r.left + "px"; el.style.top = r.top + "px";
      el.style.transform = "";
    }
    el.style.clipPath = "inset(0px)";   // 裁掉库给投影外扩的 20px
  }

  function syncGlass(animate) {
    const aside = L.aside ? document.querySelector("aside") : null;
    const pane = findPane();
    const active = L.nav ? document.querySelector("nav button.on") : null;
    const primary = findPrimary(pane);
    const touch = touchMode();
    ensureNavCfg(touch);

    if (touch) {
      // 手机：整页滚动，固定画布套不上内容面板，只保留「导航底板 + 选中项」两层
      clear(L.aside); clear(L.pane); clear(L.btn);
      const nav = document.querySelector("nav");
      if (L.bar && nav) place(L.bar, rect(nav)); else clear(L.bar);
      if (active) { L.nav.style.transition = "none"; place(L.nav, rect(active), true); } else clear(L.nav);
      // 登录/配网这种居中卡片在手机上也要玻璃（同样是 box + 主按钮两层）
      if (!nav && pane) {
        place(L.pane, rect(pane));
        if (primary) place(L.btn, rect(primary)); else clear(L.btn);
      }
    } else {
      clear(L.bar);
      if (aside) place(L.aside, rect(aside)); else clear(L.aside);
      if (pane) place(L.pane, rect(pane)); else clear(L.pane);
      if (active) {
        L.nav.style.transition = animate ? "transform .45s cubic-bezier(.65,0,.35,1)" : "none";
        place(L.nav, rect(active), true);
        if (!animate) { void L.nav.offsetHeight; L.nav.style.transition = ""; }
      } else clear(L.nav);
      // 没有主按钮的面板必须清零，否则上一页那颗会留在原地，看着像一块没按钮的阴影
      if (primary) place(L.btn, rect(primary)); else clear(L.btn);
    }
    window.__lg && window.__lg.markChanged && window.__lg.markChanged();
  }
  window.syncLiquidGlass = syncGlass;

  // ── 跟随变化 ────────────────────────────────────────────────────────────────
  function start() {
    const dark0 = document.documentElement.getAttribute("data-theme") === "dark";
    ensureStage(dark0);

    // 先定位再 init：库按元素当时的尺寸建画布，晚定位会先在左上角留个 40×40 小方块
    syncGlass(false);
    requestAnimationFrame(() => requestAnimationFrame(() => syncGlass(false)));

    ensureStage(dark0).then(() => {
      applyThemeCfg();
      LiquidGlass.init({ root: root, glassElements: layers }).then(function (inst) {
        window.__lg = inst;
        syncGlass(false);
        applyThemeCfg();
      });

      new ResizeObserver(() => syncGlass(false)).observe(document.body);
      window.addEventListener("resize", () => syncGlass(false));

      // 面板内容每 3 秒刷新一次，高度会变；body 尺寸不变，光靠 ResizeObserver 追不上。
      let raf = 0;
      const soon = () => {
        if (raf) return;
        raf = requestAnimationFrame(() => {
          raf = 0;
          const p = document.querySelector(".pane.on");
          const running = p ? p.getAnimations().filter(a => a.playState === "running") : [];
          if (running.length) { Promise.all(running.map(a => a.finished.catch(() => {}))).then(() => syncGlass(false)); return; }
          syncGlass(false);
        });
      };
      const mainEl = document.querySelector("main");
      if (mainEl) {
        new MutationObserver(soon).observe(mainEl, { childList: true, subtree: true, characterData: true });
        mainEl.addEventListener("scroll", soon, { passive: true });
      }
      window.addEventListener("scroll", soon, { passive: true });
      const navEl = document.querySelector("nav");
      if (navEl) navEl.addEventListener("scroll", soon, { passive: true });
      window.matchMedia("(max-width:960px)").addEventListener
        && window.matchMedia("(max-width:960px)").addEventListener("change", () => syncGlass(false));

      // 切页面 / 切明暗都 hook 现有函数，不改它们本身
      const _go = window.go, _tt = window.tt;
      if (typeof _go === "function") window.go = function (t) { const r = _go.apply(this, arguments); requestAnimationFrame(() => syncGlass(true)); return r; };
      if (typeof _tt === "function") window.tt = function () { const r = _tt.apply(this, arguments); applyThemeCfg(); requestAnimationFrame(() => syncGlass(false)); return r; };
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();

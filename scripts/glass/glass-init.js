// ─────────────────────────────────────────────────────────────────────────────
// 液态玻璃外壳：WebGL 折射层画材质，DOM 只负责排版。
// 这段代码接在 liquidglass.js 后面当同一个 ES module 用（固件里一起 gzip，一次请求）。
//
// 背景是固件里那张 30KB 的 JPEG（/wallpaper.jpg）+ 一层 CSS filter：
// 浅色=原图，深色=brightness(.36)。库会把 computed filter 一并画进采样纹理，
// 所以一张图能撑起两套主题 —— 这是 app 区只剩 360KB 时的唯一办法。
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

  // ── 材质参数 ────────────────────────────────────────────────────────────────
  // zRadius 是"斜面"宽度：shader 只在距边缘 zRadius 以内做折射，中间是平的。
  // 上一版拉到 190/220，整块面板都在斜面上，既没质感又贵；90 上下正好"边缘在弯、中间是平的"。
  const BASE = {
    aside: { floating: false, cornerRadius: 22, blurAmount: 0.05, zRadius: 110, refraction: 1.5, chromAberration: 0.10, edgeHighlight: 0.15, specular: 0.12, brightness: 0.06, shadowOpacity: 0, shadowSpread: 14 },
    pane: { floating: false, cornerRadius: 22, blurAmount: 0.05, zRadius: 114, refraction: 3.4, chromAberration: 0.10, edgeHighlight: 0.45, specular: 0.12, brightness: 0.06, shadowOpacity: 0, shadowSpread: 16 },
    bar: { floating: false, cornerRadius: 18, blurAmount: 0.09, zRadius: 44, refraction: 2.0, chromAberration: 0.08, edgeHighlight: 0.40, specular: 0.10, brightness: 0.05, shadowOpacity: 0 },
  };
  // 深色主题的壁纸已被 filter 压到很暗（brightness .36），面板再压就是黑砖，
  // 所以这里 brightness 是往上抬的；specular 也更高，暗背景上高光才看得见。
  const DARK = {
    aside: { brightness: 0.48, blurAmount: 0.09, edgeHighlight: 0.18, specular: 0.26, shadowOpacity: 0 },
    pane: { brightness: 0.48, blurAmount: 0.09, edgeHighlight: 0.50, specular: 0.26, shadowOpacity: 0 },
    bar: { brightness: 0.40, blurAmount: 0.10, edgeHighlight: 0.44, specular: 0.22, shadowOpacity: 0 },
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
    if (!L.nav) return false;
    const mode = touch ? "touch" : "desktop";
    if (mode === navMode) return false;
    navMode = mode;
    L.nav.dataset.config = JSON.stringify(touch ? NAV_TOUCH : NAV_DESKTOP);
    L.nav.configCacheKey = null;
    return true;
  }

  // 壁纸的滤镜值在 JS 里也存一份：切换主题时先把它**内联**写到 <img> 上。
  // 只靠 CSS 变量的话，属性切换那一帧的 getComputedStyle 还是旧值，
  // 玻璃会拿"旧亮壁纸 × 新主题参数"画一帧 —— 就是亮转暗先白一下、暗转亮先黑一下。
  const FILTER = { light: "saturate(1.06) brightness(1.02)", dark: "saturate(.80) brightness(.30)" };

  function applyThemeCfg() {
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    if (stageImg) stageImg.style.filter = dark ? FILTER.dark : FILTER.light;
    if (L.aside) L.aside.dataset.config = cfgFor("aside", dark);
    if (L.pane) L.pane.dataset.config = cfgFor("pane", dark);
    if (L.bar) L.bar.dataset.config = cfgFor("bar", dark);
    Object.keys(L).forEach(k => { if (L[k]) L[k].configCacheKey = null; });
    // 主题切换是"瞬切"：壁纸的 filter 不再做过渡（过渡期间玻璃会把旧主题的亮图
    // 烤进画布，从亮切暗先亮一下、从暗切亮先黑一下，就是那道闪）。
    // 换完立刻整层重画，画布里那帧还是旧主题的话再补一帧。
    markAll();
    requestAnimationFrame(() => { markAll(); requestAnimationFrame(markAll); });
  }

  // ── 脏标记：只重画变动的那几层 ───────────────────────────────────────────────
  // 库的 markChanged() 不带参数会标记**所有**玻璃，一帧要把 aside+pane+bar+nav
  // 全部重画（1400×800 ×2dpr 的片元着色器），切页/滚动时就卡在这一步。
  function mark(el) {
    if (!el || !window.__lg || !window.__lg.markChanged) return;
    try { window.__lg.markChanged(el); } catch (e) { window.__lg.markChanged(); }
  }
  function markAll() { if (window.__lg && window.__lg.markChanged) window.__lg.markChanged(); }

  // ── 摆放 ────────────────────────────────────────────────────────────────────
  const last = {};   // 缓存上一次的矩形，没变就不重画
  function clear(el) {
    if (!el) return;
    el.style.width = "0px"; el.style.height = "0px";
    el.style.left = "0px"; el.style.top = "0px";
    el.style.transform = "";
    el.style.clipPath = "inset(0px)";
  }
  function rect(el) {
    const r = el.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
  }
  function paint(el, key, r, useTransform, animate) {
    if (!r || r.width < 1 || r.height < 1) { clear(el); last[key] = ""; return; }
    const sig = r.left + "," + r.top + "," + r.width + "," + r.height;
    if (last[key] === sig) return;          // 矩形没变，连样式都不用写
    last[key] = sig;
    el.style.width = r.width + "px";
    el.style.height = r.height + "px";
    if (useTransform) {                     // 只有导航指示器用 transform，它要滑过去
      el.style.left = "0px"; el.style.top = "0px";
      el.style.transition = animate ? "transform .16s cubic-bezier(.4,0,.2,1)" : "none";
      el.style.transform = "translate(" + r.left + "px," + r.top + "px)";
    } else {
      el.style.left = r.left + "px"; el.style.top = r.top + "px";
      el.style.transform = "";
    }
    el.style.clipPath = "inset(0px)";        // 裁掉库给投影外扩的 20px
    mark(el);
  }

  function sync(animate) {
    const aside = document.querySelector("aside");
    const pane = findPane();
    const active = L.nav ? document.querySelector("nav button.on") : null;
    const primary = findPrimary(pane);
    const touch = touchMode();

    if (ensureNavCfg(touch)) mark(L.nav);

    if (touch) {
      // 手机：整页滚动，固定画布套不上内容面板，只保留「导航底板 + 选中项」两层
      if (last.aside) { clear(L.aside); last.aside = ""; }
      if (last.pane) { clear(L.pane); last.pane = ""; }
      if (last.btn) { clear(L.btn); last.btn = ""; }
      const nav = document.querySelector("nav");
      if (L.bar) paint(L.bar, "bar", nav ? rect(nav) : null, false, false);
      if (L.nav) paint(L.nav, "nav", active ? rect(active) : null, true, false);
      // 登录/配网这种居中卡片在手机上也要玻璃（同样是 box + 主按钮两层）
      if (!nav && pane) {
        paint(L.pane, "pane", rect(pane), false, false);
        paint(L.btn, "btn", primary ? rect(primary) : null, false, false);
      }
    } else {
      if (last.bar) { clear(L.bar); last.bar = ""; }
      paint(L.aside, "aside", aside ? rect(aside) : null, false, false);
      paint(L.pane, "pane", pane ? rect(pane) : null, false, false);
      paint(L.nav, "nav", active ? rect(active) : null, true, animate);
      // 没有主按钮的面板必须清零，否则上一页那颗会留在原地，看着像一块没按钮的阴影
      paint(L.btn, "btn", primary ? rect(primary) : null, false, false);
    }
  }
  window.syncLiquidGlass = sync;

  // 只跟导航指示器：切页/滑导航时不该重画整块面板
  function syncNav() {
    if (!L.nav) return;
    const active = document.querySelector("nav button.on");
    if (!active) { clear(L.nav); last.nav = ""; return; }
    paint(L.nav, "nav", rect(active), true, false);
  }

  // ── 跟随变化 ────────────────────────────────────────────────────────────────
  function start() {
    sync(false);

    LiquidGlass.init({ root: root, glassElements: layers }).then(function (inst) {
      window.__lg = inst;
      Object.keys(last).forEach(k => delete last[k]);
      sync(false);
      applyThemeCfg();
    });

    // 面板每 3 秒刷新内容，高度会变：节流 200ms，只有矩形真的变了才重画。
    let timer = 0;
    const soon = () => {
      if (timer) return;
      timer = setTimeout(() => { timer = 0; sync(false); }, 200);
    };
    new ResizeObserver(soon).observe(document.body);
    window.addEventListener("resize", soon);
    const mainEl = document.querySelector("main");
    if (mainEl) {
      new MutationObserver(soon).observe(mainEl, { childList: true, subtree: true, characterData: true });
      mainEl.addEventListener("scroll", soon, { passive: true });
    }
    window.addEventListener("scroll", soon, { passive: true });

    // 切页：立刻摆好导航指示器和面板，不等 rAF、不重画 aside/bar
    const _go = window.go, _tt = window.tt;
    if (typeof _go === "function") window.go = function (t) {
      const r = _go.apply(this, arguments);
      // 内容里可能整块替换（表格重绘），尺寸下一帧才准：先即时摆一次，再补一次
      sync(true);
      requestAnimationFrame(() => sync(false));
      return r;
    };
    if (typeof _tt === "function") window.tt = function () {
      const r = _tt.apply(this, arguments);
      applyThemeCfg();
      requestAnimationFrame(() => sync(false));
      return r;
    };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();

/* =========================================================
   东京逛店手账 · 交互脚本（无依赖，原生 JS）
   数据来源：data/stores.json
   多语言：data/i18n/{lang}.json（zh-CN 为基准与兜底）
   每家店的实景手绘：assets/images/stores/store-{id}.jpg
   ========================================================= */
(function () {
  "use strict";

  const I18N_CFG = window.SHOP_I18N || {
    storageKey: "tokyo-shop-journal.lang", fallback: "zh-CN", langs: [{ code: "zh-CN", glyph: "简", name: "简体中文", short: "简中", hi: "", color: "#e07a5f" }],
    fonts: {}, fontHref: () => "", normalize: (v) => (v === "zh-CN" ? v : null), initial: "zh-CN"
  };

  // 街区配色、地图小旗位置（按上北下南真实东京方位校准，百分比指向旗杆底部）。名称/短名在 data/i18n/*.json 的 regions 里
  const REGION_LOOK = {
    "other-tokyo":   { color: "#b39ccb", x: 24, y: 26 },
    "setagaya":      { color: "#8fae7e", x: 16, y: 69 },
    "shibuya":       { color: "#e07a5f", x: 38, y: 47 },
    "meguro":        { color: "#e6b450", x: 40, y: 80 },
    "minato":        { color: "#7fa7c9", x: 57, y: 56 },
    "east-tokyo":    { color: "#4f6d9a", x: 75, y: 31 },
    "outside-tokyo": { color: "#6fa8a0", x: 87, y: 80 }
  };

  // 风格 → 通用插画（某家店的专属手绘图还没生成 / 加载失败时的兜底）
  const STYLE_ART = {
    brand_modern:    { img: "assets/images/shop-modern.jpg",  emoji: "🛋️", color: "#7fa7c9" },
    vintage_antique: { img: "assets/images/shop-vintage.jpg", emoji: "🕰️", color: "#c98a5e" },
    home_goods:      { img: "assets/images/shop-zakka.jpg",   emoji: "🍵", color: "#8fae7e" }
  };
  const storeArt = (id) => `assets/images/stores/store-${id}.jpg`;
  const missingArt = new Set(); // 已确认暂时没有专属图的店，重绘/切换语言时直接用兜底图，避免重复 404

  const state = { region: "all", scope: "all", style: "all", q: "" };
  let DATA = null;
  const storeById = new Map();

  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");
  const colorOf = (rid) => (REGION_LOOK[rid] || {}).color || "#7a6654";
  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; } };
  // 基于 id 的稳定「随机」，让每张卡片的角度都不一样但刷新不变
  const rand = (seed, k = 1) => { const x = Math.sin(seed * 9301 + k * 49297) * 233280; return x - Math.floor(x); };

  /* =========================================================
     多语言
     ========================================================= */
  const I18N = { lang: I18N_CFG.fallback, dict: {}, base: {} };
  const dictCache = new Map();
  let langInUrl = !!new URLSearchParams(location.search).get("lang");

  function loadDict(code) {
    if (dictCache.has(code)) return dictCache.get(code);
    const p = fetch(`data/i18n/${code}.json`, { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch((err) => { console.warn(`[i18n] ${code} 载入失败，使用简体中文兜底`, err); dictCache.delete(code); return null; });
    dictCache.set(code, p);
    return p;
  }

  /** 取界面文案并替换 {占位符}。占位值由调用方负责转义 */
  function t(key, vars, fallback) {
    let s = I18N.dict.ui?.[key] ?? I18N.base.ui?.[key] ?? fallback ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return s;
  }
  const pick = (group, id, field) => I18N.dict[group]?.[id]?.[field] ?? I18N.base[group]?.[id]?.[field];
  const regionT = (r, field = "name") => pick("regions", r.id, field) ?? (field === "name" ? r.name : field === "subtitle" ? r.subtitle : undefined);
  const scopeT = (id, field = "label") => pick("scopes", id, field) ?? (DATA.meta.scopes.find((x) => x.id === id) || {}).label ?? "";
  const styleT = (id, field = "label") => pick("styles", id, field) ?? (DATA.meta.styles.find((x) => x.id === id) || {}).label ?? "";
  const areaT = (a) => I18N.dict.areas?.[a] ?? a;
  const tagT = (tag) => I18N.dict.tags?.[tag] ?? tag;
  const noteT = (n) => I18N.dict.notes?.[n] ?? n;
  const isCJK = () => /^(zh|ja)/.test(I18N.lang);
  const paren = (x) => (isCJK() ? `（${x}）` : ` (${x})`);
  const langInfo = (code) => I18N_CFG.langs.find((l) => l.code === code) || I18N_CFG.langs[0];

  /** 把 index.html 里带 data-i18n / data-i18n-html / data-i18n-attr 的静态文案换成当前语言 */
  function applyStaticText() {
    const total = DATA ? DATA.stores.length : 84;
    document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n, { total }); });
    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      el.innerHTML = t(el.dataset.i18nHtml, { total: `<b class="num" data-stat="total">${total}</b>` });
    });
    document.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      el.dataset.i18nAttr.split(";").forEach((pair) => {
        const [attr, key] = pair.split(":");
        if (attr && key) el.setAttribute(attr.trim(), t(key.trim(), { total }));
      });
    });
    document.title = t("docTitle", { total });
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", t("docDesc", { total }));
  }

  function setHtmlLang(code) {
    const root = document.documentElement;
    root.lang = code;
    const link = document.getElementById("langFont");
    const href = I18N_CFG.fontHref(code);
    if (link && href && link.getAttribute("href") !== href) link.setAttribute("href", href);
  }

  async function setLang(code, { remember = true, rerender = true } = {}) {
    code = I18N_CFG.normalize(code) || I18N_CFG.fallback;
    const dict = code === I18N_CFG.fallback ? I18N.base : await loadDict(code);
    I18N.lang = dict ? code : I18N_CFG.fallback;
    I18N.dict = dict || I18N.base;
    setHtmlLang(I18N.lang);
    if (remember) { try { localStorage.setItem(I18N_CFG.storageKey, I18N.lang); } catch (e) { /* 隐私模式 */ } }
    renderLangSwitcher();
    applyStaticText();
    if (rerender && DATA) {
      fillStats();
      renderPins();
      renderChips();
      render(false);
      const open = $("#modal").classList.contains("open") && location.hash.match(/^#store-(\d+)$/);
      if (open) openStore(open[1], false);
    }
    document.documentElement.classList.remove("i18n-loading");
  }

  /* ---------------- 语言切换器 ---------------- */
  function renderLangSwitcher() {
    const cur = langInfo(I18N.lang);
    $("#langGlyph").textContent = cur.glyph;
    $("#langGlyph").style.setProperty("--c", cur.color);
    $("#langName").textContent = cur.short;
    $("#langList").innerHTML = I18N_CFG.langs.map((l, i) => `
      <li role="none">
        <button type="button" role="menuitemradio" aria-checked="${l.code === I18N.lang}" data-lang="${l.code}" lang="${l.code}"
          style="--c:${l.color};--r:${((rand(i + 3, 7) - 0.5) * 3).toFixed(2)}deg">
          <span class="g">${esc(l.glyph)}</span>
          <span class="nm">${esc(l.name)}</span>
          <span class="hi">${esc(l.hi)}</span>
          ${l.code === I18N.lang ? '<span class="ok" aria-hidden="true">♥</span>' : ""}
        </button>
      </li>`).join("");
  }

  function bindLangSwitcher() {
    const btn = $("#langBtn"), menu = $("#langMenu");
    const items = () => [...menu.querySelectorAll("button[data-lang]")];
    const open = () => {
      menu.hidden = false; btn.setAttribute("aria-expanded", "true");
      (menu.querySelector('[aria-checked="true"]') || items()[0])?.focus();
    };
    const close = (focusBtn) => {
      if (menu.hidden) return;
      menu.hidden = true; btn.setAttribute("aria-expanded", "false");
      if (focusBtn) btn.focus();
    };
    btn.addEventListener("click", () => (menu.hidden ? open() : close()));
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-lang]"); if (!b) return;
      close(true);
      if (b.dataset.lang !== I18N.lang) { langInUrl = true; setLang(b.dataset.lang).then(writeUrl); }
    });
    menu.addEventListener("keydown", (e) => {
      const list = items(), i = list.indexOf(document.activeElement);
      if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      else if (e.key === "Tab") close();
    });
    document.addEventListener("click", (e) => { if (!e.target.closest("#lang")) close(); });
    return close;
  }

  /* =========================================================
     载入数据
     ========================================================= */
  Promise.all([
    fetch("data/stores.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    loadDict(I18N_CFG.fallback)
  ])
    .then(([data, base]) => { I18N.base = base || {}; return init(data); })
    .catch((err) => { console.error(err); showLoadError(); });

  function showLoadError() {
    document.documentElement.classList.remove("i18n-loading");
    const has = !!I18N.base.ui;
    $("#shopList").innerHTML = `
      <div class="empty">
        <img src="assets/images/doodle-wishlist.jpg" alt="" />
        ${esc(t("loadErrorTitle", null, "小店们暂时躲起来了…… / The shops are hiding for a moment…"))}<br />
        <span style="font-size:15px;font-family:var(--body)">
          ${has
            ? t("loadErrorText", { cmd: "<code>python3 -m http.server 8000</code>", url: "<code>http://localhost:8000</code>" })
            : "Run <code>python3 -m http.server 8000</code> in the project folder, then open <code>http://localhost:8000</code> ～"}
        </span>
      </div>`;
  }

  async function init(data) {
    DATA = data;
    DATA.stores.forEach((s) => storeById.set(String(s.id), s));
    I18N.dict = I18N.base;
    const closeLangMenu = bindLangSwitcher();
    bindUI(closeLangMenu);
    trackStickyHeights();
    applyHash();
    // ?lang= 指定的语言也记进 localStorage；从记忆/浏览器推断出来的就不重复写
    await setLang(I18N_CFG.initial || I18N_CFG.fallback, { remember: langInUrl });
    if (langInUrl) writeUrl(); // 把 ?lang=jp 之类的别名规范成 ?lang=ja
  }

  /* ---------------- Hero 统计 ---------------- */
  function fillStats() {
    const s = DATA.stores;
    const stats = {
      total: s.length,
      regions: DATA.meta.regions.length,
      vintage: s.filter((x) => x.style === "vintage_antique").length,
      home: s.filter((x) => x.scope === "home_only").length
    };
    document.querySelectorAll("[data-stat]").forEach((el) => { el.textContent = stats[el.dataset.stat]; });
  }

  /* ---------------- 地图小旗 ---------------- */
  function renderPins() {
    const counts = countBy(DATA.stores, "regionId");
    $("#mapPins").innerHTML = DATA.meta.regions.map((r, i) => {
      const look = REGION_LOOK[r.id] || { x: 10 + i * 12, y: 50, color: "#7a6654" };
      const short = regionT(r, "short") || regionT(r, "name");
      const shortMobile = regionT(r, "shortMobile");
      // 小屏幕（≤560px）显示 shortMobile，由 CSS 控制切换
      const label = shortMobile
        ? `<span class="name-long">${esc(short)}</span><span class="name-short">${esc(shortMobile)}</span>`
        : esc(short);
      return `
        <button class="pin" data-region="${r.id}" title="${esc(t("pinTitle", { name: regionT(r, "name"), subtitle: regionT(r, "subtitle") }))}"
          style="left:${look.x}%;top:${look.y}%;--c:${look.color};--delay:${(i * 0.37).toFixed(2)}s">
          <span class="pin-flag">${label}<span class="cnt">${counts[r.id] || 0}</span></span>
          <span class="pin-stick"></span><span class="pin-dot"></span>
        </button>`;
    }).join("");
    syncChips();
  }

  /* ---------------- 筛选按钮 ---------------- */
  function renderChips() {
    const s = DATA.stores;
    const rc = countBy(s, "regionId"), sc = countBy(s, "scope"), stc = countBy(s, "style");
    const chip = (group, id, label, n, color) =>
      `<button class="chip" data-group="${group}" data-id="${id}" ${color ? `style="--c:${color}"` : ""}>
         ${color ? '<i class="dot"></i>' : ""}${esc(label)}<span class="n">${n}</span></button>`;

    $("#regionChips").innerHTML = chip("region", "all", t("chipAllRegion"), s.length) +
      DATA.meta.regions.map((r) => chip("region", r.id, regionT(r), rc[r.id] || 0, colorOf(r.id))).join("");
    $("#scopeChips").innerHTML = chip("scope", "all", t("chipAllScope"), s.length) +
      DATA.meta.scopes.map((x) => chip("scope", x.id, scopeT(x.id), sc[x.id] || 0, x.id === "home_only" ? "#e6b450" : "#8fae7e")).join("");
    $("#styleChips").innerHTML = chip("style", "all", t("chipAllStyle"), s.length) +
      DATA.meta.styles.map((x) => chip("style", x.id, `${STYLE_ART[x.id]?.emoji || ""} ${styleT(x.id)}`, stc[x.id] || 0, STYLE_ART[x.id]?.color)).join("");
    syncChips();
  }

  function syncChips() {
    document.querySelectorAll(".chip[data-group]").forEach((c) => {
      const on = state[c.dataset.group] === c.dataset.id;
      c.classList.toggle("on", on);
      c.setAttribute("aria-pressed", on);
    });
    document.querySelectorAll(".pin").forEach((p) => p.classList.toggle("active", state.region === p.dataset.region));
  }

  /* ---------------- 吸顶高度 → CSS 变量（给 scroll-margin-top 用） ---------------- */
  function trackStickyHeights() {
    const root = document.documentElement.style;
    const topbar = $("#topbar"), filters = $("#filters");
    const sync = () => {
      root.setProperty("--topbar-h", `${Math.round(topbar.getBoundingClientRect().height)}px`);
      const sticky = getComputedStyle(filters).position === "sticky";
      root.setProperty("--filters-h", sticky ? `${Math.round(filters.getBoundingClientRect().height)}px` : "0px");
    };
    sync();
    if ("ResizeObserver" in window) { const ro = new ResizeObserver(sync); ro.observe(topbar); ro.observe(filters); }
    window.addEventListener("resize", sync, { passive: true });
  }

  /* ---------------- 事件 ---------------- */
  function bindUI(closeLangMenu) {
    $("#filters").addEventListener("click", (e) => {
      const c = e.target.closest(".chip"); if (!c) return;
      const { group, id } = c.dataset;
      state[group] = state[group] === id && id !== "all" ? "all" : id;
      update();
      keepListInView();
    });
    $("#mapPins").addEventListener("click", (e) => {
      const p = e.target.closest(".pin"); if (!p) return;
      state.region = p.dataset.region;
      update();
      $("#shops").scrollIntoView({ behavior: "smooth" });
    });
    let timer;
    $("#searchInput").addEventListener("input", (e) => {
      clearTimeout(timer); timer = setTimeout(() => { state.q = e.target.value.trim(); update(false); }, 160);
    });

    // 卡片点击 → 详情（官网链接本身不触发）
    $("#shopList").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const b = e.target.closest("[data-reset]");
      if (b) { Object.assign(state, { region: "all", scope: "all", style: "all", q: "" }); $("#searchInput").value = ""; update(); return; }
      const card = e.target.closest(".card"); if (card) openStore(card.dataset.id);
    });
    $("#shopList").addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.classList.contains("card")) { e.preventDefault(); openStore(e.target.dataset.id); }
    });

    // 专属手绘图加载失败 → 回退到风格通用插画（error 不冒泡，所以用捕获阶段统一处理）
    document.addEventListener("error", (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.dataset.fallback || img.dataset.fellBack) return;
      img.dataset.fellBack = "1";
      if (img.dataset.store) missingArt.add(img.dataset.store);
      img.src = img.dataset.fallback;
      if (img.dataset.fallbackAlt) img.alt = img.dataset.fallbackAlt;
      img.closest(".art-frame")?.classList.add("is-fallback");
    }, true);

    // 弹窗
    $("#modal").addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeStore(); });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (!$("#langMenu").hidden) closeLangMenu(true); else closeStore();
    });
    window.addEventListener("hashchange", () => { applyHash(); });

    // 回到顶部
    const toTop = $("#toTop");
    window.addEventListener("scroll", () => toTop.classList.toggle("show", window.scrollY > 800), { passive: true });
    toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  /** 在列表深处换筛选条件时，列表会变短，把视线拉回列表开头（scroll-margin 会避开吸顶栏） */
  function keepListInView() {
    const list = $("#shopList");
    if (list.getBoundingClientRect().top < 0) list.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function update(animate = true) {
    syncChips();
    render(animate);
    writeUrl();
  }

  /** 把筛选状态与语言写进地址栏，方便分享（不打断滚动） */
  function writeUrl() {
    const p = new URLSearchParams();
    // 网址里本来带了 ?lang=，或用户手动切换过语言 → 保留 lang，分享出去也是同一种语言
    if (langInUrl) p.set("lang", I18N.lang);
    ["region", "scope", "style"].forEach((k) => state[k] !== "all" && p.set(k, state[k]));
    if (state.q) p.set("q", state.q);
    const qs = p.toString();
    history.replaceState(history.state, "", qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
  }

  function applyHash() {
    // 读取 ?region=…&scope=… 与 #store-12
    const p = new URLSearchParams(location.search);
    ["region", "scope", "style"].forEach((k) => { if (p.get(k)) state[k] = p.get(k); });
    if (p.get("q")) { state.q = p.get("q"); $("#searchInput").value = state.q; }
    syncChips();
    if (!DATA) return;
    const m = location.hash.match(/^#store-(\d+)$/);
    if (m && storeById.has(m[1])) openStore(m[1], false);
    else if (!m && $("#modal").classList.contains("open")) closeStore(false);
  }

  /* ---------------- 筛选与列表 ---------------- */
  // 搜索归一化：小写 + 去掉拉丁字母声调（越南语/英语输入不带声调也能搜到）
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

  /** 当前语言 + 原始字段（店名/地址/中文标签）一起参与搜索 */
  function haystack(s) {
    const region = DATA.meta.regions.find((r) => r.id === s.regionId) || { id: s.regionId, name: s.regionName };
    return fold([
      s.name, s.address, s.area, s.regionName, s.note, s.scopeLabel, ...(s.tags || []),
      areaT(s.area), regionT(region), s.note ? noteT(s.note) : "",
      scopeT(s.scope), scopeT(s.scope, "short"), styleT(s.style), styleT(s.style, "short"),
      ...(s.tags || []).map(tagT)
    ].join(" \n "));
  }

  function filtered() {
    const words = fold(state.q).split(/\s+/).filter(Boolean);
    return DATA.stores.filter((s) =>
      (state.region === "all" || s.regionId === state.region) &&
      (state.scope === "all" || s.scope === state.scope) &&
      (state.style === "all" || s.style === state.style) &&
      (!words.length || ((h) => words.every((w) => h.includes(w)))(haystack(s)))
    );
  }

  function render(animate = true) {
    const list = filtered();
    $("#resultCount").innerHTML = t("resultCount", { n: `<b>${list.length}</b>` });

    if (!list.length) {
      $("#shopList").innerHTML = `
        <div class="empty">
          <img src="assets/images/doodle-wishlist.jpg" alt="" />
          ${esc(t("emptyText"))}
          <div><button class="chip" data-reset>${esc(t("emptyReset"))}</button></div>
        </div>`;
      return;
    }

    const groups = DATA.meta.regions
      .map((r) => ({ region: r, stores: list.filter((s) => s.regionId === r.id) }))
      .filter((g) => g.stores.length);

    let idx = 0;
    $("#shopList").innerHTML = groups.map((g) => `
      <section class="region-group" id="region-${g.region.id}" style="--c:${colorOf(g.region.id)}">
        <div class="region-head">
          <h3>${esc(regionT(g.region))}</h3>
          <span class="sub">${esc(regionT(g.region, "subtitle"))}</span>
          <span class="count">${esc(t("regionCount", { n: g.stores.length }))}</span>
        </div>
        <div class="grid">${g.stores.map((s) => card(s, animate ? idx++ : -1)).join("")}</div>
      </section>`).join("");
  }

  /** 店铺插画：优先专属实景手绘，失败时回退到风格通用插画 */
  function artImg(s, { lazy = true } = {}) {
    const fallback = (STYLE_ART[s.style] || STYLE_ART.home_goods).img;
    const id = String(s.id);
    const alt = t("artAlt", { name: s.name });
    const fallbackAlt = t("artFallbackAlt", { style: styleT(s.style) });
    const missing = missingArt.has(id);
    return {
      missing,
      html: `<img src="${missing ? fallback : storeArt(id)}" alt="${esc(missing ? fallbackAlt : alt)}"
        data-store="${id}" data-fallback="${fallback}" data-fallback-alt="${esc(fallbackAlt)}" ${missing ? 'data-fell-back="1"' : ""}
        width="960" height="720" decoding="async" ${lazy ? 'loading="lazy"' : ""} />`
    };
  }

  function card(s, i) {
    const art = STYLE_ART[s.style] || STYLE_ART.home_goods;
    const rot = ((rand(s.id, 1) - 0.5) * 2.4).toFixed(2);
    const img = artImg(s);
    return `
      <article class="card" id="shop-${s.id}" tabindex="0" data-id="${s.id}" aria-label="${esc(s.name)}"
        style="--c:${colorOf(s.regionId)};--rot:${rot}deg;--d:${i < 0 ? 0 : Math.min(i, 24) * 0.03}s">
        <span class="tape"></span>
        <div class="card-art art-frame${img.missing ? " is-fallback" : ""}">
          ${img.html}
          <span class="card-no">No.${pad(s.id)}</span>
          <span class="card-scope ${s.scope}">${esc(scopeT(s.scope, "short"))}</span>
          <span class="art-pending">${esc(t("artPending"))}</span>
        </div>
        <h4>${esc(s.name)}</h4>
        <div class="where">📍 ${esc(areaT(s.area))} <span class="style-badge ${s.style}">${art.emoji} ${esc(styleT(s.style, "short"))}</span></div>
        ${s.tags?.length ? `<ul class="tags">${s.tags.map((tg) => `<li>${esc(tagT(tg))}</li>`).join("")}</ul>` : ""}
        ${s.note ? `<p class="note">✎ ${esc(noteT(s.note))}</p>` : ""}
        <div class="card-foot">
          <span class="card-host" title="${esc(s.url)}">${esc(hostOf(s.url))}</span>
          <a class="link-btn" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(t("cardSite"))}</a>
        </div>
      </article>`;
  }

  /* ---------------- 店铺详情 ---------------- */
  let lastFocus = null;
  let openedByPush = false;
  function openStore(id, pushHash = true) {
    const s = storeById.get(String(id)); if (!s) return;
    const art = STYLE_ART[s.style] || STYLE_ART.home_goods;
    const region = DATA.meta.regions.find((r) => r.id === s.regionId) || { id: s.regionId, name: s.regionName, subtitle: "" };
    const regionName = regionT(region), regionSub = regionT(region, "subtitle");
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.name + " " + (s.address || ""))}`;
    const img = artImg(s, { lazy: false });
    const area = areaT(s.area);

    $("#modalBody").innerHTML = `
      <div class="detail" style="--c:${colorOf(s.regionId)}">
        <figure class="detail-art polaroid tilt-l">
          <span class="tape" style="--tape:${colorOf(s.regionId)}"></span>
          <div class="art-frame${img.missing ? " is-fallback" : ""}">
            ${img.html}
            <span class="art-pending">${esc(t("artPending"))}</span>
          </div>
          <div class="stamp${area.length > (isCJK() ? 7 : 5) ? " small" : ""}">${esc(area)}<br/>No.${pad(s.id)}</div>
        </figure>
        <div class="detail-info">
          <div class="no">No.${pad(s.id)} · ${esc(regionName)}</div>
          <h2 id="modalTitle">${esc(s.name)}</h2>
          <div class="badges">
            <span class="badge region">${esc(regionName)}</span>
            <span class="badge">${esc(scopeT(s.scope, "short"))}</span>
            <span class="badge style-badge ${s.style}">${art.emoji} ${esc(styleT(s.style))}</span>
          </div>
          <dl class="facts">
            <dt>${esc(t("factArea"))}</dt><dd>${esc(area)}${regionSub ? ` <span class="sub">${esc(paren(regionSub))}</span>` : ""}</dd>
            ${s.tags?.length ? `<dt>${esc(t("factTags"))}</dt><dd>${s.tags.map((tg) => esc(tagT(tg))).join(" · ")}</dd>` : ""}
            ${s.address ? `<dt>${esc(t("factAddress"))}</dt><dd><a href="${mapUrl}" target="_blank" rel="noopener">${esc(s.address)}</a></dd>` : ""}
            <dt>${esc(t("factSite"))}</dt><dd><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(hostOf(s.url))}</a></dd>
            ${s.instagram ? `<dt>${esc(t("factIns"))}</dt><dd><a href="${esc(s.instagram)}" target="_blank" rel="noopener">${esc(s.instagram.replace(/^https?:\/\/(www\.)?instagram\.com\//, "@").replace(/\/$/, ""))}</a></dd>` : ""}
          </dl>
          ${s.note ? `<p class="note" style="font-size:16px">✎ ${esc(noteT(s.note))}</p>` : ""}
          <div class="actions">
            <a class="btn-big" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(t("btnSite"))}</a>
            ${s.address ? `<a class="btn-big alt" href="${mapUrl}" target="_blank" rel="noopener">${esc(t("btnMap"))}</a>` : ""}
          </div>
        </div>
      </div>`;

    const modal = $("#modal");
    const wasOpen = modal.classList.contains("open");
    if (!wasOpen) lastFocus = document.activeElement;
    modal.classList.add("open"); modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    if (!wasOpen) { $(".modal-card").scrollTop = 0; $(".modal-close").focus({ preventScroll: true }); }
    if (pushHash && location.hash !== `#store-${s.id}`) {
      history.pushState(null, "", `${location.pathname}${location.search}#store-${s.id}`);
      openedByPush = true;
    }
  }

  function closeStore(popHash = true) {
    const modal = $("#modal");
    if (!modal.classList.contains("open")) return;
    modal.classList.remove("open"); modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (popHash && /^#store-/.test(location.hash)) {
      if (openedByPush) history.back();
      else history.replaceState(null, "", location.pathname + location.search);
    }
    openedByPush = false;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  /* ---------------- 工具 ---------------- */
  function countBy(arr, key) {
    return arr.reduce((m, x) => ((m[x[key]] = (m[x[key]] || 0) + 1), m), {});
  }
})();

/* GlobalQuran.com site chrome: the top nav, the "for developers" panel and the footer links.
   Shown ONLY on GlobalQuran.com itself (and on localhost so it can be tested), never inside an embed/iframe, so people who embed or
   clone the reader don't get our site links.

   Turn it on/off while testing:   ?site=1  or  ?site=0   (remembered in localStorage; ?site=0 on localhost hides it again)
   Pin it from the page that loads this app (strongest, e.g. for a self-hosted copy):  <script>window.GQ_SITE = false</script>
   Edit the links below.

   "Get the app" (the top bar menu, the Android card, the sidebar row and the line in the Offline panel; the list is data/apps.json):
   on our own site only, like the rest of this file. Embeds and other people's copies (the WordPress plugin too) show none of it
   unless the site owner allows it: data-apps="1" on the embed div (?apps=1), or window.GQ_APPS = true. window.GQ_APPS = false
   turns it off everywhere. Never inside our own phone, desktop or store apps. */
(() => {
  "use strict";
  const qs = new URLSearchParams(location.search);
  if (window.GQ_QS) new URLSearchParams(window.GQ_QS).forEach((v, k) => { if (!qs.has(k)) qs.append(k, v); });
  const embedded = qs.get("embed") === "1" || window.top !== window.self;

  const host = location.hostname;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || host.endsWith(".localhost");
  let on = !embedded && (/^(www\.)?globalquran\.com$/i.test(host) || local);
  if (!embedded) {
    const q = qs.get("site"); if (q === "0" || q === "1") { try { localStorage.setItem("gq2.site", q); } catch (e) {} }
    try { const s = localStorage.getItem("gq2.site"); if (s === "0" || s === "1") on = s === "1"; } catch (e) {}
    if (typeof window.GQ_SITE === "boolean") on = window.GQ_SITE;
  }
  const native = !!window.gqElectron || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const appsOn = !native && window.GQ_APPS !== false && (on || window.GQ_APPS === true || qs.get("apps") === "1");
  if (appsOn) getApp(on, embedded);
  if (!on) return;

  const L = {
    quran: "https://GlobalQuran.com", salat: "https://MuslimSalat.com",
    docs: "https://docs.globalquran.com", donate: "https://docs.globalquran.com/donate", data: "https://docs.globalquran.com/data",
    repo: "GlobalQuran/quran-anywhere", bugs: "https://github.com/GlobalQuran/quran-anywhere/issues", v2: "https://v2.globalquran.com",
    about: "https://docs.globalquran.com/about", contact: "https://docs.globalquran.com/contact"
  };
  const VERSIONS = [["V4", "http://v4.globalquran.com/"], ["V3", "https://v3.globalquran.com/"], ["V2", "https://v2.globalquran.com/"]];   // earlier versions of the site (there is no V1)
  const FALLBACK = { stars: 118, forks: 67 };   // last known, shown until GitHub answers
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const root = document.documentElement;
  const T = s => esc(GQL.t(s));   // words in the reader's language (i18n.js)
  root.classList.add("site-on");
  siteCss();

  /* ---------- top nav ---------- */
  const bar = document.createElement("nav");
  bar.className = "sitebar"; bar.setAttribute("aria-label", "GlobalQuran.com");
  bar.innerHTML = `<div class="sb-l"><a class="on" href="${L.quran}" aria-current="page">${T("Quran")}</a><a href="${L.salat}">${T("Salat")}</a></div>
    <div class="sb-r">${appsOn ? `<button type="button" id="sbApp" class="sb-app" aria-haspopup="dialog" aria-expanded="false" aria-controls="apppop" aria-label="${T("Get the app")}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/></svg><span class="sb-txt">${T("Get the app")}</span> <i>▾</i></button>` : ""}<button type="button" id="sbDev" aria-haspopup="dialog" aria-expanded="false" aria-controls="devpop">${T("For developers")} <i>▾</i></button><a href="${L.donate}">${T("Donate")}</a><button type="button" id="sbVer" class="sb-ver" aria-haspopup="menu" aria-expanded="false" aria-controls="verpop" title="${T("Earlier versions of GlobalQuran.com")}">V5 <i>▾</i></button></div>`;
  document.body.prepend(bar);

  /* ---------- for developers: API, data, the code (with stars/forks), embed snippet ---------- */
  const base = new URL("./", location.href).href;
  const snippet = `<div class="globalquran-book" data-surah="2" data-height="720"></div>\n<script src="${base}embed.js" async></script>`;
  const pop = document.createElement("div");
  pop.className = "devpop"; pop.id = "devpop"; pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", GQL.t("For developers"));
  pop.innerHTML = `<div class="dv-h"><b>${T("Build with GlobalQuran")}</b><span>${T("Free API, data and code")}</span></div>
    <a class="dv-card" href="${L.docs}"><b>API</b><small>${T("JSON API for the text, translations, audio and search.")}</small><i>↗</i></a>
    <a class="dv-card" href="${L.data}"><b>${T("Download the data")}</b><small>${T("The whole Quran, translations and word by word, ready to use.")}</small><i>↗</i></a>
    <a class="dv-card" href="https://github.com/${L.repo}" target="_blank" rel="noopener"><b>${T("Get the code")}</b><small>${T("Clone this website and host it yourself.")}</small>
      <span class="dv-gh"><em>★ <span id="ghStars">${FALLBACK.stars}</span></em><em>⑂ <span id="ghForks">${FALLBACK.forks}</span></em></span></a>
    <div class="dv-embed"><b>${T("Put the reader on your site")}</b><textarea readonly rows="4" spellcheck="false" dir="ltr" aria-label="${T("Embed code")}">${esc(snippet)}</textarea>
      <small class="dv-hint">${T("API key? It is optional today; add {code} to the div if you have one.").replace("{code}", '<code dir="ltr">data-api-key="…"</code>')}</small>
      <div class="dv-row"><button type="button" id="dvCopy">${T("Copy code")}</button><a href="embed-demo.html">${T("See an example")}</a></div></div>`;
  document.body.appendChild(pop);

  /* ---------- version menu: this is V5; earlier versions are one click away ---------- */
  const vpop = document.createElement("div");
  vpop.className = "verpop"; vpop.id = "verpop"; vpop.hidden = true; vpop.setAttribute("role", "menu"); vpop.setAttribute("aria-label", GQL.t("GlobalQuran.com versions"));
  vpop.innerHTML = `<div class="vp-h">${T("Versions")}</div><span class="vp-cur" role="menuitem" aria-current="true">V5 <em>${T("this version")}</em></span>` + VERSIONS.map(([n, h]) => `<a role="menuitem" href="${h}">${esc(n)}<i>↗</i></a>`).join("");
  document.body.appendChild(vpop);

  const btn = $id("sbDev");
  function $id(id) { return document.getElementById(id); }
  function setStats(s) { $id("ghStars").textContent = s.stars; $id("ghForks").textContent = s.forks; }
  async function stats() {   // cached for 6 hours so visitors don't hammer the GitHub API
    let c = null; try { c = JSON.parse(localStorage.getItem("gq2.gh") || "null"); } catch (e) {}
    if (c) setStats(c); if (c && Date.now() - c.t < 6 * 3600e3) return;
    try { const r = await fetch("https://api.github.com/repos/" + L.repo); if (!r.ok) return; const d = await r.json(); const s = { stars: d.stargazers_count, forks: d.forks_count, t: Date.now() };
      setStats(s); try { localStorage.setItem("gq2.gh", JSON.stringify(s)); } catch (e) {} } catch (e) {}
  }
  /* line the panel up with its button's right edge, but never let it run off the left of a narrow screen (on a phone the button is far from the right edge and the panel is almost as wide as the screen) */
  function place(panel, button) {
    const r = button.getBoundingClientRect(), w = panel.offsetWidth || 0;
    panel.style.right = Math.min(Math.max(8, innerWidth - r.right), Math.max(8, innerWidth - w - 8)) + "px";
  }
  function toggle(open) {
    const v = open ?? pop.hidden; pop.hidden = !v; btn.setAttribute("aria-expanded", v);
    if (v) { place(pop, btn); stats(); }
  }
  const vbtn = $id("sbVer");
  function toggleVer(open) {
    const v = open ?? vpop.hidden; vpop.hidden = !v; vbtn.setAttribute("aria-expanded", v);
    if (v) { toggle(false); place(vpop, vbtn); }
  }
  /* get the app: the same kind of panel, built from data/apps.json the first time it opens */
  const abtn = $id("sbApp"); let apop = null;
  function toggleApp(open) {
    if (!abtn) return;
    if (!apop) { if (open === false) return; apop = GQApps.panel(); document.body.appendChild(apop); }
    const v = open ?? apop.hidden; apop.hidden = !v; abtn.setAttribute("aria-expanded", v);
    if (v) { toggle(false); toggleVer(false); place(apop, abtn); GQApps.fill(apop).then(() => place(apop, abtn)); }
  }
  btn.onclick = () => { toggle(); if (!pop.hidden) { toggleVer(false); toggleApp(false); } };
  vbtn.onclick = () => { toggleVer(); if (!vpop.hidden) toggleApp(false); };
  if (abtn) abtn.onclick = () => toggleApp();
  addEventListener("pointerdown", e => { if (!pop.hidden && !e.target.closest("#devpop, #sbDev")) toggle(false); if (!vpop.hidden && !e.target.closest("#verpop, #sbVer")) toggleVer(false); if (apop && !apop.hidden && !e.target.closest("#apppop, #sbApp")) toggleApp(false); });
  addEventListener("keydown", e => { if (e.key === "Escape") { if (apop && !apop.hidden) abtn.focus(); toggle(false); toggleVer(false); toggleApp(false); } });
  $id("dvCopy").onclick = e => { const t = pop.querySelector("textarea"); t.select();
    (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => { e.target.textContent = GQL.t("Copied") + " ✓"; setTimeout(() => { e.target.textContent = GQL.t("Copy code"); }, 1600); }, () => { document.execCommand && document.execCommand("copy"); }); };

  /* ---------- footer links (in the sidebar footer) ---------- */
  const foot = document.querySelector(".side-foot");
  if (foot) {
    const links = [[GQL.t("Donate"), L.donate], [GQL.t("About us"), L.about], [GQL.t("Contact us"), L.contact]];   // the footer stays this small; developer links live in the top "For developers" panel
    const nav = document.createElement("nav"); nav.className = "site-links"; nav.setAttribute("aria-label", "GlobalQuran.com");
    nav.innerHTML = links.map(([t, h]) => `<a href="${h}">${esc(t)}</a>`).join("<span>·</span>");
    if (window.GQA && GQA.enabled) { const pv = document.createElement("a"); pv.href = "#"; pv.textContent = GQL.t("Privacy"); pv.onclick = e => { e.preventDefault(); GQA.open(); }; nav.appendChild(Object.assign(document.createElement("span"), { textContent: "·" })); nav.appendChild(pv); }
    foot.appendChild(nav);
  }

  function siteCss() {
    if (document.getElementById("gqSiteCss")) return;
    const l = document.createElement("link"); l.id = "gqSiteCss"; l.rel = "stylesheet"; l.href = "site.css?v=10"; document.head.appendChild(l);
  }

  /* ---------- get the app: the list (data/apps.json), the top bar menu's panel, the Android card, the sidebar row, the Offline panel line ----------
     Runs before the consts above exist (it is called at the top), so it keeps its own helpers. Nothing about the device is stored or sent;
     a click is counted as app_link {from, app} when usage statistics are on. */
  function getApp(site, embedded) {
    siteCss();
    const t = (s, v) => GQL.t(s, v);
    const E = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const PAGE = local && !embedded ? new URL("apps.html", document.baseURI).href : "https://globalquran.com/apps";
    const TGT = embedded ? ' target="_blank" rel="noopener"' : "";
    const ICON = new URL("img/icons/icon-96.webp", document.baseURI).href;
    const STORE = { apple: "App Store", mac: "Mac App Store", play: "Google Play", meta: "Meta Horizon Store", lg: "LG Content Store", msstore: "Microsoft Store", wordpress: "WordPress.org" };
    const I = {
      phone: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
      laptop: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M1.5 19.5h21"/>',
      tv: '<rect x="2.5" y="4" width="19" height="13" rx="1.5"/><path d="M8 21h8"/>',
      watch: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l1-3.5h4L15 6M9 18l1 3.5h4l1-3.5"/>',
      vr: '<path d="M3 9.5C3 8 4 7 5.5 7h13C20 7 21 8 21 9.5V14c0 1.5-1 2.5-2.5 2.5H16l-2-2.5h-4l-2 2.5H5.5C4 16.5 3 15.5 3 14z"/>',
      car: '<rect x="3" y="9" width="18" height="8" rx="3"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M6 9l2-4h8l2 4"/>'
    };
    const svg = (k, s = 17) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true">${I[k]}</svg>`;
    const dev = (() => {   // only to put this device's own app first
      const ua = navigator.userAgent || "", touch = navigator.maxTouchPoints > 1;
      if (/OculusBrowser|Quest/i.test(ua)) return "quest";
      if (/iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && touch)) return "ios";
      if (/Android/.test(ua)) return /TV|AFT|BRAVIA/i.test(ua) ? "androidtv" : "android";
      if (/Macintosh/.test(ua)) return "mac";
      if (/Windows/.test(ua)) return "windows";
      if (/Linux|X11|CrOS/.test(ua)) return "linux";
      return "";
    })();
    let data = null, got = null;
    const load = () => got || (got = fetch(new URL("data/apps.json", document.baseURI)).then(r => r.ok ? r.json() : null).catch(() => null).then(d => (data = d)));
    const find = id => { if (data) for (const g of data.groups) for (const a of g.apps) if (a.id === id) return a; return null; };
    const live = id => { const a = find(id); return a ? a.links.find(l => l.status === "live" && l.url) || null : null; };
    const track = (from, app) => { try { window.GQA && GQA.track && GQA.track("app_link", { from, app }); } catch (e) {} };
    document.addEventListener("click", e => { const a = e.target.closest && e.target.closest("[data-gqapp]"); if (a) track(a.dataset.gqapp, a.dataset.app || ""); });
    load();

    const MINE = { ios: "On this iPhone or iPad", android: "On this phone", mac: "On this Mac", windows: "On this PC", linux: "On this computer" };
    const MENU = [["ios", "iPhone and iPad", "phone"], ["android", "Android", "phone"], ["mac", "Mac", "laptop"], ["windows", "Windows, Linux", "laptop"],
      ["appletv", "Apple TV", "tv"], ["applewatch", "Apple Watch", "watch"], ["vision", "Vision Pro", "vr"], ["quest", "Meta Quest", "vr"]];
    const api = {
      panel() {
        const p = document.createElement("div");
        p.className = "apppop"; p.id = "apppop"; p.hidden = true; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", t("Get the app"));
        p.innerHTML = `<div class="ap-h"><b>${E(t("Get the app"))}</b><span>${E(t("Free · no ads"))}</span></div><div class="ap-body"></div>`;
        return p;
      },
      fill(p) {
        return load().then(() => {
          const body = p.querySelector(".ap-body"); if (!body || body.dataset.ok) return; body.dataset.ok = "1";
          if (!data) { body.innerHTML = `<a class="ap-all" href="${E(PAGE)}"${TGT}>${E(t("All apps"))} ›</a>`; return; }
          const m = MINE[dev] && live(dev);
          body.innerHTML = (m ? `<a class="ap-mine" href="${E(m.url)}"${TGT} data-gqapp="menu" data-app="${E(dev)}"><img src="${E(ICON)}" alt="" width="46" height="46"><span><b>${E(t(MINE[dev]))}</b><small>${E(t("Read and listen, also offline"))}</small></span><em>${E(STORE[m.store] || t("Download"))}</em></a>` : "") +
            `<div class="ap-list">` + MENU.map(([id, name, ic]) => {
              const l = live(id) || (id === "windows" ? live("linux") : null);
              const href = l ? l.url : PAGE + "#app-" + id, sub = l ? (STORE[l.store] || t("Download")) : t("Coming soon");
              return `<a href="${E(href)}"${l || embedded ? ' target="_blank" rel="noopener"' : ""} data-gqapp="menu" data-app="${id}"><span class="ap-ic">${svg(ic)}</span><span><b>${E(t(name))}</b><small>${E(sub)}</small></span></a>`;
            }).join("") + `</div><div class="ap-foot"><small>${svg("car", 15)}${E(t("CarPlay and Android Auto built in"))}</small><a href="${E(PAGE)}"${TGT} data-gqapp="menu" data-app="all">${E(t("All apps"))} ›</a></div>` +
            `<a class="ap-ms" href="https://muslimsalat.com/apps" target="_blank" rel="noopener" data-gqapp="menu" data-app="muslimsalat"><img src="${E(new URL("img/icons/muslimsalat-192.png", document.baseURI).href)}" alt="" width="30" height="30"><span><b>${E(t("Prayer times and adhan"))}</b><small>${E(t("MuslimSalat apps, from the same team"))}</small></span><em>${E(t("See them"))} ›</em></a>`;
        });
      },
      /* one line at the foot of the Offline panel (offline.js asks for it): the app keeps the whole Quran offline */
      offRow() {
        const SENT = { ios: "Every surah and voice, in the iPhone and iPad app", android: "Every surah and voice, in the Android app", mac: "Every surah and voice, in the Mac app" };
        const l = SENT[dev] && live(dev); if (!l) return "";
        return `<a class="op-app" href="${E(l.url)}" target="_blank" rel="noopener" data-gqapp="offline" data-app="${dev}"><img src="${E(ICON)}" alt="" width="34" height="34"><span><b>${E(t("The whole Quran, always offline"))}</b><small>${E(t(SENT[dev]))}</small></span><em>${E(t("Get it"))} ›</em></a>`;
      }
    };
    window.GQApps = api;

    /* the sidebar row, above the footer links */
    const side = document.getElementById("side"), sfoot = side && side.querySelector(".side-foot");
    if (sfoot) {
      const a = document.createElement("a"); a.className = "side-app"; a.href = PAGE; if (embedded) { a.target = "_blank"; a.rel = "noopener"; }
      a.dataset.gqapp = "side"; a.dataset.app = "all";
      a.innerHTML = `<img src="${E(ICON)}" alt="" width="34" height="34"><span><b>${E(t("Get the app"))}</b><small>${svg("phone", 15)}${svg("laptop", 15)}${svg("tv", 15)}${svg("watch", 15)}${svg("vr", 15)}</small></span><i aria-hidden="true">›</i>`;
      sfoot.before(a);
    }

    /* the Android card: phones only (iPhones get Safari's own App Store bar, added by the hosting function), at most 3 visits, × hides it for good */
    if (dev === "android") {
      const KEY = "gq2.appchip", mem = {};
      const get = () => { if (embedded) return mem; try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } };
      const put = v => { if (embedded) { Object.assign(mem, v); return; } try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
      const st = get();
      if (!st.x && (st.n || 0) < 3) setTimeout(function show(tries = 0) {
        const ck = document.getElementById("cookie"), host = ck ? ck.parentElement : null, l = live("android");
        if (!host || !l) return;
        if ((!ck.hidden || document.documentElement.classList.contains("ls-full")) && tries < 20) { setTimeout(() => show(tries + 1), 15000); return; }
        const c = document.createElement("div"); c.className = "appchip"; c.setAttribute("role", "region"); c.setAttribute("aria-label", t("Global Quran app"));
        c.innerHTML = `<img src="${E(ICON)}" alt="" width="40" height="40"><span><b>Global Quran</b><small>${E(t("Offline, widgets, Android Auto"))}</small></span><a class="ac-go" href="${E(l.url)}" target="_blank" rel="noopener" data-gqapp="chip" data-app="android">${E(t("Get it"))}</a><button type="button" class="ac-x" aria-label="${E(t("Not now"))}">×</button>`;
        host.appendChild(c); if (window.gqLayoutVars) window.gqLayoutVars(c); put({ n: (st.n || 0) + 1 });
        const bye = never => { c.remove(); if (never) put({ n: (st.n || 0) + 1, x: 1 }); };
        c.querySelector(".ac-x").onclick = () => bye(true);
        c.querySelector(".ac-go").addEventListener("click", () => bye(true));
      }, 20000);
    }
    return api;
  }
})();

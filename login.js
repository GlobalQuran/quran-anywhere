/* Global Quran reader: optional sign-in.
 *
 * Nothing here is needed to read. Saved verses, the place you stopped and settings live on the device as before; signing in
 * only keeps them on every device. Three places ask, none of them a wall:
 *   - a small card next to the Save button, right after a verse is saved (also in embeds, where sign-in opens in a window)
 *   - a Sign in card on the menu's Saved tab (once signed in, Sign out is at the top of Settings)
 *   - on a return visit, Google's "Continue as ..." card; and from the 5th visit a small "pick up where you stopped" pill
 * Closing a card with its x hides asking for 3 days; after 3 closes it never asks again. The pill has its own schedule (see below).
 *
 * Turn it off with ?login=0, window.GQ_LOGIN = false, or data-login="0" on the embed.
 * Embeds are on globalquran.com inside an iframe, so third-party cookies may be blocked: they sign in through a popup and
 * receive a short-lived token (kept for the tab only) instead of using the cookie.
 */
(function () {
  "use strict";
  const qs = new URLSearchParams(location.search);
  const App = window.GQApp;
  const T = GQL.t, N = GQL.num;   // words and numbers in the reader's language (i18n.js)
  if (!App || qs.get("login") === "0" || window.GQ_LOGIN === false) return;
  const EMBED = App.EMBED;

  /* ---------- where things are (overrides only for local testing or our own hosts) ---------- */
  const okHost = h => h === "localhost" || h === "127.0.0.1" || /(^|\.)globalquran\.com$/.test(h);
  const base = (v, fallback) => { try { const u = new URL(v); return okHost(u.hostname) ? u.origin : fallback; } catch (e) { return fallback; } };
  const AUTH = base(window.GQ_AUTH_URL || qs.get("auth"), "https://api-login.globalquran.com");
  const LOGIN = base(window.GQ_LOGIN_URL || qs.get("loginurl"), "https://login.globalquran.com");

  /* ---------- small storage helpers (never throw; fall back to memory) ---------- */
  const mem = {}; const P = EMBED ? "gq2e." : "gq2.";
  const kv = {
    get(k) { try { const v = localStorage.getItem(P + k); if (v != null) return v; } catch (e) {} return mem[k] ?? null; },
    set(k, v) { mem[k] = v; try { localStorage.setItem(P + k, v); } catch (e) {} },
    del(k) { delete mem[k]; try { localStorage.removeItem(P + k); } catch (e) {} },
  };
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return mem["s" + k] ?? null; } }, set(k, v) { mem["s" + k] = v; try { sessionStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- how often we may ask ---------- */
  const DAYS = 3, MAX = 3;
  const nag = () => { try { return JSON.parse(kv.get("nag") || "{}"); } catch (e) { return {}; } };
  const mayAsk = () => { const s = nag(); return (s.n || 0) < MAX && Date.now() - (s.t || 0) > DAYS * 864e5; };
  const closedByUser = () => { const s = nag(); kv.set("nag", JSON.stringify({ n: (s.n || 0) + 1, t: Date.now() })); };

  /* ---------- state ---------- */
  let user = null;     // { user_id, name, email }
  let token = null;    // embeds only: { t, exp }
  let providers = null; // { providers: [...], googleClientId }
  let applying = false;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  async function api(path, opt = {}) {
    const h = { Accept: "application/json" };
    if (opt.body) h["Content-Type"] = "application/json";
    if (EMBED) { if (!token || token.exp < Date.now()) { const e = new Error("signed out"); e.status = 401; throw e; } h.Authorization = "Bearer " + token.t; }
    const go = keepalive => fetch(AUTH + path, { method: opt.method || "GET", headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined, credentials: EMBED ? "omit" : "include", cache: "no-store", keepalive });
    const r = await (opt.keepalive ? go(true).catch(() => go(false)) : go(false));   // keepalive lets a request outlive a closing page; a browser that refuses it gets a plain one
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  const loadProviders = () => providers ? Promise.resolve(providers) : fetch(AUTH + "/api/gq/providers").then(r => r.json()).then(p => (providers = p)).catch(() => (providers = { providers: [] }));

  /* ---------- what is kept ---------- */
  const SET_KEYS = ["trs", "rtr", "reciter", "theme", "font", "fsAr", "fsTr", "layout", "speed", "tajweed", "tlit", "wbw", "credit", "follow", "rdtr", "rd", "tabs", "view", "lastview", "mode", "modes", "tlid", "lsbg", "keyhide", "tr", "lang", "digits"];
  function collect() {
    const d = { bm: App.getBms() };
    if (!EMBED) {   // an embed only keeps saved verses: the host page decides the look and where it opens
      const pos = App.store.get("pos"); if (pos) d.pos = pos;
      const set = {}; SET_KEYS.forEach(k => { const v = App.store.get(k); if (v != null) set[k] = String(v); }); d.set = set;
    }
    return d;
  }
  /* Keeping devices in step. "base" is what this device and the account last agreed on, so each side's own changes can be told apart:
     what only one side changed wins; saved verses keep both sides' additions and removals; when both moved the place, the later one wins. */
  const baseGet = () => { try { return JSON.parse(kv.get("syncBase") || "null"); } catch (e) { return null; } };
  const baseSet = b => kv.set("syncBase", JSON.stringify(b));
  const posAt = () => +App.store.get("posAt") || 0;
  const sameList = (a, b) => (a || []).slice().sort().join() === (b || []).slice().sort().join();
  const LOADED = Date.now();
  function merge(mine, theirs, base, theirsAt) {
    const out = {};
    const L = new Set(mine.bm), R = new Set(theirs.bm || mine.bm), B = new Set(base.bm || []);
    out.bm = [...new Set([...L, ...R])].filter(k => (L.has(k) && R.has(k)) || !B.has(k));
    if (EMBED) return out;
    const iMoved = !!mine.pos && mine.pos !== base.pos && posAt() > (base.t || 0);
    const theyMoved = !!theirs.pos && theirs.pos !== base.pos;
    if (iMoved && theyMoved) out.pos = App.playing() || posAt() >= theirsAt ? mine.pos : theirs.pos;
    else out.pos = iMoved ? mine.pos : theirs.pos || mine.pos;
    out.set = {};
    SET_KEYS.forEach(k => {
      const m = mine.set[k], t = (theirs.set || {})[k], changedHere = m !== undefined && m !== (base.set || {})[k];
      const v = changedHere || t === undefined ? m : t;
      if (v !== undefined) out.set[k] = v;
    });
    return out;
  }
  /* puts onto this device what changed elsewhere ("data" compared with "mine", what was here when the request left); anything the person
     changed while the request was under way is kept. Returns the settings now in use here (those not taken yet stay "theirs" until the next load) */
  function apply(data, mine, allowSettings, at) {
    applying = true;
    try {
      const now = App.getBms();
      if (data.bm) {
        const bm = [...new Set([...data.bm, ...now.filter(k => !mine.bm.includes(k))])].filter(k => now.includes(k) || !mine.bm.includes(k));
        if (!sameList(bm, now)) App.setBms(bm);
      }
      if (EMBED) return {};
      const moving = data.pos && data.pos !== mine.pos && (App.store.get("pos") || undefined) === mine.pos ? App.goTo(data.pos, { at }) : null;   // "at": when the account got it, so the apps' widgets take it too
      const here = collect().set;
      if (allowSettings && data.set) {
        let changed = false;
        Object.entries(data.set).forEach(([k, v]) => { if (SET_KEYS.includes(k) && v !== mine.set[k] && here[k] === mine.set[k]) { App.store.set(k, v); here[k] = v; changed = true; } });
        if (changed && !ss.get("gq.reloaded")) { ss.set("gq.reloaded", "1"); Promise.race([moving, new Promise(r => setTimeout(r, 5000))]).then(App.reload, App.reload); }   // after the place is kept
      }
      return here;
    } finally { applying = false; }
  }
  const put = body => api("/api/gq/sync", { method: "PUT", body, keepalive: document.hidden });
  async function sync(allowSettings) {
    if (!user) return;
    const id = String(user.user_id);
    if (kv.get("syncUser") !== id) {   // first time on this device: put what is saved here together with the account's
      const t = Date.now(), mine = collect(), r = await put({ merge: true, data: mine });
      kv.set("syncUser", id); kv.del("dirty");
      baseSet({ bm: r.data.bm || [], pos: r.data.pos, set: r.data.set || {}, t });
      apply(r.data, mine, true, Date.parse(r.updated_at) || 0);
      return;
    }
    const r = await api("/api/gq/sync");
    const t = Date.now(), mine = collect(), theirs = r.data || {};
    let base = baseGet();
    if (!base) {   // a device that synced before "base" was kept: changes it had not sent yet are its own, everything else comes from the account
      base = kv.get("dirty") === "1" ? { bm: theirs.bm || [], set: theirs.set || {}, t: LOADED } : { bm: mine.bm, set: mine.set, t: LOADED };
    }
    const theirsAt = Date.parse(r.updated_at) || 0, out = merge(mine, theirs, base, theirsAt);
    const send = {};
    if (out.bm && !sameList(out.bm, theirs.bm)) send.bm = out.bm;
    if (out.pos && out.pos !== theirs.pos) send.pos = out.pos;
    if (out.set && Object.entries(out.set).some(([k, v]) => (theirs.set || {})[k] !== v)) send.set = Object.assign({}, theirs.set, out.set);
    if (Object.keys(send).length) await put({ data: send });
    const here = apply(out, mine, allowSettings, theirsAt);
    const agreed = {};   // a setting changed elsewhere but not taken here yet stays unagreed, so the next load takes it
    Object.entries(out.set || {}).forEach(([k, v]) => { agreed[k] = here[k] === v || mine.set[k] !== (base.set || {})[k] ? v : mine.set[k]; });
    baseSet({ bm: out.bm, pos: out.pos, set: agreed, t });
    kv.del("dirty");
  }
  /* the quick way for the usual case, only the place moved (every verse while listening): send just that */
  async function pushNow() {
    if (!user) return;
    const base = baseGet(), mine = collect();
    const onlyPlace = !EMBED && base && sameList(mine.bm, base.bm) && !Object.entries(mine.set).some(([k, v]) => (base.set || {})[k] !== v);
    if (!onlyPlace) return sync(false);
    if (!mine.pos || mine.pos === base.pos || posAt() <= (base.t || 0)) return;
    const t = Date.now();
    await put({ data: { pos: mine.pos } });
    baseSet(Object.assign({}, baseGet() || base, { pos: mine.pos, t }));
  }
  let queue = Promise.resolve(), pushT = 0, syncedAt = 0, live = false;   // live: the first sync after signing in has been asked for
  const inTurn = fn => (queue = queue.then(fn).catch(e => {   // one request at a time; offline or server down: everything stays on the device and is sent next time
    if (e && e.status === 401) { user = null; token = null; ss.set("gq.tok", ""); ringOut(); renderSide(); }
  }));
  /* Progress (the rings, ring.js) has its own address: the server joins what every device sends, so there is nothing to compare here. */
  const Ring = EMBED ? null : window.GQRing || null;
  const APP = window.GQ_APP && GQ_APP.native ? GQ_APP.platform : window.gqElectron ? { darwin: "mac", win32: "windows", linux: "linux" }[gqElectron.platform] || "linux" : "web";
  async function syncProgress(onlySend) {
    const S = Ring && Ring.state; if (!S || !user) return;
    const id = String(user.user_id), path = "/api/gq/progress"; let isNew = false;
    if (S.owner() !== id) { S.signedIn(id, await api(path)); isNew = true; }   // just signed in: what was done here joins the account's
    if (S.dirty()) {
      const t = S.take(); let a;
      try { a = await api(path, { method: "PUT", body: { z: t.z, s: t.s, m: t.m, app: APP, stats: !!window.GQA && GQA.consent() === "granted" }, keepalive: document.hidden }); } catch (e) { S.failed(t); throw e; }
      isNew = S.took(t, a) || isNew;
    } else if (onlySend) return;
    else isNew = S.got(await api(path)) || isNew;
    Ring.synced(isNew);
  }
  let ringT = 0;
  const sendRing = () => { clearTimeout(ringT); ringT = 0; return live ? inTurn(() => syncProgress(true)) : null; };
  addEventListener("gq:progress", e => { if (!user || !live) return; clearTimeout(ringT); if (e.detail && e.detail.now) return sendRing(); ringT = setTimeout(sendRing, 5000); });
  addEventListener("gq:audio", () => { if (ringT && !App.playing()) sendRing(); });
  const push = () => { clearTimeout(pushT); pushT = 0; return live ? inTurn(pushNow) : null; };
  addEventListener("gq:store", e => {
    const k = e.detail && e.detail.k; if (applying || !user || !live) return;
    if (k === "bm" || (!EMBED && (k === "pos" || SET_KEYS.includes(k)))) { clearTimeout(pushT); pushT = setTimeout(push, 1500); }
  });
  /* coming back to the reader (another tab, the app brought forward, the network back): fetch what changed on other devices. Leaving it: send at once. */
  function refresh() {
    if (!user && unsure && !document.hidden && navigator.onLine !== false) { unsure = false; checkSession(false); return; }   // opened with no connection: now the account can be asked
    if (!user || !live || document.hidden || Date.now() - syncedAt < 5000) return;
    syncedAt = Date.now(); inTurn(() => sync(false)); inTurn(() => syncProgress());
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); else { if (pushT) push(); if (ringT) sendRing(); } });
  addEventListener("pagehide", () => { if (pushT) push(); if (ringT) sendRing(); });
  addEventListener("focus", refresh); addEventListener("online", refresh);

  /* ---------- signing in ---------- */
  function startSignIn(method) {
    const u = new URL(LOGIN + "/");
    u.searchParams.set("mode", "popup"); u.searchParams.set("origin", location.origin); u.searchParams.set("reason", "save");
    if (method) u.searchParams.set("provider", method);
    const w = window.open(u.href, "gq-login", "popup=yes,width=440,height=700");
    if (!w) {   // pop-ups blocked: on the website go there and come back; an embed asks to allow them
      if (!EMBED) { const f = new URL(LOGIN + "/"); f.searchParams.set("reason", "save"); f.searchParams.set("redirect", location.href); location.href = f.href; }
      else App.toast(T("Allow pop-ups to sign in"));
      return;
    }
    const t = setInterval(() => { if (w.closed) { clearInterval(t); if (!EMBED && !user) checkSession(true); } }, 700);
  }
  addEventListener("message", e => {
    if (e.origin !== LOGIN) return;
    const d = e.data; if (!d || d.type !== "gq-login" || !d.token) return;
    if (EMBED) {
      token = { t: d.token, exp: Date.now() + Math.max(60, d.expires_in || 900) * 1000 - 5000 };
      user = d.user || {};
      ss.set("gq.tok", JSON.stringify({ token, user }));
      signedIn(true);
    } else checkSession(true);
  });
  let unsure = false;   // the account could not be asked (no connection)
  const ringOut = () => { const S = Ring && Ring.state; if (S && S.owner()) { S.signedOut(); Ring.synced(false); } };   // the rings stay and go on counting; the next sign-in sends what is new
  async function checkSession(fresh) {
    try { const s = await api("/api/gq/session"); user = s.user; unsure = false; } catch (e) { user = null; unsure = !e.status; }
    if (user) return signedIn(fresh);
    renderSide(); if (!unsure && !EMBED) { if (App.ready) await App.ready; ringOut(); }
  }
  async function signedIn(fresh) {
    closeCard(); closePill(); renderSide();
    if (App.ready) await Promise.race([App.ready, new Promise(r => setTimeout(r, 60000))]);   // the page must be up (its place known) before it is compared with the account's
    syncedAt = Date.now(); live = true; await inTurn(() => sync(!fresh)); await inTurn(() => syncProgress());
    if (fresh) App.toast(user.name ? T("Signed in as {name}. Saved verses are kept on every device.", { name: user.name }) : T("Signed in. Saved verses are kept on every device."));
  }
  async function signOut() {
    try { if (!EMBED) await fetch(AUTH + "/api/v1/auth/logout", { method: "POST", credentials: "include" }); } catch (e) {}
    user = null; token = null; live = false; clearTimeout(pushT); pushT = 0; clearTimeout(ringT); ringT = 0; ringOut(); ss.set("gq.tok", ""); kv.del("syncUser"); kv.del("syncBase"); kv.del("dirty");
    renderSide(); App.toast(T("Signed out. Your saved verses stay on this device."));
  }

  /* ---------- the card next to Save ---------- */
  const G = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.6a4.8 4.8 0 0 1-2.1 3.1v2.6h3.4c2-1.8 3.1-4.5 3.1-7.5z"/><path fill="#34A853" d="M12 22.5c2.8 0 5.2-.9 6.9-2.5l-3.4-2.6c-.9.6-2.1 1-3.5 1-2.7 0-5-1.8-5.8-4.3H2.7v2.7A10.5 10.5 0 0 0 12 22.5z"/><path fill="#FBBC05" d="M6.2 14.1a6.300 6.300 0 0 1 0-4.200V7.200H2.700a10.500 10.500 0 0 0 0 9.600z"/><path fill="#EA4335" d="M12 5.800c1.500 0 2.800.5 3.900 1.500l2.900-2.900A10.500 10.500 0 0 0 2.700 7.200l3.500 2.700C7 7.600 9.300 5.800 12 5.800z"/></svg>';
  const A = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="#fff"><path d="M16.400 12.700c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9s-1.800-.8-3-.8c-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.7 3-.7s1.800.7 3 .7c1.300 0 2.100-1.100 2.800-2.200.9-1.300 1.300-2.500 1.300-2.600-.1 0-2.500-1-2.500-3.900zM14.200 5.800c.6-.8 1.100-1.900.9-3-.9 0-2.100.6-2.700 1.400-.6.7-1.100 1.800-1 2.900 1.100.1 2.200-.5 2.800-1.300z"/></svg>';
  let card = null, shown = false, offClick = null;
  function closeCard() { if (card) { card.remove(); card = null; } removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", offClick, true); }
  const onKey = e => { if (e.key === "Escape") closeCard(); };
  async function showCard(anchor) {
    if (card || shown || user) return; shown = true;
    const p = await loadProviders(); if (user || card) return;
    const have = new Set(p.providers || []);
    card = el("div", "sg-card"); card.setAttribute("role", "dialog"); card.setAttribute("aria-label", T("Keep your saved verses on every device"));
    card.innerHTML = '<button class="sg-x" aria-label="' + esc(T("Close")) + '">×</button><h3>' + esc(T("Saved on this device")) + '</h3><p>' + esc(T("Sign in to keep your saved verses, where you stopped and your settings on every device.")) + '</p>' +
      (have.has("google") ? '<button class="sg-b" data-m="google">' + G + esc(T("Continue with Google")) + '</button>' : "") +
      (have.has("apple") ? '<button class="sg-b sg-a" data-m="apple">' + A + esc(T("Continue with Apple")) + '</button>' : "") +
      (have.size ? '<button class="sg-link" data-m="email">' + esc(T("Use email instead")) + '</button>' : '<button class="sg-b" data-m="email">' + esc(T("Continue with email")) + '</button>');
    document.body.appendChild(card);
    card.addEventListener("click", e => {
      if (e.target.closest(".sg-x")) { closedByUser(); closeCard(); return; }
      const b = e.target.closest("[data-m]"); if (b) startSignIn(b.dataset.m);
    });
    place(card, anchor);
    addEventListener("keydown", onKey);
    offClick = e => { if (card && !card.contains(e.target)) closeCard(); };
    setTimeout(() => document.addEventListener("pointerdown", offClick, true), 0);   // clicking elsewhere just puts it away (no count)
  }
  function place(c, a) {
    const vw = innerWidth, vh = innerHeight;
    if (vw < 460) { c.classList.add("sheet"); return; }   // narrow: a bottom sheet
    if (!a || !a.getBoundingClientRect) { c.style.left = Math.max(10, (vw - c.offsetWidth) / 2) + "px"; c.style.top = Math.max(10, vh - c.offsetHeight - 90) + "px"; c.classList.add("noarrow"); c.style.setProperty("--ax", "-99px"); return; }
    const r = a.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight;
    const left = Math.max(10, Math.min(vw - w - 10, r.left + r.width / 2 - 36));
    const below = r.bottom + 14 + h < vh;
    c.style.left = left + "px"; c.style.top = (below ? r.bottom + 12 : Math.max(10, r.top - 12 - h)) + "px";
    if (!below) c.classList.add("up");
    c.style.setProperty("--ax", Math.max(14, r.left + r.width / 2 - left - 5) + "px");
  }
  addEventListener("gq:saved", () => {
    if (user || !mayAsk()) return;
    const btn = document.querySelector(".ayah.sel [data-act=mark]");
    const vis = btn && btn.getBoundingClientRect().height ? btn : null;
    setTimeout(() => showCard(vis), 250);
  });

  /* ---------- the menu (website only): "Sign in" on the Saved tab, "Sign out" at the top of Settings ---------- */
  let side = null, acct = null;
  function renderSide() {
    if (EMBED) return;
    if (Ring) Ring.account(user, () => startSignIn());
    const list = $("#markList"), set = $("#tab-settings"); if (!list || !set) return;
    if (!side) { side = el("div"); list.parentNode.insertBefore(side, list); }
    if (!acct) { acct = el("div"); set.insertBefore(acct, set.firstChild); }
    if (user) {
      side.hidden = true; acct.hidden = false;
      acct.className = "sg-side on";
      acct.innerHTML = '<span>' + T("Signed in as {name}", { name: '<b style="display:inline;font:inherit;font-weight:700" dir="auto">' + esc(user.name || user.email || T("you")) + '</b>' }) + '</span><button class="sg-link" type="button">' + esc(T("Sign out")) + '</button>';
      $("button", acct).onclick = signOut;
    } else {
      acct.hidden = true; side.hidden = false;
      side.className = "sg-side";
      side.innerHTML = '<b>' + esc(T("Keep these on every device")) + '</b><small>' + esc(T("Sign in to keep your saved verses, where you stopped and your settings.")) + '</small><button class="ob pri" type="button">' + esc(T("Sign in")) + '</button>';
      $("button", side).onclick = () => startSignIn();
    }
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* ---------- return visits: Google's card (2nd visit on), and a small "pick up where you stopped" pill (own schedule) ---------- */
  let pill = null, pillShown = false;
  function closePill() { if (pill) { pill.remove(); pill = null; } }
  /* The pill: first on the 5th visit. "Not now" brings it back only when the reader moves to another surah, after a week, then
     after a month; after the third "Not now" it never comes back. Ignoring it (it fades after 20 s) counts for nothing. */
  const PILL_WAIT = [0, 7, 30], PILL_MAX = 3;
  const pillState = () => { try { return JSON.parse(kv.get("pill") || "{}"); } catch (e) { return {}; } };
  function pillDue(onLoad) {
    const st = pillState(), n = st.n || 0;
    if (n >= PILL_MAX || pillShown || user || EMBED) return false;
    if (n === 0) return onLoad && (+kv.get("visits") || 0) >= 5;
    return !onLoad && Date.now() - (st.t || 0) >= PILL_WAIT[n] * 864e5;
  }
  function showPill() {
    if (pill || user) return;
    const pos = App.store.get("pos"); if (!pos) return;
    pillShown = true;
    pill = el("div", "sg-pill"); pill.setAttribute("role", "status");
    pill.innerHTML = '<span>' + T("Pick up at {ref} on every device?", { ref: '<b><bdi>' + esc(N(pos)) + '</bdi></b>' }) + '</span><span class="sg-pb"><button class="ob pri sm" type="button">' + esc(T("Sign in")) + '</button><button class="sg-link" type="button">' + esc(T("Not now")) + '</button></span>';
    document.body.appendChild(pill);
    $(".ob", pill).onclick = () => startSignIn();
    $(".sg-link", pill).onclick = () => { const st = pillState(); kv.set("pill", JSON.stringify({ n: (st.n || 0) + 1, t: Date.now() })); closePill(); };
    setTimeout(closePill, 20000);
  }
  let lastSurah = 0;
  addEventListener("gq:store", e => {
    if (!e.detail || e.detail.k !== "pos") return;
    const s = +String(App.store.get("pos") || "").split(":")[0];
    if (lastSurah && s && s !== lastSurah && pillDue(false)) setTimeout(showPill, 800);
    if (s) lastSurah = s;
  });
  async function returnVisit() {
    if (EMBED || user || !mayAsk()) return;
    const p = await loadProviders();
    if (user || !(p.providers || []).includes("google") || !p.googleClientId) return;
    const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client?hl=" + GQL.ui; s.async = true;
    s.onload = () => {
      try {
        google.accounts.id.initialize({
          client_id: p.googleClientId, auto_select: false, cancel_on_tap_outside: true, use_fedcm_for_prompt: true,
          callback: async r => {
            try { await fetch(AUTH + "/api/auth/one-tap/callback", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ idToken: r.credential }) }); } catch (e) {}
            checkSession(true);
          },
        });
        google.accounts.id.prompt(n => { try { if (n.isDismissedMoment() && n.getDismissedReason() === "user_cancel") closedByUser(); } catch (e) {} });
      } catch (e) {}
    };
    document.head.appendChild(s);
  }

  /* ---------- start ---------- */
  async function start() {
    if (EMBED) {
      try { const t = JSON.parse(ss.get("gq.tok") || "null"); if (t && t.token && t.token.exp > Date.now() + 30000) { token = t.token; user = t.user; } } catch (e) {}
      if (user) signedIn(false);
      return;
    }
    renderSide();
    await checkSession(false);
    if (!user) {
      if (!ss.get("gq.visit")) { ss.set("gq.visit", "1"); kv.set("visits", String((+kv.get("visits") || 0) + 1)); }
      if ((+kv.get("visits") || 0) >= 2) setTimeout(returnVisit, 4000);   // never on a first visit
      lastSurah = +String(App.store.get("pos") || "").split(":")[0] || 0;
      if (pillDue(true)) setTimeout(showPill, 5000);
    }
  }
  start();
})();

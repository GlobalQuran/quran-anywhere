/* Progress: the gold ring around each surah's number fills as its verses are read or heard.
   One progress per surah, kept on this device (gq2.progress) and, once signed in, in the account, so every app shows the same rings (login.js sends it).
   The rules themselves (what the record is, how two devices' records join, starting again, resetting) are in progress.js, shared by all the apps; this file is what
   the reader does with them: the lists, the card of a surah, the end of a surah, the Settings part, and noticing what was read.
   app.js hands over what only it knows through GQRing.attach(). Nothing here runs in an embed. Turn it off with window.GQ_PROGRESS = false. */
window.GQRing = (() => {
  "use strict";
  const R = window.GQProgress;
  if (!R || !window.GQL || window.GQ_PROGRESS === false) return null;
  const T = GQL.t, TN = GQL.tn, N = GQL.num;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ALL = 6236, count = n => R.VERSES[n - 1];
  let api = null, P = null, SHOW = true;
  let days = {};                       // when a surah was finished on this device: { n: ms }
  let me = null, signIn = null, stepAt = 0;   // signed in as, how to sign in (login.js), when the account last answered

  /* ---------- keeping it ---------- */
  const parse = s => { try { return JSON.parse(s || "null"); } catch (e) { return null; } };
  function save() { api.store.set("progress", JSON.stringify(P.data())); }
  /* something was done here. now: worth sending at once (a reset, a surah finished), not in a few seconds */
  function changed(n, now) { save(); paint(n); dispatchEvent(new CustomEvent("gq:progress", { detail: { now: !!now } })); }

  /* ---------- numbers and words ---------- */
  const part100 = (done, all) => !done ? 0 : done >= all ? 100 : Math.min(99, Math.max(1, Math.round(done / all * 100)));
  const pct = n => part100(P.done(n), count(n)), pc = x => N(x) + "%";
  const going = n => !P.full(n) && (P.done(n) > 0 || P.round(n) > 1);
  const verses = n => TN(count(n), "{n} verse", "{n} verses");
  const status = n => P.full(n) ? T("Finished") + " · " + verses(n) : T("{p} · {n} left", { p: pc(pct(n)), n: P.left(n) });
  const ofAll = t => T("{p} of the Quran", { p: pc(part100(t.verses, ALL)) });
  function day(ms) {   // today, yesterday, 20 December
    const a = new Date(ms), b = new Date(), d = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
    try { return N(d >= 0 && d < 2 ? new Intl.RelativeTimeFormat(GQL.ui, { numeric: "auto" }).format(-d, "day") : new Intl.DateTimeFormat(GQL.ui, { day: "numeric", month: "long" }).format(a)); } catch (e) { return N(a.toLocaleDateString()); }
  }
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 6e4);
    try { const f = new Intl.RelativeTimeFormat(GQL.ui, { numeric: "auto" }); return N(m < 1 ? f.format(0, "second") : m < 60 ? f.format(-m, "minute") : f.format(-Math.round(m / 60), "hour")); } catch (e) { return ""; }
  }

  /* ---------- the ring ---------- */
  const C = 2 * Math.PI * 18;
  function svg(done, all) {
    const full = done >= all, arc = done / all * C;
    return `<svg class="pg-r" viewBox="0 0 40 40" aria-hidden="true"><circle class="t" cx="20" cy="20" r="18"/>${full ? '<circle class="a" cx="20" cy="20" r="18"/><circle class="d" cx="20" cy="20" r="15.300"/>' : done ? `<circle class="a" cx="20" cy="20" r="18" stroke-dasharray="${arc.toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 20 20)"/>` : ""}</svg>`;
  }
  const badge = n => P.round(n) > 1 ? `<i class="pg-x">×${N(P.round(n))}</i>` : "";

  /* ---------- the two lists (sidebar and quick picker) ---------- */
  const PLACES = [["side", "#surahList", "#surahFilter"], ["pick", "#pickList", "#pickFilter"]];
  const filter = { side: "all", pick: "all" };
  const rowHtml = n => `<button type="button" class="pg-b" data-pg="${n}"></button>`;
  function paintRow(li) {
    const a = li.firstElementChild, b = $("[data-pg]", li); if (!a || !b) return;
    const n = +b.dataset.pg, key = SHOW ? P.bits(n) + "/" + P.round(n) : "off"; if (li.dataset.pk === key) return; li.dataset.pk = key;
    const no = $(".s-no", a), sm = $("small", a), some = SHOW && (going(n) || P.full(n)); if (sm.dataset.t === undefined) sm.dataset.t = sm.textContent;
    no.className = "s-no" + (some ? " pg" + (P.full(n) ? " full" : "") : "");
    no.innerHTML = some ? svg(P.done(n), count(n)) + `<b>${N(n)}</b>` + badge(n) : N(n);
    sm.textContent = some ? status(n) : sm.dataset.t; sm.classList.toggle("pg-s", some);
    li.classList.toggle("pg-go", going(n)); li.classList.toggle("pg-fin", P.finished(n));
    b.hidden = !SHOW; b.setAttribute("aria-label", T("Progress in {name}: {status}", { name: api.name(n), status: some ? status(n) : pc(0) })); b.title = T("Progress");
  }
  function headHtml(where) {
    const t = P.total(), f = filter[where];
    const chip = (k, w, c) => `<button type="button" class="os-chip${c || ""}" data-pf="${k}" aria-pressed="${f === k}">${esc(w)}</button>`;
    return (SHOW ? `<div class="pg-sum"><div><b>${esc(T("{n} of {total} surahs finished", { n: t.finished, total: 114 }))}</b><span>${esc(ofAll(t))}</span></div><div class="pg-bar"><i style="width:${(t.part * 100).toFixed(2)}%"></i></div></div>` : "")
      + `<div class="pg-row"><div class="os-chips" role="group" aria-label="${esc(T("Show"))}">${chip("all", T("All"))}${SHOW ? chip("go", T("In progress")) + chip("fin", T("Finished")) : ""}${chip("ready", T("Offline"), " pg-off")}</div>`
      + (where === "side" ? `<button type="button" class="pg-cl pg-off" data-oa="lib" aria-label="${esc(T("Offline library"))}" title="${esc(T("Offline library"))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18.500a4.200 4.200 0 0 1-.7-8.300A5.600 5.600 0 0 1 17.100 8.900 4.800 4.800 0 0 1 17.500 18.500H7z"/><path d="M12 10.500v6M9.600 14.200 12 16.600l2.400-2.400"/></svg></button>` : "") + "</div>";
  }
  function paintHead() {
    PLACES.forEach(([where, list, box]) => {
      const ul = $(list), field = $(box); if (!ul || !field) return;
      let h = $(`.pg-head[data-in=${where}]`);
      if (!h) {
        h = document.createElement("div"); h.className = "pg-head"; h.dataset.in = where; field.parentNode.after(h);
        const none = document.createElement("p"); none.className = "pg-none"; none.hidden = true; none.textContent = T("Nothing here yet."); ul.before(none);
        field.addEventListener("input", () => empty(where));
      }
      const html = headHtml(where), had = h.contains(document.activeElement) && document.activeElement.dataset.pf;
      if (h.dataset.h !== html) { const x = $(".os-chips", h), left = x ? x.scrollLeft : 0; h.dataset.h = html; h.innerHTML = html; $(".os-chips", h).scrollLeft = left; if (had) { const b = $(`[data-pf=${had}]`, h); b && b.focus(); } }
      ["go", "fin", "ready"].forEach(k => ul.classList.toggle("f-" + k, filter[where] === k)); empty(where);
    });
  }
  function empty(where) {
    const [, list] = PLACES.find(p => p[0] === where), k = filter[where], cls = { go: ".pg-go", fin: ".pg-fin", ready: ".is-ready" }[k], p = $(list).previousElementSibling;
    if (p) p.hidden = !cls || !!$(`${list} li${cls}:not([hidden])`);
  }
  function setFilter(where, k) { filter[where] = k; if (where === "side" && window.GQOff) GQOff.strip(k === "ready"); paintHead(); const ul = $(PLACES.find(p => p[0] === where)[1]); (ul.closest(".tab") || ul).scrollTop = 0; }
  /* one surah changed, or (without n) everything */
  function paint(n) {
    if (!api) return;
    (n ? $$(`[data-pg="${n}"]`).map(b => b.closest("li")) : $$("#surahList li, #pickList li")).forEach(paintRow);
    paintHead(); settings();
  }

  /* ---------- a card over the page: a sheet from the bottom on phones, in the middle elsewhere ---------- */
  let box = null, back = null, after = null;
  function closeBox(done) { if (!box) return; box.remove(); box = null; const b = back, a = after; back = after = null; if (b && b.isConnected) b.focus({ preventScroll: true }); if (a && !done) a(); }
  function openBox(html, label, onClose) {
    const from = box ? back : document.activeElement; if (box) { box.remove(); box = null; } back = from; after = onClose || null;
    box = document.createElement("div"); box.className = "pg-over"; box.innerHTML = `<div class="pg-card" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">${html}</div>`;
    ["pointerdown", "wheel", "touchmove"].forEach(ev => box.addEventListener(ev, e => e.stopPropagation(), { passive: true }));   // the picker underneath stays open
    document.body.appendChild(box); $(".pg-card", box).focus({ preventScroll: true });
    box.addEventListener("click", e => { if (e.target === box || e.target.closest("[data-x]")) closeBox(); });
    return $(".pg-card", box);
  }
  document.addEventListener("keydown", e => {
    if (!box) return; e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); closeBox(); }
    else if (e.key === "Tab") { const f = $$("button", box).filter(b => b.offsetParent !== null); if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  }, true);

  /* one surah: how far, which verses, and what can be done about it */
  function card(n) {
    const c = count(n), full = P.full(n), done = P.done(n), per = c <= 30 ? 1 : 5, name = api.name(n);
    const [ps, pa] = String(api.store.get("pos") || "").split(":").map(Number), at = +api.store.get("posAt") || 0, here = ps === n;
    let to = here && pa ? pa : 1; if (!here) while (to < c && P.has(n, to)) to++;
    let map = ""; for (let a = 1; a <= c; a += per) { const z = Math.min(c, a + per - 1); let k = 0; for (let v = a; v <= z; v++) if (P.has(n, v)) k++; map += `<button type="button" data-a="${a}" aria-label="${esc(a === z ? T("Verse {n}", { n: a }) : N(a + "–" + z))}" style="--f:${Math.round(k / (z - a + 1) * 100)}%"></button>`; }
    const sub = full ? [verses(n), days[n] ? day(days[n]) : ""] : [T("{n} left", { n: c - done }), here && at ? T("last here {day}", { day: day(at) }) : ""];
    const el = openBox(`<div class="pg-t"><div><b>${esc(name)}</b><small>${esc([api.meaning(n), verses(n)].filter(Boolean).join(" · "))}</small></div><span class="sn" aria-hidden="true">${String(n).padStart(3, "0")}</span><button type="button" class="pg-close" data-x aria-label="${esc(T("Close"))}">×</button></div>
      <div class="pg-now"><span class="pg-big${full ? " full" : ""}">${svg(done, c)}<b>${full ? N(n) : pc(pct(n))}</b>${badge(n)}</span><div><b>${esc(full ? T("Finished") : T("{n} of {total} done", { n: done, total: c }))}</b><small>${esc(sub.filter(Boolean).join(" · "))}</small></div></div>
      <div class="pg-map">${map}</div>
      ${full ? "" : `<p class="pg-hint">${esc(per === 1 ? T("Each box is a verse. Tap one to open it.") : T("Each box is {n} verses. Tap one to open the surah there.", { n: 5 }))}</p>`}
      <button type="button" class="pg-go-b" data-do="${full ? "again" : "open"}">${esc(full ? T("Start again from verse {n}", { n: 1 }) : done || here || P.round(n) > 1 ? T("Continue from verse {n}", { n: to }) : T("Start from verse {n}", { n: 1 }))}</button>
      ${full ? `<p class="pg-hint mid">${esc(T("The ring starts from empty and shows {badge}. {name} still counts as finished.", { badge: "×" + N(P.round(n) + 1), name }))}</p>` : ""}
      <div class="pg-two"><button type="button" data-do="${full ? "look" : "mark"}">${esc(full ? T("Just open it") : T("Mark as finished"))}</button>${done || P.round(n) > 1 ? `<button type="button" class="bad" data-do="reset">${esc(T("Reset this surah"))}</button>` : ""}</div>`, name);
    api.stat("open_panel", { panel: "progress" });
    const go = a => { closeBox(true); api.open(n, a); };
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-do], [data-a]"); if (!b) return;
      if (b.dataset.a) return go(+b.dataset.a);
      const act = b.dataset.do, before = P.snapshot(), d = Object.assign({}, days); api.stat("progress_action", { action: act });
      if (act === "open") go(to); else if (act === "look") go(1);
      else if (act === "again") { P.startAgain(n); changed(n, true); fresh(); go(1); }
      else if (act === "mark") { P.markAll(n); days[n] = Date.now(); keepDays(); if (n === api.surah()) { held = n; gone = false; } changed(n, true); closeBox(); undo(before, T("{name} finished", { name }), d); }
      else if (act === "reset") { P.reset(n); delete days[n]; keepDays(); fresh(); changed(n, true); closeBox(); undo(before, T("{name} starts from empty", { name }), d); }
    });
  }
  const keepDays = () => api.store.set("progressDays", JSON.stringify(days));
  function undo(before, msg, d) { api.toast(msg, { t: T("Undo"), f: () => { P.restore(before); days = d; keepDays(); fresh(); changed(0, true); api.stat("progress_action", { action: "undo" }); } }); }

  /* ---------- the end of a surah ---------- */
  let FIN = 0;   // the surah finished just now, while it is still the open one
  function endCard() {
    const n = FIN, el = $(".end", api.inner); if (!SHOW || !n || n !== api.surah() || !el) return false;
    const t = P.total();
    el.classList.add("pg-end");
    el.innerHTML = `<span class="pg-big full">${svg(1, 1)}<b>${N(n)}</b>${badge(n)}</span><span class="sn" aria-hidden="true">${String(n).padStart(3, "0")}</span><h2>${esc(T("{name} finished", { name: api.name(n) }))}</h2>
      <p>${esc([verses(n), T("{n} of {total} surahs", { n: t.finished, total: 114 })].join(" · "))}</p><div class="pg-bar"><i style="width:${(t.part * 100).toFixed(2)}%"></i></div><small>${esc(ofAll(t))}</small>
      ${n < 114 ? `<button type="button" class="pg-go-b" data-act="nextSurah">${esc(T("Next: {name}", { name: api.name(n + 1) }))}</button>` : `<p>${esc(T("End of the Qur'an"))}</p>`}
      ${me ? `<small>${esc(T("On all your devices"))}</small>` : signIn ? `<div class="pg-in"><p>${esc(T("Kept on this device. Sign in and it follows you to your watch, TV and every other app."))}</p><button type="button" data-in>${esc(T("Sign in"))}</button></div>` : ""}`;
    const b = $("[data-in]", el); if (b) b.onclick = () => signIn();
    const r = el.getBoundingClientRect(), v = api.scroller.getBoundingClientRect(); return v.height > 0 && r.top < v.bottom - 120;
  }
  /* a verse was read ("r"), its meaning read or heard ("u") or its recitation heard ("l") */
  function mark(n, a, how) {
    const r = P.mark(n, a, how); if (!r) return save();
    if (r === "finished") {
      days[n] = Date.now(); keepDays(); held = n; gone = false; FIN = n; changed(n, true);
      const seen = !api.listening() && endCard(), t = P.total();
      if (SHOW && !seen) api.toast(T("{name} finished", { name: api.name(n) }) + " · " + T("{n} of {total} surahs", { n: t.finished, total: 114 }), { ms: 5000 });
      api.stat("surah_finished", { surah: n, count: P.round(n), via: how === "l" ? "listening" : "reading" });
    } else changed(n, r === "again");
  }

  /* ---------- noticing what was read ----------
     A verse counts when it stayed on the screen long enough to be read: 1 s and 0.06 s a letter, at most 10 s (about half of what a quick reader needs). The verses on the
     screen take their time one after the other from the top. The page has to be still, in front and uncovered, and nothing may be reciting (that counts as heard).
     A verse taller than the screen also needs its end to have been seen. */
  const STEP = 500;
  let cur = 0, spent = {}, ended = {}, was = {}, moved = 0, last = 0, away = 0;
  let held = 0, gone = false;   // a surah finished just now does not begin its second round because it is still on the screen: only when opened again, or its start scrolled away and back
  function fresh() { spent = {}; ended = {}; was = {}; held = 0; gone = false; }
  const letters = (n, a, el) => { const t = api.arabic(n, a).replace(/[^\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/g, ""); return t.length || (el.textContent || "").length * .7; };
  function tick() {
    const now = Date.now(), dt = Math.min(now - last, STEP * 2); last = now;
    if (document.hidden || now - moved < 300) return;
    const how = api.reading(); if (!how) return;
    const n = api.surah(); if (n !== cur) { cur = n; spent = {}; ended = {}; was = {}; }
    const view = api.scroller.getBoundingClientRect(); if (view.height < 40) return;
    const ay = $$(".ayah", api.inner); if (!ay.length) return;
    if (held === n) { const r = ay[0].getBoundingClientRect(); if (r.bottom < view.top) gone = true; else if (gone) fresh(); return; }
    const mid = document.elementFromPoint(view.left + view.width / 2, view.top + view.height / 2); if (!mid || !api.scroller.contains(mid)) return;   // something lies over the text
    const on = []; let i = Math.min(ay.length, Math.max(1, api.cur())) - 1;
    while (i > 0 && ay[i - 1].getBoundingClientRect().bottom > view.top + 8) i--;
    for (; i < ay.length; i++) {
      const r = ay[i].getBoundingClientRect(); if (r.top >= view.bottom) break; if (r.height < 4 || r.bottom <= view.top) continue;
      if (r.bottom <= view.bottom + 6) ended[i + 1] = true;
      if (Math.min(r.bottom, view.bottom) - Math.max(r.top, view.top) >= Math.min(r.height, view.height) / 2) on.push(i);
    }
    const again = P.full(n), ready = [];
    for (const j of on) {
      const a = j + 1; if (again ? was[a] : P.has(n, a)) continue;
      const need = Math.min(1e4, 1e3 + 60 * letters(n, a, ay[j]));
      if ((spent[a] || 0) < need) { spent[a] = (spent[a] || 0) + dt; if (spent[a] >= need && ended[a]) ready.push(a); break; }
      if (ended[a]) ready.push(a);
    }
    if (api.touched()) for (const a of ready) { was[a] = true; mark(n, a, how); if (held === n) break; }   // a page nobody has touched yet waits: it may only have been left open
  }

  /* ---------- Settings ---------- */
  function settings() {
    const tab = $("#tab-settings"); if (!tab || !api) return;
    let el = $("#setProgress");
    if (!el) { el = document.createElement("div"); el.id = "setProgress"; tab.insertBefore(el, tab.firstChild); el.addEventListener("click", onSetting); }
    const t = P.total(), any = t.verses > 0;
    const html = `<div class="set-h">${esc(T("Progress"))}</div><div class="pg-set"><div><span><b id="pgShowT">${esc(T("Show progress rings"))}</b><small>${esc(T("In every list, on this device"))}</small></span><button type="button" class="sw${SHOW ? " on" : ""}" role="switch" aria-checked="${SHOW}" aria-labelledby="pgShowT" data-ps="show"></button></div>
      <div><span><b>${esc(T("{n} of {total} surahs finished", { n: t.finished, total: 114 }))}</b><small>${esc(ofAll(t) + " · " + (me && stepAt ? T("in step {when}", { when: ago(stepAt) }) : me ? T("On all your devices") : T("on this device")))}</small></span></div>
      ${any ? `<button type="button" data-ps="reset"><b class="bad">${esc(T("Reset all progress"))}</b><small>${esc(T("Saved verses and your place stay"))}</small></button>` : ""}</div>`;
    if (el.dataset.h !== html) { const f = el.contains(document.activeElement) && document.activeElement.dataset.ps; el.dataset.h = html; el.innerHTML = html; const b = f && $(`[data-ps=${f}]`, el); b && b.focus(); }
  }
  function onSetting(e) {
    const b = e.target.closest("[data-ps]"); if (!b) return;
    if (b.dataset.ps === "show") { SHOW = !SHOW; api.store.set("rings", SHOW ? "1" : "0"); if (!SHOW) PLACES.forEach(([w]) => { if (filter[w] !== "ready") filter[w] = "all"; }); api.stat("setting_change", { setting: "progress_rings", value: SHOW ? "on" : "off" }); return paint(); }
    const c = openBox(`<h2>${esc(T("Reset all progress?"))}</h2><p>${esc(me ? T("Every ring empties on all your devices, also the ones that are offline now. Saved verses and the place you stopped are kept.") : T("Every ring empties on this device. Saved verses and the place you stopped are kept."))}</p>
      <button type="button" class="pg-go-b bad" data-yes>${esc(me ? T("Reset on all devices") : T("Reset all progress"))}</button><div class="pg-two"><button type="button" data-x>${esc(T("Keep my progress"))}</button></div><p class="pg-hint mid">${esc(T("An Undo button stays for a moment after."))}</p>`, T("Reset all progress?"));
    $("[data-yes]", c).onclick = () => { const before = P.snapshot(), d = days; P.resetAll(); days = {}; keepDays(); fresh(); FIN = 0; changed(0, true); closeBox(); undo(before, T("Every ring is empty"), d); api.stat("progress_action", { action: "reset_all" }); };
  }

  /* ---------- start ---------- */
  function attach(a) {
    api = a; P = R.Progress(parse(a.store.get("progress"))); SHOW = a.store.get("rings") !== "0"; days = parse(a.store.get("progressDays")) || {};
    document.documentElement.classList.add("pg-on"); paint();
    document.addEventListener("click", e => {
      const b = e.target.closest("[data-pg]"); if (b) { e.preventDefault(); return card(+b.dataset.pg); }
      const f = e.target.closest("[data-pf]"); if (f) return setFilter(f.closest(".pg-head").dataset.in, f.dataset.pf);
      if (e.target.closest("[data-tab=settings]")) settings();
    });
    a.scroller.addEventListener("scroll", () => { moved = Date.now(); }, { passive: true });
    document.addEventListener("visibilitychange", () => { if (document.hidden) away = Date.now(); else { if (held && Date.now() - away > 18e5) fresh(); last = Date.now(); } });
    addEventListener("storage", e => { if (e.key === "gq2.progress" && e.newValue) { const o = parse(e.newValue); if (o && P.absorb(o, true)) paint(); } });   // another tab
    last = Date.now(); setInterval(tick, STEP);
  }
  return {
    attach, rowHtml, rows: () => paint(), filter: k => api && setFilter("side", k), picker: () => { if (api && filter.pick !== "all") setFilter("pick", "all"); },
    heard: (n, a, voice) => { if (api && a >= 1) mark(n, a, voice === "ar" ? "l" : "u"); },
    onOpen: () => { FIN = 0; fresh(); }, onRender: () => { if (api) endCard(); },
    modalOpen: () => !!box, closeModal: () => closeBox(),
    /* for login.js and the apps' own layer */
    get state() { return P; },
    account(user, how) { me = user; signIn = how || null; if (api) { settings(); endCard(); } },
    synced(isNew) { stepAt = Date.now(); save(); isNew ? paint() : settings(); },
    absorb(other) { if (P && P.absorb(other, false)) { changed(); return true; } return false; }
  };
})();

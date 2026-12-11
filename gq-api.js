/* Global Quran API client (https://docs.globalquran.com).
   Everything the reader shows except the mushaf glyph text (data/qcf) comes through here: translation / recitor / transliteration lists
   and per-surah text for any edition.

   Configuration (all optional):
     window.GQ_API_URL   default https://api.globalquran.com        (or ?api=https://...)
     window.GQ_API_KEY   sent as ?key=... only when set             (or ?key=...). Site config / embed data-api-key. The apps set it per platform
                         in native/native.js (ios, android, mac, windows, linux), the website gets its own key from the page (added by the hosting
                         function, not kept in this repo), an embed uses the embedder's.
     window.GQ_APP       app version, default "v5"                   (or ?app=v3). The lists are asked for as ?app=<id>, so the API leaves out
                         what the admin ("Where it shows") hid from this version. Without it the API returns everything.
   Caching: lists are kept in localStorage for 24h and served stale while they refresh; surah text is kept in memory and IndexedDB. */
window.GQ = (() => {
  "use strict";
  const qs = new URLSearchParams(location.search);
  const cfg = { base: String(window.GQ_API_URL || qs.get("api") || "https://api.globalquran.com").replace(/\/+$/, ""), key: window.GQ_API_KEY || qs.get("key") || "",
    app: String(typeof window.GQ_APP === "string" && window.GQ_APP || qs.get("app") || "v5").toLowerCase().replace(/[^a-z0-9_.-]/g, "") };   // GQ_APP is an object in the apps (native.js): only a string counts here
  /* an embedded reader (embed.js, iframe on globalquran.com) calls the API as globalquran.com, so it says which site embeds it (?from=), and the API lists that site;
     ?embed_page= is the page it is on (no query), so the admin can see where the reader is used; the API trusts it only when it is on the ?from= site */
  const embed = qs.get("embed") === "1";
  const from = embed ? String(qs.get("from") || "").toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 190) : "";
  const embedPage = (() => { if (!embed || !from) return ""; try { const u = new URL(String(qs.get("embed_page") || "")); return /^https?:$/.test(u.protocol) && u.hostname === from ? (u.origin + u.pathname).slice(0, 300) : ""; } catch (e) { return ""; } })();
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

  async function get(path, { timeout = 20000 } = {}) {
    const extra = [cfg.key ? "key=" + encodeURIComponent(cfg.key) : "", from ? "from=" + from : "", embedPage ? "embed_page=" + encodeURIComponent(embedPage) : ""].filter(Boolean).join("&");
    const url = cfg.base + path + (extra ? (path.includes("?") ? "&" : "?") + extra : "");
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
    /* every failure carries e.kind: "offline" | "network" | "timeout" | "server" (5xx, or the API itself reports an error such as a database problem)
       | "rate" (429) | "key" (401/403) | "client" (other 4xx), and e.status when there was a response, so the app can explain it properly */
    const fail = (kind, msg, status) => { const e = new Error(msg); e.kind = kind; if (status) e.status = status; return e; };
    try {
      let r;
      try { r = await fetch(url, { signal: ctl.signal }); }
      catch (e) { throw ctl.signal.aborted ? fail("timeout", "Global Quran API timed out") : fail(navigator.onLine === false ? "offline" : "network", "Global Quran API unreachable"); }
      if (!r.ok) throw fail(r.status === 429 ? "rate" : r.status === 401 || r.status === 403 ? "key" : r.status >= 500 ? "server" : "client", "Global Quran API " + r.status, r.status);
      let d; try { d = await r.json(); } catch (e) { throw fail("server", "Global Quran API sent something unreadable", r.status); }
      if (d && d.error) throw fail("server", typeof d.error === "string" ? d.error : (d.error.message || "API error"), r.status);
      return d;
    } finally { clearTimeout(t); }
  }

  /* lists: shown from the cache at once (even if old), refreshed in the background when older than the ttl */
  async function cached(name, path, ttl = 24 * 3600e3) {
    const k = "gq2.api." + name; let c = null; try { c = JSON.parse(ls.get(k) || "null"); } catch (e) {}
    const fresh = () => get(path).then(d => { ls.set(k, JSON.stringify({ t: Date.now(), d })); return d; });
    if (c && c.d) { if (Date.now() - c.t > ttl) fresh().catch(() => {}); return c.d; }
    return fresh();
  }

  /* surah text: memory, then IndexedDB, then one request for everything still missing (editions joined with "|") */
  const mem = new Map();
  let dbp = null;
  const db = () => dbp || (dbp = new Promise(res => {
    if (!window.indexedDB) return res(null);
    const r = indexedDB.open("gq-text", 1); r.onupgradeneeded = () => r.result.createObjectStore("t"); r.onsuccess = () => res(r.result); r.onerror = () => res(null);
  }));
  const idbGet = async k => { const d = await db(); return d ? new Promise(res => { try { const q = d.transaction("t").objectStore("t").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch (e) { res(undefined); } }) : undefined; };
  const idbPut = async (k, v) => { const d = await db(); if (d) try { d.transaction("t", "readwrite").objectStore("t").put(v, k); } catch (e) {} };

  /* Corrections to published text: saved copies never expire, so a copy that still shows a known fault is asked for again. The fault is
     read from the text itself: a corrected copy is never asked for twice, and the old one stays until the new one has arrived. */
  const joinedBism = a => /^\s*ب[\u064B-\u0652]*س/.test(a[0] || "");   // 95:1 and 97:1 had the Bismillah in front (corrected 28 Nov 2026)
  const FAULTS = {};
  ["quran-uthmani", "quran-uthmani-hafs", "quran-simple", "quran-simple-enhanced"].forEach(id => [95, 97].forEach(s => { FAULTS[id + "|" + s] = joinedBism; }));

  /* -> { editionId: [ayah 1 text, ayah 2 text, ...] } */
  async function text(surah, ids) {
    const out = {}, need = [], old = {};
    for (const id of ids) {
      const k = id + "|" + surah;
      if (mem.has(k)) { out[id] = mem.get(k); continue; }
      const c = await idbGet(k);
      if (c && !(FAULTS[k] && FAULTS[k](c))) { mem.set(k, c); out[id] = c; } else { if (c) old[id] = c; need.push(id); }
    }
    if (need.length) {
      const spare = need.every(id => old[id]);   // only corrections to fetch: do not keep the reader waiting, the saved copy can stand in
      let q = {};
      try { const d = await get("/v1/surah/" + surah + "/" + need.map(encodeURIComponent).join("%7C"), spare ? { timeout: 5000 } : {}); q = (d && d.quran) || {}; }
      catch (e) { if (!spare) throw e; }
      for (const id of need) {
        const k = id + "|" + surah, arr = [];
        Object.values(q[id] || {}).forEach(v => { arr[v.ayah - 1] = v.verse; });
        if (old[id] && arr.length !== old[id].length) { mem.set(k, old[id]); out[id] = old[id]; continue; }   // no complete new text: try again next time the reader is opened
        if (!q[id]) continue;
        mem.set(k, arr); idbPut(k, arr); out[id] = arr;
      }
    }
    return out;
  }

  return {
    cfg, get, text,
    translations: () => cached("translations." + cfg.app, "/v2/list/translation?app=" + cfg.app),   // the cache key carries the app version, so an old complete list is never mistaken for this version's
    recitors: () => cached("recitors." + cfg.app, "/v2/list/recitor?app=" + cfg.app),
    surahs: () => cached("surahs", "/v1/surah", 7 * 24 * 3600e3),   // names, ayah counts, global start ayah, juz
    editions: () => cached("editions." + cfg.app, "/v1/quran?app=" + cfg.app)      // every edition incl. transliterations (the v2 lists have none)
  };
})();

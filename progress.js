/* Progress through each surah: which verses were read or heard, one record that every device and the account share.
 *
 *   { z, s: { "2": { e, k, b } } }
 *     b  the verses done this time round, one bit per verse (verse 1 is the lowest bit of the first byte), base64, no trailing zero bytes
 *     k  which time round this is: starting a finished surah again is the next round, with no verses done yet
 *     e  when the surah was last reset (ms, 0 = never); z the same for "reset all"
 *
 * Two records are joined without losing a verse: a later reset wins, then a later round, and in the same round the verses are added together.
 * Plain ES5 and no page code, so the reader, the TV app and the tests use the same file.
 */
(function (root) {
  "use strict";
  var VERSES = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
  var AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function unpack(b) {
    var out = [], acc = 0, n = 0, i, v;
    for (i = 0; i < (b || "").length; i++) { v = AB.indexOf(b.charAt(i)); if (v < 0) break; acc = (acc << 6) | v; n += 6; if (n >= 8) { n -= 8; out.push((acc >> n) & 255); acc &= (1 << n) - 1; } }
    return out;
  }
  function pack(a) {
    var n = a.length, s = "", i, x;
    while (n && !a[n - 1]) n--;
    for (i = 0; i < n; i += 3) {
      x = (a[i] << 16) | ((i + 1 < n ? a[i + 1] : 0) << 8) | (i + 2 < n ? a[i + 2] : 0);
      s += AB.charAt(x >> 18) + AB.charAt((x >> 12) & 63) + (i + 1 < n ? AB.charAt((x >> 6) & 63) : "=") + (i + 2 < n ? AB.charAt(x & 63) : "=");
    }
    return s;
  }
  function has(b, a) { return !!((unpack(b)[(a - 1) >> 3] || 0) & (1 << ((a - 1) & 7))); }
  function add(b, a) { var x = unpack(b), i = (a - 1) >> 3; while (x.length <= i) x.push(0); x[i] |= 1 << ((a - 1) & 7); return pack(x); }
  function count(b) { var x = unpack(b), n = 0, i, v; for (i = 0; i < x.length; i++) for (v = x[i]; v; v &= v - 1) n++; return n; }
  function union(a, b) { var x = unpack(a), y = unpack(b), i; for (i = 0; i < y.length; i++) x[i] = (x[i] || 0) | y[i]; return pack(x); }
  function all(n) { var b = [], c = VERSES[n - 1], i; for (i = 0; i < c; i++) b[i >> 3] = (b[i >> 3] || 0) | (1 << (i & 7)); return pack(b); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function empty() { return { z: 0, s: {} }; }
  function joinSurah(a, b) { return a.e !== b.e ? (a.e > b.e ? a : b) : a.k !== b.k ? (a.k > b.k ? a : b) : { e: a.e, k: a.k, b: union(a.b, b.b) }; }
  function join(a, b) {
    var out = { z: Math.max(a.z || 0, b.z || 0), s: {} }, n, x, y, j;
    for (n = 1; n <= 114; n++) { x = a.s[n]; y = b.s[n]; if (!x && !y) continue; j = x && y ? joinSurah(x, y) : (x || y); if (j.e >= out.z) out.s[n] = { e: j.e, k: j.k, b: j.b }; }
    return out;
  }
  /* What was done with nobody signed in goes into the account that signs in, also into surahs that account has reset or started again since. */
  function adopt(mine, account) {
    var fit = { z: account.z || 0, s: {} }, n, x, y;
    for (n in mine.s) { x = mine.s[n]; y = account.s[n]; if (x.k > 1 || x.b) fit.s[n] = { e: Math.max(fit.z, y ? y.e : 0), k: Math.max(x.k, y ? y.k : 1), b: x.b }; }
    return join(fit, account);
  }

  /* A device's progress. `saved` is what `data()` gave last time. Nothing here draws, stores or sends anything. */
  function Progress(saved, clock) {
    var now = clock || function () { return new Date().getTime(); };
    var st = saved && saved.s ? copy(saved) : { z: 0, s: {} };   // z, s: the record. m: how, not sent yet. own: whose it is. dirty: not sent yet. fresh: done since signing out
    st.m = st.m || {}; st.own = st.own || ""; st.z = st.z || 0;
    var again = {};   // verses done of a surah that is already finished: verses 1 and 2 again mean a new round (opening it for a look does not)
    var last = {};    // the verse that finished a surah: its translation, or a repeat of it, right after is not the start of a new round
    var rev = 0;
    function at(n) { return st.s[n] || { e: st.z, k: 1, b: "" }; }
    function put(rec, n, a, how) {
      var x = rec.s[n] || { e: rec.z || 0, k: 1, b: "" };
      rec.s[n] = { e: x.e, k: x.k, b: add(x.b, a) };
      note(rec, n, a, how);
    }
    function note(rec, n, a, how) { if (how) { rec.m = rec.m || {}; var m = rec.m[n] = rec.m[n] || {}; m[how] = add(m[how] || "", a); } }   // for the totals only; goes along with the next send
    function changed() { st.dirty = true; rev++; }
    var P = {
      done: function (n) { return count(at(n).b); },
      full: function (n) { return count(at(n).b) >= VERSES[n - 1]; },
      round: function (n) { return at(n).k; },
      finished: function (n) { return at(n).k > 1 || P.full(n); },          // finished at least once: starting again does not take it away
      part: function (n) { return count(at(n).b) / VERSES[n - 1]; },
      left: function (n) { return VERSES[n - 1] - count(at(n).b); },
      has: function (n, a) { return has(at(n).b, a); },
      bits: function (n) { return at(n).b; },
      total: function () {   // surahs finished, verses done at least once, and that as a part of the Quran
        var f = 0, v = 0, n; for (n = 1; n <= 114; n++) if (P.finished(n)) { f++; v += VERSES[n - 1]; } else v += P.done(n);
        return { finished: f, verses: v, part: v / 6236 };
      },
      /* A verse was read ("r"), heard ("l") or its meaning was ("u"). Answers "finished" when that completed the surah, "again" when a new round began, true when it was new. */
      mark: function (n, a, how) {
        if (!(n >= 1 && n <= 114 && a >= 1 && a <= VERSES[n - 1])) return false;
        if (P.full(n)) {
          if (last[n] === a) { note(st, n, a, how); return false; }
          delete last[n];
          var g = again[n] = add(again[n] || "", a);
          if (!has(g, 1) || !has(g, 2)) { note(st, n, a, how); return false; }
          var x = at(n), i; delete again[n];
          st.s[n] = { e: x.e, k: x.k + 1, b: "" };
          if (st.fresh && st.fresh.s[n] && count(st.fresh.s[n].b) >= VERSES[n - 1]) st.fresh.s[n] = { e: 0, k: st.fresh.s[n].k + 1, b: "" };
          for (i = 1; i <= VERSES[n - 1]; i++) if (has(g, i)) { put(st, n, i, how); if (st.fresh) put(st.fresh, n, i, how); }
          changed(); if (P.full(n)) last[n] = a; return P.full(n) ? "finished" : "again";
        }
        if (P.has(n, a)) { note(st, n, a, how); return false; }
        put(st, n, a, how); if (st.fresh) put(st.fresh, n, a, how);
        changed(); if (P.full(n)) last[n] = a; return P.full(n) ? "finished" : true;
      },
      markAll: function (n) { var x = at(n); st.s[n] = { e: x.e, k: x.k, b: all(n) }; if (st.fresh) { x = st.fresh.s[n]; st.fresh.s[n] = { e: 0, k: x ? x.k : 1, b: all(n) }; } delete again[n]; changed(); },
      startAgain: function (n) {
        if (!P.full(n)) return; var x = at(n); st.s[n] = { e: x.e, k: x.k + 1, b: "" };
        if (st.fresh && st.fresh.s[n] && count(st.fresh.s[n].b) >= VERSES[n - 1]) st.fresh.s[n] = { e: 0, k: st.fresh.s[n].k + 1, b: "" };
        delete again[n]; changed();
      },
      reset: function (n) { var x = at(n); st.s[n] = { e: Math.max(now(), x.e + 1, st.z + 1), k: 1, b: "" }; delete st.m[n]; if (st.fresh) { delete st.fresh.s[n]; if (st.fresh.m) delete st.fresh.m[n]; } delete again[n]; changed(); },
      resetAll: function () { var t = Math.max(now(), st.z + 1), n; for (n in st.s) t = Math.max(t, st.s[n].e + 1); st.z = t; st.s = {}; st.m = {}; if (st.fresh) st.fresh = { s: {} }; again = {}; changed(); },
      /* Undo: `before` is snapshot() from before the change. Surahs that changed since are put back as a newer reset, so every device follows. */
      snapshot: function () { return copy({ s: st.s, fresh: st.fresh || null }); },
      restore: function (before) {
        var n, x, y, t = Math.max(now(), st.z + 1);
        for (n = 1; n <= 114; n++) { x = before.s[n]; y = st.s[n]; if (JSON.stringify(x) === JSON.stringify(y)) continue;
          if (!x && !y) continue;
          x = x || { k: 1, b: "" }; st.s[n] = { e: Math.max(t, (y ? y.e : 0) + 1), k: x.k, b: x.b }; }
        if (st.fresh && before.fresh) st.fresh = copy(before.fresh);
        again = {}; changed();
      },
      owner: function () { return st.own; },
      signedOut: function () { if (st.own && !st.fresh) { st.fresh = { s: {} }; rev++; } },
      /* Someone signed in and `account` is what the server has. The same person: everything joins. Somebody else: only what was done since the last sign-out. */
      signedIn: function (id, account) {
        id = String(id); var acc = join(account || empty(), empty()), mine;
        if (st.own === id) mine = join({ z: st.z, s: st.s }, acc);
        else { mine = adopt(st.own ? { s: (st.fresh && st.fresh.s) || {} } : st, acc); if (st.own) st.m = (st.fresh && st.fresh.m) || {}; }
        st.z = mine.z; st.s = mine.s; st.own = id; delete st.fresh; again = {}; changed();
      },
      dirty: function () { return !!st.dirty; },
      /* What to send: take() before the request, then took(answer) or failed(). Only the signed-in owner sends or asks, so from here on nothing counts as
         "done since signing out" any more: kept, it would go to whoever signs in next. */
      take: function () { delete st.fresh; var t = { z: st.z, s: copy(st.s), m: st.m, rev: rev }; st.m = {}; return t; },
      took: function (t, answer) { var a = join(answer, empty()), now2 = rev === t.rev ? a : join(a, { z: st.z, s: st.s }); if (rev === t.rev) st.dirty = false; var was = JSON.stringify({ z: st.z, s: st.s }); st.z = now2.z; st.s = now2.s; return was !== JSON.stringify({ z: st.z, s: st.s }); },
      failed: function (t) { var n, h; for (n in t.m) for (h in t.m[n]) { st.m[n] = st.m[n] || {}; st.m[n][h] = union(st.m[n][h] || "", t.m[n][h]); } },
      /* What the account answered when there was nothing to send. True when something changed here. */
      got: function (answer) { delete st.fresh; return P.took({ rev: st.dirty ? -1 : rev }, answer); },
      data: function () { return copy(st); },
      /* Another copy on the same device: the reader and the car and widget part of one app each keep one. `leads`: the other one is the reader, which knows
         who is signed in. How verses were done is not taken over, so nothing is counted twice. True when something changed here. */
      absorb: function (o, leads) {
        o = copy(o); o.own = o.own || ""; o.z = o.z || 0; var was = JSON.stringify([st.z, st.s, st.own, st.fresh && st.fresh.s]), n, x;
        if (o.own !== st.own) { if (!leads) return false; st = { z: o.z, s: o.s, m: {}, own: o.own, dirty: !!o.dirty }; if (o.fresh) st.fresh = { s: o.fresh.s }; again = {}; }
        else {
          var L = leads ? o : st, F = leads ? st : o, f = null;
          if (L.fresh) { f = { s: copy(L.fresh.s) }; if (st.fresh && st.fresh.m) f.m = st.fresh.m;
            for (n in (F.fresh && F.fresh.s) || {}) if (((F.s[n] && F.s[n].e) || F.z) >= Math.max(L.z, (L.s[n] && L.s[n].e) || 0)) { x = F.fresh.s[n]; f.s[n] = f.s[n] ? joinSurah(f.s[n], x) : x; } }
          var j = join({ z: st.z, s: st.s }, { z: o.z, s: o.s }); st.z = j.z; st.s = j.s; if (f) st.fresh = f; else delete st.fresh;
          st.dirty = !!(st.dirty || o.dirty);
        }
        if (was === JSON.stringify([st.z, st.s, st.own, st.fresh && st.fresh.s])) return false;
        rev++; return true;
      }
    };
    return P;
  }
  var api = { VERSES: VERSES, Progress: Progress, join: join, adopt: adopt, union: union, count: count, has: has, all: all, empty: empty };
  if (typeof module === "object" && module.exports) module.exports = api; else root.GQProgress = api;
})(typeof self !== "undefined" ? self : this);

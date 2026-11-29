/* Redacted. A well-known saying starts fully blacked out; one word comes back every couple of
   seconds (little words like "the" first). Type the whole saying to call it. Small typos are
   fine; a wrong call locks you out for two seconds. Solo: 5 sayings, more points the more words
   were still hidden. 1v1: both see the same words at the same pace, first correct call wins. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SAYINGS = window.REDACTED_SAYINGS.filter(function (s, i, a) { return a.indexOf(s) === i; });
  var REVEAL_MS = 2300, GRACE_MS = 9000, LOCK_MS = 2000, SOLO_ROUNDS = 5;
  var SMALL = "a an the of to in is it and or but for on at by be are as if you your its it's that what with one two can can't don't".split(" ");

  var K = Kit({
    id: "redacted", title: "Redacted", share: "Beat me to it at Redacted.",
    partyText: "Same saying, same words at the same moment. Whoever calls it first takes the round.",
    rules: [
      "A well-known saying starts blacked out. One word comes back every couple of seconds, little words first.",
      "Type the whole saying and press Call it. Small typos and missing apostrophes are fine.",
      "A wrong call locks you out for two seconds.",
      "Solo: 5 sayings. The more words still hidden when you call it, the more points you get.",
      "1v1: first correct call takes the round. If nobody gets it, nobody scores."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[3, "Best of 3"], [5, "Best of 5"], [7, "Best of 7"]], value: 5 }],
    onPrepare: function (r) { stop(); R.kind = "multi"; R.round = r.round; load(r.seed); render(); note("Get ready…"); },
    onRound: function (r) {
      begin();
      if (K.isHost()) { var round = r.round; clearTimeout(REF.timer); REF = { round: round, timer: setTimeout(function () { if (!K.decided && K.round === round) K.endRound(null, { drawTitle: "Nobody got it.", text: "“" + R.text + "”", delay: 300 }); }, R.words.length * REVEAL_MS + GRACE_MS + 2500) }; }
    },
    referee: referee,
    onGame: function (m) { if (m.t === "miss" && m.id !== K.me) note(K.oppName() + " guessed wrong."); },
    onEnd: function (m) {
      stop(); R.phase = "done"; revealAll(m.winner === K.me ? "won" : m.winner ? "lost" : "");
      note(m.winner === K.me ? "You called it!" : m.winner ? K.oppName() + " called it." : "Nobody got it.", m.winner === K.me ? "good" : "");
      render();
    },
    onLeave: function () { soloIdle(); }
  });

  var R = { phase: "idle", kind: "solo", round: 0, total: 0, scores: [], text: "", words: [], order: [], shown: 0, timers: [], lockUntil: 0, best: K.store("redacted-best") || 0 };
  var REF = {};

  /* ---------- matching ---------- */
  function norm(s) { return s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim(); }
  function lev(a, b) {
    var m = a.length, n = b.length, d = []; for (var i = 0; i <= m; i++) { d[i] = [i]; } for (var j = 0; j <= n; j++) d[0][j] = j;
    for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[m][n];
  }
  function same(a, b) { return a === b || (a.length >= 4 && b.length >= 4 && lev(a, b) <= 1) || (a + "s") === b || a === (b + "s"); }
  function matches(target, guess) {
    var T = norm(target).split(" "), G = norm(guess).split(" ").filter(Boolean);
    if (!G.length) return false;
    var dp = []; for (var i = 0; i <= T.length; i++) { dp[i] = []; for (var j = 0; j <= G.length; j++) dp[i][j] = 0; }
    for (i = 1; i <= T.length; i++) for (j = 1; j <= G.length; j++) dp[i][j] = same(T[i - 1], G[j - 1]) ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    return dp[T.length][G.length] / Math.max(T.length, G.length) >= .8;
  }

  /* ---------- a round ---------- */
  function pick(seed) { var r = Kit.rng(seed); return { text: SAYINGS[Math.floor(r() * SAYINGS.length)], r: r }; }
  function load(seed) {
    var p = pick(seed); R.text = p.text; R.words = p.text.split(" "); R.shown = 0; R.phase = "ready";
    var small = [], big = [];
    R.words.forEach(function (w, i) { (SMALL.indexOf(w.toLowerCase()) >= 0 ? small : big).push(i); });
    var sh = function (a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(p.r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    R.order = sh(small).concat(sh(big));
    var box = $("saying"); box.textContent = "";
    R.words.forEach(function (w) { var s = document.createElement("span"); s.className = "w hid"; s.textContent = w; box.appendChild(s); });
    $("doc").className = "doc"; $("guessInput").value = "";
    progress();
  }
  function begin() {
    R.phase = "play"; render(); note("Call it as soon as you know it.");
    focusInput();
    R.words.forEach(function (_, k) { later(revealNext, REVEAL_MS * (k + 1) - 1200); });
    later(function () { if (R.phase === "play") note("That's every word. Last chance!"); }, R.words.length * REVEAL_MS);
    if (R.kind === "solo") later(function () { if (R.phase === "play") soloRoundEnd(0); }, R.words.length * REVEAL_MS + GRACE_MS);
  }
  function revealNext() {
    if (R.phase !== "play" || R.shown >= R.words.length) return;
    var i = R.order[R.shown++], el = $("saying").children[i];
    el.className = "w new"; progress();
  }
  function revealAll(cls) { [].forEach.call($("saying").children, function (el) { if (el.classList.contains("hid")) el.className = "w solved new"; }); if (cls) $("doc").classList.add(cls); progress(true); }
  function progress(all) {
    $("showing").textContent = (all ? R.words.length : R.shown) + " of " + R.words.length + " words";
    $("meter").style.width = (R.words.length ? (all ? 1 : R.shown / R.words.length) * 100 : 0) + "%";
  }
  function later(fn, ms) { R.timers.push(setTimeout(fn, ms)); }
  function stop() { R.timers.forEach(clearTimeout); R.timers = []; }

  function guess() {
    var inp = $("guessInput");
    if (R.phase === "idle" || (R.phase === "done" && R.kind === "solo")) { if (!K.multi()) soloNext(); return; }
    if (R.phase !== "play") return;
    if (Date.now() < R.lockUntil) return;
    if (!inp.value.trim()) { note("Type the saying first.", "bad"); return; }
    if (!matches(R.text, inp.value)) {
      R.lockUntil = Date.now() + LOCK_MS; inp.disabled = true; $("guessBtn").disabled = true;
      inp.classList.remove("shake"); void inp.offsetWidth; inp.classList.add("shake");
      note("Not quite. Locked for 2 seconds.", "bad");
      if (R.kind === "multi") K.send({ t: "miss" });
      setTimeout(function () { inp.disabled = false; $("guessBtn").disabled = false; inp.classList.remove("shake"); inp.select(); focusInput(); if (R.phase === "play") note("Try again."); }, LOCK_MS);
      return;
    }
    if (R.kind === "multi") { note("Checking…"); K.send({ t: "guess", text: inp.value.slice(0, 120), shown: R.shown }); return; }
    var pts = Math.max(10, Math.round(100 * (R.words.length - R.shown) / R.words.length));
    soloRoundEnd(pts);
  }

  /* ---------- solo ---------- */
  function soloNext() {
    if (R.round >= SOLO_ROUNDS) { R.round = 0; R.total = 0; R.scores = []; }
    R.kind = "solo"; R.round++;
    var seen = K.store("redacted-seen") || [], seed, tries = 0;
    do { seed = Math.floor(Math.random() * 4294967295); tries++; } while (seen.indexOf(pick(seed).text) >= 0 && tries < 50);
    seen.push(pick(seed).text); K.store("redacted-seen", seen.slice(-60));
    load(seed); render(); begin();
  }
  function soloRoundEnd(pts) {
    stop(); R.phase = "done"; R.scores.push(pts); R.total += pts;
    revealAll(pts ? "won" : "lost"); render();
    note(pts ? "+" + pts + ". Called with " + (R.words.length - R.shown) + " word" + (R.words.length - R.shown === 1 ? "" : "s") + " still hidden." : "Time's up. No points this time.", pts ? "good" : "bad");
    if (R.round >= SOLO_ROUNDS) {
      var best = R.total > R.best; if (best) { R.best = R.total; K.store("redacted-best", R.total); }
      setTimeout(function () {
        K.overlay({ kicker: SOLO_ROUNDS + " sayings", title: R.total + " points", text: R.scores.join(" · ") + (best ? ". A new best!" : ". Your best: " + R.best + "."),
          actions: [["Play again", true, function () { K.closeOverlay(); soloNext(); }], ["Play a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
      }, 1600);
    }
  }
  function soloIdle() {
    stop(); R.kind = "solo"; R.phase = "idle"; R.round = 0; R.total = 0; R.scores = [];
    R.words = "Actions speak louder than words".split(" "); R.text = ""; R.shown = 0;
    var box = $("saying"); box.textContent = "";
    R.words.forEach(function (w) { var s = document.createElement("span"); s.className = "w hid"; s.textContent = w; box.appendChild(s); });
    $("doc").className = "doc"; progress(); render(); note("A saying will come back one word at a time.");
  }

  /* ---------- 1v1 referee (host) ---------- */
  function referee(from, m) {
    if (K.decided) return;
    if (m.t === "miss") { K.broadcast({ t: "miss", id: from }); return; }
    if (m.t !== "guess" || !matches(R.text, String(m.text || ""))) return;
    clearTimeout(REF.timer);
    var hidden = Math.max(0, R.words.length - (m.shown | 0));
    K.endRound(from, { text: "“" + R.text + "”, called " + (hidden ? "with " + hidden + " word" + (hidden === 1 ? "" : "s") + " still hidden." : "once every word was showing."), delay: 1200 });
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function focusInput() { var i = $("guessInput"); try { i.focus({ preventScroll: true }); } catch (e) { i.focus(); } }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (R.round || 1) : R.round ? "Saying " + R.round + " of " + SOLO_ROUNDS : "Redacted";
    $("kicker").textContent = multi ? "1v1" : R.best ? "Best " + R.best : SOLO_ROUNDS + " sayings";
    $("total").textContent = multi ? "1v1" : String(R.total);
    var b = $("guessBtn");
    b.textContent = R.phase === "play" ? "Call it" : multi ? "Call it" : R.phase === "done" ? (R.round >= SOLO_ROUNDS ? "Again" : "Next") : "Start";
    b.disabled = multi && R.phase !== "play";
    if (multi) K.versus($("versus"), { me: "", opp: "" });
  }

  $("guessForm").addEventListener("submit", function (e) { e.preventDefault(); guess(); });
  $("guessInput").addEventListener("input", function () { this.classList.remove("shake"); });
  document.addEventListener("mousedown", function (e) { if (R.phase === "play" && document.activeElement === $("guessInput") && !e.target.closest("input, .top, .bar, dialog, .overlay")) e.preventDefault(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__red = { R: R, matches: matches };
  soloIdle();
})();

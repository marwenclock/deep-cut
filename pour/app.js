/* Pour. Hold to pour; the stream speeds up the longer you hold, and keeps going for a split
   second after you let go. Stop as close to the line as you can: every 1% off costs 8 points,
   and going over the rim scores nothing. From pour 3 the line hides once you start pouring.
   Each pour is timed on the player's own phone. Solo: 5 pours. 1v1: closer pour takes the round. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SOLO = 5, DRIP_MS = 110;

  var K = Kit({
    id: "pour", title: "Pour", share: "Out-pour me at Pour.",
    partyText: "Same glass, same line. Whoever stops closest to the line takes the round.",
    rules: [
      "Press and hold the glass to pour. Let go when the liquid reaches the dashed line.",
      "The pour speeds up the longer you hold, and a little more drips in after you let go.",
      "Every 1% away from the line costs 8 points. Go over the rim and you score nothing.",
      "From the third pour, the line disappears once you start pouring. Remember where it was.",
      "Solo: 5 pours, best total saved. 1v1: the closer pour takes the round."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[3, "Best of 3"], [5, "Best of 5"], [7, "Best of 7"]], value: 5 }],
    onPrepare: function (r) { P.kind = "multi"; P.round = r.round; P.mine = null; P.theirs = null; setup(r.seed, r.round - 1); P.phase = "wait"; render(); note("Get ready…"); },
    onRound: function () {
      P.phase = "ready"; note("Hold the glass to pour. 15 seconds."); render();
      clearTimeout(P.idleTimer); P.idleTimer = setTimeout(function () { if (P.phase === "ready") { P.level = 0; finish(); } }, 15000);   // never poured
    },
    referee: referee,
    onGame: function (m) {
      if (m.t === "done" && m.id !== K.me) { P.theirsDone = true; render(); }
      if (m.t === "reveal") { P.theirs = m.d[K.opp]; showRival(); render(); }
    },
    onEnd: function () { P.phase = "done"; render(); },
    onLeave: function () { soloIdle(); }
  });

  var P = { phase: "idle", kind: "solo", round: 0, total: 0, scores: [], best: K.store("pour-best") || 0, target: 60, fillMs: 2400, hide: false, level: 0, t0: 0, raf: 0, mine: null, theirs: null };

  function setup(seed, n) {
    var r = Kit.rng(seed);
    P.target = Math.round(35 + r() * 50);            // 35–85% up the glass
    P.fillMs = 1700 + r() * 1700 - Math.min(n, 5) * 80;
    P.hide = n >= 2;
    P.level = 0; P.theirsDone = false;
    $("liquid").className = "liquid"; $("liquid").style.height = "0%";
    $("line").style.bottom = P.target + "%"; $("line").classList.remove("hide");
    $("rival").hidden = true; $("readout").textContent = "";
  }
  // level after holding for ms: slow at first, then faster
  function levelAt(ms) { var x = ms / P.fillMs; return 100 * Math.pow(Math.max(0, x), 1.45); }

  function press(e) {
    if (e) e.preventDefault();
    if (P.phase !== "ready") return;
    clearTimeout(P.idleTimer);
    P.phase = "pouring"; P.t0 = performance.now();
    $("liquid").classList.add("on"); $("stream").classList.add("on");
    if (P.hide) $("line").classList.add("hide");
    note(P.hide ? "Where was that line…?" : "Steady…");
    (function f(now) {
      if (P.phase !== "pouring") return;
      P.level = levelAt(now - P.t0); draw();
      if (P.level >= 104) { release(); return; }
      P.raf = requestAnimationFrame(f);
    })(P.t0);
    P.safety = setTimeout(function () { if (P.phase === "pouring") release(); }, P.fillMs * 1.6);
  }
  function release() {
    if (P.phase !== "pouring") return;
    cancelAnimationFrame(P.raf); clearTimeout(P.safety);
    var held = performance.now() - P.t0;
    P.level = levelAt(held + DRIP_MS);       // the last drips land after you let go
    P.phase = "settling"; $("stream").classList.remove("on");
    draw();
    setTimeout(finish, 350);
  }
  function draw() {
    var l = Math.min(P.level, 103);
    $("liquid").style.height = l + "%";
    $("stream").style.bottom = l + "%";
    if (P.level > 100) $("liquid").classList.add("spill");
  }
  function score(level) { if (level > 100) return 0; return Math.max(0, Math.round(100 - Math.abs(level - P.target) * 8)); }
  function finish() {
    var lv = Math.round(P.level * 10) / 10, s = score(P.level), off = Math.round((lv - P.target) * 10) / 10;
    $("liquid").classList.remove("on"); $("liquid").classList.add("settle");
    $("line").classList.remove("hide");
    $("readout").innerHTML = ""; $("readout").appendChild(document.createTextNode(P.level > 100 ? "Spilled" : String(s)));
    var sm = document.createElement("small"); sm.textContent = P.level > 100 ? "0 points" : (off > 0 ? "+" : "") + off + "%"; $("readout").appendChild(sm);
    P.phase = "done";
    if (P.kind === "multi") { P.mine = { score: s, level: lv }; note("Waiting for " + K.oppName() + "…"); K.send({ t: "done", score: s, level: lv }); render(); return; }
    P.scores.push(s); P.total += s;
    note(P.level > 100 ? "Over the rim. No points." : Math.abs(off) <= 1 ? "Bang on the line." : Math.abs(off) <= 4 ? "Close." : off > 0 ? "A bit too much." : "Not quite enough.", s >= 80 ? "good" : s === 0 ? "bad" : "");
    render();
    if (P.round >= SOLO) {
      var best = P.total > P.best; if (best) { P.best = P.total; K.store("pour-best", P.total); }
      setTimeout(function () {
        K.overlay({ kicker: SOLO + " pours", title: P.total + " / " + SOLO * 100, text: P.scores.join(" · ") + (best ? ". A new best!" : ". Your best: " + P.best + "."),
          actions: [["Pour again", true, function () { K.closeOverlay(); soloNext(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
      }, 1200);
    }
  }
  function showRival() {
    if (!P.theirs) return;
    var r = $("rival"); r.hidden = false; r.style.bottom = Math.min(P.theirs.level, 102) + "%";
  }

  /* ---------- solo ---------- */
  function soloNext() {
    if (P.round >= SOLO) { P.round = 0; P.total = 0; P.scores = []; }
    P.kind = "solo"; P.round++; setup(Math.floor(Math.random() * 4294967295), P.round - 1); P.phase = "ready";
    note(P.hide ? "Remember the line: it hides when you pour." : "Hold the glass to pour. Let go on the line."); render();
  }
  function soloIdle() { P.kind = "solo"; P.phase = "idle"; P.round = 0; P.total = 0; P.scores = []; setup(7, 0); render(); note("Hold the glass to pour. Let go on the line."); }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "done" || K.decided) return;
    if (!P.ref || P.ref.round !== K.round) P.ref = { round: K.round, d: {} };
    var R = P.ref; if (R.d[from]) return;
    R.d[from] = { score: Math.max(0, Math.min(100, m.score | 0)), level: +m.level || 0 };
    K.broadcast({ t: "done", id: from });
    var other = from === K.me ? K.opp : K.me;
    if (!R.d[other]) { clearTimeout(R.timer); R.timer = setTimeout(function () { if (!K.decided && R.round === K.round) decide(R); }, 20000); return; }
    clearTimeout(R.timer); decide(R);
  }
  function decide(R) {
    var a = R.d[K.me] || { score: 0, level: 0 }, b = R.d[K.opp] || { score: 0, level: 0 }, d = {};
    d[K.me] = a; d[K.opp] = b; K.broadcast({ t: "reveal", d: d });
    var win = a.score > b.score ? K.me : b.score > a.score ? K.opp : null;
    K.endRound(win, { text: K.names[K.me] + " " + a.score + " · " + K.names[K.opp] + " " + b.score, delay: 1400 });
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (P.round || 1) : P.round ? "Pour " + P.round + " of " + SOLO : "Pour";
    $("kicker").textContent = multi ? "1v1" : P.best ? "Best " + P.best : SOLO + " pours";
    $("total").textContent = multi ? "1v1" : String(P.total);
    var go = $("goBtn"), lbl = $("goLabel");
    go.disabled = multi || P.phase === "ready" || P.phase === "pouring" || P.phase === "settling";
    lbl.textContent = P.phase === "ready" || P.phase === "pouring" ? "Hold the glass" : P.phase === "done" ? (P.round >= SOLO ? "Again" : "Next pour") : "Start";
    var pips = $("pips"); pips.textContent = "";
    if (!multi) P.scores.forEach(function (s) { pips.appendChild(K.el("span", s >= 80 ? "w" : s === 0 ? "l" : "", String(s))); });
    if (multi) K.versus($("versus"), { me: P.mine ? String(P.mine.score) : "", opp: P.theirs ? String(P.theirs.score) : P.theirsDone ? "done" : "", meDone: !!P.mine, oppDone: !!P.theirs || P.theirsDone });
  }

  var stage = $("stage");
  stage.addEventListener("pointerdown", function (e) { if (e.target.closest("button")) return; press(e); });
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  stage.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  stage.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  document.addEventListener("keydown", function (e) { if (e.code === "Space" && !e.repeat && document.body.dataset.screen === "game" && $("overlay").hidden) { e.preventDefault(); press(); } });
  document.addEventListener("keyup", function (e) { if (e.code === "Space") release(); });
  $("goBtn").addEventListener("click", function () { if (!K.multi() && (P.phase === "idle" || P.phase === "done")) soloNext(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__pour = { P: P };
  soloIdle();
})();

/* Closer. A question with a number for an answer. Solo: 10 questions; each scores up to 100,
   by how far off you are (years: 4 points per year off; everything else: by the share of the
   answer you missed by). 1v1: same question, 20 seconds, closest guess takes the round. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var QS = window.CLOSER_QUESTIONS, SOLO = 10, LIMIT = 20000;

  var K = Kit({
    id: "closer", title: "Closer", share: "Out-guess me at Closer.",
    partyText: "Same question for both of you. Whoever guesses closest takes the round.",
    rules: [
      "Each question has a number for an answer: a height, a year, a count.",
      "Type your best guess and lock it in before the clock runs out. Nobody expects you to know exactly.",
      "Solo: 10 questions, up to 100 points each. The closer you are, the more you score.",
      "1v1: the closest guess takes the round. No guess in time loses it."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[5, "Best of 5"], [7, "Best of 7"], [9, "Best of 9"]], value: 7 }],
    onPrepare: function (r) { stop(); C.kind = "multi"; C.round = r.round; load(Kit.rng(r.seed)()); C.phase = "wait"; render(); note("Get ready…"); },
    onRound: function () {
      go();
      if (K.isHost()) { var round = K.round; clearTimeout(C.refTimer); C.ref = { round: round, g: {} }; C.refTimer = setTimeout(function () { if (!K.decided && K.round === round) decide(); }, LIMIT + 2500); }
    },
    referee: referee,
    onGame: function (m) {
      if (m.t === "in" && m.id !== K.me) { C.oppIn = true; render(); }
      if (m.t === "reveal") { C.oppGuess = m.g[K.opp]; showAnswer(m.g[K.me], m.g[K.opp]); }
    },
    onEnd: function () { stop(); C.phase = "done"; render(); },
    onLeave: function () { soloIdle(); }
  });

  var C = { phase: "idle", kind: "solo", round: 0, total: 0, scores: [], q: null, timers: [], best: K.store("closer-best") || 0, recent: [], oppIn: false };

  function load(x) {
    var i;
    if (C.kind === "multi") i = Math.floor(x * QS.length);
    else { var t = 0; do { i = Math.floor(Math.random() * QS.length); t++; } while (C.recent.indexOf(i) >= 0 && t < 50); C.recent.push(i); C.recent = C.recent.slice(-40); K.store("closer-recent", C.recent); }
    C.q = QS[i]; C.oppIn = false; C.mine = null;
    $("qText").textContent = C.q[0]; $("unit").textContent = C.q[2] || "";
    $("answerLine").hidden = true; $("guessInput").value = "";
  }
  function go() {
    C.phase = "play"; render(); note("Lock in your guess.");
    var inp = $("guessInput"); inp.disabled = false; try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
    var bar = $("clockBar"); bar.style.transition = "none"; bar.style.transform = "scaleX(1)"; void bar.offsetWidth;
    bar.style.transition = "transform " + LIMIT + "ms linear"; bar.style.transform = "scaleX(0)";
    C.timers.push(setTimeout(function () { if (C.phase === "play") lock(true); }, LIMIT));
  }
  function stop() { C.timers.forEach(clearTimeout); C.timers = []; var bar = $("clockBar"); bar.style.transition = "none"; bar.style.transform = "scaleX(0)"; }
  function parse(s) { var v = parseFloat(String(s).replace(/[,\s]/g, "").replace(/[^0-9.\-]/g, "")); return isFinite(v) ? v : null; }
  function fmt(n) { return n === null || n === undefined ? "–" : (Math.round(n * 1000) / 1000).toLocaleString("en-US"); }
  function points(g) {
    if (g === null) return 0;
    var a = C.q[1];
    if (C.q[3] === "year") return Math.max(0, Math.round(100 - Math.abs(g - a) * 4));
    var rel = Math.abs(g - a) / Math.abs(a);
    return Math.max(0, Math.round(100 * (1 - rel * 1.5)));
  }

  function lock(timeout) {
    if (C.phase !== "play") return;
    var g = parse($("guessInput").value);
    if (g === null && !timeout) { note("Type a number first.", "bad"); return; }
    stop(); C.phase = "locked"; C.mine = g; $("guessInput").disabled = true; render();
    if (C.kind === "multi") { note(g === null ? "Out of time. Waiting…" : "Locked in. Waiting for " + K.oppName() + "…"); K.send({ t: "guess", g: g }); return; }
    var pts = points(g); C.scores.push(pts); C.total += pts; C.phase = "done";
    showAnswer(g, undefined);
    note(g === null ? "Out of time: no points." : "+" + pts + (pts >= 90 ? ". Spot on!" : pts >= 60 ? ". Close!" : pts > 0 ? "." : ". Way off."), pts >= 60 ? "good" : pts ? "" : "bad");
    render();
    if (C.round >= SOLO) {
      var best = C.total > C.best; if (best) { C.best = C.total; K.store("closer-best", C.total); }
      C.timers.push(setTimeout(function () {
        K.overlay({ kicker: SOLO + " questions", title: C.total + " points", text: C.scores.join(" · ") + (best ? ". A new best!" : ". Your best: " + C.best + "."),
          actions: [["Play again", true, function () { K.closeOverlay(); soloNext(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
      }, 2400));
    }
  }
  function showAnswer(mine, theirs) {
    var box = $("answerLine"); box.hidden = false; box.textContent = "";
    box.appendChild(K.el("div", "ans", (C.q[3] === "year" && C.q[1] < 1000 ? "AD " : "") + fmt(C.q[1]) + (C.q[2] && C.q[3] !== "year" ? " " + C.q[2] : "")));
    var row = K.el("div", "row2");
    var me = K.el("span"); me.appendChild(document.createTextNode("You ")); me.appendChild(K.el("b", null, fmt(mine))); row.appendChild(me);
    if (theirs !== undefined) { var op = K.el("span", "opp"); op.appendChild(document.createTextNode((K.names[K.opp] || "Rival") + " ")); op.appendChild(K.el("b", null, fmt(theirs))); row.appendChild(op); }
    box.appendChild(row);
  }

  /* ---------- solo ---------- */
  function soloNext() { if (C.round >= SOLO) { C.round = 0; C.total = 0; C.scores = []; } C.kind = "solo"; C.round++; load(); go(); }
  function soloIdle() { stop(); C.kind = "solo"; C.phase = "idle"; C.round = 0; C.total = 0; C.scores = []; C.q = ["", 0, ""]; $("qText").textContent = "How tall? How many? What year?"; $("unit").textContent = ""; $("answerLine").hidden = true; $("guessInput").disabled = false; render(); note("Closest guess wins. Ballpark is fine."); }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "guess" || K.decided || !C.ref || C.ref.round !== K.round) return;
    if (C.ref.g[from] !== undefined) return;
    var g = m.g === null ? null : +m.g; C.ref.g[from] = isFinite(g) ? g : null;
    K.broadcast({ t: "in", id: from });
    if (C.ref.g[K.me] !== undefined && C.ref.g[K.opp] !== undefined) { clearTimeout(C.refTimer); decide(); }
  }
  function decide() {
    var G = C.ref.g, a = G[K.me] === undefined ? null : G[K.me], b = G[K.opp] === undefined ? null : G[K.opp], ans = C.q[1];
    var g = {}; g[K.me] = a; g[K.opp] = b; K.broadcast({ t: "reveal", g: g });
    var da = a === null ? Infinity : Math.abs(a - ans), db = b === null ? Infinity : Math.abs(b - ans);
    var win = da < db ? K.me : db < da ? K.opp : null;
    K.endRound(win, { text: "The answer: " + fmt(ans) + (C.q[2] && C.q[3] !== "year" ? " " + C.q[2] : "") + ". " + K.names[K.me] + " " + fmt(a) + " · " + K.names[K.opp] + " " + fmt(b) + ".", delay: 1800 });
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (C.round || 1) : C.round ? "Question " + C.round + " of " + SOLO : "Closer";
    $("kicker").textContent = multi ? "1v1" : C.best ? "Best " + C.best : SOLO + " questions";
    $("qNo").textContent = multi ? "Round " + (C.round || 1) : C.round ? "Question " + C.round : "Closer";
    $("total").textContent = multi ? "1v1" : String(C.total);
    var b = $("guessBtn");
    b.textContent = C.phase === "play" ? "Lock it in" : multi ? "Lock it in" : C.phase === "done" ? (C.round >= SOLO ? "Again" : "Next") : C.phase === "locked" ? "Locked" : "Start";
    b.disabled = (multi && C.phase !== "play") || C.phase === "locked";
    if (multi) K.versus($("versus"), { me: C.mine !== null && C.mine !== undefined && C.phase !== "play" ? "locked" : "", opp: C.oppIn ? "locked" : "", meDone: C.phase === "locked", oppDone: C.oppIn });
  }

  $("guessForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (C.phase === "play") lock(false);
    else if (!K.multi() && (C.phase === "idle" || C.phase === "done")) soloNext();
  });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  C.recent = K.store("closer-recent") || [];
  window.__closer = { C: C };
  soloIdle();
})();

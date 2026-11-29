/* Odd One Out. Four words, one doesn't belong: tap it. Solo: 10 sets, quicker answers score
   more (up to 100 each), a wrong tap scores nothing. 1v1: same set for both, first correct tap
   takes the round; a wrong tap locks you out of that set. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SETS = window.ODD_SETS, SOLO = 10, LIMIT = 15000;

  var K = Kit({
    id: "oddoneout", title: "Odd One Out", share: "Spot it before me at Odd One Out.",
    partyText: "Same four words for both of you. First to tap the odd one out takes the round.",
    rules: [
      "Four words appear. Three belong together, one doesn't. Tap the odd one out.",
      "Some sets are trickier than they look, so read all four.",
      "A wrong tap locks you out of that set.",
      "Solo: 10 sets, and faster answers score more. 1v1: the first correct tap takes the round."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[5, "Best of 5"], [7, "Best of 7"], [9, "Best of 9"]], value: 7 }],
    onPrepare: function (r) { stop(); O.kind = "multi"; O.round = r.round; load(r.seed, true); O.phase = "wait"; render(); note("Get ready…"); },
    onRound: function () { go(); if (K.isHost()) armRef(); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "wrong") { var t = $("quad").children[m.pos]; if (t) t.classList.add(m.id === K.me ? "wrong" : "theirs"); if (m.id !== K.me) note(K.oppName() + " guessed wrong. Your chance!"); }
    },
    onEnd: function (m) { stop(); reveal(); O.phase = "done"; render(); note(O.set[4] + ".", m.winner === K.me ? "good" : ""); },
    onLeave: function () { soloIdle(); }
  });

  var O = { phase: "idle", kind: "solo", round: 0, total: 0, scores: [], set: null, order: [], oddPos: 0, t0: 0, timers: [], best: K.store("oddoneout-best") || 0, recent: [] };

  function load(seed, multi) {
    var r = Kit.rng(seed), i;
    if (multi) i = Math.floor(r() * SETS.length);
    else { var tries = 0; do { i = Math.floor(Math.random() * SETS.length); tries++; } while (O.recent.indexOf(i) >= 0 && tries < 40); O.recent.push(i); O.recent = O.recent.slice(-30); }
    O.set = SETS[i];
    var words = O.set.slice(0, 4).map(function (w, k) { return { w: w, odd: k === 0 }; });
    for (var a = 3; a > 0; a--) { var b = Math.floor(r() * (a + 1)), t = words[a]; words[a] = words[b]; words[b] = t; }
    O.order = words; O.oddPos = words.findIndex(function (x) { return x.odd; });
    tiles(true);
  }
  function tiles(hidden) {
    var q = $("quad"); q.textContent = ""; q.className = "quad";
    O.order.forEach(function (x, k) {
      var b = document.createElement("button"); b.type = "button"; b.className = "wtile" + (hidden ? " hidden" : ""); b.textContent = x.w;
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); tap(k); });
      b.addEventListener("click", function (e) { if (e.detail === 0) tap(k); });
      q.appendChild(b);
    });
  }
  function go() {
    O.phase = "play"; O.locked = false; O.t0 = Date.now();
    [].forEach.call($("quad").children, function (t) { t.classList.remove("hidden"); });
    $("quad").classList.add("live");
    note("Which one doesn't belong?"); render();
    var bar = $("clockBar"); bar.style.transition = "none"; bar.style.transform = "scaleX(1)"; void bar.offsetWidth;
    bar.style.transition = "transform " + LIMIT + "ms linear"; bar.style.transform = "scaleX(0)";
    if (O.kind === "solo") O.timers.push(setTimeout(function () { if (O.phase === "play") soloEnd(-1); }, LIMIT));
  }
  function stop() { O.timers.forEach(clearTimeout); O.timers = []; var bar = $("clockBar"); bar.style.transition = "none"; bar.style.transform = "scaleX(0)"; }
  function reveal() { var q = $("quad"); q.classList.remove("live"); q.classList.add("done"); q.children[O.oddPos].classList.add("odd"); }

  function tap(k) {
    if (O.phase !== "play" || O.locked) return;
    if (O.kind === "multi") {
      if (k !== O.oddPos) { O.locked = true; $("quad").classList.remove("live"); note("Wrong! Locked out of this one.", "bad"); }
      else note("Checking…");
      K.send({ t: "tap", pos: k });
      return;
    }
    soloEnd(k);
  }

  /* ---------- solo ---------- */
  function soloEnd(k) {
    stop(); O.phase = "done";
    var right = k === O.oddPos, secs = (Date.now() - O.t0) / 1000;
    var pts = right ? Math.max(20, Math.round(100 - secs * 7)) : 0;
    if (k >= 0 && !right) $("quad").children[k].classList.add("wrong");
    reveal();
    O.scores.push(pts); O.total += pts;
    note((right ? "+" + pts + ". " : k < 0 ? "Time's up. " : "Not that one. ") + O.set[4] + ".", right ? "good" : "bad");
    render();
    if (O.round >= SOLO) {
      var best = O.total > O.best; if (best) { O.best = O.total; K.store("oddoneout-best", O.total); }
      O.timers.push(setTimeout(function () {
        K.overlay({ kicker: SOLO + " sets", title: O.total + " points", text: O.scores.filter(Boolean).length + " of " + SOLO + " right." + (best ? " A new best!" : " Your best: " + O.best + "."),
          actions: [["Play again", true, function () { K.closeOverlay(); soloNext(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
      }, 2200));
    }
  }
  function soloNext() { if (O.round >= SOLO) { O.round = 0; O.total = 0; O.scores = []; } O.kind = "solo"; O.round++; load(Math.floor(Math.random() * 4294967295), false); render(); go(); }
  function soloIdle() { stop(); O.kind = "solo"; O.phase = "idle"; O.round = 0; O.total = 0; O.scores = []; O.order = ["?", "?", "?", "?"].map(function (w) { return { w: w }; }); tiles(true); render(); note("Four words, one doesn't belong. Tap it."); }

  /* ---------- 1v1 referee ---------- */
  function armRef() {
    if (O.ref) clearTimeout(O.ref.timer);
    var round = K.round;
    O.ref = { round: round, out: {}, timer: setTimeout(function () { if (!K.decided && K.round === round) K.endRound(null, { drawTitle: "Time's up.", text: "It was " + O.set[0] + ". " + O.set[4] + ".", delay: 300 }); }, LIMIT + 1500) };
  }
  function referee(from, m) {
    if (m.t !== "tap" || K.decided) return;
    if (!O.ref || O.ref.round !== K.round) armRef();
    var R = O.ref; if (R.out[from]) return;
    if ((m.pos | 0) === O.oddPos) { clearTimeout(R.timer); K.endRound(from, { text: O.set[0] + ": " + O.set[4] + ".", delay: 900 }); return; }
    R.out[from] = true; K.broadcast({ t: "wrong", id: from, pos: m.pos | 0 });
    if (R.out[K.me] && R.out[K.opp]) { clearTimeout(R.timer); K.endRound(null, { drawTitle: "Both wrong.", text: "It was " + O.set[0] + ". " + O.set[4] + ".", delay: 600 }); }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (O.round || 1) : O.round ? "Set " + O.round + " of " + SOLO : "Odd One Out";
    $("kicker").textContent = multi ? "1v1" : O.best ? "Best " + O.best : SOLO + " sets";
    $("total").textContent = multi ? "1v1" : String(O.total);
    $("goBtn").disabled = multi || O.phase === "play";
    $("goLabel").textContent = O.phase === "done" ? (O.round >= SOLO ? "Again" : "Next set") : "Start";
    if (multi) K.versus($("versus"), { me: "", opp: "" });
  }

  $("quad").addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  $("goBtn").addEventListener("click", function () { if (!K.multi() && O.phase !== "play") soloNext(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__odd = { O: O };
  soloIdle();
})();

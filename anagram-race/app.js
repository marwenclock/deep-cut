/* Anagram Race. Unscramble the word: tap the letter tiles or type. Words get longer as you go
   (5 letters, then 6, 7 and 8). After 20 seconds the first letter is shown, after 40 the first
   two; at 60 seconds the word is given away. Solo: 10 words, faster scores more.
   1v1: same scramble for both, first correct answer takes the round. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var WORDS = window.ANAGRAM_WORDS, SOLO = 10, LIMIT = 60000;
  var SOLO_LENS = [5, 5, 6, 6, 6, 7, 7, 7, 8, 8];

  var K = Kit({
    id: "anagram", title: "Anagram Race", share: "Unscramble it before me at Anagram Race.",
    partyText: "Same scrambled word for both of you. First to unscramble it takes the round.",
    rules: [
      "Unscramble the letters into a word. Tap the tiles in order, or just type.",
      "Words start at 5 letters and get longer as you go.",
      "Stuck? After 20 seconds you get the first letter, after 40 the first two. At 60 seconds it's given away.",
      "Solo: 10 words, and faster answers score more. 1v1: first correct answer takes the round."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[5, "Best of 5"], [7, "Best of 7"], [9, "Best of 9"]], value: 7 }],
    onPrepare: function (r) { stop(); A.kind = "multi"; A.round = r.round; load(r.seed, lenFor(r.round)); A.phase = "wait"; drawTiles(true); $("guessInput").disabled = true; render(); note("Get ready…"); },   // letters stay face-down until the countdown ends
    onRound: function () {
      go();
      if (K.isHost()) { var round = K.round; clearTimeout(A.refTimer); A.refTimer = setTimeout(function () { if (!K.decided && K.round === round) K.endRound(null, { drawTitle: "Nobody got it.", text: "It was " + A.word.toUpperCase() + ".", delay: 300 }); }, LIMIT + 2000); }
    },
    referee: function (from, m) {
      if (m.t !== "guess" || K.decided) return;
      if (String(m.w || "").toLowerCase().trim() === A.word) { clearTimeout(A.refTimer); K.endRound(from, { text: "It was " + A.word.toUpperCase() + ".", delay: 900 }); }
    },
    onEnd: function (m) { stop(); A.phase = "done"; showWord(m.winner === K.me ? "solved" : "lost"); render(); note("It was " + A.word.toUpperCase() + ".", m.winner === K.me ? "good" : ""); },
    onLeave: function () { soloIdle(); }
  });

  var A = { phase: "idle", kind: "solo", round: 0, total: 0, scores: [], word: "", tiles: [], t0: 0, timers: [], best: K.store("anagram-best") || 0, recent: [] };

  function lenFor(round) { return round <= 2 ? 5 : round <= 4 ? 6 : round <= 6 ? 7 : 8; }
  function scramble(word, r) {
    var a = word.split(""), tries = 0;
    do { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } tries++; } while (a.join("") === word && tries < 20);
    return a;
  }
  function load(seed, len) {
    var r = Kit.rng(seed), list = WORDS[len], i;
    if (A.kind === "multi") i = Math.floor(r() * list.length);
    else { var t = 0; do { i = Math.floor(Math.random() * list.length); t++; } while (A.recent.indexOf(list[i]) >= 0 && t < 40); A.recent.push(list[i]); A.recent = A.recent.slice(-40); }
    A.word = list[i]; A.tiles = scramble(A.word, r);
    $("guessInput").value = ""; $("guessInput").maxLength = len;
    drawTiles(false); $("hint").textContent = "";
  }
  function drawTiles(blank) {
    var box = $("letters"); box.textContent = ""; box.className = "letters no-touch";
    A.tiles.forEach(function (ch, i) {
      var b = document.createElement("button"); b.type = "button"; b.className = "lt" + (blank ? " blank" : ""); b.textContent = blank ? "" : ch; b.style.setProperty("--i", i);
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); tapTile(i); });
      box.appendChild(b);
    });
    markUsed();
  }
  // dim the tiles already used by what's in the box
  function markUsed() {
    var typed = $("guessInput").value.toLowerCase().replace(/[^a-z]/g, "").split(""), tiles = $("letters").children, used = [];
    typed.forEach(function (ch) { for (var i = 0; i < A.tiles.length; i++) if (!used[i] && A.tiles[i] === ch) { used[i] = true; break; } });
    [].forEach.call(tiles, function (t, i) { t.classList.toggle("used", !!used[i]); });
    A.usedMap = used;
  }
  function tapTile(i) {
    if (A.phase !== "play" || (A.usedMap && A.usedMap[i])) return;
    var inp = $("guessInput"); inp.value += A.tiles[i]; markUsed();
    if (inp.value.length === A.word.length) guess();
  }
  function go() {
    A.phase = "play"; A.t0 = Date.now(); A.wrong = 0;
    var inp = $("guessInput"); inp.value = ""; drawTiles(false);   // reveal the letters only now
    render(); note("Unscramble it!");
    inp.disabled = false; try { inp.focus({ preventScroll: true }); } catch (e) {}
    A.timers.push(setTimeout(function () { hint(1); }, 20000), setTimeout(function () { hint(2); }, 40000));
    if (A.kind === "solo") A.timers.push(setTimeout(function () { if (A.phase === "play") soloEnd(false); }, LIMIT));
  }
  function hint(n) { if (A.phase !== "play") return; var h = $("hint"); h.textContent = "Starts with "; h.appendChild(K.el("b", null, A.word.slice(0, n))); }
  function stop() { A.timers.forEach(clearTimeout); A.timers = []; }
  function showWord(cls) { A.tiles = A.word.split(""); drawTiles(false); $("letters").classList.add(cls); [].forEach.call($("letters").children, function (t) { t.classList.remove("used"); }); }

  function guess() {
    if (A.phase !== "play") return;
    var inp = $("guessInput"), w = inp.value.toLowerCase().replace(/[^a-z]/g, "");
    if (w.length !== A.word.length) { note("It's " + A.word.length + " letters long.", "bad"); return; }
    if (w !== A.word) {
      var same = w.split("").sort().join("") === A.word.split("").sort().join("");
      note(same ? "Right letters, not the word we're after." : "Use only these letters.", "bad");
      inp.classList.remove("shake"); void inp.offsetWidth; inp.classList.add("shake");
      setTimeout(function () { inp.value = ""; inp.classList.remove("shake"); markUsed(); }, 450);
      return;
    }
    if (A.kind === "multi") { A.phase = "sent"; note("Checking…"); K.send({ t: "guess", w: w }); return; }
    soloEnd(true);
  }

  /* ---------- solo ---------- */
  function soloEnd(right) {
    stop(); A.phase = "done";
    var secs = (Date.now() - A.t0) / 1000, pts = right ? Math.max(20, Math.round(100 - secs * 2.5)) : 0;
    A.scores.push(pts); A.total += pts;
    showWord(right ? "solved" : "lost"); $("guessInput").disabled = true;
    note(right ? "+" + pts + " · " + Math.round(secs) + "s" : "It was " + A.word.toUpperCase() + ".", right ? "good" : "bad");
    render();
    if (A.round >= SOLO) {
      var best = A.total > A.best; if (best) { A.best = A.total; K.store("anagram-best", A.total); }
      A.timers.push(setTimeout(function () {
        K.overlay({ kicker: SOLO + " words", title: A.total + " points", text: A.scores.filter(Boolean).length + " of " + SOLO + " solved." + (best ? " A new best!" : " Your best: " + A.best + "."),
          actions: [["Play again", true, function () { K.closeOverlay(); soloNext(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
      }, 1600));
    }
  }
  function soloNext() { if (A.round >= SOLO) { A.round = 0; A.total = 0; A.scores = []; } A.kind = "solo"; A.round++; load(Math.floor(Math.random() * 4294967295), SOLO_LENS[A.round - 1]); go(); }
  function soloIdle() { stop(); A.kind = "solo"; A.phase = "idle"; A.round = 0; A.total = 0; A.scores = []; A.tiles = "anagram".split(""); A.word = ""; drawTiles(true); $("hint").textContent = ""; $("guessInput").disabled = false; render(); note("Tap the letters or type. Words get longer as you go."); }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (A.round || 1) : A.round ? "Word " + A.round + " of " + SOLO : "Anagram Race";
    $("kicker").textContent = multi ? "1v1 · " + (A.word ? A.word.length + " letters" : "") : A.best ? "Best " + A.best : SOLO + " words";
    $("total").textContent = multi ? "1v1" : String(A.total);
    var b = $("guessBtn");
    b.textContent = A.phase === "play" || multi ? "Go" : A.phase === "done" ? (A.round >= SOLO ? "Again" : "Next") : "Start";
    b.disabled = multi && A.phase !== "play";
    $("shuffleBtn").disabled = $("clearBtn").disabled = A.phase !== "play";
    if (multi) K.versus($("versus"), { me: "", opp: "" });
  }

  $("guessInput").addEventListener("input", function () { this.value = A.phase === "wait" ? "" : this.value.replace(/[^a-zA-Z]/g, ""); markUsed(); });
  $("guessForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (A.phase === "play") guess();
    else if (!K.multi() && (A.phase === "idle" || A.phase === "done")) soloNext();
  });
  $("shuffleBtn").addEventListener("click", function () { if (A.phase !== "play") return; A.tiles = scramble(A.tiles.join(""), Math.random); drawTiles(false); });
  $("clearBtn").addEventListener("click", function () { if (A.phase !== "play") return; $("guessInput").value = ""; markUsed(); });
  document.addEventListener("mousedown", function (e) { if (A.phase === "play" && document.activeElement === $("guessInput") && !e.target.closest("input, .top, .bar, dialog, .overlay")) e.preventDefault(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__ana = { A: A };
  soloIdle();
})();

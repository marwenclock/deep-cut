/* Highball. Both players hold cards 1–10 and play one each turn in secret, each card once.
   The higher card scores its own value, but if the two cards are more than 3 apart the lower
   card steals those points instead. Same card: nobody scores. Ten turns; most points wins.
   Solo: against the computer. 1v1: the host's browser holds both picks until both are in. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var TURNS = 10, PICK_MS = 25000;

  var K = Kit({
    id: "highball", title: "Highball", share: "Out-think me at Highball.",
    partyText: "Ten secret cards each. Go high to score, but too high and they steal it with a low one.",
    rules: [
      "You each hold the cards 1 to 10. Every turn you both play one in secret, and each card can only be played once.",
      "The higher card scores its value… unless the cards are more than 3 apart. Then the lower card steals those points.",
      "Example: 9 against 7 gives 9 points to the 9. 9 against 4 gives 9 points to the 4.",
      "Same card? Nobody scores. After ten turns, most points wins.",
      "1v1: you have 25 seconds to pick each turn, or a card is played for you."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[1, "1 game"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }],
    onPrepare: function (r) { reset("multi"); H.round = r.round; render(); note("Get ready…"); },
    onRound: function () { startTurn(); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "picked" && m.id !== K.me) { H.oppReady = true; render(); }
      if (m.t === "reveal") reveal(m.picks[K.me], m.picks[K.opp]);
    },
    onEnd: function () { clearTimeout(H.pickTimer); H.phase = "over"; render(); },
    onLeave: function () { reset("solo"); startTurn(); }
  });

  var H = {};
  function reset(kind) {
    clearTimeout(H.pickTimer); clearTimeout(H.botTimer);
    H = { kind: kind, phase: "idle", turn: 0, mine: [], theirs: [], my: 0, opp: 0, pick: 0, oppReady: false, round: H.round || 0, hist: [] };
    $("myCard").className = "card empty"; $("oppCard").className = "card back"; $("verdict").textContent = "Pick a card";
  }
  function left(used) { var o = []; for (var c = 1; c <= 10; c++) if (used.indexOf(c) < 0) o.push(c); return o; }
  function outcome(a, b) { // points for a and b
    if (a === b) return [0, 0];
    var hi = Math.max(a, b), far = Math.abs(a - b) > 3, aHigh = a > b;
    return (aHigh !== far) ? [hi, 0] : [0, hi];
  }

  function startTurn() {
    H.turn++; H.pick = 0; H.oppReady = false; H.phase = "pick";
    $("myCard").className = "card empty"; $("oppCard").className = "card back";
    $("verdict").textContent = "Turn " + H.turn + " of " + TURNS + ": pick a card";
    note(H.turn === 1 ? "Higher card scores, unless the gap is more than 3." : "Your pick.");
    render();
    if (H.kind === "multi") { clearTimeout(H.pickTimer); H.pickTimer = setTimeout(function () { if (H.phase === "pick") { var l = left(H.mine); choose(l[Math.floor(Math.random() * l.length)]); } }, PICK_MS); }
    else H.botTimer = setTimeout(function () { H.oppReady = true; render(); }, 500 + Math.random() * 1300);
  }
  function choose(c) {
    if (H.phase !== "pick" || H.mine.indexOf(c) >= 0) return;
    clearTimeout(H.pickTimer);
    H.pick = c; H.phase = "locked";
    var mc = $("myCard"); mc.className = "card"; mc.querySelector("b").textContent = c;
    render();
    if (H.kind === "multi") { note("Locked in. Waiting for " + K.oppName() + "…"); K.send({ t: "pick", card: c }); return; }
    note("Locked in.");
    setTimeout(function () { reveal(c, botPick()); }, H.oppReady ? 500 : 1300);
  }
  function botPick() {
    var l = left(H.theirs), mineLeft = left(H.mine.concat([H.pick]));
    // a loose read of the game: often a middling card, sometimes a low one to steal, a high one late
    var r = Math.random(), c;
    if (r < .25) c = l[0];
    else if (r < .45) c = l[l.length - 1];
    else c = l[Math.floor(Math.random() * l.length)];
    if (l.length <= 3 && Math.random() < .5) c = l[Math.floor(l.length / 2)];
    return c;
  }
  function reveal(a, b) {
    H.phase = "reveal"; H.mine.push(a); H.theirs.push(b);
    var o = outcome(a, b); H.my += o[0]; H.opp += o[1]; H.hist.push([a, b, o]);
    var mc = $("myCard"), oc = $("oppCard");
    mc.className = "card"; mc.querySelector("b").textContent = a;
    oc.className = "card oppc flip"; oc.querySelector("b").textContent = b;
    if (o[0]) mc.classList.add("win"); if (o[1]) oc.classList.add("win");
    var who = H.kind === "multi" ? K.oppName() : "The computer";
    var far = Math.abs(a - b) > 3;
    $("verdict").textContent = a === b ? "Same card. Nobody scores." : (o[0] ? "You" : who) + (far ? (o[0] ? " steal " : " steals ") : (o[0] ? " take " : " takes ")) + Math.max(a, b) + ".";
    if (o[0] || o[1]) { var s = $("scores").querySelector(o[0] ? ".me" : ".opp"); s.classList.remove("flash"); void s.offsetWidth; s.classList.add("flash"); }
    note(Math.abs(a - b) > 3 && a !== b ? "More than 3 apart: the low card steals." : a === b ? "" : "Within 3: the high card scores.");
    render();
    if (H.turn >= TURNS) { setTimeout(gameOver, 1500); return; }
    setTimeout(startTurn, 1900);
  }
  function gameOver() {
    H.phase = "over"; render();
    if (H.kind === "multi") return;   // the host decides
    var won = H.my > H.opp, tie = H.my === H.opp;
    K.overlay({ kicker: "Highball", title: tie ? "A draw." : won ? "You win." : "The computer wins.", text: H.my + " – " + H.opp,
      actions: [["Play again", true, function () { K.closeOverlay(); reset("solo"); startTurn(); }], ["Challenge a friend", false, function () { K.closeOverlay(); K.openParty(); }]] });
  }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "pick" || K.decided) return;
    if (!H.ref || H.ref.round !== K.round) H.ref = { round: K.round, used: {}, picks: {}, pts: {}, turn: 0 };
    var R = H.ref, used = R.used[from] = R.used[from] || [], c = m.card | 0;
    if (R.picks[from] || c < 1 || c > 10 || used.indexOf(c) >= 0) return;
    R.picks[from] = c; K.broadcast({ t: "picked", id: from });
    var other = from === K.me ? K.opp : K.me;
    if (!R.picks[other]) return;
    var p = R.picks; R.picks = {}; R.turn++;
    R.used[K.me] = (R.used[K.me] || []).concat([p[K.me]]); R.used[K.opp] = (R.used[K.opp] || []).concat([p[K.opp]]);
    var o = outcome(p[K.me], p[K.opp]);
    R.pts[K.me] = (R.pts[K.me] || 0) + o[0]; R.pts[K.opp] = (R.pts[K.opp] || 0) + o[1];
    K.broadcast({ t: "reveal", picks: p });
    if (R.turn >= TURNS) {
      var a = R.pts[K.me], b = R.pts[K.opp];
      setTimeout(function () { K.endRound(a > b ? K.me : b > a ? K.opp : null, { text: K.names[K.me] + " " + a + " · " + K.names[K.opp] + " " + b, delay: 300 }); }, 1500);
    }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Game " + (H.round || 1) : "Highball";
    $("kicker").textContent = multi ? "1v1 · match " + (K.score[K.me] || 0) + "–" + (K.score[K.opp] || 0) : "vs the computer";
    $("turnPill").textContent = Math.max(1, Math.min(TURNS, H.turn)) + "/" + TURNS;
    $("myPts").textContent = H.my; $("oppPts").textContent = H.opp;
    $("oppLabel").textContent = multi ? (K.names[K.opp] || "Rival") : "Computer";
    $("oppCard").classList.toggle("ready", H.phase !== "reveal" && H.oppReady);
    var hand = $("hand"); hand.textContent = "";
    for (var c = 1; c <= 10; c++) (function (c) {
      var b = document.createElement("button"); b.type = "button"; b.textContent = c;
      b.disabled = H.mine.indexOf(c) >= 0 || (H.phase !== "pick" && c !== H.pick);
      if (c === H.pick && H.phase === "locked") b.className = "picked";
      b.addEventListener("click", function () { choose(c); });
      hand.appendChild(b);
    })(c);
  }

  $("hand").addEventListener("touchend", function (e) { var b = e.target.closest("button"); if (b && !b.disabled) { e.preventDefault(); b.click(); } }, { passive: false });
  $("newBtn").addEventListener("click", function () { if (K.multi()) return; reset("solo"); startTurn(); });
  $("raceBtn").addEventListener("click", function () { K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__hb = { H: function () { return H; } };
  reset("solo"); startTurn();
})();

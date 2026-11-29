/* Hot Seat. Ten turns, swapping roles every turn. The hider secretly puts the prize behind one
   of four doors while the seeker picks a door. Seeker finds it: 3 points to the seeker. Misses:
   1 point to the hider. (A blind guess finds it a quarter of the time, so both roles are worth
   the same on average: the points come from reading the other player.) */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var TURNS = 10, PICK_MS = 20000, DOORS = 4;

  var K = Kit({
    id: "hotseat", title: "Hot Seat", share: "Read my mind at Hot Seat.",
    partyText: "Take turns hiding the prize behind one of four doors. Can you read each other?",
    rules: [
      "Ten turns, and you swap roles every turn.",
      "Hiding: tap the door to hide the prize behind. Seeking: tap the door you think it's behind.",
      "The seeker finds it: 3 points to the seeker. Wrong door: 1 point to the hider.",
      "Both picks are made at the same time, so nobody can see the other's choice.",
      "After ten turns, most points wins."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[1, "1 game"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }],
    onPrepare: function (r) { reset("multi"); T.round = r.round; render(); note("Get ready…"); },
    onRound: function () { startTurn(); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "in" && m.id !== K.me) { T.oppIn = true; render(); }
      if (m.t === "reveal") reveal(m.hide, m.seek);
    },
    onEnd: function () { clearTimeout(T.pickTimer); T.phase = "over"; render(); },
    onLeave: function () { reset("solo"); startTurn(); }
  });

  var T = {};
  function reset(kind) {
    clearTimeout(T.pickTimer);
    T = { kind: kind, turn: 0, my: 0, opp: 0, pick: -1, phase: "idle", oppIn: false, hist: [], myHides: [], round: T.round || 0 };
  }
  // odd turns: I hide in solo; in 1v1 the host hides on odd turns
  function iHide() { var odd = T.turn % 2 === 1; return T.kind === "multi" ? (K.isHost() ? odd : !odd) : odd; }

  function startTurn() {
    T.turn++; T.pick = -1; T.oppIn = false; T.phase = "pick";
    doors(); render();
    var hide = iHide(), who = T.kind === "multi" ? K.oppName() : "The computer";
    $("roleKicker").textContent = "Turn " + T.turn + " of " + TURNS;
    $("roleText").textContent = hide ? "You're hiding" : "You're seeking";
    $("roleSub").textContent = hide ? "Tap a door to hide the prize behind." : "Which door did " + who.replace(/^The /, "the ") + " pick?";
    note(hide ? "If they find it they get 3. If not, you get 1." : "Find it for 3 points. Miss and they get 1.");
    if (T.kind === "multi") { clearTimeout(T.pickTimer); T.pickTimer = setTimeout(function () { if (T.phase === "pick") choose(Math.floor(Math.random() * DOORS)); }, PICK_MS); }
  }
  function choose(d) {
    if (T.phase !== "pick") return;
    clearTimeout(T.pickTimer);
    T.pick = d; T.phase = "locked"; doors(); render();
    if (T.kind === "multi") { note("Locked in. Waiting for " + K.oppName() + "…"); K.send({ t: "door", d: d }); return; }
    var bot = botPick();
    setTimeout(function () { if (iHide()) reveal(d, bot); else reveal(bot, d); }, 800);
  }
  function botPick() {
    if (iHide()) { // the computer seeks: people rarely hide in the same place twice running
      var last = T.myHides[T.myHides.length - 1], w = [1, 1, 1, 1];
      if (last !== undefined) w[last] = .45;
      T.myHides.forEach(function (h) { w[h] += .15; });
      var sum = w.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * sum;
      for (var i = 0; i < DOORS; i++) { r -= w[i]; if (r <= 0) return i; }
      return DOORS - 1;
    }
    return Math.floor(Math.random() * DOORS);
  }
  function reveal(hide, seek) {
    T.phase = "reveal";
    var hiderIsMe = iHide(), found = hide === seek;
    if (hiderIsMe) T.myHides.push(hide);
    if (found) { if (hiderIsMe) T.opp += 3; else T.my += 3; } else { if (hiderIsMe) T.my += 1; else T.opp += 1; }
    T.hist.push(found ? (hiderIsMe ? "l" : "w") : (hiderIsMe ? "w" : "l"));
    doors(hide, seek);
    var who = T.kind === "multi" ? K.oppName() : "The computer";
    $("roleText").textContent = found ? (hiderIsMe ? "Found!" : "You found it!") : (hiderIsMe ? "Safe!" : "Wrong door.");
    $("roleSub").textContent = found ? (hiderIsMe ? who + " read you: +3 to them." : "+3 to you.") : (hiderIsMe ? "They missed: +1 to you." : "The prize was behind door " + (hide + 1) + ": +1 to them.");
    note(T.turn >= TURNS ? "That was the last turn." : "Next turn you swap: " + (hiderIsMe ? "you seek." : "you hide.")); render();
    if (T.turn >= TURNS) { setTimeout(gameOver, 1700); return; }
    setTimeout(startTurn, 2100);
  }
  function gameOver() {
    T.phase = "over"; render();
    if (T.kind === "multi") return;
    var won = T.my > T.opp, tie = T.my === T.opp;
    K.overlay({ kicker: "Hot Seat", title: tie ? "A draw." : won ? "You win." : "The computer wins.", text: T.my + " – " + T.opp,
      actions: [["Play again", true, function () { K.closeOverlay(); reset("solo"); startTurn(); }], ["Challenge a friend", false, function () { K.closeOverlay(); K.openParty(); }]] });
  }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "door" || K.decided) return;
    if (!T.ref || T.ref.round !== K.round) T.ref = { round: K.round, turn: 1, picks: {}, pts: {} };
    var R = T.ref, d = m.d | 0;
    if (R.picks[from] !== undefined || d < 0 || d >= DOORS) return;
    R.picks[from] = d; K.broadcast({ t: "in", id: from });
    var other = from === K.me ? K.opp : K.me;
    if (R.picks[other] === undefined) return;
    var hider = R.turn % 2 === 1 ? K.me : K.opp, seeker = hider === K.me ? K.opp : K.me;
    var hide = R.picks[hider], seek = R.picks[seeker];
    if (hide === seek) R.pts[seeker] = (R.pts[seeker] || 0) + 3; else R.pts[hider] = (R.pts[hider] || 0) + 1;
    R.picks = {}; R.turn++;
    K.broadcast({ t: "reveal", hide: hide, seek: seek });
    if (R.turn > TURNS) {
      var a = R.pts[K.me] || 0, b = R.pts[K.opp] || 0;
      setTimeout(function () { K.endRound(a > b ? K.me : b > a ? K.opp : null, { text: K.names[K.me] + " " + a + " · " + K.names[K.opp] + " " + b, delay: 300 }); }, 1700);
    }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function doors(hide, seek) {
    var box = $("doors"); box.textContent = "";
    box.className = "doors" + (T.phase === "pick" ? " live" : " locked");
    for (var i = 0; i < DOORS; i++) (function (i) {
      var b = document.createElement("button"); b.type = "button"; b.className = "door"; b.setAttribute("aria-label", "Door " + (i + 1));
      b.appendChild(K.el("b", null, String(i + 1)));
      if (hide === undefined && i === T.pick) b.classList.add("mine");
      if (hide !== undefined) {
        var mineDoor = iHide() ? hide : seek, theirDoor = iHide() ? seek : hide;
        if (i === hide) { b.classList.add("open"); var p = document.createElement("i"); p.className = "prize"; b.appendChild(p); }
        if (i === mineDoor) b.classList.add("mine"); else if (i === theirDoor) b.classList.add("theirs");
      }
      b.addEventListener("click", function () { choose(i); });
      b.addEventListener("touchend", function (e) { e.preventDefault(); choose(i); }, { passive: false });
      box.appendChild(b);
    })(i);
  }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Game " + (T.round || 1) : "Hot Seat";
    $("kicker").textContent = multi ? "1v1 · match " + (K.score[K.me] || 0) + "–" + (K.score[K.opp] || 0) : "vs the computer";
    $("turnPill").textContent = Math.max(1, Math.min(TURNS, T.turn)) + "/" + TURNS;
    $("myPts").textContent = T.my; $("oppPts").textContent = T.opp;
    $("oppLabel").textContent = multi ? (K.names[K.opp] || "Rival") : "Computer";
    var p = $("pips"); p.textContent = "";
    T.hist.forEach(function (h) { p.appendChild(K.el("span", h, h === "w" ? "+" : "–")); });
  }

  $("newBtn").addEventListener("click", function () { if (K.multi()) return; reset("solo"); startTurn(); });
  $("raceBtn").addEventListener("click", function () { K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__hs = { T: function () { return T; } };
  reset("solo"); startTurn();
})();

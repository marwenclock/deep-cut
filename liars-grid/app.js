/* Liar's Grid. Each player hides 3 cats on a 5×5 grid. Take turns picking a square on the
   other grid: a cat there is found (that can't be lied about), otherwise the hider answers warm
   (a cat touches it, corners count) or cold. Each player may lie once per game: they see the
   truth and choose what to say. First to find all three cats wins. Lies are shown at the end.
   Solo: against the computer, which reasons about every hiding spot that fits its answers.
   1v1: your cats never leave your phone; the host's browser only keeps turns and score. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var N = 5, CATS = 3, ANSWER_MS = 10000;
  var CAT_SVG = '<svg class="cat" viewBox="0 0 40 40" aria-hidden="true"><g fill="currentColor"><rect x="5" y="19" width="27" height="14" rx="7"/><circle cx="28" cy="19" r="7.2"/><path d="M21.6 16.2 L22.4 8.6 L26.6 12.6 Z M29.4 12.6 L33.6 8.6 L34.4 16.2 Z"/></g><path d="M7 31 C1.5 31 2 24.5 6.5 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M24.3 19.6 q1.6 1.3 3.2 0 M29.6 19.6 q1.6 1.3 3.2 0" fill="none" stroke="var(--eye, #f4f3ef)" stroke-width="1.3" stroke-linecap="round"/></svg>';

  var K = Kit({
    id: "liarsgrid", title: "Liar's Grid", share: "Find my cats in Liar's Grid, if you can.",
    partyText: "Hide three cats, then take turns hunting for each other's. Warm or cold, and everyone gets one lie.",
    rules: [
      "Tap three squares on your grid to hide your cats, then press Hide them.",
      "Take turns picking a square on the other grid. A cat there is found: that answer is always true.",
      "Otherwise the hider says warm (a cat is right next to it, corners count) or cold.",
      "Each player gets one lie per game. When it's your turn to answer, you'll see the truth and can choose to say the opposite.",
      "First to find all three cats wins. Every lie is revealed at the end."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[1, "1 game"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }],
    onPrepare: function (r) { newGame(); L.round = r.round; render(); },
    onRound: function () { note("Tap three squares to hide your cats."); },
    referee: referee,
    onGame: onGame,
    onEnd: function (m) {
      L.phase = "over"; closeAnswer(); clearTimeout(L.botTimer);
      K.send({ t: "cats", cells: L.mine.slice() });
      note(m.winner === K.me ? "You found all three." : K.oppName() + " found all your cats.", m.winner === K.me ? "good" : "bad");
      render();
    },
    onLeave: function () { soloStart(); }
  });

  var L = {};
  function newGame() {
    clearTimeout(L.botTimer); clearTimeout(L.answerTimer);
    L = { phase: "hide", mine: [], myLie: true, theirs: {}, ours: {}, found: 0, lost: 0, turn: "", pendingOut: -1, pendingIn: -1,
      revealed: [], lies: [], round: L.round || 0, bot: null, solo: !K.multi() };
    closeAnswer();
  }
  function opp() { return L.solo ? "bot" : K.opp; }
  function me() { return L.solo ? "me" : K.me; }
  function oppName() { return L.solo ? "The computer" : K.oppName(); }
  function nb(c) { var x = c % N, y = (c - x) / N, out = []; for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) { if (!dx && !dy) continue; var nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < N && ny < N) out.push(ny * N + nx); } return out; }
  function truth(cats, c) { if (cats.indexOf(c) >= 0) return "hit"; return nb(c).some(function (n) { return cats.indexOf(n) >= 0; }) ? "warm" : "cold"; }
  function flip(s) { return s === "warm" ? "cold" : "warm"; }

  /* ---------- my moves ---------- */
  function tapBig(c) {
    if (L.phase === "hide") {
      var i = L.mine.indexOf(c);
      if (i >= 0) L.mine.splice(i, 1); else if (L.mine.length < CATS) L.mine.push(c);
      note(L.mine.length < CATS ? "Tap " + (CATS - L.mine.length) + " more square" + (CATS - L.mine.length > 1 ? "s" : "") + "." : "Happy with that? Press Hide them.");
      render(); return;
    }
    if (L.phase !== "hunt" || L.turn !== me() || L.pendingOut >= 0 || L.theirs[c]) return;
    L.pendingOut = c; render();
    note("Asking " + oppName().replace(/^The /, "the ") + "…");
    if (L.solo) L.botTimer = setTimeout(function () { botAnswers(c); }, 700 + Math.random() * 500);
    else K.send({ t: "guess", cell: c });
  }
  function ready() {
    if (L.phase === "over" && L.solo) { soloStart(); return; }
    if (L.phase !== "hide" || L.mine.length !== CATS) return;
    L.phase = "wait"; render();
    if (L.solo) { L.phase = "hunt"; L.turn = "me"; note("Your turn: pick a square on the computer's grid."); render(); return; }
    note("Waiting for " + K.oppName() + " to hide their cats…");
    K.send({ t: "ready" });
  }
  // the answer to my guess
  function gotAnswer(c, says) {
    L.pendingOut = -1; L.theirs[c] = { says: says };
    if (says === "hit") L.found++;
    L.turn = opp();
    if (says === "hit") note(L.found >= CATS ? "That's all three!" : "Found one! " + (CATS - L.found) + " to go.", "good");
    else note(says === "warm" ? "Warm: a cat is right next to it… or is it?" : "Cold: no cats around it… if that's true.");
    render();
    if (L.solo) {
      if (L.found >= CATS) return soloOver(true);
      L.botTimer = setTimeout(botGuesses, 1300 + Math.random() * 700);
    }
  }
  // the other player picked a square on my grid
  function incoming(c) {
    L.pendingIn = c; render();
    var t = truth(L.mine, c);
    if (t === "hit") { setTimeout(function () { respond(c, "hit", false); }, 500); return; }
    openAnswer(c, t);
  }
  function respond(c, says, lied) {
    if (L.pendingIn !== c) return;
    closeAnswer();
    L.pendingIn = -1; L.ours[c] = { says: says, lied: lied };
    if (lied) L.myLie = false;
    if (says === "hit") L.lost++;
    L.turn = me(); render();
    note(says === "hit" ? oppName() + " found one of your cats." : "You said " + says + (lied ? " (a lie!)" : "") + ". Your turn.", says === "hit" ? "bad" : "");
    if (L.solo) { L.bot.learn(c, says); if (L.lost >= CATS) return soloOver(false); }
    else K.send({ t: "answer", cell: c, says: says, lie: lied });
  }

  /* ---------- answer panel ---------- */
  function openAnswer(c, t) {
    $("truthWord").textContent = t;
    $("truthBtn").textContent = "Say " + t;
    $("lieBtn").textContent = L.myLie ? "Lie: say " + flip(t) : "No lies left";
    $("lieBtn").disabled = !L.myLie;
    $("truthBtn").onclick = function () { respond(c, t, false); };
    $("lieBtn").onclick = function () { if (L.myLie) respond(c, flip(t), true); };
    $("answer").hidden = false; document.body.classList.add("answering");
    note(oppName() + " picked a square on your grid.");
    var bar = $("answerBar"); bar.style.transition = "none"; bar.style.transform = "scaleX(1)"; void bar.offsetWidth;
    bar.style.transition = "transform " + ANSWER_MS + "ms linear"; bar.style.transform = "scaleX(0)";
    clearTimeout(L.answerTimer); L.answerTimer = setTimeout(function () { respond(c, t, false); }, ANSWER_MS);
    $("truthBtn").focus();
  }
  function closeAnswer() { clearTimeout(L.answerTimer); $("answer").hidden = true; document.body.classList.remove("answering"); }

  /* ---------- the computer ---------- */
  var COMBOS = (function () { var out = []; for (var a = 0; a < 25; a++) for (var b = a + 1; b < 25; b++) for (var c = b + 1; c < 25; c++) out.push([a, b, c]); return out; })();
  function Bot() {
    var cats = [], seen = [], lie = true;
    while (cats.length < CATS) { var c = Math.floor(Math.random() * 25); if (cats.indexOf(c) < 0) cats.push(c); }
    return {
      cats: cats,
      lieUsed: function () { return !lie; },
      answer: function (c, turnNo) {
        var t = truth(cats, c);
        if (t !== "hit" && lie && turnNo >= 2 && Math.random() < .3) { lie = false; return { says: flip(t), lied: true }; }
        return { says: t, lied: false };
      },
      learn: function (c, says) { seen.push([c, says]); },
      guess: function () {
        var w = new Array(25).fill(0), asked = {};
        seen.forEach(function (s) { asked[s[0]] = 1; });
        COMBOS.forEach(function (set) {
          var miss = 0;
          for (var i = 0; i < seen.length; i++) {
            var c = seen[i][0], says = seen[i][1], t = truth(set, c);
            if (says === "hit") { if (t !== "hit") { miss = 9; break; } continue; }
            if (t === "hit") { miss = 9; break; }   // a cat is never hidden where it was "not found"
            if (t !== says) miss++;
            if (miss > 1) break;
          }
          if (miss > 1) return;
          var weight = miss ? 1 : 4;
          set.forEach(function (c) { if (!asked[c]) w[c] += weight; });
        });
        var cells = []; for (var i = 0; i < 25; i++) if (!asked[i]) cells.push(i);
        cells.sort(function (a, b) { return w[b] - w[a]; });
        var pick = Math.random() < .2 ? cells[Math.floor(Math.random() * Math.min(4, cells.length))] : cells[0];
        return pick;
      }
    };
  }
  function botAnswers(c) {
    var a = L.bot.answer(c, Object.keys(L.theirs).length);
    if (a.lied) L.lies.push({ by: "bot", cell: c });
    gotAnswer(c, a.says);
  }
  function botGuesses() { if (L.phase !== "hunt" || !L.solo) return; incoming(L.bot.guess()); }
  function soloStart() {
    L.round = 0; newGame(); L.solo = true; L.bot = Bot();
    note("Tap three squares to hide your cats."); render();
  }
  function soloOver(won) {
    L.phase = "over"; closeAnswer();
    L.revealed = L.bot.cats.slice();
    render();
    var lied = L.lies.filter(function (x) { return x.by === "bot"; }).length;
    setTimeout(function () {
      K.overlay({ kicker: "Liar's Grid", title: won ? "You found them all." : "The computer wins.",
        text: (won ? "Three cats in " + Object.keys(L.theirs).length + " guesses." : "It found your cats first.") + (lied ? " It lied once: look for the LIE tag." : " It never lied."),
        actions: [["Play again", true, function () { K.closeOverlay(); soloStart(); }], ["Challenge a friend", false, function () { K.closeOverlay(); K.openParty(); }]] });
    }, 1500);
  }

  /* ---------- 1v1 ---------- */
  function referee(from, m) {
    var R = L.ref && L.ref.round === K.round ? L.ref : (L.ref = { round: K.round, ready: {}, turn: "", found: {}, awaiting: null, lies: [] });
    var other = from === K.me ? K.opp : K.me;
    if (m.t === "cats") { K.broadcast({ t: "cats", id: from, cells: (m.cells || []).slice(0, CATS) }); return; }
    if (K.decided) return;
    if (m.t === "ready") {
      R.ready[from] = 1; K.broadcast({ t: "ready", id: from });
      if (R.ready[K.me] && R.ready[K.opp]) { R.turn = K.round % 2 ? K.me : K.opp; K.broadcast({ t: "turn", id: R.turn }); }
      return;
    }
    if (m.t === "guess") {
      if (from !== R.turn || R.awaiting || typeof m.cell !== "number" || m.cell < 0 || m.cell >= 25) return;
      R.awaiting = { by: from, cell: m.cell }; K.broadcast({ t: "guess", by: from, cell: m.cell });
      return;
    }
    if (m.t === "answer") {
      if (!R.awaiting || from === R.awaiting.by || m.cell !== R.awaiting.cell || ["hit", "warm", "cold"].indexOf(m.says) < 0) return;
      var guesser = R.awaiting.by; R.awaiting = null;
      if (m.lie) R.lies.push({ by: from, cell: m.cell });
      K.broadcast({ t: "answer", by: from, cell: m.cell, says: m.says });
      if (m.says === "hit") R.found[guesser] = (R.found[guesser] || 0) + 1;
      if (R.found[guesser] >= CATS) {
        K.broadcast({ t: "lies", list: R.lies });
        var nl = function (id) { return R.lies.filter(function (x) { return x.by === id; }).length ? "lied once" : "never lied"; };
        K.endRound(guesser, { text: K.names[K.me] + " " + nl(K.me) + " · " + K.names[K.opp] + " " + nl(K.opp) + ".", delay: 1800 });
        return;
      }
      R.turn = from; K.broadcast({ t: "turn", id: from });
    }
  }
  function onGame(m) {
    if (m.t === "ready") { if (m.id !== K.me && L.phase === "hide") note(K.oppName() + " has hidden their cats."); return; }
    if (m.t === "turn") {
      L.phase = "hunt"; L.turn = m.id;
      if (m.id === K.me && L.pendingIn < 0) note("Your turn: pick a square on " + K.oppName() + "'s grid.");
      else if (m.id !== K.me && !Object.keys(L.theirs).length && !Object.keys(L.ours).length) note(K.oppName() + " goes first.");
      render(); return;
    }
    if (m.t === "guess") { if (m.by !== K.me) incoming(m.cell); return; }
    if (m.t === "answer") { if (m.by !== K.me) gotAnswer(m.cell, m.says); return; }
    if (m.t === "lies") { L.lies = m.list || []; render(); return; }
    if (m.t === "cats") { if (m.id !== K.me) { L.revealed = m.cells || []; render(); } }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function sq(c, cls, inner, onTap) {
    var b = document.createElement("button"); b.type = "button"; b.className = "sq " + (cls || ""); b.innerHTML = inner || "";
    b.setAttribute("aria-label", "Row " + (Math.floor(c / N) + 1) + ", column " + (c % N + 1));
    if (onTap) b.addEventListener("click", function () { onTap(c); });
    return b;
  }
  function render() {
    var hiding = L.phase === "hide" || L.phase === "wait";
    document.body.classList.toggle("hiding", hiding);
    var big = $("bigGrid"), small = $("smallGrid"); big.textContent = ""; small.textContent = "";
    var oName = L.solo ? "Computer" : (K.names[K.opp] || "Their");
    if (hiding) {
      $("bigLabel").textContent = "Your grid"; $("bigCount").textContent = L.mine.length + "/" + CATS + " hidden";
      big.classList.toggle("live", L.phase === "hide");
      for (var c = 0; c < 25; c++) { var on = L.mine.indexOf(c) >= 0; big.appendChild(sq(c, on ? "mine pop" : "open", on ? CAT_SVG : "", tapBig)); }
      $("smallBox").hidden = true;
    } else {
      $("bigLabel").textContent = oName + (L.solo ? "'s grid" : "'s grid"); $("bigCount").textContent = "found " + L.found + "/" + CATS;
      var myTurn = L.phase === "hunt" && L.turn === me() && L.pendingOut < 0;
      big.classList.toggle("live", myTurn);
      for (c = 0; c < 25; c++) {
        var a = L.theirs[c], cls = "", inner = "";
        if (a) { cls = a.says; inner = a.says === "hit" ? CAT_SVG : '<span class="tag">' + a.says + "</span>"; }
        else if (L.revealed.indexOf(c) >= 0) { cls = "ghost"; inner = CAT_SVG; }
        else cls = "open";
        if (c === L.pendingOut) cls += " ping";
        if (L.phase === "over" && L.lies.some(function (x) { return x.by === opp() && x.cell === c; })) cls += " lie";
        big.appendChild(sq(c, cls, inner, tapBig));
      }
      $("smallBox").hidden = false; $("smallCount").textContent = L.lost + "/" + CATS + " found";
      for (c = 0; c < 25; c++) {
        var o = L.ours[c], mine = L.mine.indexOf(c) >= 0, cl = "", inn = "";
        if (mine) { cl = "mine" + (o && o.says === "hit" ? " found" : ""); inn = CAT_SVG; }
        else if (o) { cl = o.says; inn = '<span class="tag">' + o.says + "</span>"; }
        if (o && o.lied) cl += " lie";
        if (c === L.pendingIn) cl += " ping";
        small.appendChild(sq(c, cl, inn));
      }
    }
    var pill = $("liePill"); pill.textContent = L.myLie ? "1 lie" : "Lie used"; pill.classList.toggle("used", !L.myLie);
    var rb = $("readyBtn"), lbl = $("readyLabel");
    rb.hidden = !(hiding || (L.phase === "over" && L.solo));
    rb.disabled = !(L.phase === "hide" && L.mine.length === CATS) && !(L.phase === "over" && L.solo);
    lbl.textContent = L.phase === "over" ? "Play again" : L.phase === "wait" ? "Waiting…" : "Hide them";
    $("title").textContent = K.multi() ? "Game " + (L.round || 1) : "Liar's Grid";
    $("kicker").textContent = K.multi() ? "1v1" : "vs the computer";
    if (K.multi()) K.versus($("versus"), { me: L.found + "/" + CATS, opp: L.lost + "/" + CATS, meBar: L.found / CATS, oppBar: L.lost / CATS, meDone: L.turn === K.me && L.phase === "hunt", oppDone: L.turn === K.opp && L.phase === "hunt" });
  }

  $("readyBtn").addEventListener("click", ready);
  $("raceBtn").addEventListener("click", function () { K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });
  ["bigGrid", "smallGrid"].forEach(function (id) { $(id).addEventListener("touchend", function (e) { if (e.target.closest(".sq")) { e.preventDefault(); e.target.closest(".sq").click(); } }, { passive: false }); });

  window.__lg = { L: function () { return L; } };
  soloStart();
})();

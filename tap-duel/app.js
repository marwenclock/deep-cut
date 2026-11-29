/* Tap Duel. Each round waits a random time, sometimes flashes a decoy word, then shows DRAW.
   Your reaction is timed on your own device, so a slow connection never costs you the round.
   Tap before DRAW (or on a decoy) and you lose the round. Solo: best of 5 against the computer.
   1v1: the host picks best of 3, 5 or 7; both players get the same wait and decoys from the round seed. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var DECOYS = ["DRAT", "DREW", "DRAB", "RAW", "DRAM", "WARD"];
  var BOTS = { easy: { name: "Easy", base: 360, spread: 70, flinch: .12 }, medium: { name: "Quick", base: 290, spread: 50, flinch: .07 }, hard: { name: "Sharp", base: 238, spread: 34, flinch: .04 } };
  var arena = $("arena"), word = $("word"), small = $("small");

  var K = Kit({
    id: "tapduel", title: "Tap Duel", share: "Duel me at Tap Duel.",
    partyText: "A stand-off for two. Same wait, same decoys: whoever taps first after DRAW takes the round.",
    rules: [
      "Wait for the word DRAW, then tap the circle (or press Space) as fast as you can.",
      "Tap too soon and you lose the round. Watch out for decoy words like DRAT or DREW: they count as too soon.",
      "Fastest tap wins the round. Your time is measured on your own phone, so lag never decides it.",
      "Solo: best of 5 against the computer. 1v1: best of 3, 5 or 7 against a friend."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[3, "Best of 3"], [5, "Best of 5"], [7, "Best of 7"]], value: 5 }],
    onRound: function (r) { M.round = r.round; render(); runRound(r.seed, "multi"); },
    onPrepare: function (r) { stopRound(); M.round = r.round; M.of = r.of; idle("Get ready", "Round " + r.round + " · first to " + Math.ceil(r.of / 2)); renderVersus(); },
    referee: referee,
    onGame: function (m) { if (m.t === "tap") { M.taps[m.id] = m; renderVersus(); } },
    onEnd: function (m) {
      stopRound();
      var won = m.winner === K.me;
      arena.className = "arena no-touch " + (m.winner ? (won ? "won" : "lost") : "");
      var mine = M.taps[K.me];
      word.innerHTML = ""; word.textContent = mine && mine.early ? "Too soon" : mine && mine.ms ? mine.ms + " ms" : "Too slow";
      small.textContent = m.winner ? (won ? "You take the round" : K.oppName() + " takes the round") : "No winner";
      M.hist.push(m.winner ? (won ? "w" : "l") : "d"); renderTimes(); renderVersus();
    },
    onLeave: function () { soloReset(); }
  });

  var M = { bot: K.store("tapduel-bot") || "medium", round: 0, of: 5, me: 0, them: 0, hist: [], taps: {}, phase: "idle", t0: 0, timers: [], best: K.store("tapduel-best") || 0, ref: null, lock: 0 };
  if (!BOTS[M.bot]) M.bot = "medium";

  function later(fn, ms) { M.timers.push(setTimeout(fn, ms)); }
  function stopRound() { M.timers.forEach(clearTimeout); M.timers = []; M.phase = "idle"; }
  function idle(w, s) { arena.className = "arena no-touch"; word.textContent = w; small.textContent = s || ""; }
  function plan(seed) {
    var rnd = Kit.rng(seed), delay = 1700 + rnd() * 3600, decoy = null;
    if (rnd() < .45) decoy = { at: delay * (.35 + rnd() * .35), word: DECOYS[Math.floor(rnd() * DECOYS.length)] };
    return { delay: delay, decoy: decoy, botNoise: rnd(), botFlinch: rnd() };
  }

  /* ---------- a round ---------- */
  function runRound(seed, kind) {
    stopRound();
    var p = plan(seed);
    M.kind = kind; M.taps = {}; M.phase = "wait"; M.plan = p;
    arena.className = "arena no-touch wait"; word.textContent = "Wait for it…"; small.textContent = "Tap on DRAW";
    renderVersus();
    if (p.decoy) {
      later(function () { if (M.phase !== "wait") return; M.phase = "decoy"; arena.className = "arena no-touch wait decoy"; word.textContent = p.decoy.word; }, p.decoy.at);
      later(function () { if (M.phase !== "decoy") return; M.phase = "wait"; arena.className = "arena no-touch wait"; word.textContent = "Wait for it…"; }, p.decoy.at + 650);
      if (kind === "solo") { // the computer can flinch at a decoy
        var bot = BOTS[M.bot];
        if (p.botFlinch < bot.flinch) later(function () { if (M.phase === "decoy") botTap(-1); }, p.decoy.at + 180);
      }
    }
    later(function () {
      if (M.phase !== "wait") return;
      M.phase = "go"; arena.className = "arena no-touch go"; word.textContent = "DRAW"; small.textContent = "";
      requestAnimationFrame(function () { M.t0 = performance.now(); });
      M.t0 = performance.now();
      if (kind === "solo") { var b = BOTS[M.bot]; later(function () { botTap(Math.round(b.base + (p.botNoise - .5) * 2 * b.spread)); }, b.base + (p.botNoise - .5) * 2 * b.spread); }
      later(function () { if (M.phase === "go") tapResult(null); }, 2600);   // never tapped
    }, p.delay);
  }

  function press() {
    if (Date.now() < M.lock) return;
    if (M.phase === "idle") { if (!K.multi()) startSolo(); return; }
    if (M.phase === "done") return;
    if (M.phase === "go") tapResult(Math.max(1, Math.round(performance.now() - M.t0)));
    else tapResult(-1);   // too soon (also on a decoy)
  }
  // ms > 0 a time, -1 too soon, null never tapped
  function tapResult(ms) {
    if (M.phase === "done" || M.phase === "idle") return;
    var early = ms === -1;
    if (ms > 0 && (!M.best || ms < M.best)) { M.best = ms; K.store("tapduel-best", ms); renderBest(); }
    if (M.kind === "multi") {
      M.phase = "done"; stopTimersOnly();
      arena.className = "arena no-touch " + (early ? "early" : "");
      word.textContent = early ? "Too soon" : ms ? ms + " ms" : "Too slow";
      small.textContent = "Waiting for " + K.oppName() + "…";
      K.send({ t: "tap", ms: ms || 0, early: early });
      return;
    }
    // solo
    M.taps.me = { ms: ms || 0, early: early };
    if (early || ms === null) return soloEnd(false);
    if (M.taps.bot && M.taps.bot.ms > 0 && M.taps.bot.ms < ms) return soloEnd(false);
    soloEnd(true);
  }
  function stopTimersOnly() { M.timers.forEach(clearTimeout); M.timers = []; }
  function botTap(ms) {
    if (M.kind !== "solo" || M.phase === "done" || M.phase === "idle") return;
    M.taps.bot = { ms: ms > 0 ? ms : 0, early: ms === -1 };
    if (ms === -1) { soloEnd(true, "The computer flinched"); return; }
    // the computer's time is in: you still win if you were faster, which tapResult has already checked
    if (M.phase === "go") later(function () { if (M.phase === "go") soloEnd(false); }, 0);
  }

  /* ---------- solo match ---------- */
  function startSolo() { if (M.round === 0 || M.me >= 3 || M.them >= 3) { M.me = M.them = 0; M.hist = []; M.round = 0; } M.round++; render(); runRound(Math.floor(Math.random() * 4294967295), "solo"); }
  function soloEnd(won, why) {
    stopTimersOnly(); M.phase = "done"; M.lock = Date.now() + 900;
    if (won) M.me++; else M.them++;
    M.hist.push(won ? "w" : "l");
    var me = M.taps.me, bot = M.taps.bot;
    arena.className = "arena no-touch " + (me && me.early ? "early" : won ? "won" : "lost");
    word.textContent = me && me.early ? "Too soon" : me && me.ms ? me.ms + " ms" : won ? "Got it" : "Too slow";
    small.textContent = why || (bot && bot.ms ? "Computer " + bot.ms + " ms" : won ? "Faster than the computer" : "");
    renderTimes(); render();
    if (M.me >= 3 || M.them >= 3) {
      later(function () {
        K.overlay({ kicker: "Best of 5 · " + BOTS[M.bot].name, title: M.me >= 3 ? "You win." : "The computer wins.", text: M.me + " – " + M.them + (M.best ? ". Your best reaction: " + M.best + " ms." : "."),
          actions: [["Play again", true, function () { K.closeOverlay(); M.round = 0; startSolo(); }], ["Duel a friend", false, function () { K.closeOverlay(); K.openParty(); }]] });
        M.phase = "idle";
      }, 1100);
    } else later(function () { M.phase = "idle"; small.textContent = (small.textContent ? small.textContent + " · " : "") + "Tap for the next round"; }, 900);
  }
  function soloReset() { stopRound(); M.round = 0; M.me = M.them = 0; M.hist = []; render(); renderTimes(); idle("Tap to start", "Best of 5 against the computer"); }

  /* ---------- 1v1 referee (host) ---------- */
  function referee(from, m) {
    if (m.t !== "tap" || K.decided) return;
    if (!M.ref || M.ref.round !== K.round) M.ref = { round: K.round, taps: {} };
    var R = M.ref; if (R.taps[from]) return;
    R.taps[from] = { ms: m.ms | 0, early: !!m.early };
    K.broadcast({ t: "tap", id: from, ms: m.ms | 0, early: !!m.early });
    var other = from === K.me ? K.opp : K.me, a = R.taps[from], b = R.taps[other];
    var nm = function (id) { return id === K.me ? K.names[K.me] : K.names[K.opp]; };
    function line() {
      return [from, other].map(function (id) { var t = R.taps[id]; return (nm(id) || "Player") + " " + (!t ? "–" : t.early ? "too soon" : t.ms ? t.ms + " ms" : "no tap"); }).join(" · ");
    }
    if (a.early) { K.endRound(other, { winText: nm(from) + " flinched. " + line(), loseText: "You tapped too soon. " + line() }); return; }
    if (!b) { // first real time: give the other player a little longer, then decide
      clearTimeout(R.timer);
      R.timer = setTimeout(function () { if (!K.decided && R.round === K.round) K.endRound(a.ms ? from : null, { text: line() }); }, 3000);
      return;
    }
    clearTimeout(R.timer);
    if (b.early) return;   // already decided above
    var win = !a.ms && !b.ms ? null : !b.ms ? from : !a.ms ? other : a.ms < b.ms ? from : b.ms < a.ms ? other : null;
    K.endRound(win, { text: line() });
  }

  /* ---------- drawing ---------- */
  function render() {
    var multi = K.multi();
    $("title").textContent = M.round ? "Round " + M.round : "Tap Duel";
    $("kicker").textContent = multi ? "1v1 · first to " + Math.ceil(M.of / 2) : "vs the computer · " + BOTS[M.bot].name + (M.round ? " · " + M.me + "–" + M.them : "");
    $("botTabs").hidden = multi;
    $("versus").hidden = !multi;
  }
  function renderTimes() {
    var box = $("times"); box.textContent = "";
    M.hist.forEach(function (h, i) { box.appendChild(K.el("span", h, h === "w" ? "W" : h === "l" ? "L" : "–")); });
  }
  function renderVersus() {
    if (!K.multi()) return;
    var t = function (id) { var x = M.taps[id]; return !x ? "" : x.early ? "too soon" : x.ms ? x.ms + " ms" : "no tap"; };
    K.versus($("versus"), { me: t(K.me), opp: t(K.opp) });
  }
  function renderBest() { $("best").textContent = M.best ? M.best + " ms" : "–"; }
  function botTabs() {
    var box = $("botTabs"); box.textContent = "";
    Object.keys(BOTS).forEach(function (k) {
      var b = K.el("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", k === M.bot ? "true" : "false");
      b.appendChild(K.el("b", null, BOTS[k].name)); b.appendChild(K.el("small", null, "≈" + BOTS[k].base + " MS"));
      b.addEventListener("click", function () { M.bot = k; K.store("tapduel-bot", k); botTabs(); soloReset(); });
      box.appendChild(b);
    });
  }

  arena.addEventListener("pointerdown", function (e) { e.preventDefault(); press(); });
  arena.addEventListener("click", function (e) { if (e.detail === 0) press(); });   // keyboard Enter
  arena.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || document.body.dataset.screen !== "game" || !$("overlay").hidden) return;
    e.preventDefault(); if (!e.repeat) press();
  });
  $("raceBtn").addEventListener("click", function () { soloReset(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  botTabs(); renderBest(); soloReset();
})();

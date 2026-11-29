/* Echo. Tiles light up in a pattern; tap them back in the same order. Each level adds one more
   tile and plays a little faster. Solo: how long a pattern can you hold? 1v1: you both get the
   same pattern; the first level where one of you slips and the other doesn't decides the round. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var COLORS = ["#8fb3dc", "#d6b65f", "#9cc595", "#e3987a", "#b39ad6", "#68bdb0", "#e2a0bf", "#ece0bd", "#9fb4c9"];
  var START = 3;

  var K = Kit({
    id: "echo", title: "Echo", share: "Out-remember me at Echo.",
    partyText: "Same pattern for both of you, one tile longer every level. Slip when they don't, and the round is theirs.",
    rules: [
      "Watch the tiles light up, then tap them back in the same order.",
      "Each level adds one more tile, and the pattern plays a little faster.",
      "One wrong tap and you're out. Take too long and you're out too.",
      "Solo: see how long a pattern you can hold. 1v1: you both play the same pattern at once. If one of you slips and the other doesn't, the round is decided."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[1, "1 game"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }],
    onPrepare: function (r) { stop(); E.kind = "multi"; E.round = r.round; E.seq = makeSeq(r.seed); E.len = 0; E.oppLen = 0; E.oppOut = false; E.phase = "wait"; render(); note("Get ready…"); },
    onRound: function () { level(START); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "level") { E.oppLen = m.n - 1; render(); later(function () { level(m.n); }, 500); }
      if (m.t === "res" && m.id !== K.me) { E.oppDone = m.ok ? "ok" : "out"; render(); }
    },
    onEnd: function () { stop(); E.phase = "over"; render(); },
    onLeave: function () { soloIdle(); }
  });

  var E = { phase: "idle", kind: "solo", round: 0, seq: [], len: 0, pos: 0, timers: [], best: K.store("echo-best") || 0, oppLen: 0, oppDone: "" };

  function makeSeq(seed) { var r = Kit.rng(seed), s = []; while (s.length < 60) { var t = Math.floor(r() * 9); if (t !== s[s.length - 1]) s.push(t); } return s; }
  function later(fn, ms) { E.timers.push(setTimeout(fn, ms)); }
  function stop() { E.timers.forEach(clearTimeout); E.timers = []; lightAll(false); }
  function tiles() { return $("pad").children; }
  function lightAll(on) { [].forEach.call(tiles(), function (t) { t.classList.toggle("lit", on); t.classList.remove("bad"); }); }

  // play the first n tiles, then hand over to the player
  function level(n) {
    stop(); E.len = n; E.pos = 0; E.phase = "watch"; E.oppDone = "";
    $("pad").className = "pad no-touch watch"; render(); note("Watch…");
    var on = Math.max(260, 520 - n * 18), gap = Math.max(110, 200 - n * 6), t = 600;
    for (var i = 0; i < n; i++) (function (k, at) {
      later(function () { tiles()[E.seq[k]].classList.add("lit"); }, at);
      later(function () { tiles()[E.seq[k]].classList.remove("lit"); }, at + on);
    })(i, t + i * (on + gap));
    later(function () {
      E.phase = "input"; $("pad").className = "pad no-touch live"; note("Your turn: " + n + " tiles."); render();
      E.deadline = setTimeout(function () { if (E.phase === "input") out("Too slow."); }, 3500 + n * 900);
      E.timers.push(E.deadline);
    }, t + n * (on + gap));
  }
  function tap(i) {
    if (E.phase !== "input") return;
    var t = tiles()[i];
    if (E.seq[E.pos] !== i) { t.classList.add("bad"); return out("Wrong tile."); }
    t.classList.add("lit"); setTimeout(function () { t.classList.remove("lit"); }, 160);
    E.pos++; renderDots();
    if (E.pos >= E.len) passed();
  }
  function passed() {
    clearTimeout(E.deadline); E.phase = "passed"; $("pad").className = "pad no-touch watch";
    if (E.kind === "multi") { note("Got it. Waiting for " + K.oppName() + "…", "good"); K.send({ t: "res", n: E.len, ok: true }); render(); return; }
    if (E.len > E.best) { E.best = E.len; K.store("echo-best", E.len); }
    note("Got it! Now " + (E.len + 1) + ".", "good"); render();
    later(function () { level(E.len + 1); }, 900);
  }
  function out(why) {
    clearTimeout(E.deadline); E.phase = "out"; $("pad").className = "pad no-touch watch";
    // show where you should have gone
    var want = tiles()[E.seq[E.pos]]; if (want) { want.classList.add("lit"); later(function () { want.classList.remove("lit"); }, 900); }
    if (E.kind === "multi") { note(why + " Waiting for " + K.oppName() + "…", "bad"); K.send({ t: "res", n: E.len, ok: false }); render(); return; }
    var held = E.len - 1;
    note(why + " You held " + held + ".", "bad"); E.phase = "over"; render();
    later(function () {
      K.overlay({ kicker: "Echo", title: held + " in a row", text: held >= E.best ? "That's your best yet." : "Your best: " + E.best + ".",
        actions: [["Play again", true, function () { K.closeOverlay(); soloStart(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
    }, 1100);
  }

  function soloStart() { stop(); E.kind = "solo"; E.round = 0; E.seq = makeSeq(Math.floor(Math.random() * 4294967295)); level(START); }
  function soloIdle() { stop(); E.kind = "solo"; E.phase = "idle"; E.len = 0; E.pos = 0; $("pad").className = "pad no-touch watch"; render(); note("Watch the pattern, then play it back."); }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "res" || K.decided) return;
    if (!E.ref || E.ref.round !== K.round) E.ref = { round: K.round, lv: {} };
    var R = E.ref, L = R.lv[m.n] = R.lv[m.n] || {};
    if (L[from] !== undefined) return;
    L[from] = !!m.ok; K.broadcast({ t: "res", id: from, ok: !!m.ok });
    var other = from === K.me ? K.opp : K.me;
    if (L[other] === undefined) return;
    var a = L[K.me], b = L[K.opp];
    if (a && b) { K.broadcast({ t: "level", n: m.n + 1 }); return; }
    var win = a && !b ? K.me : b && !a ? K.opp : null;
    var held = m.n - 1;
    K.endRound(win, { text: win ? (K.names[win === K.me ? K.opp : K.me] || "Player") + " slipped at " + m.n + " tiles." : "You both slipped at " + m.n + " tiles.", drawTitle: "Both out at " + m.n + ".", delay: 1000 });
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function renderDots() { var d = $("dots"); d.textContent = ""; if (E.phase !== "input" && E.phase !== "passed") return; for (var i = 0; i < E.len; i++) d.appendChild(K.el("span", i < E.pos ? "w" : i === E.pos ? "cur" : "", "")); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Round " + (E.round || 1) : "Echo";
    $("kicker").textContent = multi ? "1v1" : E.best ? "Best " + E.best : "How far can you go?";
    $("len").textContent = String(E.len);
    var go = $("goBtn"); go.disabled = multi || E.phase === "watch" || E.phase === "input" || E.phase === "passed";
    $("goLabel").textContent = E.phase === "over" ? "Again" : "Start";
    renderDots();
    if (multi) K.versus($("versus"), { me: E.phase === "passed" ? "got it" : E.phase === "out" ? "out" : E.len ? E.len + " tiles" : "", opp: E.oppDone === "ok" ? "got it" : E.oppDone === "out" ? "out" : "", meDone: E.phase === "passed", oppDone: E.oppDone === "ok" });
  }

  var pad = $("pad");
  COLORS.forEach(function (c, i) {
    var b = document.createElement("button"); b.type = "button"; b.className = "tile"; b.style.setProperty("--c", c); b.setAttribute("aria-label", "Tile " + (i + 1));
    b.addEventListener("pointerdown", function (e) { e.preventDefault(); tap(i); });
    b.addEventListener("click", function (e) { if (e.detail === 0) tap(i); });
    pad.appendChild(b);
  });
  pad.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  $("goBtn").addEventListener("click", function () { if (!K.multi() && (E.phase === "idle" || E.phase === "over")) soloStart(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__echo = { E: E };
  soloIdle();
})();

/* Catnap UI, levels and 1v1 races.
   Solo: numbered levels per difficulty (the same boards for everyone), progress saved on this device.
   1v1: the host picks the difficulty and the number of rounds, both players get the same freshly
   generated board, and the host's browser decides who finished first. Messages go through the
   same public relay as Deep Cut (../deep-cut/net.js) on Catnap's own channel. */
// Remember this game as recently played, for the hub's "Recently played" row
(function () { try { var p = location.pathname.split("/").filter(function (s) { return s && s !== "index.html"; }), g = p[p.length - 1]; if (!g) return; var l = JSON.parse(localStorage.getItem("play-recent") || "[]").filter(function (s) { return s !== g; }); l.unshift(g); localStorage.setItem("play-recent", JSON.stringify(l.slice(0, 20))); } catch (e) {} })();
(function () {
  "use strict";
  var E = window.CatnapEngine, NET = window.DeepCutNet;
  var DIFFS = ["normal", "hard", "ultra"];
  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var EMPTY = 0, MARK = 1, CAT = 2;
  var $ = function (id) { return document.getElementById(id); };
  var chat = null;   // 1v1 chat, set up once the page is ready (see the bottom)
  function syncChat() { if (chat) chat.enable(multi() && !!S.opp && !!S.conn); }

  var S = {
    diff: store("catnap-diff") || "normal", mode: "solo", level: 1,
    p: null, cells: [], hist: [], start: 0, solved: false, auto: false, hints: 0,
    // 1v1
    net: null, conn: null, code: "", broker: null, me: "", names: {}, icons: {}, prog: {}, score: {}, ready: {},
    rounds: 3, round: 0, decided: false, opp: ""
  };
  if (DIFFS.indexOf(S.diff) < 0) S.diff = "normal";   // older saves may say "easy"

  /* ---------- helpers ---------- */
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function fmt(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function setMsg(node, text, err) { node.textContent = text || ""; node.classList.toggle("err", !!err); }
  function multi() { return S.mode === "host" || S.mode === "guest"; }
  function makeCode() { var c = ""; for (var i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text);
  }
  function catSVG(cls) {
    // a cat curled up asleep: loaf body, round head, two ears, closed eyes and a tail tucked round
    return '<svg class="' + (cls || "cat") + '" viewBox="0 0 40 40" aria-hidden="true"><g fill="currentColor">' +
      '<rect x="5" y="19" width="27" height="14" rx="7"/><circle cx="28" cy="19" r="7.2"/>' +
      '<path d="M21.6 16.2 L22.4 8.6 L26.6 12.6 Z M29.4 12.6 L33.6 8.6 L34.4 16.2 Z"/></g>' +
      '<path d="M7 31 C1.5 31 2 24.5 6.5 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M24.3 19.6 q1.6 1.3 3.2 0 M29.6 19.6 q1.6 1.3 3.2 0" fill="none" stroke="var(--eye, #f4f3ef)" stroke-width="1.3" stroke-linecap="round"/></svg>';
  }
  function myName() { return ($("nameInput").value || "").trim().slice(0, 16); }
  function myIcon() { var a = store("deepcut-avatar"); return typeof a === "string" && a && !/^[a-z0-9]$/i.test(a) ? a : ""; }
  function avatar(id) {
    var icon = S.icons[id], nm = S.names[id] || "?";
    var a = el("span", "av" + (id !== S.me ? " opp" : "") + (icon ? " emoji" : ""), icon || nm.charAt(0).toUpperCase());
    return a;
  }

  function show(name) {
    document.querySelectorAll(".screen").forEach(function (s) { s.toggleAttribute("data-active", s.id === "screen-" + name); });
    document.body.setAttribute("data-screen", name);
    window.scrollTo(0, 0);
  }

  /* ---------- difficulty tabs ---------- */
  function diffTabs(box, value, onPick) {
    box.textContent = "";
    DIFFS.forEach(function (d) {
      var b = el("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", d === value ? "true" : "false");
      b.appendChild(el("b", null, E.LEVELS[d].name)); b.appendChild(el("small", null, E.LEVELS[d].n + "×" + E.LEVELS[d].n));
      b.addEventListener("click", function () { onPick(d); });
      box.appendChild(b);
    });
  }
  function progress() { return store("catnap-progress") || {}; }
  function solvedOf(d) { return (progress()[d] || {}); }
  function nextLevel(d) { var s = solvedOf(d), l = 1; while (s[l]) l++; return l; }
  function pickDiff(d) { S.diff = d; store("catnap-diff", d); startLevel(nextLevel(d)); }
  function renderGameDiff() { diffTabs($("gameDiff"), S.diff, function (d) { if (d !== S.diff) pickDiff(d); }); }
  function renderLevels() {
    diffTabs($("diffTabs2"), S.diff, function (d) { S.diff = d; store("catnap-diff", d); renderLevels(); });
    $("levelsTitle").textContent = E.LEVELS[S.diff].name + " levels";
    var grid = $("levelGrid"), s = solvedOf(S.diff), next = nextLevel(S.diff), max = Math.max(60, Math.ceil((next + 10) / 10) * 10);
    grid.textContent = "";
    for (var l = 1; l <= max; l++) {
      var b = el("button", "lvl" + (s[l] ? " done" : "") + (l === next ? " next" : "")); b.type = "button";
      b.appendChild(document.createTextNode(l));
      if (s[l]) b.appendChild(el("small", null, fmt(s[l])));
      b.disabled = l > next;
      (function (lv) { b.addEventListener("click", function () { startLevel(lv); }); })(l);
      grid.appendChild(b);
    }
  }

  /* ---------- the board ---------- */
  function load(p) {
    S.p = p; S.cells = new Array(p.n * p.n).fill(EMPTY); S.hist = []; S.solved = false; S.hints = 0;
    S.fixed = -1;
    if (p.starter >= 0 && E.LEVELS[S.diff] && E.LEVELS[S.diff].starter) { S.fixed = p.starter; S.cells[p.starter] = CAT; }
    var board = $("board"), n = p.n;
    board.style.setProperty("--n", n);
    board.classList.remove("solved", "locked");
    board.textContent = "";
    for (var i = 0; i < n * n; i++) {
      var x = i % n, y = (i - x) / n, b = p.regions[i];
      var c = el("div", "cell"); c.dataset.i = i; c.setAttribute("role", "gridcell");
      c.style.setProperty("--c", "var(--b" + (b % 9) + ")");
      if (i === S.fixed) c.classList.add("fixed");
      if (y === 0 || p.regions[i - n] !== b) c.classList.add("t");
      if (x === n - 1 || p.regions[i + 1] !== b) c.classList.add("r");
      if (y === n - 1 || p.regions[i + n] !== b) c.classList.add("b");
      if (x === 0 || p.regions[i - 1] !== b) c.classList.add("l");
      board.appendChild(c);
    }
    $("note").classList.remove("bad");
    S.say = S.fixed >= 0 ? "Start from the locked cat." : "No starter cat this time.";
  }
  function paint() {
    var n = S.p.n, bad = conflicts(), cats = 0, k = 0;
    var cells = $("board").children;
    for (var i = 0; i < n * n; i++) {
      var c = cells[i], v = S.cells[i], had = c.dataset.v | 0;
      if (had !== v) {
        c.dataset.v = v;
        c.classList.toggle("mark", v === MARK);
        c.innerHTML = v === CAT ? catSVG() : "";
      }
      if (v === CAT) { cats++; c.style.setProperty("--i", k++); }
      c.classList.toggle("bad", !!bad[i]);
      c.setAttribute("aria-label", "Row " + (Math.floor(i / n) + 1) + ", column " + (i % n + 1) + (v === CAT ? ", cat" : v === MARK ? ", ruled out" : ""));
    }
    var anyBad = Object.keys(bad).length > 0;
    var note = $("note");
    $("countNum").textContent = cats + "/" + n;
    if (anyBad) { note.textContent = "The red cats break a rule: same row, column or colour, or touching."; note.classList.add("bad"); }
    else if (!S.solved) { note.classList.remove("bad"); note.textContent = S.say || ""; }
    if (multi()) sendProgress(cats);
    if (!S.solved && cats === n && !anyBad) solved();
  }
  function conflicts() {
    var n = S.p.n, bad = {}, cats = [];
    for (var i = 0; i < n * n; i++) if (S.cells[i] === CAT) cats.push(i);
    for (var a = 0; a < cats.length; a++) for (var b = a + 1; b < cats.length; b++) {
      var i1 = cats[a], i2 = cats[b], x1 = i1 % n, y1 = (i1 - x1) / n, x2 = i2 % n, y2 = (i2 - x2) / n;
      if (x1 === x2 || y1 === y2 || S.p.regions[i1] === S.p.regions[i2] || (Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1)) { bad[i1] = bad[i2] = 1; }
    }
    return bad;
  }
  function snapshot() { S.hist.push(S.cells.slice()); if (S.hist.length > 200) S.hist.shift(); }
  function autoMark(i) {
    var n = S.p.n, x = i % n, y = (i - x) / n, b = S.p.regions[i];
    for (var j = 0; j < n * n; j++) {
      if (j === i || S.cells[j] !== EMPTY) continue;
      var xj = j % n, yj = (j - xj) / n;
      if (xj === x || yj === y || S.p.regions[j] === b || (Math.abs(xj - x) <= 1 && Math.abs(yj - y) <= 1)) S.cells[j] = MARK;
    }
  }
  function where(i) { var n = S.p.n; return "row " + (Math.floor(i / n) + 1) + ", column " + (i % n + 1); }
  function cycle(i) {
    if (i === S.fixed) { S.say = "That cat is locked. Work out the rest from it."; paint(); return; }
    snapshot();
    var v = S.cells[i];
    S.cells[i] = v === EMPTY ? MARK : v === MARK ? CAT : EMPTY;
    S.say = (S.cells[i] === MARK ? "Marked ✕ at " : S.cells[i] === CAT ? "Placed a cat at " : "Cleared ") + where(i) + ".";
    if (S.cells[i] === CAT && S.auto) autoMark(i);
    paint();
  }

  // Tap cycles a square; dragging from an empty square rules out every empty square you pass over
  (function input() {
    var board = $("board"), down = null, dragged = false, painted = {};
    function cellAt(e) { var t = document.elementFromPoint(e.clientX, e.clientY); t = t && t.closest(".cell"); return t && board.contains(t) ? +t.dataset.i : -1; }
    board.addEventListener("pointerdown", function (e) {
      if (S.solved || !S.p) return;
      var i = cellAt(e); if (i < 0) return;
      down = i; dragged = false; painted = {};
      e.preventDefault();
    });
    board.addEventListener("pointermove", function (e) {
      if (down === null) return;
      var i = cellAt(e); if (i < 0 || i === down && !dragged) return;
      if (!dragged) {
        if (S.cells[down] !== EMPTY) { down = null; return; } // drags only rule squares out
        dragged = true; snapshot(); S.cells[down] = MARK; painted[down] = 1;
      }
      if (!painted[i] && S.cells[i] === EMPTY) { S.cells[i] = MARK; painted[i] = 1; paint(); }
    });
    function up() { if (down === null) return; var i = down; down = null; if (dragged) paint(); else cycle(i); }
    window.addEventListener("pointerup", up);
    // iPhone Safari zooms on a quick second tap and ignores the viewport tag for it:
    // cancelling the touch on the board stops that (taps still come through as pointer events)
    board.addEventListener("touchstart", function (e) { if (e.touches.length === 1) e.preventDefault(); }, { passive: false });
    board.addEventListener("touchend", function (e) { e.preventDefault(); }, { passive: false });
    board.addEventListener("dblclick", function (e) { e.preventDefault(); });
    window.addEventListener("pointercancel", function () { down = null; });
  })();

  function solved() {
    S.solved = true;
    var ms = Date.now() - S.start;
    $("board").classList.add("solved", "locked");
    $("note").classList.remove("bad");
    $("note").textContent = "Every cat has its spot.";
    if (multi()) { act({ t: "solved", ms: ms }); return; }
    var prog = progress(); prog[S.diff] = prog[S.diff] || {};
    var best = prog[S.diff][S.level];
    if (!best || ms < best) prog[S.diff][S.level] = ms;
    store("catnap-progress", prog);
    setTimeout(function () {
      overlay({
        kicker: "Level " + S.level + " · " + E.LEVELS[S.diff].name, title: "Purr-fect.",
        text: "Solved in " + fmt(ms) + (S.hints ? " with " + S.hints + " hint" + (S.hints > 1 ? "s" : "") : "") + (best && ms >= best ? ". Best: " + fmt(best) + "." : best ? ". New best!" : "."),
        actions: [["Next level", true, function () { closeOverlay(); startLevel(S.level + 1); }], ["All levels", false, function () { closeOverlay(); renderLevels(); show("levels"); }]]
      });
    }, 900);
  }

  /* ---------- solo ---------- */
  function startLevel(l) {
    S.mode = "solo"; S.level = l; document.body.classList.remove("multi");
    closeOverlay();
    var n = E.LEVELS[S.diff].n;
    load(E.generate(n, E.levelSeed(S.diff, l)));
    $("gameKicker").textContent = E.LEVELS[S.diff].name + " · " + n + "×" + n;
    $("gameTitle").textContent = "Level " + l;
    $("versus").hidden = true; $("gameDiff").hidden = false;
    renderGameDiff();
    S.start = Date.now();
    show("game"); paint();
  }
  function hint() {
    if (S.solved || multi()) return;
    var n = S.p.n, sol = S.p.solution, cells = $("board").children;
    // first point out a cat in the wrong place, then a square wrongly ruled out, then give a cat
    for (var i = 0; i < n * n; i++) {
      if (i === S.fixed) continue;
      var x = i % n, y = (i - x) / n, right = sol[y] === x;
      if (S.cells[i] === CAT && !right) return flashHint(cells[i], "This cat doesn't belong here.");
      if (S.cells[i] === MARK && right) return flashHint(cells[i], "This square shouldn't be ruled out.");
    }
    var sizes = {}; S.p.regions.forEach(function (b) { sizes[b] = (sizes[b] || 0) + 1; });
    var best = -1;
    for (var r = 0; r < n; r++) { var j = r * n + sol[r]; if (S.cells[j] !== CAT && (best < 0 || sizes[S.p.regions[j]] < sizes[S.p.regions[best]])) best = j; }
    if (best < 0) return;
    snapshot(); S.cells[best] = CAT; if (S.auto) autoMark(best); S.hints++;
    paint(); flashHint(cells[best], "Here's one. The smallest colours are a good place to start.");
  }
  function flashHint(c, text) { c.classList.remove("hint"); void c.offsetWidth; c.classList.add("hint"); $("note").classList.remove("bad"); $("note").textContent = text; }

  /* ---------- overlay ---------- */
  function overlay(o) {
    $("resultArt").innerHTML = catSVG("cat big");
    $("resultKicker").textContent = o.kicker || "";
    $("resultTitle").textContent = o.title || "";
    $("resultText").textContent = o.text || "";
    var sc = $("resultScore"); sc.hidden = !o.score; sc.textContent = "";
    if (o.score) {
      var o2 = S.opp;
      [[S.me, "You"], ["nums"], [o2, S.names[o2] || "Opponent"]].forEach(function (s) {
        if (s[0] === "nums") { sc.appendChild(el("div", "nums", (S.score[S.me] || 0) + " – " + (S.score[o2] || 0))); return; }
        var side = el("div", "side"); side.appendChild(avatar(s[0])); side.appendChild(el("b", null, s[1])); sc.appendChild(side);
      });
    }
    var acts = $("resultActions"); acts.textContent = "";
    (o.actions || []).forEach(function (a) {
      var b = el("button", "btn" + (a[1] ? " primary" : ""), a[0]); b.type = "button"; if (a[3]) b.id = a[3];
      b.addEventListener("click", a[2]); acts.appendChild(b);
    });
    setMsg($("resultMsg"), o.msg || "");
    $("overlay").hidden = false;
    var first = acts.querySelector(".btn.primary"); if (first) first.focus();
  }
  function closeOverlay() { $("overlay").hidden = true; }

  /* ---------- 1v1 ---------- */
  function opp() { return S.opp; }
  function act(msg) { // a move by me: the host handles it, the guest sends it to the host
    if (S.mode === "host") hostHandle(S.me, msg);
    else if (S.mode === "guest" && S.conn) S.conn.send(msg);
  }
  function toGuest(msg) { if (S.mode === "host" && S.conn && S.conn.open) S.conn.send(msg); }
  function both(msg) { toGuest(msg); onMsg(msg); }   // host: tell the guest, then apply it here too
  var lastSent = -1;
  function sendProgress(cats) { if (cats === lastSent) return; lastSent = cats; act({ t: "prog", n: cats }); }
  function lobbyState() { return { t: "lobby", names: S.names, icons: S.icons, diff: S.diff, rounds: S.rounds, ids: [S.me].concat(S.opp ? [S.opp] : []) }; }

  // The host's referee
  function hostHandle(from, m) {
    if (m.t === "hello") {
      S.opp = from; S.names[from] = String(m.name || "Player").slice(0, 16); S.icons[from] = String(m.icon || "").slice(0, 4);
      both(lobbyState()); return;
    }
    if (m.t === "prog") { S.prog[from] = m.n | 0; both({ t: "prog", id: from, n: m.n | 0 }); return; }
    if (m.t === "solved") {
      if (S.decided || !S.round) return;
      S.decided = true; S.score[from] = (S.score[from] || 0) + 1;
      var need = Math.ceil(S.rounds / 2), over = S.score[from] >= need;
      both({ t: "roundEnd", winner: from, ms: m.ms | 0, score: S.score, round: S.round, over: over });
      return;
    }
    if (m.t === "ready") {
      S.ready[from] = true; both({ t: "ready", id: from });
      if (S.ready[S.me] && S.ready[S.opp]) { S.ready = {}; startRound(S.round + 1); }
      return;
    }
    if (m.t === "rematch") {
      S.ready[from] = true; both({ t: "rematchVote", id: from });
      if (S.ready[S.me] && S.ready[S.opp]) { S.ready = {}; S.score = {}; S.score[S.me] = S.score[S.opp] = 0; startRound(1); }
    }
  }
  function startRound(r) {
    S.round = r; S.decided = false; S.prog = {};
    both({ t: "round", round: r, of: S.rounds, diff: S.diff, seed: Math.floor(Math.random() * 4294967295), score: S.score });
  }

  // Everyone (host and guest) applies these
  function onMsg(m) {
    if (m.t === "lobby") {
      S.names = m.names || {}; S.icons = m.icons || {}; S.diff = m.diff; S.rounds = m.rounds;
      if (S.mode === "guest") S.opp = (m.ids || []).filter(function (id) { return id !== S.me; })[0] || "";
      renderLobby(); return;
    }
    if (m.t === "prog") { S.prog[m.id] = m.n; renderVersus(); return; }
    if (m.t === "round") { syncChat(); S.round = m.round; S.rounds = m.of; S.diff = m.diff; S.score = m.score || {}; S.decided = false; beginRound(m); return; }
    if (m.t === "roundEnd") { S.score = m.score; roundEnd(m); return; }
    if (m.t === "ready" || m.t === "rematchVote") {
      if (m.id !== S.me) setMsg($("resultMsg"), (S.names[m.id] || "Your opponent") + (m.t === "ready" ? " is ready." : " wants a rematch."));
    }
  }
  function beginRound(m) {
    closeOverlay();
    document.body.classList.add("multi");
    var n = E.LEVELS[m.diff].n;
    load(E.generate(n, m.seed));
    lastSent = -1; S.prog = {};
    $("gameKicker").textContent = E.LEVELS[m.diff].name + " · " + n + "×" + n;
    $("gameTitle").textContent = "Round " + m.round + (m.of > 1 ? " of " + m.of : "");
    $("versus").hidden = false; $("gameDiff").hidden = true;
    $("board").classList.add("locked");
    show("game"); paint(); renderVersus();
    $("timer").textContent = "0:00";
    var cd = $("countdown"), num = $("cdNum"), k = 3;
    cd.hidden = false; S.start = 0;
    (function tick() {
      if (k === 0) { cd.hidden = true; $("board").classList.remove("locked"); S.start = Date.now(); return; }
      num.textContent = k; num.style.animation = "none"; void num.offsetWidth; num.style.animation = "";
      k--; setTimeout(tick, 800);
    })();
  }
  function renderVersus() {
    var v = $("versus"); if (v.hidden || !S.p) return;
    v.textContent = "";
    var n = S.p.n;
    [S.me, "score", S.opp].forEach(function (id) {
      if (id === "score") { v.appendChild(el("div", "vscore", (S.score[S.me] || 0) + "–" + (S.score[S.opp] || 0))); return; }
      var cats = id === S.me ? S.cells.filter(function (c) { return c === CAT; }).length : (S.prog[id] || 0);
      var chip = el("div", "vchip" + (id !== S.me ? " opp" : ""));
      chip.appendChild(avatar(id));
      var meta = el("div", "meta"); meta.appendChild(el("b", null, (id === S.me ? "You" : S.names[id] || "Opponent") + " · " + cats + "/" + n));
      var pr = el("div", "prog"), bar = el("i"); bar.style.width = Math.min(100, cats / n * 100) + "%"; pr.appendChild(bar); meta.appendChild(pr);
      chip.appendChild(meta); v.appendChild(chip);
    });
  }
  function roundEnd(m) {
    var won = m.winner === S.me, oName = S.names[S.opp] || "Your opponent";
    $("board").classList.add("locked");
    if (!S.solved) S.solved = true;
    renderVersus();
    setTimeout(function () {
      if (m.over) {
        overlay({
          kicker: "Match over", title: won ? "You win." : oName + " wins.", score: true,
          text: won ? "Every cat tucked in first. " : oName + " finished first in " + fmt(m.ms) + ".",
          actions: [["Rematch", true, function () { this.disabled = true; setMsg($("resultMsg"), "Waiting for " + oName + "…"); act({ t: "rematch" }); }], ["Leave", false, leaveParty]]
        });
      } else {
        overlay({
          kicker: "Round " + m.round + " of " + S.rounds, title: won ? "First to finish!" : oName + " got there first.", score: true,
          text: won ? "Solved in " + fmt(m.ms) + "." : oName + " solved it in " + fmt(m.ms) + ".",
          actions: [["Next round", true, function () { this.disabled = true; setMsg($("resultMsg"), "Waiting for " + oName + "…"); act({ t: "ready" }); }]]
        });
      }
    }, won ? 900 : 300);
  }

  function renderLobby() {
    syncChat();
    show("lobby");
    $("partyCode").textContent = S.code;
    var ul = $("roster"); ul.textContent = "";
    [S.mode === "host" ? S.me : S.opp, S.mode === "host" ? S.opp : S.me].forEach(function (id, k) {
      var li = el("li" , id ? "" : "waiting");
      if (id) { li.appendChild(avatar(id)); li.appendChild(el("b", null, (S.names[id] || "Player") + (id === S.me ? " (you)" : ""))); li.appendChild(el("small", null, k === 0 ? "Host" : "Joined")); }
      else li.appendChild(el("span", null, "Waiting for someone to join…"));
      ul.appendChild(li);
    });
    var isHost = S.mode === "host";
    diffTabs($("lobbyDiff"), S.diff, function (d) { if (!isHost) return; S.diff = d; store("catnap-diff", d); both(lobbyState()); });
    var rb = $("lobbyRounds"); rb.textContent = "";
    [1, 3, 5].forEach(function (r) {
      var b = el("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", r === S.rounds ? "true" : "false");
      b.appendChild(el("b", null, r === 1 ? "1 board" : "Best of " + r));
      b.addEventListener("click", function () { if (!isHost) return; S.rounds = r; both(lobbyState()); });
      rb.appendChild(b);
    });
    document.querySelectorAll("#lobbyDiff button, #lobbyRounds button").forEach(function (b) { b.disabled = !isHost; });
    $("startBtn").hidden = !isHost;
    $("startBtn").disabled = !S.opp;
    $("startBtn").textContent = S.opp ? "Start the race" : "Waiting for a player…";
    $("inviteBtn").hidden = $("copyCodeBtn").hidden = !isHost;
    setMsg($("lobbyMsg"), isHost ? (S.opp ? "" : "Share the code or invite link.") : "Waiting for the host to start.");
  }

  function wire(conn) {
    S.conn = conn;
    conn.on("data", function (m) { if (!m || typeof m !== "object") return; if (m.t === "chat") { if (chat) chat.receive(m.text); return; } if (S.mode === "host") hostHandle(S.opp || "guest", m); else onMsg(m); });
    conn.on("close", function () {
      if (!multi()) return;
      overlay({ kicker: "1v1", title: "Connection lost", text: (S.names[S.opp] || "Your opponent") + " left the party.", actions: [["Back home", true, function () { closeOverlay(); leaveParty(); }]] });
      teardown();
    });
  }
  function teardown() { if (S.net) { try { S.net.destroy(); } catch (e) {} } S.net = null; S.conn = null; if (chat) { chat.enable(false); chat.reset(); } }
  function leaveParty() { closeOverlay(); teardown(); S.mode = "solo"; S.opp = ""; document.body.classList.remove("multi"); startLevel(nextLevel(S.diff)); }
  function needName() { var n = myName(); if (!n) { setMsg($("partyMsg"), "Pick a name first.", true); $("nameInput").focus(); return null; } store("deepcut-name", n); return n; }

  function createParty() {
    var n = needName(); if (!n) return;
    teardown();
    S.mode = "host"; S.me = "host"; S.code = makeCode(); S.opp = ""; S.names = { host: n }; S.icons = { host: myIcon() }; S.score = {}; S.ready = {};
    $("createBtn").disabled = true; setMsg($("partyMsg"), "Opening a party…");
    S.net = NET.host(S.code, {
      onReady: function (b) { S.broker = b; $("createBtn").disabled = false; setMsg($("partyMsg"), ""); renderLobby(); },
      onConnection: function (conn) { S.opp = conn.peer; wire(conn); },
      onError: function (t) { $("createBtn").disabled = false; setMsg($("partyMsg"), t, true); S.mode = "solo"; }
    });
  }
  function joinParty() {
    var n = needName(); if (!n) return;
    var code = $("codeInput").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) { setMsg($("partyMsg"), "Party codes are 5 characters.", true); $("codeInput").focus(); return; }
    teardown();
    S.mode = "guest"; S.code = code; S.score = {};
    $("joinBtn").disabled = true; setMsg($("partyMsg"), "Looking for party " + code + "…");
    S.net = NET.join(code, S.broker, {
      onOpen: function (conn) {
        S.me = conn.me; S.names = {}; S.names[S.me] = n; S.icons = {}; S.icons[S.me] = myIcon();
        $("joinBtn").disabled = false; setMsg($("partyMsg"), "");
        wire(conn); conn.send({ t: "hello", name: n, icon: myIcon() });
        history.replaceState(null, "", location.pathname);
      },
      onNotFound: function () { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), "Couldn't find that party. Check the code and try again.", true); },
      onFull: function () { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), "That party is already full.", true); },
      onError: function (t) { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), t, true); }
    });
  }

  /* ---------- wiring ---------- */
  $("levelsBtn").addEventListener("click", function () { renderLevels(); show("levels"); });
  $("raceBtn").addEventListener("click", function () { setMsg($("partyMsg"), ""); show("party"); if (!$("nameInput").value) $("nameInput").focus(); });
  // closing Levels or the 1v1 screen goes back to the board you were on
  document.querySelectorAll("[data-home]").forEach(function (b) { b.addEventListener("click", function () { if (S.mode !== "solo" || !S.p) { S.mode = "solo"; startLevel(nextLevel(S.diff)); } else show("game"); }); });
  $("createBtn").addEventListener("click", createParty);
  $("joinBtn").addEventListener("click", joinParty);
  $("codeInput").addEventListener("keydown", function (e) { if (e.key === "Enter") joinParty(); });
  $("leaveBtn").addEventListener("click", leaveParty);
  $("startBtn").addEventListener("click", function () { if (S.mode === "host" && S.opp) { S.score = {}; S.score[S.me] = S.score[S.opp] = 0; startRound(1); } });
  $("copyCodeBtn").addEventListener("click", function () { copy(S.code, $("copyCodeBtn")); });
  if (navigator.share) $("inviteBtn").textContent = "Invite a friend";
  $("inviteBtn").addEventListener("click", function () {
    var url = location.origin + location.pathname.replace(/[^/]*$/, "") + "join/?c=" + S.code + (S.broker !== null ? "&b=" + S.broker : "");
    if (navigator.share) { navigator.share({ title: "Catnap 1v1", text: "Race me at Catnap. Party code " + S.code, url: url }).catch(function (e) { if (e && e.name !== "AbortError") copy(url, $("inviteBtn")); }); return; }
    copy(url, $("inviteBtn"));
  });
  $("quitBtn").addEventListener("click", function () {
    if (multi()) { if (confirm("Leave the race?")) leaveParty(); return; }
    location.href = "../";
  });
  $("undoBtn").addEventListener("click", function () { if (S.solved || !S.hist.length) return; S.cells = S.hist.pop(); paint(); });
  $("clearBtn").addEventListener("click", function () { if (S.solved) return; snapshot(); S.cells = S.cells.map(function (v, i) { return i === S.fixed ? CAT : EMPTY; }); S.say = "Board cleared. " + (S.fixed >= 0 ? "Start from the locked cat." : ""); paint(); });
  $("hintBtn").addEventListener("click", hint);
  $("howBtn").addEventListener("click", function () { $("howDialog").showModal(); });
  if (window.BankasiChat) chat = window.BankasiChat({
    mount: document.querySelector(".top"), before: $("howBtn"),
    send: function (text) { if (S.conn && S.conn.open) S.conn.send({ t: "chat", text: text }); },
    oppName: function () { return S.names[S.opp] || "Opponent"; },
    onSolo: function () { if (!multi()) $("raceBtn").click(); }
  });
  document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && e.key === "z" && document.body.dataset.screen === "game") { e.preventDefault(); $("undoBtn").click(); } });

  setInterval(function () { if (document.body.dataset.screen === "game" && S.start && !S.solved) $("timer").textContent = fmt(Date.now() - S.start); }, 250);

  $("countCat").innerHTML = catSVG("cat");
;

  var saved = store("deepcut-name"); if (saved) $("nameInput").value = saved;
  var qs = new URLSearchParams(location.search);
  if (qs.get("join")) {
    $("codeInput").value = qs.get("join").toUpperCase().slice(0, 5);
    if (qs.get("b") !== null && !isNaN(+qs.get("b"))) S.broker = +qs.get("b");
    startLevel(nextLevel(S.diff)); show("party");
    setMsg($("partyMsg"), "You've been challenged. Enter your name and press Join.");
    $("joinBtn").classList.add("primary");
    if (!$("nameInput").value) $("nameInput").focus(); else $("joinBtn").focus();
  } else startLevel(nextLevel(S.diff));
})();

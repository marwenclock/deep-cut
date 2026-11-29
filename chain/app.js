/* Chain. Take turns naming something in the category that starts with the last letter of the
   word before. No repeats. The clock starts at 15 seconds and loses a little every word; run out
   and you lose the round. If no words are left for a letter, the letter before it is used.
   Word lists come from Deep Cut's answer bank (words.js). Solo: against the computer, which gets
   shakier as the chain grows. 1v1: the host's browser checks the words and keeps the clock. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var POOLS = window.CHAIN_POOLS, CAT_KEYS = Object.keys(POOLS);
  var SHORT = { animals: "Animals", food: "Food", countries: "Countries", cities: "Cities", home: "Home" };

  var K = Kit({
    id: "chain", title: "Chain", share: "Out-word me at Chain.",
    partyText: "Take turns: start your word with the last letter of theirs. Freeze, repeat a word or run out of time and the round is theirs.",
    rules: [
      "Name something in the category that starts with the last letter of the word before. Animals: cat, tiger, rabbit, tortoise…",
      "No repeats. Plurals count as the same word.",
      "The clock starts at 15 seconds and gets shorter every word. Run out and you lose the round. Wrong words don't cost you a turn, only time.",
      "If nothing's left that starts with a letter, the letter before it in the word is used instead.",
      "Solo: beat the computer. 1v1: the host picks the category."
    ],
    settings: [
      { key: "cat", label: "Category", options: CAT_KEYS.map(function (k) { return [k, SHORT[k]]; }), value: "animals" },
      { key: "rounds", label: "Match", options: [[1, "1 round"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }
    ],
    onPrepare: function (r) { stopClock(); setup(r.settings.cat, r.seed, "multi"); C.round = r.round; render(); turnCard("Get ready", ""); },
    onRound: function (r) {
      var first = r.round % 2 ? "host" : "guest";
      var firstId = first === "host" ? (K.isHost() ? K.me : K.opp) : (K.isHost() ? K.opp : K.me);
      if (K.isHost()) { REF = { round: r.round, turn: firstId, used: [], n: 0, letter: C.letter, timer: 0 }; armRefTimer(); }
      startTurn(firstId === K.me ? "me" : "opp", turnMs(0));
      focusInput();
    },
    referee: referee,
    onGame: onGame,
    onEnd: function (m) { stopClock(); C.phase = "over"; render(); },
    onLeave: function () { soloIdle(); }
  });

  /* ---------- word lists ---------- */
  var norm = function (s) { return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim(); };
  function buildPool(key) {
    var common = {}, entries = POOLS[key].words.map(function (w, i) { if (w[0] === "1") common[i] = 1; return w.slice(1).split("|"); }), byForm = {}, byLetter = {};
    entries.forEach(function (forms, i) { forms.forEach(function (f) { byForm[f] = i; }); var l = forms[0][0]; (byLetter[l] = byLetter[l] || []).push(i); });
    return { key: key, name: POOLS[key].name, entries: entries, byForm: byForm, byLetter: byLetter, common: common };
  }
  function find(pool, raw) {
    var w = norm(raw); if (!w) return -1;
    var tries = [w, w.replace(/es$/, ""), w.replace(/s$/, ""), w + "s", w.replace(/ies$/, "y")];
    for (var i = 0; i < tries.length; i++) if (pool.byForm[tries[i]] !== undefined) return pool.byForm[tries[i]];
    return -1;
  }
  function display(pool, i) { return pool.entries[i][0]; }
  function letterAfter(pool, used, word) {
    var letters = word.replace(/[^a-z]/g, "").split("").reverse();
    for (var k = 0; k < letters.length; k++) {
      var l = letters[k], list = pool.byLetter[l] || [];
      if (list.some(function (i) { return used.indexOf(i) < 0; })) return { letter: l, skipped: k };
    }
    return { letter: letters[0], skipped: 0 };
  }
  function check(pool, used, letter, raw) {
    var w = norm(raw);
    if (!w) return { why: "Type a word first." };
    if (w[0] !== letter) return { why: "It has to start with " + letter.toUpperCase() + "." };
    var i = find(pool, w);
    if (i < 0) return { why: "“" + raw.trim() + "” isn't on our " + pool.name.toLowerCase() + " list." };
    if (used.indexOf(i) >= 0) return { why: "“" + display(pool, i) + "” has been said already." };
    return { idx: i };
  }
  function turnMs(n) { return Math.max(6000, 15000 - n * 700); }
  function startLetter(pool, seed) {
    var r = Kit.rng(seed), ok = Object.keys(pool.byLetter).filter(function (l) { return pool.byLetter[l].length >= 10; });
    return ok[Math.floor(r() * ok.length)];
  }

  /* ---------- state ---------- */
  var C = { phase: "idle", cat: K.store("chain-cat") || "animals", pool: null, used: [], chain: [], letter: "", turn: "", deadline: 0, ms: 0, kind: "solo", round: 0, best: K.store("chain-best") || 0, botTimer: 0 };
  if (!POOLS[C.cat]) C.cat = "animals";
  var REF = null, clockTimer = 0;

  function setup(cat, seed, kind) {
    clearTimeout(C.botTimer);
    C.kind = kind; C.cat = cat; C.pool = buildPool(cat); C.used = []; C.chain = []; C.letter = startLetter(C.pool, seed); C.turn = ""; C.phase = "play";
    $("chain").textContent = ""; $("wordInput").value = "";
  }
  function startTurn(who, ms) {
    C.turn = who; C.ms = ms; C.deadline = Date.now() + ms;
    stopClock(); clockTimer = setInterval(tickClock, 100); tickClock();
    render();
    if (C.kind === "solo" && who === "bot") botThink();
  }
  function stopClock() { clearInterval(clockTimer); clockTimer = 0; }
  function tickClock() {
    var left = Math.max(0, C.deadline - Date.now());
    $("arc").style.strokeDashoffset = String(100 - left / C.ms * 100);
    $("turn").classList.toggle("low", left < 3000);
    $("turnSub").textContent = Math.ceil(left / 1000) + "s left";
    if (left <= 0) { stopClock(); if (C.kind === "solo" && C.phase === "play") soloTimeout(); }
  }

  /* ---------- saying a word ---------- */
  function say() {
    var inp = $("wordInput");
    if (C.phase !== "play") { if (C.kind === "solo") soloStart(); return; }
    if (C.turn !== "me") { note("Wait for your turn.", "bad"); return; }
    var res = check(C.pool, C.used, C.letter, inp.value);
    if (res.why) { bad(res.why); return; }
    if (C.kind === "solo") { inp.value = ""; addWord("me", res.idx); nextTurn("bot"); }
    else { C.turn = "sent"; render(); K.send({ t: "word", w: inp.value }); }
  }
  function bad(why) { var inp = $("wordInput"); note(why, "bad"); inp.classList.remove("shake"); void inp.offsetWidth; inp.classList.add("shake"); inp.select(); }
  function addWord(by, idx, skipped) {
    C.used.push(idx);
    var word = display(C.pool, idx), next = letterAfter(C.pool, C.used, word);
    C.chain.push({ by: by, idx: idx });
    var chip = document.createElement("span"); chip.className = "chip" + (by === "me" ? "" : " opp");
    var cut = -1, seen = 0;   // underline the letter the next word has to start with
    for (var i = word.length - 1; i >= 0; i--) if (/[a-z]/.test(word[i])) { if (seen === next.skipped) { cut = i; break; } seen++; }
    chip.appendChild(document.createTextNode(word.slice(0, cut))); var b = document.createElement("b"); b.textContent = word.slice(cut, cut + 1); chip.appendChild(b); chip.appendChild(document.createTextNode(word.slice(cut + 1)));
    $("chain").appendChild(chip); $("chain").scrollTop = 1e6;
    C.letter = next.letter;
    if (next.skipped) note("No " + word.replace(/[^a-z]/g, "").slice(-1).toUpperCase() + " words left, so it's " + next.letter.toUpperCase() + ".");
    else note(by === "me" ? "Nice. " + C.letter.toUpperCase() + " for them." : "Now you: " + C.letter.toUpperCase() + ".");
  }
  function nextTurn(who) { startTurn(who, turnMs(C.chain.length)); if (who === "me") focusInput(); }

  /* ---------- solo ---------- */
  function botThink() {
    var n = C.chain.length, fail = Math.min(.5, .04 + n * .016), think = 1300 + Math.random() * Math.min(3500, C.ms - 2500);
    if (Math.random() < fail) return;   // stuck: lets the clock run out
    C.botTimer = setTimeout(function () {
      if (C.phase !== "play" || C.turn !== "bot") return;
      var list = (C.pool.byLetter[C.letter] || []).filter(function (i) { return C.used.indexOf(i) < 0; });
      if (!list.length) return;
      var everyday = list.filter(function (i) { return C.pool.common[i]; });   // mostly the words people actually say
      if (everyday.length && Math.random() < .8) list = everyday;
      addWord("bot", list[Math.floor(Math.random() * list.length)]);
      nextTurn("me");
    }, think);
  }
  function soloTimeout() {
    var won = C.turn === "bot"; C.phase = "over"; clearTimeout(C.botTimer);
    var chip = document.createElement("span"); chip.className = "chip fail"; chip.textContent = C.letter.toUpperCase() + "…?"; $("chain").appendChild(chip); $("chain").scrollTop = 1e6;
    var n = C.chain.length, best = n > C.best; if (best) { C.best = n; K.store("chain-best", n); }
    render();
    setTimeout(function () {
      K.overlay({ kicker: C.pool.name, title: won ? "You win." : "Time's up.", text: (won ? "The computer froze on " : "You froze on ") + C.letter.toUpperCase() + ". The chain reached " + n + " word" + (n === 1 ? "" : "s") + (best ? ", a new best." : "."),
        actions: [["Play again", true, function () { K.closeOverlay(); soloStart(); }], ["Play a friend", false, function () { K.closeOverlay(); soloIdle(); K.openParty(); }]] });
    }, 900);
  }
  function soloStart() { setup(C.cat, Math.floor(Math.random() * 4294967295), "solo"); note("Your go: anything in " + C.pool.name.toLowerCase() + " starting with " + C.letter.toUpperCase() + "."); nextTurn("me"); }
  function soloIdle() { stopClock(); clearTimeout(C.botTimer); C.kind = "solo"; C.phase = "idle"; C.pool = buildPool(C.cat); C.chain = []; $("chain").textContent = ""; render(); note("Start your word with the last letter of the one before."); }

  /* ---------- 1v1 ---------- */
  function armRefTimer() {
    clearTimeout(REF.timer);
    var ms = turnMs(REF.n) + 1500, round = REF.round, turn = REF.turn;
    REF.timer = setTimeout(function () {
      if (!REF || REF.round !== round || REF.turn !== turn || K.decided) return;
      var other = turn === K.me ? K.opp : K.me;
      K.broadcast({ t: "timeout", by: turn, letter: REF.letter });
      K.endRound(other, { text: (K.names[turn] || "Player") + " froze on " + REF.letter.toUpperCase() + " after " + REF.n + " word" + (REF.n === 1 ? "" : "s") + ".", delay: 1000 });
    }, ms);
  }
  function referee(from, m) {
    if (m.t !== "word" || !REF || K.decided || from !== REF.turn) return;
    var res = check(C.pool, REF.used, REF.letter, String(m.w || "").slice(0, 40));
    if (res.why) { K.broadcast({ t: "bad", by: from, why: res.why }); return; }
    REF.used.push(res.idx); REF.n++;
    REF.letter = letterAfter(C.pool, REF.used, display(C.pool, res.idx)).letter;
    REF.turn = from === K.me ? K.opp : K.me;
    K.broadcast({ t: "said", by: from, idx: res.idx, turn: REF.turn });
    armRefTimer();
  }
  function onGame(m) {
    if (m.t === "bad") { if (m.by === K.me) { C.turn = "me"; render(); bad(m.why); } return; }
    if (m.t === "said") {
      if (m.by === K.me) $("wordInput").value = "";
      addWord(m.by === K.me ? "me" : "opp", m.idx);
      nextTurn(m.turn === K.me ? "me" : "opp");
      return;
    }
    if (m.t === "timeout") {
      stopClock();
      var chip = document.createElement("span"); chip.className = "chip fail"; chip.textContent = m.letter.toUpperCase() + "…?"; $("chain").appendChild(chip); $("chain").scrollTop = 1e6;
    }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function turnCard(msg, sub) { $("turnMsg").textContent = msg; $("turnSub").textContent = sub || ""; }
  function focusInput() { var i = $("wordInput"); if (document.activeElement !== i) try { i.focus({ preventScroll: true }); } catch (e) { i.focus(); } }
  function render() {
    var multi = K.multi(), playing = C.phase === "play";
    $("title").textContent = multi ? "Round " + (C.round || 1) : "Chain";
    $("kicker").textContent = (C.pool ? C.pool.name : POOLS[C.cat].name) + (multi ? " · 1v1" : " · vs the computer");
    $("streak").textContent = String(C.chain.length);
    $("catTabs").hidden = multi || playing;
    $("letter").textContent = playing || C.phase === "over" ? C.letter.toUpperCase() : "?";
    var t = $("turn"); t.classList.toggle("mine", playing && C.turn === "me"); t.classList.toggle("theirs", playing && (C.turn === "opp" || C.turn === "bot"));
    var who = multi ? K.oppName() : "The computer";
    $("turnWho").textContent = playing ? (C.turn === "me" ? "Your turn" : C.turn === "sent" ? "Checking" : who + "'s turn") : "Category";
    $("turnMsg").textContent = playing ? (C.turn === "me" || C.turn === "sent" ? "Starts with " + C.letter.toUpperCase() : "Thinking…") : C.pool ? C.pool.name : POOLS[C.cat].name;
    if (!playing) { $("turnSub").textContent = C.phase === "over" ? "Round over" : "Press Start"; $("arc").style.strokeDashoffset = "0"; t.classList.remove("low"); }
    var btn = $("sayBtn"); btn.textContent = playing ? "Say it" : (multi ? "Say it" : C.phase === "over" ? "Again" : "Start");
    btn.disabled = multi && !playing;
    if (multi) K.versus($("versus"), { me: C.turn === "me" ? "your turn" : "", opp: C.turn === "opp" ? "thinking" : "", meDone: C.turn === "me", oppDone: C.turn === "opp" });
  }
  function catTabs() {
    var box = $("catTabs"); box.textContent = "";
    CAT_KEYS.forEach(function (k) {
      var b = K.el("button"); b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", k === C.cat ? "true" : "false");
      b.appendChild(K.el("b", null, SHORT[k]));
      b.addEventListener("click", function () { C.cat = k; K.store("chain-cat", k); catTabs(); soloIdle(); });
      box.appendChild(b);
    });
  }

  $("wordInput").addEventListener("input", function () { this.classList.remove("shake"); });
  $("sayForm").addEventListener("submit", function (e) { e.preventDefault(); say(); });
  // keep the keyboard up: tapping elsewhere while playing doesn't take focus from the box
  document.addEventListener("mousedown", function (e) { if (C.phase === "play" && document.activeElement === $("wordInput") && !e.target.closest("input, .top, .bar, dialog, .overlay")) e.preventDefault(); });
  $("raceBtn").addEventListener("click", function () { soloIdle(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__chain = { C: C };
  catTabs(); soloIdle();
})();

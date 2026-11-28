/* Deep Cut UI and peer-to-peer networking.
   The host's browser runs the Match (engine.js) and is the only source of truth.
   The guest connects with WebRTC through PeerJS using the party code, so the
   whole game is static files and runs on GitHub Pages with no server of ours. */
(function () {
  "use strict";

  var PREFIX = "bankasi-deepcut-v1-";
  var CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var CATS = window.DEEPCUT_CATEGORIES;
  var DC = window.DeepCut;
  var TIER_LABEL = DC.TIER_NAMES;

  var $ = function (id) { return document.getElementById(id); };
  var S = freshSession();

  function freshSession() {
    return {
      mode: null, me: null, names: {}, peer: null, conn: null, match: null, deck: [],
      endsAt: 0, totalMs: 1, revealEndsAt: 0, playing: false, out: {}, scores: {},
      found: 0, total: 0, rematch: {}, settings: { rounds: 5, seconds: 45 }
    };
  }

  /* ---------- screens and small helpers ---------- */
  function show(name) {
    document.querySelectorAll(".screen").forEach(function (s) { s.removeAttribute("data-active"); });
    $("screen-" + name).setAttribute("data-active", "");
    window.scrollTo(0, 0);
  }
  function setMsg(el, text, isErr) { el.textContent = text || ""; el.classList.toggle("err", !!isErr); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function nameOf(id) { return S.names[id] || (id === S.me ? "You" : "Opponent"); }
  function others() { return Object.keys(S.names).filter(function (id) { return id !== S.me; }); }
  function playerIds() { return [S.me].concat(others()); }
  function makeCode() { var c = ""; for (var i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function inviteLink(code) { return location.origin + location.pathname + "?join=" + code; }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this:", text); });
    else prompt("Copy this:", text);
  }
  function myName() {
    var n = $("nameInput").value.trim().slice(0, 16);
    if (!n) { $("nameInput").focus(); setMsg($("homeMsg"), "Pick a name first.", true); return null; }
    try { localStorage.setItem("deepcut-name", n); } catch (e) {}
    return n;
  }

  /* ---------- message routing ---------- */
  // Host side: deliver engine output to the right players.
  function hostSend(to, msg) {
    if (to === "all" || to === S.me) deliver(msg);
    if (S.conn && S.conn.open && (to === "all" || to === "guest")) S.conn.send(msg);
  }
  // Player action: host/solo handle it directly, guest sends it to the host.
  function act(msg) {
    if (S.mode === "guest") { if (S.conn && S.conn.open) S.conn.send(msg); }
    else hostHandle(S.me, msg);
  }
  function hostHandle(pid, msg) {
    var m = S.match;
    switch (msg.t) {
      case "guess": if (m) m.guess(pid, msg.text); break;
      case "out": if (m) m.giveUp(pid); break;
      case "ready": if (m) m.setReady(pid); break;
      case "rematch":
        S.rematch[pid] = true;
        hostSend("all", { t: "rematch", by: pid });
        if (playerIds().every(function (id) { return S.rematch[id]; })) startMatch();
        break;
    }
  }

  /* ---------- client side: react to game messages ---------- */
  function deliver(msg) {
    switch (msg.t) {
      case "lobby": onLobby(msg); break;
      case "round": onRound(msg); break;
      case "claim": onClaim(msg); break;
      case "miss": feedback("“" + msg.text + "” isn't on the list", "bad", true); break;
      case "dupe": feedback("You already have " + msg.display, "", true); break;
      case "taken": feedback(nameOf(msg.by) + " already claimed " + msg.display, "bad", true); break;
      case "out": S.out[msg.by] = true; renderScores($("scoreboard")); if (msg.by === S.me) lockInput(true); break;
      case "reveal": onReveal(msg); break;
      case "ready": if (msg.by !== S.me) setMsg($("revealMsg"), nameOf(msg.by) + " is ready."); break;
      case "final": onFinal(msg); break;
      case "rematch":
        if (msg.by !== S.me) setMsg($("finalMsg"), nameOf(msg.by) + " wants a rematch.");
        else setMsg($("finalMsg"), "Waiting for " + nameOf(others()[0]) + "…");
        break;
      case "full": failToHome("That party is already full."); break;
    }
  }

  function onLobby(msg) {
    S.names = msg.names;
    S.settings = msg.settings;
    renderLobby();
  }

  function onRound(msg) {
    S.playing = true;
    S.out = {};
    S.scores = msg.scores;
    S.found = 0;
    S.total = msg.total;
    S.totalMs = msg.ms;
    S.endsAt = Date.now() + msg.ms;
    $("roundLabel").textContent = "Round " + msg.n + " of " + msg.of;
    $("prompt").textContent = msg.prompt;
    updateFound();
    feedback("");
    renderScores($("scoreboard"));
    renderBoards();
    lockInput(false);
    show("game");
    $("guessInput").value = "";
    $("guessInput").focus();
  }

  function onClaim(msg) {
    S.scores = msg.scores;
    S.found++;
    updateFound();
    renderScores($("scoreboard"));
    var board = document.querySelector('.board[data-id="' + msg.by + '"] .chips');
    if (board) {
      var chip = el("span", "chip" + (msg.by !== S.me ? " opp" : "") + (msg.tier === "g" ? " gem" : ""));
      chip.appendChild(el("span", "tier-dot t-" + msg.tier));
      chip.appendChild(document.createTextNode(msg.display));
      chip.appendChild(el("small", null, "+" + msg.pts));
      chip.title = TIER_LABEL[msg.tier];
      board.prepend(chip);
    }
    if (msg.by === S.me) {
      if (msg.tier === "g") feedback("Deep cut! " + msg.display + " +" + msg.pts, "gem");
      else feedback("+" + msg.pts + "  " + msg.display + " · " + TIER_LABEL[msg.tier], "ok");
    } else if (msg.tier === "g") {
      feedback(nameOf(msg.by) + " found the deep cut: " + msg.display, "bad");
    }
  }

  function onReveal(msg) {
    S.playing = false;
    S.scores = msg.scores;
    S.revealEndsAt = Date.now() + msg.ms;
    $("revealRound").textContent = "Round " + msg.n + " of " + msg.of;
    $("revealPrompt").textContent = msg.prompt;
    renderScores($("revealScores"), true);
    var list = $("revealList");
    list.textContent = "";
    var order = { c: 0, u: 1, r: 2, g: 3 };
    msg.answers.slice().sort(function (a, b) { return order[a[1]] - order[b[1]]; }).forEach(function (a) {
      var cls = "ans";
      if (a[2]) cls += " claimed " + (a[2] === S.me ? "me" : "them");
      if (a[1] === "g") cls += " gem";
      var item = el("span", cls);
      item.appendChild(el("span", "tier-dot t-" + a[1]));
      item.appendChild(document.createTextNode(a[0]));
      item.title = TIER_LABEL[a[1]] + (a[2] ? " · claimed by " + nameOf(a[2]) : " · nobody found it");
      list.appendChild(item);
    });
    $("nextBtn").disabled = false;
    $("nextBtn").dataset.label = msg.last ? "See results" : "Next round";
    setMsg($("revealMsg"), "");
    show("reveal");
  }

  function onFinal(msg) {
    S.playing = false;
    S.rematch = {};
    var ids = playerIds();
    var top = Math.max.apply(null, ids.map(function (id) { return msg.scores[id] || 0; }));
    var winners = ids.filter(function (id) { return (msg.scores[id] || 0) === top; });
    var title;
    if (S.mode === "solo") title = top + " points";
    else if (winners.length > 1) title = "It's a draw";
    else title = winners[0] === S.me ? "You win" : nameOf(winners[0]) + " wins";
    $("finalTitle").textContent = title;
    var box = $("finalScores");
    box.textContent = "";
    ids.slice().sort(function (a, b) { return (msg.scores[b] || 0) - (msg.scores[a] || 0); }).forEach(function (id) {
      var row = el("div", "final-row");
      row.appendChild(el("span", "avatar" + (id !== S.me ? " opp" : "")));
      var info = el("div");
      info.appendChild(el("span", "name", nameOf(id) + (id === S.me && S.mode !== "solo" ? " (you)" : "")));
      var best = msg.best[id];
      var detail = msg.counts[id] + (msg.counts[id] === 1 ? " answer" : " answers") + (best ? " · best find: " + best.display + " (" + TIER_LABEL[best.tier] + ")" : "");
      info.appendChild(el("span", "detail", detail));
      row.appendChild(info);
      row.appendChild(el("b", null, msg.scores[id] || 0));
      box.appendChild(row);
    });
    $("rematchBtn").textContent = S.mode === "solo" ? "Play again" : "Rematch";
    $("rematchBtn").disabled = false;
    setMsg($("finalMsg"), "");
    show("final");
  }

  /* ---------- rendering ---------- */
  function renderScores(box, compact) {
    box.textContent = "";
    playerIds().forEach(function (id) {
      var s = el("div", "score" + (S.out[id] && !compact ? " out" : ""));
      var who = el("span", "who");
      who.appendChild(el("span", "avatar" + (id !== S.me ? " opp" : "")));
      who.appendChild(document.createTextNode(S.mode === "solo" ? "Score" : nameOf(id)));
      s.appendChild(who);
      s.appendChild(el("b", null, S.scores[id] || 0));
      box.appendChild(s);
    });
  }
  function renderBoards() {
    var box = $("boards");
    box.textContent = "";
    playerIds().forEach(function (id) {
      var b = el("div", "board");
      b.dataset.id = id;
      var h = el("h3");
      h.appendChild(el("span", "avatar" + (id !== S.me ? " opp" : "")));
      h.appendChild(document.createTextNode(id === S.me ? "Your answers" : nameOf(id) + "'s answers"));
      b.appendChild(h);
      b.appendChild(el("div", "chips"));
      box.appendChild(b);
    });
  }
  function renderLobby() {
    var roster = $("roster");
    roster.textContent = "";
    var ids = playerIds();
    ids.forEach(function (id) {
      var li = el("li");
      li.appendChild(el("span", "avatar" + (id !== S.me ? " opp" : "")));
      li.appendChild(document.createTextNode(nameOf(id)));
      li.appendChild(el("span", "tag", (id === "host" ? "Host" : "Guest") + (id === S.me ? " · you" : "")));
      roster.appendChild(li);
    });
    if (ids.length < 2) roster.appendChild(el("li", "waiting", "Waiting for your friend to join…"));
    var isHost = S.mode === "host";
    $("roundsSel").value = String(S.settings.rounds);
    $("secsSel").value = String(S.settings.seconds);
    $("settings").classList.toggle("locked", !isHost);
    $("roundsSel").disabled = $("secsSel").disabled = !isHost;
    var start = $("startBtn");
    if (isHost) {
      start.hidden = false;
      start.disabled = ids.length < 2;
      start.textContent = ids.length < 2 ? "Waiting for a player…" : "Start match";
    } else {
      start.hidden = true;
      setMsg($("lobbyMsg"), "Connected. Waiting for " + nameOf("host") + " to start.");
    }
  }
  function updateFound() { $("foundLabel").textContent = S.found + " of " + S.total + " found"; }
  function lockInput(locked) {
    $("guessInput").disabled = locked;
    $("outBtn").disabled = locked;
    if (locked && S.playing) feedback("You're out. Waiting for the round to end…");
  }
  var fbTimer;
  function feedback(text, kind, shake) {
    var f = $("feedback");
    f.textContent = text || "";
    f.className = "feedback" + (kind ? " " + kind : "");
    if (shake) { var i = $("guessInput"); i.classList.remove("shake"); void i.offsetWidth; i.classList.add("shake"); }
  }

  // Timers for the round bar and the reveal countdown.
  setInterval(function () {
    if (S.playing) {
      var left = Math.max(0, S.endsAt - Date.now());
      var frac = left / S.totalMs;
      $("timerFill").style.transform = "scaleX(" + frac + ")";
      $("timerFill").classList.toggle("low", left < 10000);
      $("timerText").textContent = Math.ceil(left / 1000) + "s";
    }
    if ($("screen-reveal").hasAttribute("data-active")) {
      var r = Math.max(0, Math.ceil((S.revealEndsAt - Date.now()) / 1000));
      var nb = $("nextBtn");
      nb.textContent = (nb.dataset.label || "Next round") + (nb.disabled ? "" : " (" + r + ")");
    }
  }, 100);

  /* ---------- starting games ---------- */
  function startMatch() {
    if (S.match) S.match.stop();
    S.rematch = {};
    var players = playerIds().map(function (id) { return { id: id, name: nameOf(id) }; });
    S.match = new DC.Match({
      categories: CATS, players: players, deck: S.deck,
      rounds: S.settings.rounds, seconds: S.settings.seconds, send: hostSend
    });
    S.match.start();
  }

  function startSolo() {
    var n = myName(); if (!n) return;
    teardown();
    S.mode = "solo"; S.me = "solo"; S.names = { solo: n };
    S.settings = { rounds: 5, seconds: 45 };
    startMatch();
  }

  function createParty() {
    var n = myName(); if (!n) return;
    if (!window.Peer) { setMsg($("homeMsg"), "Couldn't load the multiplayer library. Check your connection.", true); return; }
    teardown();
    S.mode = "host"; S.me = "host"; S.names = { host: n };
    setMsg($("homeMsg"), "Creating your party…");
    $("createBtn").disabled = true;
    tryHost(0);
  }
  function tryHost(attempt) {
    var code = makeCode();
    var peer = new Peer(PREFIX + code, { debug: 0 });
    S.peer = peer;
    peer.on("open", function () {
      $("createBtn").disabled = false;
      S.code = code;
      $("partyCode").textContent = code;
      $("lobbyTitle").textContent = "Your party";
      $("codeBox").hidden = false;
      $("copyLinkBtn").hidden = $("copyCodeBtn").hidden = false;
      setMsg($("lobbyMsg"), "Send your friend the code or the invite link.");
      setMsg($("homeMsg"), "");
      renderLobby();
      show("lobby");
      history.replaceState(null, "", location.pathname);
    });
    peer.on("connection", function (conn) {
      if (S.conn && S.conn.open) {
        conn.on("open", function () { conn.send({ t: "full" }); setTimeout(function () { conn.close(); }, 400); });
        return;
      }
      wireHostConn(conn);
    });
    peer.on("disconnected", function () { if (!peer.destroyed) peer.reconnect(); });
    peer.on("error", function (err) {
      if (err.type === "unavailable-id" && attempt < 4) { peer.destroy(); tryHost(attempt + 1); return; }
      $("createBtn").disabled = false;
      if (S.mode === "host" && !S.code) setMsg($("homeMsg"), "Couldn't create a party (" + err.type + "). Try again.", true);
    });
  }
  function wireHostConn(conn) {
    S.conn = conn;
    conn.on("open", function () {
      S.lastSeen = Date.now();
    });
    conn.on("data", function (msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "hello") {
        S.names.guest = String(msg.name || "Guest").slice(0, 16);
        broadcastLobby();
        return;
      }
      if (msg.t === "leave") { conn.close(); return; }
      hostHandle("guest", msg);
    });
    conn.on("close", function () { onPeerLost(conn); });
    conn.on("error", function () { onPeerLost(conn); });
  }
  function broadcastLobby() {
    var msg = { t: "lobby", names: S.names, settings: S.settings };
    hostSend("all", msg);
  }
  function onPeerLost(conn) {
    if (S.conn !== conn) return;
    S.conn = null;
    S.playing = false;
    if (S.mode === "host") {
      delete S.names.guest;
      var inGame = S.match && S.match.state !== "idle";
      if (S.match) { S.match.stop(); S.match = null; }
      if (inGame) showOverlay("Your opponent left", "The match ended because the other player disconnected.", "Back to lobby", function () { renderLobby(); show("lobby"); });
      else renderLobby();
    } else if (S.mode === "guest") {
      showOverlay("Connection lost", "The host closed the party or the connection dropped.", "Back home", goHome);
    }
  }

  function joinParty(codeArg) {
    var n = myName(); if (!n) return;
    var code = (codeArg || $("codeInput").value).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) { setMsg($("homeMsg"), "Party codes are 5 characters.", true); $("codeInput").focus(); return; }
    if (!window.Peer) { setMsg($("homeMsg"), "Couldn't load the multiplayer library. Check your connection.", true); return; }
    teardown();
    S.mode = "guest"; S.me = "guest"; S.names = { guest: n };
    setMsg($("homeMsg"), "Joining " + code + "…");
    $("joinBtn").disabled = true;
    var peer = new Peer({ debug: 0 });
    S.peer = peer;
    var timeout = setTimeout(function () { failToHome("Couldn't reach that party. Check the code and try again."); }, 15000);
    peer.on("open", function () {
      var conn = peer.connect(PREFIX + code, { reliable: true });
      S.conn = conn;
      conn.on("open", function () {
        clearTimeout(timeout);
        $("joinBtn").disabled = false;
        conn.send({ t: "hello", name: n });
        S.code = code;
        $("partyCode").textContent = code;
        $("lobbyTitle").textContent = "Joined party";
        $("copyLinkBtn").hidden = $("copyCodeBtn").hidden = true;
        setMsg($("homeMsg"), "");
        renderLobby();
        show("lobby");
        history.replaceState(null, "", location.pathname);
      });
      conn.on("data", function (msg) { if (msg && typeof msg === "object") deliver(msg); });
      conn.on("close", function () { onPeerLost(conn); });
      conn.on("error", function () { onPeerLost(conn); });
    });
    peer.on("disconnected", function () { if (!peer.destroyed) peer.reconnect(); });
    peer.on("error", function (err) {
      clearTimeout(timeout);
      if (err.type === "peer-unavailable") failToHome("No party found with code " + code + ".");
      else if (S.conn && S.conn.open) return;
      else failToHome("Couldn't connect (" + err.type + "). Try again.");
    });
  }

  function failToHome(text) {
    teardown();
    goHome();
    setMsg($("homeMsg"), text, true);
  }
  function teardown() {
    if (S.match) S.match.stop();
    var conn = S.conn, peer = S.peer;
    var deck = S.deck;
    S = freshSession();
    S.deck = deck;
    try { if (conn && conn.open) { conn.send({ t: "leave" }); } } catch (e) {}
    setTimeout(function () { try { if (conn) conn.close(); } catch (e) {} try { if (peer) peer.destroy(); } catch (e) {} }, 150);
    $("joinBtn").disabled = false;
    $("createBtn").disabled = false;
  }
  function goHome() {
    $("overlay").hidden = true;
    show("home");
  }
  function showOverlay(title, text, btn, fn) {
    $("overlayTitle").textContent = title;
    $("overlayText").textContent = text;
    $("overlayBtn").textContent = btn;
    $("overlayBtn").onclick = function () { $("overlay").hidden = true; fn(); };
    $("overlay").hidden = false;
  }

  /* ---------- events ---------- */
  $("createBtn").addEventListener("click", createParty);
  $("soloBtn").addEventListener("click", startSolo);
  $("joinBtn").addEventListener("click", function () { joinParty(); });
  $("codeInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); joinParty(); } });
  $("nameForm").addEventListener("submit", function (e) { e.preventDefault(); if ($("codeInput").value.trim()) joinParty(); else createParty(); });
  $("copyLinkBtn").addEventListener("click", function () { copy(inviteLink(S.code), $("copyLinkBtn")); });
  $("copyCodeBtn").addEventListener("click", function () { copy(S.code, $("copyCodeBtn")); });
  $("startBtn").addEventListener("click", function () { if (S.mode === "host" && others().length) startMatch(); });
  $("leaveLobbyBtn").addEventListener("click", function () { teardown(); goHome(); });
  ["roundsSel", "secsSel"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      if (S.mode !== "host") return;
      S.settings = { rounds: +$("roundsSel").value, seconds: +$("secsSel").value };
      broadcastLobby();
    });
  });
  $("guessForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("guessInput");
    var text = input.value.trim();
    if (!text || !S.playing) return;
    input.value = "";
    act({ t: "guess", text: text });
  });
  $("outBtn").addEventListener("click", function () { act({ t: "out" }); });
  $("nextBtn").addEventListener("click", function () {
    $("nextBtn").disabled = true;
    if (S.mode !== "solo") setMsg($("revealMsg"), "Waiting for " + nameOf(others()[0]) + "…");
    act({ t: "ready" });
  });
  $("rematchBtn").addEventListener("click", function () {
    $("rematchBtn").disabled = true;
    if (S.mode === "solo") { startMatch(); return; }
    act({ t: "rematch" });
  });
  $("homeBtn").addEventListener("click", function () { teardown(); goHome(); });
  $("howBtn").addEventListener("click", function () { $("howDialog").showModal(); });
  window.addEventListener("beforeunload", function () { try { if (S.conn && S.conn.open) S.conn.send({ t: "leave" }); } catch (e) {} });

  /* ---------- boot ---------- */
  try { var saved = localStorage.getItem("deepcut-name"); if (saved) $("nameInput").value = saved; } catch (e) {}
  var joinCode = new URLSearchParams(location.search).get("join");
  if (joinCode) {
    $("codeInput").value = joinCode.toUpperCase().slice(0, 5);
    setMsg($("homeMsg"), "You've been invited. Enter your name and press Join.");
    $("joinBtn").classList.add("primary");
    if (!$("nameInput").value) $("nameInput").focus(); else $("joinBtn").focus();
  }
})();

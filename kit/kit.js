/* [play] game kit: the brand bar, How to play, and everything a 1v1 needs (name, party code,
   invite via the share sheet, lobby with the host's settings, countdown, round results,
   best-of scoring, rematch). Messages go through the shared relay (../deep-cut/net.js),
   on a channel of each game's own. The host's browser is the referee.

   var K = Kit({
     id, title, channel, share,            // share: the invite text
     rules: ["…", …],                       // How to play
     settings: [{ key, label, options: [[value, label], …], value }],   // host picks these in the lobby
     onRound(r)        both players: a round starts after the countdown. r = { round, seed, settings, score }
     referee(from, m)  host only: a game message from either player (K.send)
     onGame(m)         both players: a message the host broadcast (K.broadcast)
     onLeave()         back to solo play
   });
   K.send(m), K.broadcast(m) (host), K.endRound(winnerId|null, { text }) (host)
   K.openParty(), K.multi(), K.me, K.opp, K.names, K.isHost(), K.overlay({...}), K.closeOverlay(),
   K.versus(node, { me: text, opp: text, meBar: 0..1, oppBar: 0..1 }), K.store(k, v) */
// Remember this game as recently played, for the hub's "Recently played" row
(function () { try { var p = location.pathname.split("/").filter(function (s) { return s && s !== "index.html"; }), g = p[p.length - 1]; if (!g) return; var l = JSON.parse(localStorage.getItem("play-recent") || "[]").filter(function (s) { return s !== g; }); l.unshift(g); localStorage.setItem("play-recent", JSON.stringify(l.slice(0, 20))); } catch (e) {} })();
(function (root) {
  "use strict";
  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var NET = root.DeepCutNet;

  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function setMsg(node, text, err) { node.textContent = text || ""; node.classList.toggle("err", !!err); }
  function makeCode() { var c = ""; for (var i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text);
  }

  var SHELL_TOP =
    '<a class="brand" href="../" aria-label="All games in [play] by Bankasi Media"><span class="wordmark">Bankasi Media</span><span class="play-mark"><span class="br">[</span>play<span class="br">]</span></span></a>' +
    '<button class="pill-btn" id="howBtn" type="button">How to play</button>';
  var SHELL_SCREENS =
    '<section class="screen" id="screen-party"><div class="panel">' +
      '<div class="panel-head"><h2>1v1</h2><button class="x" type="button" id="partyX" aria-label="Back">×</button></div>' +
      '<p class="sub" id="partySub"></p>' +
      '<label class="field"><span>Your name</span><input id="nameInput" maxlength="16" placeholder="Pick a name" autocomplete="off" autocapitalize="words"></label>' +
      '<button class="btn primary wide" type="button" id="createBtn">Create a party</button>' +
      '<div class="join-row"><label class="field grow"><span>Have a code?</span><input id="codeInput" maxlength="5" placeholder="ABCDE" autocapitalize="characters" spellcheck="false" autocomplete="off"></label><button class="btn" type="button" id="joinBtn">Join</button></div>' +
      '<p class="msg" id="partyMsg" role="status" aria-live="polite"></p>' +
    '</div></section>' +
    '<section class="screen" id="screen-lobby"><div class="panel">' +
      '<div class="panel-head"><h2>Your party</h2><button class="x" type="button" id="leaveBtn" aria-label="Leave">×</button></div>' +
      '<div class="code-box"><span>Party code</span><b id="partyCode">-----</b></div>' +
      '<div class="row"><button class="btn" type="button" id="inviteBtn">Copy invite link</button><button class="btn" type="button" id="copyCodeBtn">Copy code</button></div>' +
      '<ul class="roster" id="roster"></ul>' +
      '<div class="settings" id="lobbySettings"></div>' +
      '<button class="btn primary wide" type="button" id="startBtn" disabled>Waiting for a player…</button>' +
      '<p class="msg" id="lobbyMsg" role="status" aria-live="polite"></p>' +
    '</div></section>';
  var SHELL_END =
    '<div class="overlay" id="overlay" hidden><div class="panel result">' +
      '<small id="resultKicker"></small><h2 id="resultTitle"></h2><p class="sub" id="resultText"></p>' +
      '<div class="score" id="resultScore" hidden></div><div class="row center" id="resultActions"></div>' +
      '<p class="msg" id="resultMsg" role="status" aria-live="polite"></p>' +
    '</div></div>' +
    '<div class="countdown" id="countdown" hidden><b id="cdNum">3</b></div>' +
    '<dialog id="howDialog"><h2>How to play</h2><ul class="rules" id="rules"></ul><form method="dialog"><button class="btn primary">Got it</button></form></dialog>';

  function Kit(cfg) {
    var $ = function (id) { return document.getElementById(id); };
    var S = { mode: "solo", net: null, conn: null, code: "", broker: null, me: "", opp: "", names: {}, score: {}, ready: {}, round: 0, decided: false, settings: {} };
    (cfg.settings || []).forEach(function (s) { S.settings[s.key] = s.value; });
    var saved = store(cfg.id + "-settings"); if (saved) Object.keys(saved).forEach(function (k) { if (k in S.settings) S.settings[k] = saved[k]; });

    // shell
    var top = el("header", "top"); top.innerHTML = SHELL_TOP; document.body.insertBefore(top, document.body.firstChild);
    var main = document.querySelector("main"); main.insertAdjacentHTML("beforeend", SHELL_SCREENS);
    document.body.insertAdjacentHTML("beforeend", SHELL_END);
    (cfg.rules || []).forEach(function (r) { $("rules").appendChild(el("li", null, r)); });
    $("howBtn").addEventListener("click", function () { $("howDialog").showModal(); });
    $("partySub").textContent = cfg.partyText || "Make a party and send the code, or join a friend's.";

    // 1v1 chat: on whenever you're in a party with someone
    var chat = root.BankasiChat ? root.BankasiChat({
      mount: top, before: $("howBtn"),
      send: function (text) { if (S.conn && S.conn.open) S.conn.send({ t: "chat", text: text }); },
      oppName: function () { return S.names[S.opp] || "Opponent"; },
      onSolo: function () { if (multi()) return; setMsg($("partyMsg"), ""); show("party"); if (!$("nameInput").value) $("nameInput").focus(); }
    }) : null;
    function syncChat() { if (chat) chat.enable(multi() && !!S.opp && !!S.conn); }

    function show(name) {
      document.querySelectorAll(".screen").forEach(function (s) { if (s.id === "screen-" + name) s.setAttribute("data-active", ""); else s.removeAttribute("data-active"); });
      document.body.dataset.screen = name;
      window.scrollTo(0, 0);
    }
    function multi() { return S.mode === "host" || S.mode === "guest"; }
    function avatar(id) {
      var nm = S.names[id] || (id === S.me ? "You" : "?");
      return el("span", "av" + (id && id !== S.me ? " opp" : ""), nm.charAt(0).toUpperCase());
    }
    function need() { return Math.ceil((+S.settings.rounds || 1) / 2); }

    /* ---------- overlay ---------- */
    function overlay(o) {
      $("resultKicker").textContent = o.kicker || "";
      $("resultTitle").textContent = o.title || "";
      $("resultText").textContent = o.text || "";
      var sc = $("resultScore"); sc.hidden = !o.score; sc.textContent = "";
      if (o.score) {
        [[S.me, "You"], ["nums"], [S.opp, S.names[S.opp] || "Opponent"]].forEach(function (s) {
          if (s[0] === "nums") { sc.appendChild(el("div", "nums", (S.score[S.me] || 0) + " – " + (S.score[S.opp] || 0))); return; }
          var side = el("div", "side"); side.appendChild(avatar(s[0])); side.appendChild(el("b", null, s[1])); sc.appendChild(side);
        });
      }
      var acts = $("resultActions"); acts.textContent = "";
      (o.actions || []).forEach(function (a) {
        var b = el("button", "btn" + (a[1] ? " primary" : ""), a[0]); b.type = "button";
        b.addEventListener("click", a[2]); acts.appendChild(b);
      });
      setMsg($("resultMsg"), o.msg || "");
      $("overlay").hidden = false;
      var first = acts.querySelector(".btn.primary"); if (first) first.focus();
    }
    function closeOverlay() { $("overlay").hidden = true; }

    /* ---------- messaging ---------- */
    function toGuest(m) { if (S.mode === "host" && S.conn && S.conn.open) S.conn.send(m); }
    function both(m) { toGuest(m); onMsg(m); }
    function send(m) { // my game move
      if (S.mode === "host") hostHandle(S.me, { t: "g", m: m });
      else if (S.mode === "guest" && S.conn) S.conn.send({ t: "g", m: m });
    }
    function broadcast(m) { if (S.mode === "host") both({ t: "bc", m: m }); }
    function lobbyState() { return { t: "lobby", names: S.names, settings: S.settings, ids: [S.me].concat(S.opp ? [S.opp] : []) }; }

    function hostHandle(from, m) {
      if (m.t === "hello") { S.opp = from; S.names[from] = String(m.name || "Player").slice(0, 16); both(lobbyState()); return; }
      if (m.t === "g") { if (cfg.referee) cfg.referee(from, m.m); return; }
      if (m.t === "ready" || m.t === "rematch") {
        S.ready[from] = true; both({ t: "vote", id: from, kind: m.t });
        if (S.ready[S.me] && S.ready[S.opp]) {
          S.ready = {};
          if (m.t === "rematch") { S.score = {}; S.score[S.me] = S.score[S.opp] = 0; startRound(1); }
          else startRound(S.round + 1);
        }
      }
    }
    function startRound(r) {
      S.round = r; S.decided = false;
      both({ t: "round", round: r, seed: Math.floor(Math.random() * 4294967295), settings: S.settings, score: S.score });
    }
    function endRound(winner, info) {
      if (S.mode !== "host" || S.decided) return;
      S.decided = true;
      if (winner) S.score[winner] = (S.score[winner] || 0) + 1;
      var over = !!winner && S.score[winner] >= need();
      both({ t: "end", winner: winner || null, score: S.score, round: S.round, over: over, info: info || {} });
    }

    function onMsg(m) {
      if (m.t === "lobby") {
        S.names = m.names || {}; S.settings = m.settings || S.settings;
        if (S.mode === "guest") S.opp = (m.ids || []).filter(function (id) { return id !== S.me; })[0] || "";
        renderLobby(); return;
      }
      if (m.t === "bc") { if (cfg.onGame) cfg.onGame(m.m); return; }
      if (m.t === "round") {
        S.round = m.round; S.settings = m.settings; S.score = m.score || {}; S.decided = false;
        closeOverlay(); document.body.classList.add("multi"); show("game"); syncChat();
        if (cfg.onPrepare) cfg.onPrepare(roundInfo(m));
        countdown(function () { cfg.onRound(roundInfo(m)); });
        return;
      }
      if (m.t === "end") { S.score = m.score; S.decided = true; if (cfg.onEnd) cfg.onEnd(m); showEnd(m); return; }
      if (m.t === "vote" && m.id !== S.me) setMsg($("resultMsg"), (S.names[m.id] || "Your opponent") + (m.kind === "ready" ? " is ready." : " wants a rematch."));
    }
    function roundInfo(m) { return { round: m.round, seed: m.seed, settings: m.settings, score: m.score, of: +m.settings.rounds || 1 }; }
    function countdown(cb) {
      var cd = $("countdown"), num = $("cdNum"), k = 3;
      cd.hidden = false;
      (function tick() {
        if (k === 0) { cd.hidden = true; cb(); return; }
        num.textContent = k; num.style.animation = "none"; void num.offsetWidth; num.style.animation = "";
        k--; setTimeout(tick, 800);
      })();
    }
    function showEnd(m) {
      var won = m.winner === S.me, oName = S.names[S.opp] || "Your opponent", info = m.info || {};
      var title = !m.winner ? (info.drawTitle || "It's a draw.") : won ? (info.winTitle || "You win the round.") : (info.loseTitle || oName + " takes it.");
      var text = (won ? info.winText : info.loseText) || info.text || "";
      setTimeout(function () {
        if (m.over) {
          overlay({ kicker: "Match over", title: won ? "You win." : oName + " wins.", text: text, score: true,
            actions: [["Rematch", true, function () { this.disabled = true; setMsg($("resultMsg"), "Waiting for " + oName + "…"); toHost({ t: "rematch" }); }], ["Leave", false, leaveParty]] });
        } else {
          overlay({ kicker: "Round " + m.round + " · first to " + need(), title: title, text: text, score: true,
            actions: [["Next round", true, function () { this.disabled = true; setMsg($("resultMsg"), "Waiting for " + oName + "…"); toHost({ t: "ready" }); }]] });
        }
      }, info.delay !== undefined ? info.delay : 700);
    }
    function toHost(m) { if (S.mode === "host") hostHandle(S.me, m); else if (S.conn) S.conn.send(m); }

    /* ---------- lobby ---------- */
    function renderLobby() {
      show("lobby"); syncChat();
      $("partyCode").textContent = S.code;
      var ul = $("roster"); ul.textContent = "";
      var isHost = S.mode === "host";
      [isHost ? S.me : S.opp, isHost ? S.opp : S.me].forEach(function (id, k) {
        var li = el("li", id ? "" : "waiting");
        if (id) { li.appendChild(avatar(id)); li.appendChild(el("b", null, (S.names[id] || "Player") + (id === S.me ? " (you)" : ""))); li.appendChild(el("small", null, k === 0 ? "Host" : "Joined")); }
        else li.appendChild(el("span", null, "Waiting for someone to join…"));
        ul.appendChild(li);
      });
      var box = $("lobbySettings"); box.textContent = "";
      (cfg.settings || []).forEach(function (s) {
        var f = el("div", "field"); f.appendChild(el("span", null, s.label));
        var tabs = el("div", "diff small"); tabs.setAttribute("role", "radiogroup"); tabs.style.setProperty("--k", s.options.length);
        s.options.forEach(function (o) {
          var b = el("button"); b.type = "button"; b.setAttribute("role", "radio"); b.disabled = !isHost;
          b.setAttribute("aria-checked", String(S.settings[s.key]) === String(o[0]) ? "true" : "false");
          b.appendChild(el("b", null, o[1]));
          b.addEventListener("click", function () { if (!isHost) return; S.settings[s.key] = o[0]; store(cfg.id + "-settings", S.settings); both(lobbyState()); });
          tabs.appendChild(b);
        });
        f.appendChild(tabs); box.appendChild(f);
      });
      $("startBtn").hidden = !isHost;
      $("startBtn").disabled = !S.opp;
      $("startBtn").textContent = S.opp ? "Start" : "Waiting for a player…";
      $("inviteBtn").hidden = $("copyCodeBtn").hidden = !isHost;
      setMsg($("lobbyMsg"), isHost ? (S.opp ? "" : "Share the code or invite link.") : "Waiting for the host to start.");
    }

    function wire(conn) {
      S.conn = conn;
      conn.on("data", function (m) { if (!m || typeof m !== "object") return; if (m.t === "chat") { if (chat) chat.receive(m.text); return; } if (S.mode === "host") hostHandle(S.opp || "guest", m); else onMsg(m); });
      conn.on("close", function () {
        if (!multi()) return;
        overlay({ kicker: "1v1", title: "Connection lost", text: (S.names[S.opp] || "Your opponent") + " left the party.", actions: [["OK", true, function () { closeOverlay(); leaveParty(); }]] });
        teardown();
      });
    }
    function teardown() { if (S.net) { try { S.net.destroy(); } catch (e) {} } S.net = null; S.conn = null; if (chat) { chat.enable(false); chat.reset(); } }
    function leaveParty() {
      closeOverlay(); teardown(); S.mode = "solo"; S.opp = ""; S.round = 0;
      document.body.classList.remove("multi");
      if (location.search) history.replaceState(null, "", location.pathname);
      show("game"); if (cfg.onLeave) cfg.onLeave();
    }
    function myName() { return ($("nameInput").value || "").trim().slice(0, 16); }
    function needName() { var n = myName(); if (!n) { setMsg($("partyMsg"), "Pick a name first.", true); $("nameInput").focus(); return null; } store("deepcut-name", n); return n; }

    function createParty() {
      var n = needName(); if (!n) return;
      if (!NET) { setMsg($("partyMsg"), "Couldn't load the game server.", true); return; }
      teardown();
      S.mode = "host"; S.me = "host"; S.code = makeCode(); S.opp = ""; S.names = { host: n }; S.score = {}; S.ready = {};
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
      if (!NET) { setMsg($("partyMsg"), "Couldn't load the game server.", true); return; }
      teardown();
      S.mode = "guest"; S.code = code; S.score = {};
      $("joinBtn").disabled = true; setMsg($("partyMsg"), "Looking for party " + code + "…");
      S.net = NET.join(code, S.broker, {
        onOpen: function (conn) {
          S.me = conn.me; S.names = {}; S.names[S.me] = n;
          $("joinBtn").disabled = false; setMsg($("partyMsg"), "");
          wire(conn); conn.send({ t: "hello", name: n });
          history.replaceState(null, "", location.pathname);
        },
        onNotFound: function () { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), "Couldn't find that party. Check the code and try again.", true); },
        onFull: function () { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), "That party is already full.", true); },
        onError: function (t) { $("joinBtn").disabled = false; S.mode = "solo"; setMsg($("partyMsg"), t, true); }
      });
    }

    $("createBtn").addEventListener("click", createParty);
    $("joinBtn").addEventListener("click", joinParty);
    $("codeInput").addEventListener("keydown", function (e) { if (e.key === "Enter") joinParty(); });
    $("nameInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { if ($("codeInput").value.trim()) joinParty(); else createParty(); } });
    $("leaveBtn").addEventListener("click", leaveParty);
    $("partyX").addEventListener("click", function () { show("game"); if (cfg.onLeave) cfg.onLeave(); });
    $("startBtn").addEventListener("click", function () { if (S.mode === "host" && S.opp) { S.score = {}; S.score[S.me] = S.score[S.opp] = 0; startRound(1); } });
    $("copyCodeBtn").addEventListener("click", function () { copy(S.code, $("copyCodeBtn")); });
    if (navigator.share) $("inviteBtn").textContent = "Invite a friend";
    $("inviteBtn").addEventListener("click", function () {
      var url = location.origin + location.pathname.replace(/[^/]*$/, "") + "join/?c=" + S.code + (S.broker !== null ? "&b=" + S.broker : "");
      if (navigator.share) { navigator.share({ title: cfg.title + " 1v1", text: (cfg.share || "Play me at " + cfg.title + ".") + " Party code " + S.code, url: url }).catch(function (e) { if (e && e.name !== "AbortError") copy(url, $("inviteBtn")); }); return; }
      copy(url, $("inviteBtn"));
    });
    // iPhone: no pinch zoom
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });

    var nm = store("deepcut-name"); if (nm) $("nameInput").value = nm;

    var K = {
      send: send, broadcast: broadcast, endRound: endRound, overlay: overlay, closeOverlay: closeOverlay, store: store, el: el, show: show,
      multi: multi, isHost: function () { return S.mode === "host"; },
      get me() { return S.me; }, get opp() { return S.opp; }, get names() { return S.names; }, get score() { return S.score; }, get round() { return S.round; },
      get decided() { return S.decided; },
      oppName: function () { return S.names[S.opp] || "Your opponent"; },
      openParty: function () { setMsg($("partyMsg"), ""); show("party"); if (!$("nameInput").value) $("nameInput").focus(); },
      leave: function () { if (!multi() || confirm("Leave the 1v1?")) leaveParty(); },
      versus: function (node, o) {
        node.hidden = false; node.textContent = "";
        [S.me, "score", S.opp].forEach(function (id) {
          if (id === "score") { node.appendChild(el("div", "vscore", (S.score[S.me] || 0) + "–" + (S.score[S.opp] || 0))); return; }
          var mine = id === S.me, chip = el("div", "vchip" + (mine ? "" : " opp") + ((mine ? o.meDone : o.oppDone) ? " done" : ""));
          chip.appendChild(avatar(id));
          var meta = el("div", "meta"); meta.appendChild(el("b", null, (mine ? "You" : S.names[id] || "Opponent") + ((mine ? o.me : o.opp) ? " · " + (mine ? o.me : o.opp) : "")));
          var bar = mine ? o.meBar : o.oppBar;
          if (bar !== undefined) { var pr = el("div", "prog"), i = el("i"); i.style.width = Math.max(0, Math.min(1, bar)) * 100 + "%"; pr.appendChild(i); meta.appendChild(pr); }
          chip.appendChild(meta); node.appendChild(chip);
        });
      }
    };

    // An invite link lands here with ?join=CODE
    var qs = new URLSearchParams(location.search);
    show("game");
    if (qs.get("join")) {
      $("codeInput").value = qs.get("join").toUpperCase().slice(0, 5);
      if (qs.get("b") !== null && !isNaN(+qs.get("b"))) S.broker = +qs.get("b");
      show("party");
      setMsg($("partyMsg"), "You've been challenged. Enter your name and press Join.");
      $("joinBtn").classList.add("primary");
      setTimeout(function () { if (!$("nameInput").value) $("nameInput").focus(); else $("joinBtn").focus(); }, 50);
    }
    return K;
  }
  Kit.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  root.Kit = Kit;
})(this);

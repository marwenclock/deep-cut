/* Deep Cut UI, dig animation and 1v1 networking.
   Solo modes run the Match (engine.js) locally. In a 1v1 the host's browser runs it
   and both players swap messages through a public relay (net.js) keyed by the party
   code, so the whole game is static files and runs on GitHub Pages with no server of ours. */
// Remember this game as recently played, for the hub's "Recently played" row
(function () { try { var p = location.pathname.split("/").filter(function (s) { return s && s !== "index.html"; }), g = p[p.length - 1]; if (!g) return; var l = JSON.parse(localStorage.getItem("play-recent") || "[]").filter(function (s) { return s !== g; }); l.unshift(g); localStorage.setItem("play-recent", JSON.stringify(l.slice(0, 20))); } catch (e) {} })();
(function () {
  "use strict";

  var DC = window.DeepCut;
  var CATS = window.DEEPCUT_CATEGORIES;
  var PROMPT_INDEX = {};
  CATS.forEach(function (c, i) { if (PROMPT_INDEX[c.p] === undefined) PROMPT_INDEX[c.p] = i; });
  var T = DC.TIERS;
  var MPP = DC.M_PER_PT;              // metres per point
  var PX_PER_M = 1;                   // world scale: 1 px per metre
  var WORLD_M = 7600;
  var CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var LAUNCH = Date.UTC(2026, 10, 28);
  var EMOJI = { none: "⬛", late: "⬛", d: "🟫", f: "🟨", o: "⬜", r: "🟦", x: "🟪", g: "💎" };

  var ZONES = [[0, "The Surface"], [200, "Bedrock"], [1000, "The Caverns"], [2500, "The Mines"], [4500, "The Furnace"], [7000, "The Bottom"]];
  var FACTS = [
    [20, "the Paris catacombs run about this deep", "left"],
    [58, "Hampstead, London's deepest Tube station", "right"],
    [105, "Arsenalna in Kyiv, the deepest metro station on Earth", "left"],
    [400, "the rock starts to feel warm here", "right"],
    [700, "water wells rarely go deeper than this", "left"],
    [1500, "no daylight has ever reached this rock", "right"],
    [2212, "Veryovkina, the deepest known cave, ends here", "left"],
    [2300, "rock above the Gotthard Base Tunnel at its deepest", "right"],
    [3000, "Kidd Mine in Canada reaches about this far", "left"],
    [3500, "microbes still live in the rock down here", "right"],
    [4000, "Mponeng, the deepest mine on Earth", "left"],
    [5200, "the rock here is hotter than boiling water", "right"],
    [6200, "only boreholes have ever been drilled this deep", "left"],
    [7000, "a perfect dig ends here. The deepest borehole went 12,262 m", "right"]
  ];

  var $ = function (id) { return document.getElementById(id); };
  var S = fresh();
  var SKY = 0;
  var groundW = 0;

  function fresh() {
    return { mode: null, me: null, names: {}, peer: null, conn: null, match: null, depth: {}, prev: {},
      endsAt: 0, totalMs: 1, playing: false, locked: false, round: 0, of: 7, pips: [], history: null,
      rematch: {}, settings: { rounds: 7, seconds: 25 }, resultEndsAt: 0, code: null, avatars: {}, status: {}, chat: [], unread: 0 };
  }

  /* ---------- helpers ---------- */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function setMsg(node, text, err) { node.textContent = text || ""; node.classList.toggle("err", !!err); }
  function fmtM(m) { return Math.round(m).toLocaleString("en-US") + " m"; }
  function zoneFor(m) { var z = ZONES[0][1]; ZONES.forEach(function (x) { if (m >= x[0]) z = x[1]; }); return z; }
  function nameOf(id) { return S.names[id] || (id === S.me ? "You" : "Opponent"); }
  // Camera target: your drill, or in a 1v1 the deeper of the two so both stay in view.
  function focusDepth() { return Math.max.apply(null, ids().map(function (id) { return S.depth[id] || 0; })); }
  function multi() { return S.mode === "host" || S.mode === "guest"; }

  /* ---------- player icons and live status ---------- */
  var ICONS = ["⛏️", "💎", "🪨", "🔦", "🦔", "🦊", "🐙", "🐸", "🦉", "🐢", "🐼", "🍄", "🌵", "🌋", "🚀", "⭐", "🎧", "👾"];
  function cleanIcon(v) { return ICONS.indexOf(v) >= 0 ? v : ""; }
  function myIcon() { return cleanIcon(store("deepcut-avatar") || ""); }
  function initial(name) { var c = Array.from(String(name || "?").trim())[0] || "?"; return c.toUpperCase(); }
  function avatar(id, extra) {
    var icon = S.avatars[id], a = el("span", "av" + (id !== S.me ? " opp" : "") + (extra ? " " + extra : ""));
    if (icon) { a.textContent = icon; a.classList.add("icon"); } else a.textContent = initial(nameOf(id));
    a.setAttribute("aria-hidden", "true");
    return a;
  }
  var STATUS = {
    guessing: "Guessing", typing: "Typing", locked: "Locked in", late: "Out of time", digging: "Digging",
    reading: "Looking at results", ready: "Ready", rematch: "Wants a rematch", left: "Left", waiting: "Finished"
  };
  function setStatus(id, st) { S.status[id] = st; renderPlayers(); }
  function setAll(st) { ids().forEach(function (id) { S.status[id] = st; }); renderPlayers(); }
  function chip(id) {
    var st = S.status[id] || "guessing";
    var c = el("div", "pchip st-" + st + (id !== S.me ? " opp" : ""));
    c.appendChild(avatar(id));
    var t = el("div", "pmeta");
    t.appendChild(el("b", null, id === S.me ? nameOf(id) + " (you)" : nameOf(id)));
    var line = el("span", "pst");
    line.appendChild(el("i", "pdot"));
    line.appendChild(document.createTextNode(STATUS[st] || st));
    if (st === "guessing" || st === "typing" || st === "digging") line.appendChild(el("span", "dots", "..."));
    t.appendChild(line);
    c.appendChild(t);
    return c;
  }
  // The versus strip: you on the left, your opponent on the right, with live status.
  function renderPlayers() {
    var bar = $("players");
    bar.hidden = !(multi() && opp());
    document.body.classList.toggle("multi", !bar.hidden);
    updateChat();
    if (bar.hidden) return;
    bar.textContent = "";
    bar.appendChild(chip(S.me));
    bar.appendChild(el("span", "vs-mark", "vs"));
    bar.appendChild(chip(opp()));
    // the same live status inside the result cards
    document.querySelectorAll("[data-status-for]").forEach(function (n) {
      var id = n.getAttribute("data-status-for"), st = S.status[id];
      n.className = "rstatus st-" + st;
      n.textContent = STATUS[st] || "";
    });
  }
  /* ---------- chat (1v1) ---------- */
  var QUICK = ["gg", "nice one", "no way", "too easy", "😂", "😮", "🔥", "👀"];
  function chatOn() { return multi() && !!opp(); }
  function updateChat() {
    var on = chatOn();
    $("chatBtn").hidden = false;                       // always there; solo it explains how to get a 1v1
    document.body.classList.toggle("has-chat", on);
    $("chatPanel").classList.toggle("solo", !on);
    if (!on) $("chatToast").hidden = true;
    if (!$("chatPanel").hidden) renderChat();
    placeChatBtn();
    var b = $("chatBadge");
    b.hidden = !S.unread;
    b.textContent = S.unread > 9 ? "9+" : String(S.unread);
  }
  function chatLine(m) {
    var row = el("div", "cmsg" + (m.by === S.me ? " me" : ""));
    row.appendChild(avatar(m.by, "sm"));
    var bub = el("div", "cbub");
    bub.appendChild(el("b", null, m.by === S.me ? "You" : nameOf(m.by)));
    bub.appendChild(el("span", null, m.text));
    row.appendChild(bub);
    return row;
  }
  function placeChatBtn() {   // solo, How to play sits top-right: put the chat button just left of it
    var h = $("howBtn"), b = $("chatBtn"), r = h && h.getClientRects().length ? h.getBoundingClientRect() : null;
    b.style.right = r && !chatOn() ? (document.documentElement.clientWidth - r.left + 10) + "px" : "";
    b.style.top = r && !chatOn() ? Math.round(r.top + r.height / 2 - b.offsetHeight / 2) + "px" : "";
  }
  window.addEventListener("resize", placeChatBtn);
  function renderChat() {
    var log = $("chatLog");
    log.textContent = "";
    if (!chatOn()) {
      var box = el("div", "csolo");
      box.appendChild(el("p", null, "Chat is for 1v1. Start a party, send the code to a friend, and you can talk here while you play."));
      var go = el("button", "btn primary", "Play 1v1"); go.type = "button";
      go.addEventListener("click", function () { openChat(false); setMsg($("partyMsg"), ""); show("party"); $("nameInput").focus(); });
      box.appendChild(go); log.appendChild(box); return;
    }
    if (!S.chat.length) log.appendChild(el("p", "cempty", "Say hi, or talk some trash."));
    S.chat.forEach(function (m) { log.appendChild(chatLine(m)); });
    log.scrollTop = log.scrollHeight;
  }
  function openChat(open) {
    $("chatPanel").hidden = !open;
    $("chatBtn").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      S.unread = 0; updateChat(); renderChat(); $("chatToast").hidden = true;
      // don't steal focus from the answer box mid-prompt on phones
      if (chatOn() && !(S.playing && !S.locked)) $("chatInput").focus();
    }
  }
  function onChat(m) {
    S.chat.push(m);
    if (S.chat.length > 100) S.chat.shift();
    if (!$("chatPanel").hidden) { renderChat(); return; }
    if (m.by !== S.me) {
      S.unread++; updateChat();
      var t = $("chatToast");
      t.textContent = "";
      t.appendChild(chatLine(m));
      t.hidden = false;
      t.classList.remove("pop"); void t.offsetWidth; t.classList.add("pop");
      clearTimeout(S.toastTimer);
      S.toastTimer = setTimeout(function () { t.hidden = true; }, 4000);
    }
  }
  function sendChat(text) {
    text = String(text || "").replace(/\s+/g, " ").trim().slice(0, 140);
    if (!text || !chatOn()) return;
    act({ t: "chat", text: text });
  }
  function renderIconPicker() {
    var box = $("avatarPick"); if (!box) return;
    box.textContent = "";
    var cur = myIcon();
    [""].concat(ICONS).forEach(function (icon) {
      var b = el("button", "pick" + (icon === cur ? " on" : ""), icon || initial($("nameInput").value || "?"));
      b.type = "button";
      b.setAttribute("aria-label", icon ? "Use icon " + icon : "Use the first letter of my name");
      b.setAttribute("aria-pressed", icon === cur ? "true" : "false");
      b.addEventListener("click", function () { store("deepcut-avatar", icon); renderIconPicker(); });
      box.appendChild(b);
    });
  }
  function opp() { return Object.keys(S.names).filter(function (id) { return id !== S.me; })[0]; }
  function ids() { var o = opp(); return o ? [S.me, o] : [S.me]; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function digNumber() { var d = new Date(); return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - LAUNCH) / 864e5) + 1; }
  function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
  function makeCode() { var c = ""; for (var i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () { prompt("Copy this:", text); });
    else prompt("Copy this:", text);
  }

  function show(name) {
    document.querySelectorAll(".screen").forEach(function (s) { s.removeAttribute("data-active"); });
    if (name) $("screen-" + name).setAttribute("data-active", "");
    document.body.classList.toggle("at-home", name === "home" || name === "party" || name === "lobby");
    var dig = ["prompt", "result", "final", "sink"].indexOf(name) >= 0 || (name === null);
    document.body.classList.toggle("in-dig", dig);
    document.body.setAttribute("data-screen", name || "sink");
    if ($("chatBtn")) placeChatBtn();
    if (!dig || name === "final") { if (document.activeElement === $("answerInput")) $("answerInput").blur(); }
  }

  /* ---------- the world ---------- */
  function layout() {
    SKY = Math.round(window.innerHeight * 0.55);
    var col = $("column");
    col.style.height = (SKY + WORLD_M * PX_PER_M) + "px";
    document.querySelector(".sky").style.height = SKY + "px";
    var g = $("ground"); g.style.top = SKY + "px"; g.style.height = (WORLD_M * PX_PER_M) + "px";
    if (window.DeepCutWorld && groundW !== window.innerWidth) {
      groundW = window.innerWidth;
      g.innerHTML = window.DeepCutWorld.build(window.innerWidth, PX_PER_M, WORLD_M);
    }
    $("rig").style.top = SKY + "px";
    $("cable").style.top = SKY + "px";
    var labels = $("labels");
    labels.textContent = "";
    FACTS.forEach(function (f) {
      var n = el("div", "fact " + f[2], f[1]);
      n.style.top = (SKY + f[0] * PX_PER_M) + "px";
      labels.appendChild(n);
    });
    ZONES.slice(1).forEach(function (z) {
      var n = el("div", "zone", z[1].toUpperCase());
      n.style.top = (SKY + z[0] * PX_PER_M) + "px";
      labels.appendChild(n);
    });
    for (var m = 500; m <= 7000; m += 500) {
      var s = el("div", "depth-scale", fmtM(m));
      s.style.top = (SKY + m * PX_PER_M) + "px";
      labels.appendChild(s);
    }
    placeBits(true);
    aim(S.camera == null ? null : S.camera, true);
  }
  function yFor(m) { return SKY + m * PX_PER_M; }
  function setDur(sec) { document.documentElement.style.setProperty("--dig", sec + "s"); }
  // Point the camera at a depth (null = the surface view used on the home screen).
  function aim(m, instant) {
    S.camera = m;
    var col = $("column");
    if (instant) { col.style.transition = "none"; }
    var ty = m == null ? 0 : window.innerHeight * 0.48 - yFor(m);
    col.style.transform = "translateY(" + ty + "px)";
    if (instant) { void col.offsetWidth; col.style.transition = ""; }
  }
  function placeBits(instant) {
    var me = S.depth[S.me] || 0;
    var bits = [$("bitMe"), $("bitOpp"), $("cable")];
    if (instant) bits.forEach(function (b) { b.style.transition = "none"; });
    $("bitMe").style.top = yFor(me) + "px";
    $("cable").style.height = (me * PX_PER_M) + "px";
    var o = opp();
    $("bitOpp").hidden = !o;
    if (o) $("bitOpp").style.top = yFor(S.depth[o] || 0) + "px";
    if (instant) { void $("bitMe").offsetWidth; bits.forEach(function (b) { b.style.transition = ""; }); }
  }
  function updateHud(shown) {
    var me = shown == null ? (S.depth[S.me] || 0) : shown;
    $("hudDepth").textContent = fmtM(me);
    $("hudScore").textContent = Math.round(me / MPP);
    var pips = $("pips");
    pips.textContent = "";
    for (var i = 0; i < S.of; i++) {
      var p = el("span", "pip" + (i === S.round - 1 && S.playing ? " now" : ""));
      if (S.pips[i]) p.dataset.t = S.pips[i];
      pips.appendChild(p);
    }
  }

  /* ---------- message routing ---------- */
  function hostSend(to, msg) {
    if (to === "all" || to === S.me) deliver(msg);
    if (S.conn && S.conn.open && (to === "all" || to === "guest")) S.conn.send(msg);
  }
  function act(msg) {
    if (S.mode === "guest") { if (S.conn && S.conn.open) S.conn.send(msg); }
    else hostHandle(S.me, msg);
  }
  function hostHandle(pid, msg) {
    var m = S.match;
    switch (msg.t) {
      case "lock": if (m) m.lock(pid, msg.text); break;
      case "typing": if (m && m.state === "playing" && !m.picks[pid]) hostSend("all", { t: "typing", by: pid, on: !!msg.on }); break;
      case "chat":
        var text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 140);
        var now = Date.now();
        S.chatAt = S.chatAt || {};
        if (!text || now - (S.chatAt[pid] || 0) < 500) break;   // simple flood guard
        S.chatAt[pid] = now;
        hostSend("all", { t: "chat", by: pid, text: text, at: now });
        break;
      case "ready": if (m) m.setReady(pid); break;
      case "rematch":
        S.rematch[pid] = true;
        hostSend("all", { t: "rematch", by: pid });
        if (ids().every(function (id) { return S.rematch[id]; })) startMatch();
        break;
    }
  }

  function deliver(msg) {
    switch (msg.t) {
      case "lobby": S.names = msg.names; S.avatars = msg.avatars || {}; S.settings = msg.settings; renderLobby(); break;
      case "typing":
        if (S.status[msg.by] === "guessing" || S.status[msg.by] === "typing") setStatus(msg.by, msg.on ? "typing" : "guessing");
        break;
      case "round": onRound(msg); break;
      case "locked": onLocked(msg); break;
      case "notfound": notFound(msg.text); break;
      case "checking": checking(msg.text); break;
      case "chat": onChat(msg); break;
      case "lockstatus":
        setStatus(msg.by, "locked");
        if (multi() && S.locked && ids().every(function (id) { return S.status[id] === "locked"; })) $("lockStatus").textContent = "Both locked in";
        break;
      case "result": onResult(msg); break;
      case "ready": setStatus(msg.by, "ready"); break;
      case "final": onFinal(msg); break;
      case "rematch":
        setStatus(msg.by, "rematch");
        setMsg($("finalMsg"), msg.by === S.me ? "Waiting for " + nameOf(opp()) + "…" : nameOf(msg.by) + " wants a rematch.");
        break;
      case "full": failHome("That party is already full."); break;
    }
  }

  /* ---------- a prompt ---------- */
  function onRound(msg) {
    if (msg.n === 1) { S.depth = {}; S.pips = []; ids().forEach(function (id) { S.depth[id] = 0; }); placeBits(true); }
    S.round = msg.n; S.of = msg.of;
    markSeen(msg.prompt);
    S.playing = true; S.locked = false; S.autoTried = false; S.checking = false;
    S.totalMs = msg.ms; S.endsAt = Date.now() + msg.ms;
    $("promptCount").textContent = "Prompt " + msg.n + " of " + msg.of;
    $("promptText").textContent = msg.prompt;
    $("lockStatus").textContent = "";
    S.typingSent = 0;
    setAll("guessing");
    $("notFound").classList.remove("show", "fixed", "check");
    $("ticks").textContent = "";
    ["bitMeTag", "bitOppTag"].forEach(function (t) { $(t).classList.remove("show"); });
    var input = $("answerInput");
    input.value = ""; input.disabled = false; input.readOnly = false;
    input.classList.remove("held"); input.placeholder = "type one answer…";
    $("dial").classList.remove("done", "low");
    $("digBtn").disabled = false;
    $("answerForm").classList.remove("locked");
    var card = $("promptCard"); card.style.animation = "none"; void card.offsetWidth; card.style.animation = "";
    show("prompt");
    setDur(1.2);
    aim(focusDepth());
    updateHud();
    if (document.activeElement !== input) setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
  }
  function pill(text, kind, ms) {
    var n = $("notFound");
    n.classList.remove("fixed", "check");
    if (kind) n.classList.add(kind);
    n.textContent = text;
    n.classList.add("show");
    clearTimeout(S.nfTimer);
    if (ms) S.nfTimer = setTimeout(function () { n.classList.remove("show", "fixed", "check"); }, ms);
  }
  function checking(text) {
    S.checking = true;
    $("digBtn").disabled = true;
    pill("Checking “" + text + "”…", "check", 0);
  }
  function notFound(text) {
    S.checking = false;
    if (S.playing && !S.locked) $("digBtn").disabled = false;
    $("notFound").classList.remove("fixed", "check");
    var f = $("answerForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
    var n = $("notFound");
    n.textContent = "Not found: “" + text + "” doesn't fit this one. Try another.";
    n.classList.add("show");
    clearTimeout(S.nfTimer);
    S.nfTimer = setTimeout(function () { n.classList.remove("show"); }, 2600);
    var i = $("answerInput"); i.focus({ preventScroll: true }); i.select();
  }
  function onLocked(msg) {
    S.locked = true;
    S.lockedText = msg.display || msg.text;
    // keep the box focused (the keyboard stays up); typing is blocked while locked
    $("answerInput").classList.add("held");
    $("answerInput").value = msg.display || msg.text;
    $("dial").classList.add("done");
    $("digBtn").disabled = true;
    $("answerForm").classList.add("locked");
    S.checking = false;
    if (msg.wiki) pill("“" + msg.display + "” checks out. It isn't on our list, so it's rated by how well known it is.", "fixed", 3600);
    else if (msg.fixed) pill("Autocorrected “" + msg.text + "” to " + msg.display, "fixed", 2600);
    else $("notFound").classList.remove("show", "fixed", "check");
    if (multi()) {
      setStatus(S.me, "locked");
      var o = opp();
      $("lockStatus").textContent = S.status[o] === "locked" ? "Both locked in" : "Locked in · waiting for " + nameOf(o);
    }
  }

  /* ---------- the sink ---------- */
  function onResult(msg) {
    S.playing = false;
    S.lastResult = msg;
    var mine = msg.picks[S.me];
    var o = opp();
    var start = S.depth[S.me] || 0;
    S.pips[msg.n - 1] = mine.tier;
    ids().forEach(function (id) { S.prev[id] = S.depth[id] || 0; S.depth[id] = (msg.scores[id] || 0) * MPP; S.status[id] = msg.picks[id].tier === "late" ? "late" : "digging"; });
    renderPlayers();
    show(null);
    updateHud(start);

    // rarity marks below the starting depth, like a ruler for this answer
    var ticks = $("ticks");
    ticks.textContent = "";
    DC.ORDER.forEach(function (t, i) {
      var k = el("div", "tick tc-" + t, T[t].name + " · " + T[t].pts);
      k.style.top = yFor(start + T[t].pts * MPP) + "px";
      k.style.animationDelay = (i * 0.08) + "s";
      k.dataset.pts = T[t].pts;
      ticks.appendChild(k);
    });
    tag($("bitMeTag"), mine, S.me);
    if (o) tag($("bitOppTag"), msg.picks[o], o);

    var dist = mine.pts;
    var dur = dist ? 0.9 + dist / 100 * 2.3 : 0.6;
    setTimeout(function () {
      setDur(dur);
      $("bitMe").classList.add("drilling");
      if (o) $("bitOpp").classList.add("drilling");
      if (dist) debris(mine.tier);
      placeBits(false);
      aim(focusDepth());
      countUp(start, S.depth[S.me], dur * 1000);
      setTimeout(function () {
        $("bitMe").classList.remove("drilling"); $("bitOpp").classList.remove("drilling");
        ticks.querySelectorAll(".tick").forEach(function (k) {
          var p = +k.dataset.pts;
          if (p < mine.pts) k.classList.add("passed");
          if (p === mine.pts) k.classList.add("hit");
        });
        if (mine.tier === "g" || mine.tier === "x") flash();
        if (!mine.pts) { var bar = $("bitMe"); bar.classList.add("drilling"); setTimeout(function () { bar.classList.remove("drilling"); }, 400); }
        showResult(msg);
      }, dur * 1000 + 150);
    }, 650);
  }
  function countUp(from, to, ms) {
    var t0 = performance.now();
    (function step(now) {
      var k = Math.min(1, (now - t0) / ms);
      var e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      updateHud(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  function tag(node, pick, id) {
    node.textContent = "";
    if (multi()) node.appendChild(avatar(id, "sm"));
    node.appendChild(document.createTextNode(pick.tier === "late" ? "(no answer)" : "“" + pick.display.toUpperCase() + "”"));
    node.classList.add("show");
  }
  function showResult(msg) {
    var cols = $("resultCols");
    cols.textContent = "";
    $("resultHead").textContent = "Prompt " + msg.n + " of " + msg.of + " · " + msg.prompt;
    var list = ids(), best = Math.max.apply(null, list.map(function (id) { return msg.picks[id].pts; }));
    var tie = list.length > 1 && list.every(function (id) { return msg.picks[id].pts === best; });
    cols.classList.toggle("duo", list.length > 1);
    list.forEach(function (id) {
      var p = msg.picks[id];
      var c = el("div", "res" + (id !== S.me ? " opp" : "") + (list.length > 1 && !tie && p.pts === best ? " won" : ""));
      if (multi()) {
        var who = el("div", "who");
        who.appendChild(avatar(id));
        var nm = el("div", "nm");
        nm.appendChild(el("b", null, id === S.me ? "You" : nameOf(id)));
        nm.appendChild(el("span", "rstatus", "")).setAttribute("data-status-for", id);
        who.appendChild(nm);
        if (list.length > 1 && !tie && p.pts === best) who.appendChild(el("span", "deeper", "Dug deeper"));
        c.appendChild(who);
      }
      c.appendChild(el("div", "ans" + (p.tier === "late" ? " none" : ""), p.tier === "late" ? "No answer" : "“" + p.display + "”"));
      if (p.fixed) c.appendChild(el("div", "typed", "autocorrected from “" + p.text + "”"));
      if (p.wiki) c.appendChild(el("div", "typed", "not on our list · checked in the encyclopedia"));
      c.appendChild(el("div", "tier tc-" + p.tier, T[p.tier].name));
      var pts = el("div", "pts");
      pts.appendChild(el("b", null, "+" + p.pts + " pts"));
      pts.appendChild(document.createTextNode(" · " + (p.pts * MPP) + " m deeper"));
      c.appendChild(pts);
      c.appendChild(el("div", "total", "Total " + fmtM((msg.scores[id] || 0) * MPP)));
      if (!multi()) c.appendChild(el("div", "line", T[p.tier].line));
      cols.appendChild(c);
    });
    if (multi()) setAll("reading");
    S.resultEndsAt = msg.ms ? Date.now() + msg.ms : 0;
    $("nextBtn").disabled = false;
    $("nextBtn").dataset.label = msg.last ? "See your dig" : "Dig deeper ▼";
    $("nextBtn").textContent = $("nextBtn").dataset.label;
    setMsg($("resultMsg"), multi() ? "Next prompt starts when you're both ready." : "");
    $("answerInput").value = ""; $("answerInput").classList.add("held");
    $("answerInput").placeholder = "press Go ↵ for next";
    show("result");
    if (document.activeElement !== $("answerInput")) $("nextBtn").focus();
  }
  function flash() {
    var f = el("div", "flash"); document.body.appendChild(f);
    setTimeout(function () { f.remove(); }, 1300);
  }
  function debris(tier) {
    var r = $("bitMe").getBoundingClientRect();
    var lvl = DC.ORDER.indexOf(tier) + 1;
    var n = 8 + lvl * 4;
    var colors = tier === "g" ? ["#ffffff", "#b8c8dc", "#e1f2ff"] : ["#cfc9bd", "#b3a993", "#8b8579", "#5d5a54"];
    for (var i = 0; i < n; i++) {
      var k = el("span", "rock");
      k.style.left = (r.left + r.width / 2) + "px";
      k.style.top = (r.top + r.height / 2) + "px";
      k.style.setProperty("--s", (3 + Math.random() * 6) + "px");
      k.style.setProperty("--c", colors[Math.floor(Math.random() * colors.length)]);
      k.style.setProperty("--dx", ((Math.random() - .5) * 240) + "px");
      k.style.setProperty("--dy", (-40 - Math.random() * 160) + "px");
      k.style.setProperty("--r", ((Math.random() - .5) * 540) + "deg");
      k.style.setProperty("--t", (0.6 + Math.random() * 0.8) + "s");
      document.body.appendChild(k);
      setTimeout(function (node) { node.remove(); }.bind(null, k), 1500);
    }
  }

  /* ---------- the end of a dig ---------- */
  function onFinal(msg) {
    S.playing = false;
    S.rematch = {};
    S.history = msg.history;
    var mine = msg.scores[S.me] || 0;
    if (S.mode === "daily") store("deepcut-daily-" + today(), { score: mine, history: msg.history[S.me] });
    renderFinal(msg.scores, msg.history);
  }
  function renderFinal(scores, history) {
    var o = opp();
    var mine = (scores[S.me] || 0) * MPP;
    var grid = $("finalGrid");
    grid.textContent = "";
    if (o) {
      var theirs = (scores[o] || 0) * MPP;
      $("finalKicker").textContent = "1v1 dig complete";
      $("finalTitle").textContent = mine === theirs ? "It's a draw" : mine > theirs ? "You dug deeper" : nameOf(o) + " dug deeper";
      $("finalZone").textContent = "";
      var vs = el("div", "vs");
      setAll("waiting");
      [[S.me, "You", mine], [o, nameOf(o), theirs]].forEach(function (row) {
        var won = row[2] >= Math.max(mine, theirs) && mine !== theirs;
        var d = el("div", (won ? "win" : "") + (row[0] !== S.me ? " opp" : ""));
        if (won) d.appendChild(el("span", "crown", "Winner"));
        d.appendChild(avatar(row[0], "lg"));
        d.appendChild(el("small", null, row[1]));
        d.appendChild(el("b", null, fmtM(row[2])));
        d.appendChild(el("small", null, zoneFor(row[2])));
        d.appendChild(el("span", "rstatus", "")).setAttribute("data-status-for", row[0]);
        vs.appendChild(d);
      });
      grid.appendChild(vs);
      history[S.me].forEach(function (h, i) {
        var t = history[o][i];
        var r = el("div", "frow two");
        r.appendChild(el("span", "p", h.prompt.replace(/^Name (a |an |something )?/i, "")));
        [h, t].forEach(function (x, j) {
          var cell = el("span", j ? "opp" : "");
          cell.appendChild(el("span", "a", x.tier === "late" ? "—" : x.display));
          cell.appendChild(el("span", "p tc-" + x.tier, T[x.tier].name + " · " + x.pts));
          r.appendChild(cell);
        });
        grid.appendChild(r);
      });
      renderPlayers();
      $("againBtn").textContent = "Rematch";
      $("againBtn").hidden = false;
    } else {
      $("finalKicker").textContent = S.mode === "daily" ? "Daily dig #" + digNumber() + " complete" : "Endless dig complete";
      $("finalTitle").textContent = fmtM(mine);
      $("finalZone").textContent = "You reached " + zoneFor(mine) + " · " + (scores[S.me] || 0) + " points";
      history[S.me].forEach(function (h) {
        var r = el("div", "frow");
        var left = el("span");
        left.appendChild(el("span", "p", h.prompt));
        left.appendChild(el("span", "a", h.tier === "late" ? "(no answer)" : h.display));
        r.appendChild(left);
        r.appendChild(el("span", "t tc-" + h.tier, T[h.tier].name));
        r.appendChild(el("span", "n", "+" + h.pts));
        grid.appendChild(r);
      });
      $("againBtn").textContent = S.mode === "daily" ? "Endless dig" : "Dig again";
      $("againBtn").hidden = false;
    }
    $("againBtn").disabled = false;
    setMsg($("finalMsg"), "");
    show("final");
  }
  function shareText() {
    var h = S.history[S.me];
    var total = h.reduce(function (a, x) { return a + x.pts; }, 0) * MPP;
    var head = S.mode === "daily" ? "Deep Cut · Daily Dig #" + digNumber() : S.mode === "endless" ? "Deep Cut · Endless dig" : "Deep Cut · 1v1 vs " + nameOf(opp());
    return head + "\n" + h.map(function (x) { return EMOJI[x.tier]; }).join("") + "\n" + fmtM(total) + " · " + zoneFor(total) + "\n" + location.origin + location.pathname;
  }

  // Round timer and the result countdown.
  setInterval(function () {
    if (S.playing) {
      var left = Math.max(0, S.endsAt - Date.now());
      var frac = S.totalMs ? left / S.totalMs : 0, secs = Math.ceil(left / 1000), dial = $("dial");
      $("dialArc").style.strokeDashoffset = (100 * (1 - frac)).toFixed(2);
      $("dialHand").style.transform = "rotate(" + (360 * frac).toFixed(1) + "deg)";
      if ($("clock").textContent !== String(secs)) {
        $("clock").textContent = secs;
        if (secs <= 5 && secs > 0 && !S.locked) { dial.classList.remove("beat"); void dial.offsetWidth; dial.classList.add("beat"); }
      }
      dial.classList.toggle("low", left < 6000);
      // Solo: lock whatever is typed when time runs out
      if (left <= 0 && !S.locked && S.mode !== "guest" && S.match && S.match.state === "playing" && !S.autoTried && $("answerInput").value.trim()) { S.autoTried = true; lockIn(); }
    }
    if (S.resultEndsAt && $("screen-result").hasAttribute("data-active") && !$("nextBtn").disabled) {
      var r = Math.max(0, Math.ceil((S.resultEndsAt - Date.now()) / 1000));
      $("nextBtn").textContent = $("nextBtn").dataset.label + " (" + r + ")";
    }
  }, 100);

  function lockIn() {
    var v = $("answerInput").value.trim();
    if (!v || S.locked || !S.playing || S.checking) { if (!v) { var f = $("answerForm"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); } return; }
    act({ t: "lock", text: v });
  }

  /* ---------- decks: the daily is fixed, everything else avoids what you've seen ---------- */
  function pkey(i) { var h = 0, p = CATS[i].p; for (var j = 0; j < p.length; j++) h = (h * 31 + p.charCodeAt(j)) | 0; return (h >>> 0).toString(36); }
  function dailyDeck() { return DC.deckFor(CATS.length, "deepcut-" + today()); }
  function loadSeen() { var s = store("deepcut-seen"); return Array.isArray(s) ? s : []; }
  function markSeen(prompt) {
    var i = PROMPT_INDEX[prompt]; if (i === undefined) return;
    var k = pkey(i), seen = loadSeen().filter(function (x) { return x !== k; });
    seen.push(k);
    store("deepcut-seen", seen.slice(-Math.floor(CATS.length * 0.85)));
  }
  // Unseen prompts first (shuffled), then the ones seen longest ago. Today's daily goes last.
  function freshDeck(otherSeen) {
    var order = {}, n = 0;
    var daily = dailyDeck().slice(0, 7);
    loadSeen().concat(otherSeen || []).forEach(function (k) { order[k] = ++n; });
    daily.forEach(function (i) { order[pkey(i)] = 1e9 + i; });
    var unseen = [], seen = [];
    DC.deckFor(CATS.length).forEach(function (i) { (order[pkey(i)] ? seen : unseen).push(i); });
    seen.sort(function (a, b) { return order[pkey(a)] - order[pkey(b)]; });
    return unseen.concat(seen);
  }

  /* ---------- starting digs ---------- */
  function startMatch() {
    if (S.match) S.match.stop();
    S.rematch = {};
    var players = ids().map(function (id) { return { id: id }; });
    var deck = S.mode === "daily" ? dailyDeck() : freshDeck(S.mode === "host" ? S.guestSeen : null);
    S.match = new DC.Match({
      categories: CATS, players: players, deck: deck,
      rounds: S.settings.rounds, seconds: S.settings.seconds,
      resultSeconds: S.mode === "host" ? 15 : 0, send: hostSend, verify: window.DeepCutVerify || null
    });
    S.match.start();
  }
  function startSolo(mode) {
    teardown();
    S.mode = mode; S.me = "solo"; S.names = { solo: "You" }; S.avatars = { solo: myIcon() };
    S.settings = { rounds: 7, seconds: 25 };
    if (mode === "daily") {
      var done = store("deepcut-daily-" + today());
      if (done) {
        S.depth = { solo: done.score * MPP }; S.history = { solo: done.history }; S.of = 7; S.round = 7;
        S.pips = done.history.map(function (h) { return h.tier; });
        placeBits(true); setDur(1.6); aim(S.depth.solo); updateHud();
        renderFinal({ solo: done.score }, S.history);
        return;
      }
    }
    startMatch();
  }

  function myName() {
    var n = $("nameInput").value.trim().slice(0, 16);
    if (!n) { $("nameInput").focus(); setMsg($("partyMsg"), "Pick a name first.", true); return null; }
    store("deepcut-name", n);
    return n;
  }
  var NO_NET = "Couldn't load the multiplayer code. Check your connection and reload.";
  function createParty() {
    var n = myName(); if (!n) return;
    if (!window.DeepCutNet) { setMsg($("partyMsg"), NO_NET, true); return; }
    teardown();
    S.mode = "host"; S.me = "host"; S.names = { host: n }; S.avatars = { host: myIcon() };
    setMsg($("partyMsg"), "Creating your party…");
    $("createBtn").disabled = true;
    var code = makeCode();
    S.peer = DeepCutNet.host(code, {
      onReady: function (broker) {
        if (S.mode !== "host") return;
        $("createBtn").disabled = false;
        S.code = code; S.broker = broker;
        $("partyCode").textContent = code;
        $("lobbyTitle").textContent = "Your party";
        $("copyLinkBtn").hidden = $("copyCodeBtn").hidden = false;
        setMsg($("lobbyMsg"), "Send your friend the code or the invite link.");
        setMsg($("partyMsg"), "");
        renderLobby();
        show("lobby");
        history.replaceState(null, "", location.pathname);
      },
      onConnection: function (conn) { if (S.mode === "host") wireHostConn(conn); else conn.close(); },
      onError: function (text) { if (S.mode !== "host" || S.code) return; teardown(); setMsg($("partyMsg"), text, true); }
    });
  }
  function wireHostConn(conn) {
    S.conn = conn;
    conn.on("data", function (msg) {
      if (!msg || typeof msg !== "object") return;
      if (msg.t === "hello") {
        S.names.guest = String(msg.name || "Guest").slice(0, 16);
        S.avatars.guest = cleanIcon(msg.avatar);
        S.guestSeen = Array.isArray(msg.seen) ? msg.seen.slice(-2000).map(String) : [];
        broadcastLobby(); return;
      }
      if (msg.t === "leave") { conn.close(); return; }
      hostHandle("guest", msg);
    });
    conn.on("close", function () { lost(conn); });
  }
  function broadcastLobby() { hostSend("all", { t: "lobby", names: S.names, avatars: S.avatars, settings: S.settings }); }
  function lost(conn) {
    if (S.conn !== conn) return;
    S.conn = null;
    S.playing = false;
    if (S.mode === "host") {
      delete S.names.guest; delete S.avatars.guest;
      S.chat = []; S.unread = 0;
      var inGame = S.match && S.match.state !== "idle";
      if (S.match) { S.match.stop(); S.match = null; }
      if (inGame) overlay("Your opponent left", "The dig ended because the other player disconnected.", "Back to the lobby", function () { aim(null); renderLobby(); show("lobby"); });
      else renderLobby();
    } else if (S.mode === "guest") {
      overlay("Connection lost", "The host closed the party or the connection dropped.", "Back to the surface", goHome);
    }
  }
  function joinParty() {
    var n = myName(); if (!n) return;
    var code = $("codeInput").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 5) { setMsg($("partyMsg"), "Party codes are 5 characters.", true); $("codeInput").focus(); return; }
    if (!window.DeepCutNet) { setMsg($("partyMsg"), NO_NET, true); return; }
    var hint = code === inviteCode ? inviteBroker : null;
    teardown();
    S.mode = "guest"; S.me = "guest"; S.names = { guest: n }; S.avatars = { guest: myIcon() };
    setMsg($("partyMsg"), "Joining " + code + "…");
    $("joinBtn").disabled = true;
    S.peer = DeepCutNet.join(code, hint, {
      onOpen: function (conn) {
        if (S.mode !== "guest") { conn.close(); return; }
        S.conn = conn;
        conn.on("data", function (msg) { if (msg && typeof msg === "object") deliver(msg); });
        conn.on("close", function () { lost(conn); });
        $("joinBtn").disabled = false;
        conn.send({ t: "hello", name: n, avatar: myIcon(), seen: loadSeen() });
        S.code = code;
        $("partyCode").textContent = code;
        $("lobbyTitle").textContent = "Joined party";
        $("copyLinkBtn").hidden = $("copyCodeBtn").hidden = true;
        setMsg($("partyMsg"), "");
        renderLobby();
        show("lobby");
        history.replaceState(null, "", location.pathname);
      },
      onNotFound: function () { failParty("No party found with code " + code + ". Check the code, and make sure your friend still has the lobby open."); },
      onFull: function () { failParty("That party already has two players."); },
      onError: function (text) { failParty(text); }
    });
  }
  function renderLobby() {
    updateChat();
    var roster = $("roster");
    roster.textContent = "";
    var list = ids();
    list.forEach(function (id) {
      var li = el("li");
      li.appendChild(avatar(id));
      li.appendChild(el("b", null, nameOf(id)));
      li.appendChild(el("small", null, (id === "host" ? "Host" : "Guest") + (id === S.me ? " · you" : "")));
      roster.appendChild(li);
    });
    if (list.length < 2) {
      var w = el("li", "waiting");
      w.appendChild(el("span", "av ghost", "?"));
      w.appendChild(el("span", null, "Waiting for your friend to join"));
      w.appendChild(el("span", "dots", "..."));
      roster.appendChild(w);
    }
    var isHost = S.mode === "host";
    $("roundsSel").value = String(S.settings.rounds);
    $("secsSel").value = String(S.settings.seconds);
    $("roundsSel").disabled = $("secsSel").disabled = !isHost;
    $("startBtn").hidden = !isHost;
    $("startBtn").disabled = list.length < 2;
    $("startBtn").textContent = list.length < 2 ? "Waiting for a player…" : "Start the dig";
    if (!isHost) setMsg($("lobbyMsg"), "Connected. Waiting for " + nameOf("host") + " to start.");
    else setMsg($("lobbyMsg"), list.length < 2 ? "Send your friend the code or the invite link." : nameOf(opp()) + " is here. Start when you're ready.");
  }

  function failParty(text) { teardown(); show("party"); setMsg($("partyMsg"), text, true); }
  function failHome(text) { teardown(); goHome(); setMsg($("homeMsg"), text, true); }
  function teardown() {
    if (S.match) S.match.stop();
    var conn = S.conn, peer = S.peer;
    S = fresh();
    updateChat();
    try { if (conn && conn.open) conn.send({ t: "leave" }); } catch (e) {}
    setTimeout(function () { try { if (conn) conn.close(); } catch (e) {} try { if (peer) peer.destroy(); } catch (e) {} }, 150);
    $("joinBtn").disabled = false;
    $("createBtn").disabled = false;
  }
  function goHome() {
    $("overlay").hidden = true;
    $("players").hidden = true;
    document.body.classList.remove("multi");
    updateChat();
    S.depth = {}; S.me = S.me || "solo";
    $("ticks").textContent = "";
    ["bitMeTag", "bitOppTag"].forEach(function (t) { $(t).classList.remove("show"); });
    placeBits(true);
    setDur(1.4);
    aim(null);
    refreshDaily();
    show("home");
  }
  function overlay(title, text, btn, fn) {
    $("overlayTitle").textContent = title;
    $("overlayText").textContent = text;
    $("overlayBtn").textContent = btn;
    $("overlayBtn").onclick = function () { $("overlay").hidden = true; fn(); };
    $("overlay").hidden = false;
  }
  function refreshDaily() {
    var done = store("deepcut-daily-" + today());
    if (done) {
      var m = done.score * MPP;
      $("dailyBtn").textContent = "See today's dig";
      $("dailyNote").textContent = "Daily dig #" + digNumber() + ": " + fmtM(m) + ", " + zoneFor(m) + ". New prompts tomorrow.";
    } else {
      $("dailyBtn").textContent = "Start today's dig";
      $("dailyNote").textContent = "Daily dig #" + digNumber() + " · the same 7 prompts for everyone";
    }
  }

  /* ---------- events ---------- */
  $("dailyBtn").addEventListener("click", function () { if (!store("deepcut-daily-" + today())) armKeyboard(); startSolo("daily"); });
  $("endlessBtn").addEventListener("click", function () { armKeyboard(); startSolo("endless"); });
  $("partyBtn").addEventListener("click", function () { setMsg($("partyMsg"), ""); show("party"); $("nameInput").focus(); });
  $("partyBackBtn").addEventListener("click", goHome);
  $("createBtn").addEventListener("click", createParty);
  $("joinBtn").addEventListener("click", joinParty);
  $("codeInput").addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); joinParty(); } });
  // Invite: the phone's share sheet where there is one (iPhone, Android), otherwise copy the link
  if (navigator.share) $("copyLinkBtn").textContent = "Invite a friend";
  $("copyLinkBtn").addEventListener("click", function () {
    var url = location.origin + location.pathname.replace(/[^/]*$/, "") + "join/?c=" + S.code + (S.broker ? "&b=" + S.broker : "");
    if (navigator.share) {
      navigator.share({ title: "Deep Cut 1v1", text: "Dig against me in Deep Cut. Party code " + S.code, url: url })
        .catch(function (e) { if (e && e.name !== "AbortError") copy(url, $("copyLinkBtn")); });
      return;
    }
    copy(url, $("copyLinkBtn"));
  });
  $("copyCodeBtn").addEventListener("click", function () { copy(S.code, $("copyCodeBtn")); });
  $("startBtn").addEventListener("click", function () { if (S.mode === "host" && opp()) { armKeyboard(); startMatch(); } });
  $("leaveLobbyBtn").addEventListener("click", function () { teardown(); goHome(); });
  ["roundsSel", "secsSel"].forEach(function (id) {
    $(id).addEventListener("change", function () {
      if (S.mode !== "host") return;
      S.settings = { rounds: +$("roundsSel").value, seconds: +$("secsSel").value };
      broadcastLobby();
    });
  });
  $("answerForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (document.body.getAttribute("data-screen") === "result") { if (!$("nextBtn").disabled) $("nextBtn").click(); return; }
    lockIn();
  });
  // While locked (or between prompts) the box keeps focus but ignores typing
  $("answerInput").addEventListener("beforeinput", function (e) { if ($("answerInput").classList.contains("held")) e.preventDefault(); });
  $("answerInput").addEventListener("input", function () {
    var i = $("answerInput");
    if (i.classList.contains("held")) i.value = document.body.getAttribute("data-screen") === "result" ? "" : (S.lockedText || i.value);
  });
  // tell your opponent you're typing (at most every 1.5 s), and when you stop
  var typingIdle;
  $("answerInput").addEventListener("input", function () {
    if (!multi() || S.locked || !S.playing) return;
    var now = Date.now(), has = !!$("answerInput").value.trim();
    if (has && now - (S.typingSent || 0) > 1500) { S.typingSent = now; act({ t: "typing", on: true }); }
    clearTimeout(typingIdle);
    typingIdle = setTimeout(function () { if (multi() && !S.locked && S.playing) { S.typingSent = 0; act({ t: "typing", on: false }); } }, has ? 2500 : 0);
  });
  $("nameInput").addEventListener("input", renderIconPicker);
  $("chatBtn").addEventListener("click", function () { openChat($("chatPanel").hidden); });
  updateChat();   // show the chat button from the start
  $("chatClose").addEventListener("click", function () { openChat(false); if (inDig()) armKeyboard(); });
  $("chatToast").addEventListener("click", function () { openChat(true); });
  $("chatForm").addEventListener("submit", function (e) {
    e.preventDefault();
    sendChat($("chatInput").value);
    $("chatInput").value = "";
  });
  QUICK.forEach(function (q) {
    var b = el("button", "quick", q); b.type = "button";
    b.addEventListener("click", function () { sendChat(q); });
    $("chatQuick").appendChild(b);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("chatPanel").hidden) openChat(false); });
  $("nextBtn").addEventListener("click", function () {
    $("nextBtn").disabled = true;
    if (multi()) { setStatus(S.me, "ready"); setMsg($("resultMsg"), "Waiting for " + nameOf(opp()) + "…"); }
    act({ t: "ready" });
  });
  $("againBtn").addEventListener("click", function () {
    if (S.mode === "host" || S.mode === "guest") { $("againBtn").disabled = true; act({ t: "rematch" }); return; }
    armKeyboard(); startSolo("endless");
  });
  $("shareBtn").addEventListener("click", function () { if (S.history) copy(shareText(), $("shareBtn")); });
  $("homeBtn").addEventListener("click", function () { teardown(); goHome(); });
  $("howBtn").addEventListener("click", function () { $("howDialog").showModal(); });
  var resizeTimer;
  window.addEventListener("resize", function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 150); });
  window.addEventListener("beforeunload", function () { try { if (S.conn && S.conn.open) S.conn.send({ t: "leave" }); } catch (e) {} });

  /* ---------- boot ---------- */
  var qs = new URLSearchParams(location.search);
  var inviteCode = (qs.get("join") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5);
  var inviteBroker = /^\d$/.test(qs.get("b") || "") ? +qs.get("b") : null;
  (function () {
    var list = $("tierList");
    DC.ORDER.forEach(function (t) {
      var li = el("li");
      li.appendChild(el("span", "tc-" + t, T[t].name));
      li.appendChild(el("span", "tc-" + t, T[t].pts + " pts"));
      list.appendChild(li);
    });
  })();
  layout();
  aim(null, true);
  refreshDaily();
  var savedName = store("deepcut-name"); if (savedName) $("nameInput").value = savedName;
  renderIconPicker();
  if (inviteCode) {
    $("codeInput").value = inviteCode;
    show("party");
    setMsg($("partyMsg"), "You've been invited. Enter your name and press Join.");
    $("joinBtn").classList.add("primary");
    if (!$("nameInput").value) $("nameInput").focus(); else $("joinBtn").focus();
  }

  /* ---------- phones: no zoom, no scrolling, and the keyboard stays up during a dig ---------- */
  function inDig() { var sc = document.body.getAttribute("data-screen"); return document.body.classList.contains("in-dig") && sc !== "final"; }
  function armKeyboard() { try { $("answerInput").focus({ preventScroll: true }); } catch (e) { $("answerInput").focus(); } }
  (function dialTicks() {
    var g = $("dialTicks"), NS = "http://www.w3.org/2000/svg";
    for (var k = 0; k < 12; k++) {
      var a = k * Math.PI / 6, l = document.createElementNS(NS, "line"), r1 = k % 3 ? 24 : 23, r2 = 25.6;
      l.setAttribute("x1", (26 + r1 * Math.sin(a)).toFixed(2)); l.setAttribute("y1", (26 - r1 * Math.cos(a)).toFixed(2));
      l.setAttribute("x2", (26 + r2 * Math.sin(a)).toFixed(2)); l.setAttribute("y2", (26 - r2 * Math.cos(a)).toFixed(2));
      g.appendChild(l);
    }
  })();
  // iOS can leave the page nudged up after the keyboard closes: put it back
  document.addEventListener("focusout", function () { setTimeout(function () { if (window.scrollY || window.scrollX) window.scrollTo(0, 0); }, 100); });
  // Taps on buttons and the background don't steal focus from the answer box (that's what drops the keyboard)
  document.addEventListener("mousedown", function (e) {
    if (document.activeElement !== $("answerInput") || !inDig()) return;
    if (e.target.closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault();
  }, true);
  // No pinch zoom (iOS ignores the viewport tag for that) and no double-tap zoom
  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  document.addEventListener("touchmove", function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
})();

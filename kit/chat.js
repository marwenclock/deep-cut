/* [play] 1v1 chat, shared by the games (Deep Cut has its own, same look).
   A small round button sits in the top bar while you're in a party. New messages pop up as a
   speech bubble under it for a few seconds (tap it to reply); the panel only opens when you ask.

   var chat = BankasiChat({ mount: headerEl, before: howBtn, send: function (text) {}, oppName: function () {} });
   chat.enable(on)            show/hide (in a party with someone, or not)
   chat.receive(text)         a message from the other player
   chat.reset()               forget the conversation (new party) */
(function (root) {
  "use strict";
  var QUICK = ["gg", "nice one", "no way", "too easy", "rematch?", "😂", "😮", "🔥", "👀"];
  var MAX = 140, KEEP = 100, SHOW_MS = 4500;

  var CSS =
    ".bc-wrap{position:relative;z-index:30;flex:none;margin-left:auto;display:flex}.bc-wrap[hidden]{display:none}" +
    ".bc-btn{position:relative;flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;cursor:pointer;" +
      "background:rgba(255,255,255,.07);color:#f4f3ef;border:1px solid rgba(255,255,255,.3);transition:border-color .2s,box-shadow .2s}" +
    ".bc-btn[hidden]{display:none}.bc-btn svg{width:19px;height:19px}" +
    ".bc-btn:hover,.bc-btn:focus-visible,.bc-btn[aria-expanded=true]{outline:none;border-color:#fff;box-shadow:0 0 18px rgba(175,202,238,.45)}" +
    ".bc-badge{position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#f4f3ef;color:#151515;font-size:11px;font-weight:700;display:grid;place-items:center;box-shadow:0 0 0 2px #151515}" +
    ".bc-badge[hidden]{display:none}" +
    ".bc-bubbles{position:absolute;top:calc(100% + 10px);right:0;width:max-content;max-width:min(280px,72vw);display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none}" +
    ".bc-bub{pointer-events:auto;cursor:pointer;position:relative;padding:8px 13px 9px;border-radius:16px 4px 16px 16px;background:#f4f3ef;color:#151515;font:500 14px/1.35 Geist,system-ui,sans-serif;" +
      "letter-spacing:-.01em;box-shadow:0 8px 24px rgba(0,0,0,.35);word-break:break-word;animation:bcIn .28s cubic-bezier(.2,1.4,.4,1)}" +
    ".bc-bub b{display:block;font-size:11px;font-weight:600;color:#6d6a64;margin-bottom:1px}" +
    ".bc-bub.out{animation:bcOut .3s ease forwards}" +
    "@keyframes bcIn{from{opacity:0;transform:translateY(-6px) scale(.9)}to{opacity:1;transform:none}}" +
    "@keyframes bcOut{to{opacity:0;transform:translateY(-6px) scale(.96)}}" +
    ".bc-panel{position:fixed;z-index:41;width:min(330px,calc(100% - 24px));height:min(400px,calc(100% - 90px));display:flex;flex-direction:column;overflow:hidden;" +
      "border-radius:18px;background:rgba(24,26,29,.97);border:1px solid rgba(255,255,255,.18);box-shadow:0 14px 40px rgba(0,0,0,.45);color:#f4f3ef;" +
      "backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4);font-family:Geist,system-ui,sans-serif;animation:bcPanel .2s ease}" +
    ".bc-panel[hidden]{display:none}@keyframes bcPanel{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}" +
    ".bc-head{display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(255,255,255,.12)}" +
    ".bc-head b{font-weight:600;letter-spacing:-.02em}.bc-x{background:none;border:0;color:#a09c94;font-size:24px;line-height:1;cursor:pointer;padding:0 4px}" +
    ".bc-x:hover,.bc-x:focus-visible{color:#f4f3ef;outline:none}" +
    ".bc-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:7px}" +
    ".bc-empty{margin:auto;color:#a09c94;font-size:13px}" +
    ".bc-solo{margin:auto;text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px;padding:0 8px}.bc-solo p{margin:0;color:#c9c6bf;font-size:14px;line-height:1.45}" +
    ".bc-panel.solo{height:auto}.bc-panel.solo .bc-log{padding:22px 16px}.bc-panel.solo .bc-quick,.bc-panel.solo .bc-form{display:none}" +
    ".bc-m{max-width:84%;align-self:flex-start;padding:7px 11px;border-radius:4px 14px 14px 14px;background:rgba(255,255,255,.09);font-size:14px;line-height:1.35;word-break:break-word}" +
    ".bc-m.me{align-self:flex-end;border-radius:14px 4px 14px 14px;background:#f4f3ef;color:#151515}" +
    ".bc-quick{display:flex;gap:6px;padding:0 12px 8px;overflow-x:auto;scrollbar-width:none}.bc-quick::-webkit-scrollbar{display:none}" +
    ".bc-q{flex:none;height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#f4f3ef;font:inherit;font-size:13px;cursor:pointer}" +
    ".bc-q:hover,.bc-q:focus-visible{outline:none;border-color:rgba(175,202,238,.8)}" +
    ".bc-form{display:flex;gap:8px;padding:10px 12px 12px;border-top:1px solid rgba(255,255,255,.12)}" +
    ".bc-form input{flex:1;min-width:0;height:40px;border-radius:999px;border:0;padding:0 14px;font:inherit;font-size:16px;background:#f4f3ef;color:#151515}" +
    ".bc-form input:focus{outline:none;box-shadow:0 0 0 3px rgba(175,202,238,.45)}" +
    ".bc-send{flex:none;height:40px;padding:0 16px;border-radius:999px;border:0;background:#f4f3ef;color:#151515;font:inherit;font-size:14px;font-weight:600;cursor:pointer}" +
    ".bc-send:hover,.bc-send:focus-visible{outline:none;box-shadow:0 0 16px rgba(175,202,238,.6)}" +
    "@media (max-width:560px){.bc-btn{width:36px;height:36px}}";

  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4h0A1.5 1.5 0 0 1 4 14.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function clean(t) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, MAX); }

  function BankasiChat(o) {
    if (!document.getElementById("bc-css")) { var st = el("style"); st.id = "bc-css"; st.textContent = CSS; document.head.appendChild(st); }
    var on = false, log = [], unread = 0;

    var wrap = el("span", "bc-wrap");
    var btn = el("button", "bc-btn"); btn.type = "button"; wrap.appendChild(btn);
    btn.setAttribute("aria-label", "Chat"); btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = ICON;
    var badge = el("span", "bc-badge"); badge.hidden = true; btn.appendChild(badge);
    if (o.mount) o.mount.insertBefore(wrap, o.before || null); else document.body.appendChild(wrap);

    var bubbles = el("div", "bc-bubbles"); bubbles.setAttribute("role", "status"); bubbles.setAttribute("aria-live", "polite");
    var panel = el("section", "bc-panel"); panel.hidden = true; panel.setAttribute("aria-label", "Chat");
    panel.innerHTML = '<div class="bc-head"><b>Chat</b><button type="button" class="bc-x" aria-label="Close chat">&times;</button></div>' +
      '<div class="bc-log"></div><div class="bc-quick"></div>' +
      '<form class="bc-form" autocomplete="off"><input maxlength="' + MAX + '" placeholder="Message…" aria-label="Chat message" enterkeyhint="send"><button class="bc-send" type="submit">Send</button></form>';
    wrap.appendChild(bubbles); document.body.appendChild(panel);
    var logEl = panel.querySelector(".bc-log"), input = panel.querySelector("input");
    QUICK.forEach(function (q) { var b = el("button", "bc-q", q); b.type = "button"; b.addEventListener("click", function () { send(q); }); panel.querySelector(".bc-quick").appendChild(b); });

    // keep typing in the chat from reaching the game's own keyboard controls
    ["keydown", "keyup", "keypress"].forEach(function (t) { panel.addEventListener(t, function (e) { e.stopPropagation(); if (t === "keydown" && e.key === "Escape") open(false); }); });

    function place() {   // the panel hangs just under the button (bubbles sit inside its wrapper)
      var r = btn.getBoundingClientRect(), cw = document.documentElement.clientWidth, w = Math.min(330, cw - 24);
      panel.style.top = (r.bottom + 10) + "px";
      panel.style.right = Math.max(12, Math.min(cw - r.right, cw - w - 12)) + "px";   // under the button, but never off-screen
    }
    function setBadge() { badge.hidden = !unread; badge.textContent = unread > 9 ? "9+" : String(unread); }
    function render() {
      logEl.textContent = "";
      panel.classList.toggle("solo", !on);
      if (!on) {   // not in a party: say how to get one
        var box = el("div", "bc-solo");
        box.appendChild(el("p", null, "Chat is for 1v1. Start a party, send the code to a friend, and you can talk here while you play."));
        if (o.onSolo) { var go = el("button", "bc-send", "Play 1v1"); go.type = "button"; go.addEventListener("click", function () { open(false); o.onSolo(); }); box.appendChild(go); }
        logEl.appendChild(box); return;
      }
      if (!log.length) logEl.appendChild(el("p", "bc-empty", "Say hi, or talk some trash."));
      log.forEach(function (m) { logEl.appendChild(el("div", "bc-m" + (m.me ? " me" : ""), m.text)); });
      logEl.scrollTop = logEl.scrollHeight;
    }
    function open(yes) {
      panel.hidden = !yes; btn.setAttribute("aria-expanded", yes ? "true" : "false");
      if (yes) {
        place(); unread = 0; setBadge(); render(); bubbles.textContent = "";
        if (on && !window.matchMedia || !matchMedia("(pointer: coarse)").matches) input.focus();   // phones: don't pop the keyboard
      }
    }
    function bubble(text) {
      var right = btn.getBoundingClientRect().right;
      if (right > 0) bubbles.style.maxWidth = Math.min(280, right - 12) + "px";   // keep long messages on screen
      var b = el("div", "bc-bub"); b.appendChild(el("b", null, (o.oppName && o.oppName()) || "Opponent")); b.appendChild(document.createTextNode(text));
      b.addEventListener("click", function () { open(true); });
      bubbles.appendChild(b);
      while (bubbles.children.length > 3) bubbles.removeChild(bubbles.firstChild);
      setTimeout(function () { b.classList.add("out"); setTimeout(function () { if (b.parentNode) b.parentNode.removeChild(b); }, 320); }, SHOW_MS);
    }
    function add(text, me) { log.push({ text: text, me: me }); if (log.length > KEEP) log.shift(); }
    function send(text) {
      text = clean(text); if (!text || !on) return;
      o.send(text); add(text, true); render();
    }

    btn.addEventListener("click", function () { open(panel.hidden); });
    panel.querySelector(".bc-x").addEventListener("click", function () { open(false); });
    panel.querySelector("form").addEventListener("submit", function (e) { e.preventDefault(); send(input.value); input.value = ""; });
    document.addEventListener("pointerdown", function (e) { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) open(false); });
    window.addEventListener("resize", function () { if (!panel.hidden) place(); });

    return {
      enable: function (yes) {
        on = !!yes;
        if (!on) bubbles.textContent = "";
        if (!panel.hidden) render();
      },
      receive: function (text) {
        text = clean(text);
        if (!text || !on) return;
        add(text, false);
        if (!panel.hidden) { render(); return; }
        unread++; setBadge(); bubble(text);
      },
      reset: function () { log = []; unread = 0; setBadge(); bubbles.textContent = ""; open(false); }
    };
  }
  root.BankasiChat = BankasiChat;
})(this);

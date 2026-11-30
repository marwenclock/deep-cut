/* [play] 1v1 transport, shared by every game.
   Both players connect out to the site's own relay (/relay on play.bankasimedia.com, a
   Cloudflare Worker, see relay/worker.js). Nothing connects *in* to a phone, and it is the
   same address and port as the site itself, so school, office and mobile networks that let
   the page load also let the game through. If a network blocks WebSockets, it falls back to
   ordinary web requests (long-polling) on its own.

   DeepCutNet.host(code, { onReady(broker), onConnection(conn), onError(text) }) -> { destroy() }
   DeepCutNet.join(code, broker|null, { onOpen(conn), onNotFound(), onFull(), onError(text) }) -> { destroy() }
   conn: { open, send(msg), close(), on("data"|"close", fn) }
   (The "broker" argument is left over from the old public-server relay; it's ignored.) */
(function (root) {
  "use strict";

  var RELAY = root.BANKASI_RELAY || (location.origin + "/relay");
  var BASE = root.BANKASI_NET_BASE || "bankasi/deepcut/v3/";   // each game sets its own channel
  var PING_MS = 4000;     // heartbeat
  var LOST_MS = 30000;    // silence before we call the other player gone (covers a phone app-switch)
  var HELLO_MS = 9000;    // how long a joiner waits for the host to answer
  var WS_OPEN_MS = 5000;  // how long to wait for a WebSocket before trying long-polling

  function rid() { return Math.random().toString(36).slice(2, 10); }
  function parse(s) { try { var p = JSON.parse(s); return p && typeof p === "object" ? p : null; } catch (e) { return null; } }

  /* A link to one relay room. Delivers every message from the others in the room, in order,
     and catches up on anything missed during a short drop-out.
     link(room, cid, onMessage(topic, data), cb(err)) -> { publish(topic, data), end() } */
  function link(room, cid, onMessage, cb) {
    var L = { ended: false, mode: null, ws: null, queue: [], seq: -1, epoch: null, started: false, wsFails: 0, retry: 0 };
    var q = "?room=" + encodeURIComponent(room) + "&cid=" + encodeURIComponent(cid);

    function ready() { if (!L.started) { L.started = true; cb(null); } }
    function fail(text) { if (!L.started && !L.ended) { L.ended = true; L.started = true; cb(new Error(text)); } }
    function take(m) {
      if (m.epoch !== undefined) {                       // room handshake / poll header
        // first contact: start from "now". Room restarted since we last heard: take everything it has.
        if (L.epoch !== m.epoch) { L.seq = L.seq < 0 ? m.s : 0; L.epoch = m.epoch; }
        return;
      }
      if (typeof m.s !== "number" || m.s <= L.seq) return;
      L.seq = m.s;
      try { onMessage(m.t, m.d); } catch (e) { console.error(e); }
    }

    /* --- WebSocket --- */
    function openWs() {
      if (L.ended) return;
      var url = RELAY.replace(/^http/, "ws") + q + (L.seq > 0 ? "&since=" + L.seq + "&epoch=" + L.epoch : "");
      var ws, opened = false, t;
      try { ws = new WebSocket(url); } catch (e) { wsDown(false); return; }
      L.ws = ws;
      t = setTimeout(function () { if (!opened && L.ws === ws) { L.ws = null; try { ws.close(); } catch (e) {} wsDown(false); } }, WS_OPEN_MS);
      ws.onmessage = function (ev) {
        var m = parse(ev.data); if (!m) return;
        if (!opened) {                                   // first message is the room handshake
          opened = true; clearTimeout(t); L.mode = "ws"; L.wsFails = 0; L.retry = 0;
          take(m);
          var pending = L.queue; L.queue = []; pending.forEach(send);
          ready(); return;
        }
        take(m);
      };
      ws.onclose = ws.onerror = function () {
        if (L.ws !== ws) return;
        L.ws = null; clearTimeout(t);
        wsDown(opened);
      };
    }
    function wsDown(wasOpen) {
      if (L.ended) return;
      if (!wasOpen) L.wsFails++;
      if (!L.started && L.wsFails >= 1) { startPoll(); return; }          // WebSockets look blocked: poll instead
      if (L.mode === "ws" && L.wsFails >= 3) { startPoll(); return; }
      L.retry = Math.min(5000, 600 + L.retry * 2);
      setTimeout(openWs, L.retry);
    }
    function send(item) {
      if (L.mode === "ws" && L.ws && L.ws.readyState === 1) { try { L.ws.send(JSON.stringify(item)); return; } catch (e) {} }
      L.queue.push(item);
      if (L.mode === "poll") flush();
    }

    /* --- long-polling --- */
    function post(body) {
      return fetch(RELAY + q, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(body), cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
        .then(function (res) { take({ epoch: res.epoch, s: res.s, msgs: res.msgs }); (res.msgs || []).forEach(take); return res; });
    }
    function startPoll() {
      if (L.ended || L.mode === "poll") return;
      L.mode = "poll"; L.failures = 0;
      poll();
    }
    function poll() {
      if (L.ended) return;
      var pub = L.queue; L.queue = [];
      post({ since: L.seq < 0 ? -1 : L.seq, epoch: L.epoch, wait: L.seq >= 0 && !pub.length, pub: pub })
        .then(function () { L.failures = 0; ready(); poll(); })
        .catch(function () {
          L.queue = pub.concat(L.queue);
          if (++L.failures >= 3 && !L.started) { fail("unreachable"); return; }
          setTimeout(poll, Math.min(5000, 800 * L.failures));
        });
    }
    var flushing = false;
    function flush() {                                   // send right away instead of waiting for the poll to return
      if (flushing || !L.queue.length || L.seq < 0) return;
      flushing = true;
      var pub = L.queue; L.queue = [];
      post({ since: L.seq, epoch: L.epoch, wait: false, pub: pub })
        .catch(function () { L.queue = pub.concat(L.queue); })
        .then(function () { flushing = false; if (L.queue.length) setTimeout(flush, 300); });
    }

    if (typeof WebSocket === "function") openWs(); else startPoll();
    return {
      publish: function (topic, data) { if (!L.ended) send({ t: topic, d: data }); },
      end: function () { L.ended = true; if (L.ws) { try { L.ws.close(); } catch (e) {} } }
    };
  }

  /* One link between the host and one guest, layered on the room.
     Every packet carries from/to and a sequence number, so duplicates are dropped. */
  function Conn(lnk, outTopic, me, peer) {
    var self = this;
    this.lnk = lnk; this.out = outTopic; this.me = me; this.peer = peer;
    this.open = true; this.seq = 0; this.lastIn = -1; this.heard = Date.now();
    this.handlers = { data: [], close: [] };
    this.pinger = setInterval(function () {
      if (Date.now() - self.heard > LOST_MS) { self._close(); return; }
      self._raw({ ping: 1 });
    }, PING_MS);
  }
  Conn.prototype.on = function (evt, fn) { if (this.handlers[evt]) this.handlers[evt].push(fn); };
  Conn.prototype._emit = function (evt, arg) {
    this.handlers[evt].slice().forEach(function (fn) { try { fn(arg); } catch (e) { console.error(e); } });
  };
  Conn.prototype._raw = function (obj) {
    obj.from = this.me; obj.to = this.peer; obj.s = ++this.seq;
    this.lnk.publish(this.out, JSON.stringify(obj));
  };
  Conn.prototype.send = function (msg) { if (this.open) this._raw({ m: msg }); };
  Conn.prototype._in = function (p) {
    this.heard = Date.now();
    if (typeof p.s !== "number" || p.s <= this.lastIn) return;
    this.lastIn = p.s;
    if (p.bye) { this._close(); return; }
    if (p.m !== undefined) this._emit("data", p.m);
  };
  Conn.prototype._close = function () {
    if (!this.open) return;
    this.open = false;
    clearInterval(this.pinger);
    this._emit("close");
  };
  Conn.prototype.close = function () {
    if (!this.open) return;
    this._raw({ bye: 1 });
    this._close();
  };

  function endLater(l) { if (l) setTimeout(function () { l.end(); }, 400); }

  // Host listens on topic "h", talks on "g".
  function host(code, h) {
    var alive = true, conn = null, lnk;
    lnk = link(BASE + code, "host-" + rid(), function (topic, data) {
      if (topic !== "h") return;
      var p = parse(data);
      if (!p || typeof p.from !== "string" || p.to !== "host") return;
      if (conn && conn.open && p.from === conn.peer) { conn._in(p); return; }
      if (!p.hello) return;
      if (conn && conn.open) { // someone else is already in: tell this one the party is full
        lnk.publish("g", JSON.stringify({ from: "host", to: p.from, full: 1 }));
        return;
      }
      conn = new Conn(lnk, "g", "host", p.from);
      conn._raw({ welcome: 1 });
      h.onConnection(conn);
    }, function (err) {
      if (!alive) return;
      if (err) { h.onError("Couldn't reach the game server. Check your connection."); return; }
      h.onReady(0);
    });
    return { destroy: function () { alive = false; if (conn) conn.close(); endLater(lnk); } };
  }

  // Guest listens on "g", talks on "h". Says hello until the host answers.
  function join(code, hint, h) {
    var id = "guest-" + rid(), alive = true, conn = null, lnk, hello = null, giveUp = null;
    function stop() { clearInterval(hello); clearTimeout(giveUp); }
    lnk = link(BASE + code, id, function (topic, data) {
      if (topic !== "g") return;
      var p = parse(data);
      if (!p || p.to !== id || p.from !== "host") return;
      if (conn) { conn._in(p); return; }
      if (!alive) return;
      if (p.full) { stop(); alive = false; endLater(lnk); h.onFull(); return; }
      if (p.welcome) {
        stop();
        conn = new Conn(lnk, "h", id, "host");
        conn.lastIn = p.s;
        h.onOpen(conn);
      }
    }, function (err) {
      if (!alive) return;
      if (err) { alive = false; h.onError("Couldn't reach the game server. Check your connection."); return; }
      var say = function () { lnk.publish("h", JSON.stringify({ from: id, to: "host", hello: 1 })); };
      say(); hello = setInterval(say, 1500);
      giveUp = setTimeout(function () { if (conn || !alive) return; stop(); alive = false; endLater(lnk); h.onNotFound(); }, HELLO_MS);
    });
    return { destroy: function () { alive = false; stop(); if (conn) conn.close(); endLater(lnk); } };
  }

  root.DeepCutNet = { host: host, join: join, BROKERS: [] };
})(this);

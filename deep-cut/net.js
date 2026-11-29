/* DEEP CUT 1v1 transport.
   Both players connect out to a public MQTT broker over secure WebSockets and swap
   messages through it. Nothing has to connect *in* to a phone or a home router, so it
   works on mobile data, school or office Wi-Fi and behind any NAT (plain WebRTC
   needs a relay server for those, which is why the old peer-to-peer link failed).

   DeepCutNet.host(code, { onReady(broker), onConnection(conn), onError(text) }) -> { destroy() }
   DeepCutNet.join(code, broker|null, { onOpen(conn), onNotFound(), onFull(), onError(text) }) -> { destroy() }
   conn: { open, send(msg), close(), on("data"|"close", fn) } */
(function (root) {
  "use strict";

  var BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
  var BASE = root.BANKASI_NET_BASE || "bankasi/deepcut/v3/";   // each game sets its own channel
  var PING_MS = 4000;     // heartbeat
  var LOST_MS = 30000;    // silence before we call the other player gone (covers a phone app-switch)
  var HELLO_MS = 6000;    // how long a joiner waits for the host on each server

  function rid() { return Math.random().toString(36).slice(2, 10); }
  function parse(buf) { try { var p = JSON.parse(buf.toString()); return p && typeof p === "object" ? p : null; } catch (e) { return null; } }

  // Connects to one broker. cb(err, client)
  function connect(index, clientId, cb) {
    if (!root.mqtt) { cb(new Error("no library")); return; }
    var done = false;
    var c = root.mqtt.connect(BROKERS[index], {
      clientId: clientId, clean: false, keepalive: 30, connectTimeout: 7000, reconnectPeriod: 2000, resubscribe: true
    });
    var t = setTimeout(function () { if (done) return; done = true; try { c.end(true); } catch (e) {} cb(new Error("timeout")); }, 8000);
    c.once("connect", function () { if (done) return; done = true; clearTimeout(t); cb(null, c); });
  }

  /* One link between the host and one guest, layered on a shared topic.
     Every packet carries from/to and a sequence number, so duplicates are dropped. */
  function Conn(client, outTopic, me, peer) {
    var self = this;
    this.client = client; this.out = outTopic; this.me = me; this.peer = peer;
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
    try { this.client.publish(this.out, JSON.stringify(obj), { qos: 1 }); } catch (e) {}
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

  function endLater(client) { if (client) setTimeout(function () { try { client.end(true); } catch (e) {} }, 400); }

  function host(code, h) {
    var id = "host-" + rid(), base = BASE + code, alive = true, client = null, conn = null;
    (function attempt(i) {
      if (i >= BROKERS.length) { h.onError("Couldn't reach the game server. Check your connection."); return; }
      connect(i, "dc-" + id, function (err, c) {
        if (!alive) { endLater(c); return; }
        if (err) { attempt(i + 1); return; }
        client = c;
        c.on("message", function (topic, buf) {
          var p = parse(buf);
          if (!p || typeof p.from !== "string" || p.to !== "host") return;
          if (conn && conn.open && p.from === conn.peer) { conn._in(p); return; }
          if (!p.hello) return;
          if (conn && conn.open) { // someone else is already in: tell this one the party is full
            c.publish(base + "/g", JSON.stringify({ from: "host", to: p.from, full: 1 }), { qos: 1 });
            return;
          }
          conn = new Conn(c, base + "/g", "host", p.from);
          conn._raw({ welcome: 1 });
          h.onConnection(conn);
        });
        c.subscribe(base + "/h", { qos: 1 }, function (e) {
          if (!alive) return;
          if (e) { h.onError("Couldn't open the party. Try again."); return; }
          h.onReady(i);
        });
      });
    })(0);
    return { destroy: function () { alive = false; if (conn) conn.close(); endLater(client); } };
  }

  function join(code, hint, h) {
    var id = "guest-" + rid(), base = BASE + code, alive = true, client = null, conn = null;
    var order = [];
    if (hint !== null && hint !== undefined && BROKERS[hint]) order.push(+hint);
    for (var b = 0; b < BROKERS.length; b++) if (order.indexOf(b) < 0) order.push(b);
    var reached = 0;
    (function attempt(k) {
      if (!alive) return;
      if (k >= order.length) { if (reached) h.onNotFound(); else h.onError("Couldn't reach the game server. Check your connection."); return; }
      connect(order[k], "dc-" + id, function (err, c) {
        if (!alive) { endLater(c); return; }
        if (err) { attempt(k + 1); return; }
        reached++;
        client = c;
        var timer = setTimeout(function () { if (conn) return; client = null; endLater(c); attempt(k + 1); }, HELLO_MS);
        c.on("message", function (topic, buf) {
          var p = parse(buf);
          if (!p || p.to !== id || p.from !== "host") return;
          if (conn) { conn._in(p); return; }
          if (p.full) { clearTimeout(timer); alive = false; endLater(c); h.onFull(); return; }
          if (p.welcome) {
            clearTimeout(timer);
            conn = new Conn(c, base + "/h", id, "host");
            conn.lastIn = p.s;
            h.onOpen(conn);
          }
        });
        c.subscribe(base + "/g", { qos: 1 }, function () {
          c.publish(base + "/h", JSON.stringify({ from: id, to: "host", hello: 1 }), { qos: 1 });
        });
      });
    })(0);
    return { destroy: function () { alive = false; if (conn) conn.close(); endLater(client); } };
  }

  root.DeepCutNet = { host: host, join: join, BROKERS: BROKERS };
})(this);

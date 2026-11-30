/* DEEP CUT 1v1 transport.
   Both players connect out to public MQTT brokers over secure WebSockets and swap
   messages through it. Nothing has to connect *in* to a phone or a home router, so it
   works on mobile data, school or office Wi-Fi and behind any NAT (plain WebRTC
   needs a relay server for those, which is why the old peer-to-peer link failed).

   DeepCutNet.host(code, { onReady(broker), onConnection(conn), onError(text) }) -> { destroy() }
   DeepCutNet.join(code, broker|null, { onOpen(conn), onNotFound(), onFull(), onError(text) }) -> { destroy() }
   conn: { open, send(msg), close(), on("data"|"close", fn) } */
(function (root) {
  "use strict";

  // Tried all at once; the first that answers wins. Order only matters for invite links, which
  // carry the host's server index (b=), so new servers go on the end. Two run on port 443, which
  // networks that block unusual ports (many phones, schools and offices) still let through.
  var BROKERS = [
    { url: "wss://broker.emqx.io:8084/mqtt" },
    { url: "wss://test.mosquitto.org:8081/mqtt" },
    { url: "wss://public.cloud.shiftr.io", username: "public", password: "public" },
    { url: "wss://broker.hivemq.com:8884/mqtt" }
  ];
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
    var B = BROKERS[index], opts = { clientId: clientId, clean: false, keepalive: 30, connectTimeout: 7000, reconnectPeriod: 2000, resubscribe: true };
    if (B.username) { opts.username = B.username; opts.password = B.password; }
    var c;
    try { c = root.mqtt.connect(B.url, opts); } catch (e) { cb(e); return; }
    var t = setTimeout(function () { if (done) return; done = true; try { c.end(true); } catch (e) {} cb(new Error("timeout")); }, 9000);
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
    var id = "host-" + rid(), base = BASE + code, alive = true, client = null, conn = null, failed = 0;
    if (!root.mqtt) { setTimeout(function () { h.onError("Couldn't load the game's connection code. Reload the page."); }, 0); return { destroy: function () {} }; }
    BROKERS.forEach(function (_, i) {
      connect(i, "dc-" + id, function (err, c) {
        if (!alive || client) { endLater(c); return; }       // another server already won
        if (err) { if (++failed === BROKERS.length) h.onError("Couldn't reach the game server. Check your connection."); return; }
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
    });
    return { destroy: function () { alive = false; if (conn) conn.close(); endLater(client); } };
  }

  // The joiner says hello on every server at once; only the host's server answers.
  function join(code, hint, h) {
    var id = "guest-" + rid(), base = BASE + code, alive = true, conn = null, clients = [], settled = 0, reached = 0;
    if (!root.mqtt) { setTimeout(function () { h.onError("Couldn't load the game's connection code. Reload the page."); }, 0); return { destroy: function () {} }; }
    function finishOne() { if (++settled === BROKERS.length && alive && !conn) { alive = false; if (reached) h.onNotFound(); else h.onError("Couldn't reach the game server. Check your connection."); } }
    function dropOthers(keep) { clients.forEach(function (c) { if (c !== keep) endLater(c); }); clients = keep ? [keep] : []; }
    BROKERS.forEach(function (_, i) {
      connect(i, "dc-" + id, function (err, c) {
        if (!alive || conn) { endLater(c); return; }
        if (err) { finishOne(); return; }
        reached++; clients.push(c);
        // the server the invite named gets a little longer, in case the host is slow to answer
        var timer = setTimeout(function () { if (conn) return; endLater(c); finishOne(); }, HELLO_MS + (i === hint ? 3000 : 0));
        c.on("message", function (topic, buf) {
          var p = parse(buf);
          if (!p || p.to !== id || p.from !== "host") return;
          if (conn) { if (conn.client === c) conn._in(p); return; }
          if (!alive) return;
          if (p.full) { clearTimeout(timer); alive = false; dropOthers(null); endLater(c); h.onFull(); return; }
          if (p.welcome) {
            clearTimeout(timer);
            conn = new Conn(c, base + "/h", id, "host");
            conn.lastIn = p.s;
            dropOthers(c);
            h.onOpen(conn);
          }
        });
        c.subscribe(base + "/g", { qos: 1 }, function () {
          c.publish(base + "/h", JSON.stringify({ from: id, to: "host", hello: 1 }), { qos: 1 });
        });
      });
    });
    return { destroy: function () { alive = false; if (conn) conn.close(); dropOthers(null); } };
  }

  root.DeepCutNet = { host: host, join: join, BROKERS: BROKERS };
})(this);

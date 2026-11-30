/* [play] on Cloudflare: serves the static site and runs the 1v1 relay at /relay.

   Each party is one Durable Object ("Room"), named after the game channel plus party code.
   A room just passes messages between everyone in it, numbered in order, and keeps the
   last few hundred so a phone that drops off for a moment can catch up.

   Two ways in, both on the site's own address and port 443:
   - WebSocket   GET  /relay?room=R&cid=C[&since=N&epoch=E]   (fast, the normal path)
   - Long-poll   POST /relay?room=R&cid=C  {since, epoch, wait, pub:[{t,d}]}
     for networks (school/office filters) that block WebSockets. */

const ROOM_RE = /^[\w\/-]{1,100}$/;
const CID_RE = /^[\w-]{1,40}$/;
const MAX_MSG = 16384;     // bytes per message
const KEEP = 400;          // messages kept for catch-up
const WAIT_MS = 20000;     // how long a long-poll waits for news

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/relay") {
      const room = url.searchParams.get("room") || "", cid = url.searchParams.get("cid") || "";
      if (!ROOM_RE.test(room) || !CID_RE.test(cid)) return new Response("bad request", { status: 400 });
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.epoch = Math.random().toString(36).slice(2, 10);   // changes if the room restarts
    this.seq = 0;
    this.buf = [];
    this.waiters = new Set();
  }

  async fetch(req) {
    const url = new URL(req.url), cid = url.searchParams.get("cid");

    if (req.headers.get("Upgrade") === "websocket") {
      const pair = new WebSocketPair(), client = pair[0], server = pair[1];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ cid });
      server.send(JSON.stringify({ epoch: this.epoch, s: this.seq }));
      const since = +url.searchParams.get("since");
      if (since > 0) this.since(url.searchParams.get("epoch") === this.epoch ? since : 0, cid).forEach(m => server.send(JSON.stringify(m)));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (req.method === "POST") {
      const text = await req.text();
      if (text.length > MAX_MSG * 8) return new Response("too big", { status: 413 });
      let b; try { b = JSON.parse(text); } catch (e) { return new Response("bad json", { status: 400 }); }
      (Array.isArray(b.pub) ? b.pub.slice(0, 50) : []).forEach(p => this.publish(cid, p));
      const head = { epoch: this.epoch, s: this.seq };
      if (typeof b.since !== "number" || b.since < 0) return json(Object.assign(head, { msgs: [] }));   // "from now on"
      const since = b.epoch === this.epoch ? b.since : 0;
      let out = this.since(since, cid);
      if (!out.length && b.wait) {
        await new Promise(res => {
          const done = () => { this.waiters.delete(done); clearTimeout(t); res(); };
          const t = setTimeout(done, WAIT_MS);
          this.waiters.add(done);
        });
        out = this.since(since, cid);
      }
      return json({ epoch: this.epoch, s: this.seq, msgs: out });
    }

    return new Response("relay", { status: 200 });
  }

  since(n, cid) { return this.buf.filter(m => m.s > n && m.c !== cid); }

  publish(cid, p) {
    if (!p || typeof p.t !== "string" || typeof p.d !== "string" || p.t.length > 20 || p.d.length > MAX_MSG) return;
    const m = { s: ++this.seq, c: cid, t: p.t, d: p.d };
    this.buf.push(m);
    if (this.buf.length > KEEP) this.buf.splice(0, this.buf.length - KEEP);
    const out = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.cid !== cid) { try { ws.send(out); } catch (e) {} }
    }
    for (const w of [...this.waiters]) w();
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== "string" || msg.length > MAX_MSG + 200) return;
    let p; try { p = JSON.parse(msg); } catch (e) { return; }
    const a = ws.deserializeAttachment();
    if (a) this.publish(a.cid, p);
  }

  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code); } catch (e) {} }
  webSocketError(ws) { try { ws.close(1011); } catch (e) {} }
}

function json(o) { return new Response(JSON.stringify(o), { headers: { "content-type": "application/json", "cache-control": "no-store" } }); }

/* Snap Shot. A shape flashes up, disappears, and you redraw it from memory in the same spot.
   The score (0–100) compares your lines with the shape both ways: how much of the shape you
   covered, and how much of your drawing sits on the shape. Shapes get harder and show for less
   time each round. Solo: 5 shapes, best total saved. 1v1: higher score takes the round. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var SOLO_ROUNDS = 5, DRAW_MS = 9000;
  var pad = $("pad"), canvas = $("canvas"), ctx = canvas.getContext("2d");

  var K = Kit({
    id: "snapshot", title: "Snap Shot", share: "Out-draw me at Snap Shot.",
    partyText: "You both see the same shape for the same moment. Whoever redraws it closest takes the round.",
    rules: [
      "A shape flashes up for a couple of seconds. Remember where it is and what it looks like.",
      "When it disappears, draw it in the same spot. You can use several strokes, and Redo starts again.",
      "Press Done (or wait for the clock). Your score out of 100 says how close you got: shape, size and position all count.",
      "Each round the shapes get trickier and show for less time. Solo: 5 shapes. 1v1: the higher score takes the round."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[3, "Best of 3"], [5, "Best of 5"], [7, "Best of 7"]], value: 5 }],
    onPrepare: function (r) { stop(); G.phase = "idle"; G.strokes = []; G.round = r.round; G.mine = null; G.theirs = null; G.theirsDone = false; redraw(); render(); setButtons(); msg("Round " + r.round, "Get ready…"); note("Get ready…"); renderVersus(); },
    onRound: function (r) { G.kind = "multi"; play(r.seed, r.round - 1); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "done") { if (m.id !== K.me) G.theirsDone = true; renderVersus(); }
      if (m.t === "reveal") { G.theirs = m.d[K.opp] || null; G.reveal = m.d; drawResult(); renderVersus(); }
    },
    onEnd: function () { stop(true); },
    onLeave: function () { soloReset(); }
  });

  var G = { phase: "idle", round: 0, total: 0, scores: [], best: K.store("snapshot-best") || 0, shape: null, strokes: [], cur: null, timers: [], raf: 0, mine: null, theirs: null, kind: "solo" };

  /* ---------- shapes (unit coords, -1..1) ---------- */
  function poly(n, r0, r1, rot) { var p = []; for (var i = 0; i <= n; i++) { var a = rot + i / n * Math.PI * 2, r = i % 2 && r1 !== undefined ? r1 : r0; p.push([Math.cos(a) * r, Math.sin(a) * r]); } return p; }
  function circle() { return poly(64, 1, undefined, 0); }
  function catmull(pts, closed) {
    var out = [], n = pts.length, P = function (i) { return closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]; };
    for (var i = 0; i < (closed ? n : n - 1); i++) {
      var p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      for (var t = 0; t < 1; t += .1) {
        var t2 = t * t, t3 = t2 * t;
        out.push([0, 1].map(function (k) { return .5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3); }));
      }
    }
    out.push(closed ? out[0] : pts[n - 1]); return out;
  }
  var SHAPES = {
    circle: function () { return [circle()]; },
    triangle: function () { return [poly(3, 1, undefined, -Math.PI / 2)]; },
    square: function () { return [poly(4, 1, undefined, Math.PI / 4)]; },
    star: function () { return [poly(10, 1, .45, -Math.PI / 2)]; },
    heart: function () { var p = []; for (var i = 0; i <= 64; i++) { var t = i / 64 * Math.PI * 2; p.push([16 * Math.pow(Math.sin(t), 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17]); } return [p]; },
    wave: function () { var p = []; for (var i = 0; i <= 48; i++) { var x = -1 + i / 24; p.push([x, Math.sin(x * Math.PI * 1.5) * .45]); } return [p]; },
    zigzag: function (r) { var n = 4 + Math.floor(r() * 3), p = []; for (var i = 0; i <= n; i++) p.push([-1 + 2 * i / n, i % 2 ? .5 : -.5]); return [p]; },
    spiral: function () { var p = []; for (var i = 0; i <= 90; i++) { var t = i / 90 * Math.PI * 4.4, r = .08 + t / (Math.PI * 4.4) * .92; p.push([Math.cos(t) * r, Math.sin(t) * r]); } return [p]; },
    house: function () { return [[[-.8, 1], [-.8, -.1], [0, -.9], [.8, -.1], [.8, 1], [-.8, 1]]]; },
    arrow: function () { return [[[-1, 0], [.95, 0]], [[.4, -.5], [.95, 0], [.4, .5]]]; },
    bolt: function () { return [[[.25, -1], [-.45, .1], [.1, .1], [-.25, 1], [.55, -.2], [0, -.2], [.25, -1]]]; },
    hexagon: function () { return [poly(6, 1, undefined, 0)]; },
    blob: function (r) { var n = 6, p = []; for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2, rr = .55 + r() * .45; p.push([Math.cos(a) * rr, Math.sin(a) * rr]); } return [catmull(p, true)]; },
    squiggle: function (r) { var p = []; for (var i = 0; i < 5; i++) p.push([-1 + i / 2, (r() - .5) * 1.6]); return [catmull(p, false)]; },
    jagged: function (r) { var n = 6 + Math.floor(r() * 2), p = []; for (var i = 0; i <= n; i++) { var a = i / n * Math.PI * 2, rr = i === n ? null : .45 + r() * .55; p.push(rr === null ? p[0] : [Math.cos(a) * rr, Math.sin(a) * rr]); } return [p]; },
    eye: function () { var top = [], bot = []; for (var i = 0; i <= 32; i++) { var x = -1 + i / 16; top.push([x, -Math.cos(x * Math.PI / 2) * .55]); bot.push([x, Math.cos(x * Math.PI / 2) * .55]); } return [top, bot, poly(40, .3, undefined, 0)]; },
    target: function () { return [circle(), poly(48, .5, undefined, 0)]; },
    flag: function () { return [[[-.7, 1], [-.7, -1], [.8, -.6], [-.7, -.15]]]; },
    moon: function () { var p = []; for (var i = 0; i <= 40; i++) { var a = -Math.PI * .8 + i / 40 * Math.PI * 1.6; p.push([Math.cos(a), Math.sin(a)]); } for (i = 40; i >= 0; i--) { a = -Math.PI * .62 + i / 40 * Math.PI * 1.24; p.push([Math.cos(a) * .85 + .35, Math.sin(a) * .85]); } return [p]; }
  };
  var POOLS = [
    ["circle", "triangle", "square", "star", "heart"],
    ["star", "heart", "wave", "house", "arrow", "hexagon", "triangle"],
    ["zigzag", "spiral", "bolt", "house", "arrow", "flag", "moon"],
    ["spiral", "bolt", "blob", "eye", "target", "moon", "zigzag"],
    ["blob", "squiggle", "jagged", "eye", "spiral", "bolt"],
    ["squiggle", "jagged", "blob", "combo"]
  ];
  function makeShape(seed, level) {
    var r = Kit.rng(seed), pool = POOLS[Math.min(level, POOLS.length - 1)], name = pool[Math.floor(r() * pool.length)];
    var strokes;
    if (name === "combo") { var a = SHAPES[["square", "circle", "triangle"][Math.floor(r() * 3)]](r), b = SHAPES[["star", "heart", "circle"][Math.floor(r() * 3)]](r); strokes = a.concat(b.map(function (s) { return s.map(function (p) { return [p[0] * .45, p[1] * .45]; }); })); }
    else strokes = SHAPES[name](r);
    var rot = name === "circle" || name === "target" ? 0 : (r() - .5) * (level < 2 ? .8 : 2.4), s = .3 + r() * .08, cx = .5 + (r() - .5) * .16, cy = .5 + (r() - .5) * .16;
    var c = Math.cos(rot), sn = Math.sin(rot);
    return { name: name, strokes: strokes.map(function (st) { return st.map(function (p) { return [cx + s * (p[0] * c - p[1] * sn), cy + s * (p[0] * sn + p[1] * c)]; }); }), show: Math.max(1300, 2700 - level * 260) };
  }

  /* ---------- scoring ---------- */
  function resample(strokes, step) {
    var out = [];
    strokes.forEach(function (st) {
      if (st.length === 1) { out.push(st[0]); return; }
      for (var i = 1; i < st.length; i++) {
        var a = st[i - 1], b = st[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / step));
        for (var k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
      out.push(st[st.length - 1]);
    });
    return out;
  }
  function meanNearest(A, B) {
    var sum = 0;
    for (var i = 0; i < A.length; i++) { var best = 9; for (var j = 0; j < B.length; j++) { var d = (A[i][0] - B[j][0]) * (A[i][0] - B[j][0]) + (A[i][1] - B[j][1]) * (A[i][1] - B[j][1]); if (d < best) best = d; } sum += Math.sqrt(best); }
    return sum / A.length;
  }
  function score(target, drawn) {
    var T = resample(target, .01), D = resample(drawn, .01);
    if (D.length < 4) return 0;
    var d = .6 * meanNearest(T, D) + .4 * meanNearest(D, T);
    return Math.round(100 * Math.pow(Math.max(0, 1 - d / .16), 1.5));
  }
  function verdict(s) { return s >= 92 ? "Photographic." : s >= 82 ? "Sharp eye." : s >= 68 ? "Nice." : s >= 50 ? "Close-ish." : s >= 30 ? "Hmm, abstract." : "Bold choice."; }

  /* ---------- drawing ---------- */
  var W = 0;
  function size() {
    var r = pad.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    W = r.width; canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); redraw();
  }
  function line(strokes, color, w, glow) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = "round";
    if (glow) { ctx.shadowColor = "rgba(201,220,246,.9)"; ctx.shadowBlur = 18; }
    strokes.forEach(function (st) {
      ctx.beginPath(); st.forEach(function (p, i) { var x = p[0] * W, y = p[1] * W; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      if (st.length === 1) ctx.lineTo(st[0][0] * W + .1, st[0][1] * W);
      ctx.stroke();
    });
    ctx.restore();
  }
  function redraw() {
    ctx.clearRect(0, 0, W, W);
    if (G.phase === "show") line(G.shape.strokes, "#f4f3ef", W * .016, true);
    else if (G.phase === "draw") line(G.strokes, "#f4f3ef", W * .014);
    else if (G.phase === "result") drawResultLines();
  }
  function drawResultLines() {
    line(G.shape.strokes, "rgba(244,243,239,.32)", W * .03);
    if (G.theirs) line(unpack(G.theirs.pts), "#9fb4c9", W * .011);
    line(G.strokes, "#f4f3ef", W * .012);
  }
  function drawResult() { if (G.phase === "result") redraw(); }
  function pack(strokes) {
    return strokes.slice(0, 10).map(function (st) { var step = Math.max(1, Math.ceil(st.length / 70)); return st.filter(function (_, i) { return i % step === 0 || i === st.length - 1; }).map(function (p) { return [Math.round(p[0] * 1000), Math.round(p[1] * 1000)]; }); });
  }
  function unpack(strokes) { return (strokes || []).map(function (st) { return st.map(function (p) { return [p[0] / 1000, p[1] / 1000]; }); }); }

  /* ---------- a round ---------- */
  function later(fn, ms) { G.timers.push(setTimeout(fn, ms)); }
  function stop(keep) { G.timers.forEach(clearTimeout); G.timers = []; cancelAnimationFrame(G.raf); $("clock").classList.remove("on", "low"); pad.classList.remove("drawing"); if (!keep && G.phase !== "result") G.phase = "idle"; }
  function msg(big, small) { var m = $("padMsg"); if (!big) { m.hidden = true; return; } m.hidden = false; m.querySelector("b").textContent = big; m.querySelector("span").textContent = small || ""; }
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function clock(ms, done) {
    var c = $("clock"), circ = c.querySelector("circle"), t0 = performance.now();
    c.classList.add("on"); c.classList.remove("low");
    cancelAnimationFrame(G.raf);
    (function f(now) {
      var left = Math.max(0, 1 - (now - t0) / ms);
      circ.style.strokeDashoffset = String(100 - left * 100);
      c.classList.toggle("low", left < .25);
      if (left > 0) G.raf = requestAnimationFrame(f);
    })(t0);
    later(function () { cancelAnimationFrame(G.raf); c.classList.remove("on"); if (done) done(); }, ms);   // a timer, so a hidden tab still moves on
  }
  function play(seed, level) {
    stop(); G.shape = makeShape(seed, level); G.strokes = []; G.mine = null; G.theirs = null; G.theirsDone = false;
    G.phase = "show"; msg(null); redraw(); render();
    note("Remember it…"); setButtons();
    clock(G.shape.show, function () {
      G.phase = "draw"; redraw(); pad.classList.add("drawing"); note("Draw it from memory"); setButtons();
      clock(DRAW_MS, function () { if (G.phase === "draw") finish(); });
    });
  }
  function finish() {
    if (G.phase !== "draw") return;
    stop(true); G.phase = "result";
    var s = score(G.shape.strokes, G.strokes);
    G.mine = { score: s, pts: pack(G.strokes) };
    redraw(); setButtons();
    if (G.kind === "multi") { note("You scored " + s + ". Waiting for " + K.oppName() + "…"); K.send({ t: "done", score: s, pts: G.mine.pts }); renderVersus(); return; }
    G.scores.push(s); G.total += s; render();
    note(s + " · " + verdict(s), s >= 68 ? "good" : "");
    if (G.round >= SOLO_ROUNDS) {
      var best = G.total > G.best; if (best) { G.best = G.total; K.store("snapshot-best", G.total); }
      later(function () {
        K.overlay({ kicker: SOLO_ROUNDS + " shapes", title: G.total + " / " + SOLO_ROUNDS * 100, text: G.scores.join(" · ") + (best ? ". A new best!" : ". Your best: " + G.best + "."),
          actions: [["Play again", true, function () { K.closeOverlay(); soloReset(); next(); }], ["Challenge a friend", false, function () { K.closeOverlay(); soloReset(); K.openParty(); }]] });
      }, 1400);
    }
  }
  function next() { if (K.multi()) return; if (G.round >= SOLO_ROUNDS) soloReset(); G.kind = "solo"; G.round++; play(Math.floor(Math.random() * 4294967295), G.round - 1); }
  function soloReset() { stop(); G.kind = "solo"; G.phase = "idle"; G.round = 0; G.total = 0; G.scores = []; G.strokes = []; redraw(); render(); msg("Snap Shot", "Look closely. Then draw it."); note("A shape will flash up for a moment."); setButtons(); }

  function setButtons() {
    var go = $("goBtn"), lbl = $("goLabel");
    $("clearBtn").disabled = G.phase !== "draw" || !G.strokes.length;
    if (G.phase === "draw") { go.disabled = !G.strokes.length; lbl.textContent = "Done"; }
    else if (G.phase === "show") { go.disabled = true; lbl.textContent = "Done"; }
    else if (K.multi()) { go.disabled = true; lbl.textContent = "Done"; }
    else { go.disabled = false; lbl.textContent = G.phase === "result" ? (G.round >= SOLO_ROUNDS ? "Play again" : "Next shape") : "Start"; }
  }

  /* ---------- input ---------- */
  function pt(e) { var r = canvas.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; }
  canvas.addEventListener("pointerdown", function (e) {
    if (G.phase !== "draw") return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    G.cur = [pt(e)]; G.strokes.push(G.cur); redraw(); setButtons();
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!G.cur || G.phase !== "draw") return;
    var p = pt(e), last = G.cur[G.cur.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > .004) { G.cur.push(p); redraw(); }
  });
  function up() { G.cur = null; }
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  pad.addEventListener("touchstart", function (e) { e.preventDefault(); }, { passive: false });
  pad.addEventListener("touchmove", function (e) { e.preventDefault(); }, { passive: false });

  $("goBtn").addEventListener("click", function () { if (G.phase === "draw") finish(); else if (!K.multi() && (G.phase === "idle" || G.phase === "result")) next(); });
  $("clearBtn").addEventListener("click", function () { if (G.phase !== "draw") return; G.strokes = []; redraw(); setButtons(); });
  $("raceBtn").addEventListener("click", function () { soloReset(); K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });
  window.addEventListener("resize", size);
  if (window.ResizeObserver) new ResizeObserver(function () { size(); }).observe(pad);

  /* ---------- 1v1 referee (host) ---------- */
  function referee(from, m) {
    if (m.t !== "done" || K.decided) return;
    if (!G.ref || G.ref.round !== K.round) G.ref = { round: K.round, d: {} };
    var R = G.ref; if (R.d[from]) return;
    R.d[from] = { score: Math.max(0, Math.min(100, m.score | 0)), pts: Array.isArray(m.pts) ? m.pts.slice(0, 10) : [] };
    K.broadcast({ t: "done", id: from });
    var other = from === K.me ? K.opp : K.me;
    if (!R.d[other]) { clearTimeout(R.timer); R.timer = setTimeout(function () { if (!K.decided && R.round === K.round) decide(R); }, 15000); return; }
    clearTimeout(R.timer); decide(R);
  }
  function decide(R) {
    var a = R.d[K.me] || { score: 0, pts: [] }, b = R.d[K.opp] || { score: 0, pts: [] };
    var d = {}; d[K.me] = a; d[K.opp] = b;
    K.broadcast({ t: "reveal", d: d });
    var win = a.score > b.score ? K.me : b.score > a.score ? K.opp : null;
    K.endRound(win, { text: K.names[K.me] + " " + a.score + " · " + K.names[K.opp] + " " + b.score, delay: 1600 });
  }

  /* ---------- header ---------- */
  function render() {
    var multi = K.multi();
    $("title").textContent = G.round ? (multi ? "Round " + G.round : "Shape " + G.round + " of " + SOLO_ROUNDS) : "Snap Shot";
    $("kicker").textContent = multi ? "1v1" : G.best ? "Best " + G.best + " / " + SOLO_ROUNDS * 100 : SOLO_ROUNDS + " shapes";
    $("total").textContent = multi ? "1v1" : String(G.total);
  }
  function renderVersus() {
    if (!K.multi()) return;
    var me = G.mine ? String(G.mine.score) : G.phase === "draw" ? "drawing" : "";
    var opp = G.theirs ? String(G.theirs.score) : G.theirsDone ? "done" : "";
    K.versus($("versus"), { me: me, opp: opp, meDone: !!G.mine, oppDone: !!G.theirs || G.theirsDone });
  }

  window.__snap = { G: G, score: score, makeShape: makeShape };
  size(); soloReset();
})();

/* Deep Cut underground: draws the cross-section of the earth as one SVG.
   Wavy strata, roots and pebbles near the surface, rock bands with fossils, cracked
   bedrock, caves with stalactites and crystals, old mine tunnels with timber and
   lanterns, then magma veins glowing towards the bottom.
   Seeded, so everyone sees the same ground. */
(function () {
  "use strict";

  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function f1(n) { return Math.round(n * 10) / 10; }

  // [start metres, fill, wave amplitude px, kind]
  var LAYERS = [
    [0,    "#4a3a2c", 2,  "topsoil"],
    [24,   "#6b5541", 4,  "subsoil"],
    [60,   "#8a6a4c", 6,  "clay"],
    [115,  "#a48d6c", 7,  "sand"],
    [150,  "#6d665c", 6,  "shale"],
    [180,  "#9c958a", 8,  "lime"],
    [222,  "#7c705f", 8,  "sand"],
    [262,  "#5a5650", 14, "bedrock"],
    [1000, "#3d3b38", 26, "caverns"],
    [2500, "#2e2c2a", 22, "mines"],
    [4500, "#2b221d", 30, "furnace"],
    [6850, "#3b1c10", 34, "magma"]
  ];

  function build(W, PX, WORLD_M) {
    var R = rng(20261128);
    var H = Math.round(WORLD_M * PX);
    var out = [];
    var glow = [];
    var y = function (m) { return m * PX; };
    var between = function (a, b) { return a + R() * (b - a); };
    var away = function (x, pad) { return Math.abs(x - W / 2) > pad; }; // keep the drill shaft clear

    function wave(base, amp, seed) {
      var pts = [], ph = seed * 1.7, ph2 = seed * 0.6;
      for (var x = -20; x <= W + 40; x += 40) {
        var yy = base + Math.sin(x / 170 + ph) * amp + Math.sin(x / 63 + ph2) * amp * 0.35;
        pts.push(f1(x) + "," + f1(yy));
      }
      return pts;
    }

    out.push('<defs>' +
      '<linearGradient id="dkDarken" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".35" stop-color="#000" stop-opacity=".18"/>' +
        '<stop offset=".8" stop-color="#000" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity=".2"/></linearGradient>' +
      '<linearGradient id="dkCrystal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#cfe2f5"/><stop offset="1" stop-color="#6d8fb5"/></linearGradient>' +
      '<linearGradient id="dkGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1d98a"/><stop offset="1" stop-color="#a8822f"/></linearGradient>' +
      '<linearGradient id="dkMagma" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b1c10"/><stop offset=".35" stop-color="#7a2a10"/><stop offset=".7" stop-color="#c4461a"/><stop offset="1" stop-color="#f08a3a"/></linearGradient>' +
      '<filter id="dkGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>' +
      '<filter id="dkSoft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>' +
      '</defs>');

    // strata, painted top to bottom, each to the floor
    LAYERS.forEach(function (L, i) {
      var top = i === 0 ? ["-20,0", f1(W + 40) + ",0"] : wave(y(L[0]), L[2], i + 1);
      out.push('<path d="M' + top.join(" L") + " L" + (W + 40) + "," + H + " L-20," + H + 'Z" fill="' + L[1] + '"/>');
      // a thin lighter seam along each boundary
      if (i) out.push('<polyline points="' + top.join(" ") + '" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="1.5"/>');
    });
    out.push('<rect x="-20" y="' + y(LAYERS[LAYERS.length - 1][0]) + '" width="' + (W + 40) + '" height="' + (H - y(LAYERS[LAYERS.length - 1][0])) + '" fill="url(#dkMagma)" opacity=".85"/>');

    function band(m0, m1) { return [y(m0) + 6, y(m1) - 6]; }

    // rock bands inside the deep zones so the stone never looks flat
    [[270, 1000, 60, 140], [1000, 2500, 110, 240], [2500, 4500, 120, 260], [4500, 6850, 140, 280]].forEach(function (z, zi) {
      var m = z[0] + between(20, 60), k = 0;
      while (m < z[1] - 30) {
        var h = between(z[2], z[3]) * 0.45, top = wave(y(m), between(6, 20), m * .01 + zi), bot = wave(y(Math.min(m + h, z[1] - 10)), between(6, 20), m * .013 + zi + 3).reverse();
        var fill = k % 2 ? "rgba(0,0,0,.16)" : (zi === 3 ? "rgba(120,45,20,.12)" : "rgba(255,255,255,.04)");
        out.push('<path d="M' + top.join(" L") + " L" + bot.join(" L") + 'Z" fill="' + fill + '"/>');
        m += between(z[2], z[3]); k++;
      }
    });

    // grass tufts on the surface (charcoal, like the rig) and roots below
    for (var gx = 0; gx < W; gx += between(6, 16)) {
      if (!away(gx, 70)) continue;
      var h = between(3, 8);
      out.push('<path d="M' + f1(gx) + ',0 l' + f1(between(-2, 2)) + ',' + f1(-h) + ' M' + f1(gx + 2) + ',0 l' + f1(between(-1, 3)) + ',' + f1(-h * 0.7) + '" stroke="#151515" stroke-width="1.2" stroke-linecap="round"/>');
    }
    for (var r = 0; r < W / 28; r++) {
      var rx = between(0, W); if (!away(rx, 60)) continue;
      var len = between(10, 34), sway = between(-10, 10);
      out.push('<path d="M' + f1(rx) + ',1 q' + f1(sway) + ',' + f1(len * .5) + ' ' + f1(sway * .4) + ',' + f1(len) + ' M' + f1(rx + sway * .3) + ',' + f1(len * .45) + ' q' + f1(sway * .6 + 5) + ',' + f1(len * .2) + ' ' + f1(sway + 8) + ',' + f1(len * .45) + '" fill="none" stroke="#2a1f16" stroke-width="' + f1(between(.8, 1.8)) + '" stroke-linecap="round"/>');
    }

    // pebbles through soil and clay
    function pebbles(m0, m1, n, colors) {
      var b = band(m0, m1);
      for (var i = 0; i < n; i++) {
        var px = between(0, W), py = between(b[0], b[1]);
        out.push('<ellipse cx="' + f1(px) + '" cy="' + f1(py) + '" rx="' + f1(between(1.5, 6)) + '" ry="' + f1(between(1.2, 4)) + '" fill="' + colors[Math.floor(R() * colors.length)] + '" transform="rotate(' + Math.round(between(0, 180)) + ' ' + f1(px) + ' ' + f1(py) + ')"/>');
      }
    }
    pebbles(4, 24, W / 18, ["#3a2d22", "#6b5541", "#7f6a55"]);
    pebbles(24, 60, W / 12, ["#8a7158", "#4f3f30", "#9b8466", "#5e4b39"]);
    pebbles(60, 115, W / 10, ["#a7815e", "#6e5038", "#b79677", "#7d5c40"]);

    // worm burrows in the clay
    for (var w = 0; w < W / 120; w++) {
      var wx = between(0, W), wy = between(y(64), y(110));
      out.push('<path d="M' + f1(wx) + ',' + f1(wy) + ' c 10,-6 18,6 28,0 s 18,6 26,0" fill="none" stroke="rgba(40,25,15,.45)" stroke-width="2.4" stroke-linecap="round"/>');
    }

    // fine bedding lines in the rock bands
    [[115, 262, "rgba(255,255,255,.07)"], [150, 180, "rgba(0,0,0,.2)"]].forEach(function (s, k) {
      for (var m = s[0] + 5; m < s[1] - 3; m += between(4, 9)) {
        out.push('<polyline points="' + wave(y(m), between(3, 7), m * 0.13 + k).join(" ") + '" fill="none" stroke="' + s[2] + '" stroke-width="1"/>');
      }
    });

    // fossils: ammonite spirals and a few shells in the limestone and sandstone
    function ammonite(cx, cy, size, rot) {
      var d = "", turns = 3.2, steps = 60;
      for (var i = 0; i <= steps; i++) {
        var t = i / steps * turns * Math.PI * 2, rad = size * (0.08 + 0.92 * i / steps);
        d += (i ? " L" : "M") + f1(cx + Math.cos(t + rot) * rad) + "," + f1(cy + Math.sin(t + rot) * rad);
      }
      var ribs = "";
      for (var j = 0; j < 14; j++) {
        var a = j / 14 * Math.PI * 2 + rot;
        ribs += "M" + f1(cx + Math.cos(a) * size * .55) + "," + f1(cy + Math.sin(a) * size * .55) + " L" + f1(cx + Math.cos(a) * size) + "," + f1(cy + Math.sin(a) * size) + " ";
      }
      out.push('<g opacity=".55"><circle cx="' + f1(cx) + '" cy="' + f1(cy) + '" r="' + f1(size) + '" fill="rgba(255,255,255,.08)"/><path d="' + d + '" fill="none" stroke="#e9e2d2" stroke-width="1.3"/><path d="' + ribs + '" stroke="#e9e2d2" stroke-width=".7"/></g>');
    }
    for (var fo = 0; fo < Math.max(3, W / 260); fo++) {
      var fx = between(30, W - 30); if (!away(fx, 90)) continue;
      ammonite(fx, between(y(120), y(255)), between(7, 14), between(0, 6.28));
    }
    // a buried bone or two
    for (var bo = 0; bo < 2; bo++) {
      var bx = between(40, W - 80); if (!away(bx, 120)) bx = W * (bo ? .82 : .14);
      var by = between(y(185), y(215)), bl = between(26, 44), ang = between(-25, 25);
      out.push('<g transform="rotate(' + f1(ang) + ' ' + f1(bx) + ' ' + f1(by) + ')" fill="#e3dccb" opacity=".6"><rect x="' + f1(bx) + '" y="' + f1(by - 2) + '" width="' + f1(bl) + '" height="4" rx="2"/><circle cx="' + f1(bx) + '" cy="' + f1(by - 3) + '" r="3.2"/><circle cx="' + f1(bx) + '" cy="' + f1(by + 3) + '" r="3.2"/><circle cx="' + f1(bx + bl) + '" cy="' + f1(by - 3) + '" r="3.2"/><circle cx="' + f1(bx + bl) + '" cy="' + f1(by + 3) + '" r="3.2"/></g>');
    }

    // bedrock: speckled granite and cracks
    function speckles(m0, m1, n, colors, rMax) {
      for (var i = 0; i < n; i++) {
        out.push('<circle cx="' + f1(between(0, W)) + '" cy="' + f1(between(y(m0), y(m1))) + '" r="' + f1(between(.6, rMax)) + '" fill="' + colors[Math.floor(R() * colors.length)] + '"/>');
      }
    }
    speckles(270, 1000, W / 3, ["#7a756d", "#3f3c38", "#8d8880", "#2f2d2a", "#a19c93"], 2.2);
    function cracks(m0, m1, n, col) {
      for (var i = 0; i < n; i++) {
        var cx = between(0, W), cy = between(y(m0), y(m1)), pts = [f1(cx) + "," + f1(cy)];
        var segs = 3 + Math.floor(R() * 4);
        for (var s = 0; s < segs; s++) { cx += between(-16, 16); cy += between(8, 22); pts.push(f1(cx) + "," + f1(cy)); }
        out.push('<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + col + '" stroke-width="' + f1(between(.8, 1.8)) + '" stroke-linejoin="round"/>');
      }
    }
    cracks(280, 1000, W / 22, "rgba(0,0,0,.35)");

    // caverns: hollow pockets with stalactites, stalagmites and crystal clusters
    function blob(cx, cy, rw, rh) {
      var pts = [], n = 16;
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2, k = between(.8, 1.12);
        pts.push(f1(cx + Math.cos(a) * rw * k) + "," + f1(cy + Math.sin(a) * rh * k));
      }
      return pts;
    }
    function crystals(cx, cy, scale, up) {
      var g = '<g filter="url(#dkGlow)" opacity=".95">';
      var n = 3 + Math.floor(R() * 3);
      for (var i = 0; i < n; i++) {
        var a = between(-38, 38), h = between(14, 30) * scale, w = between(4, 7) * scale;
        var dir = up ? -1 : 1;
        g += '<polygon points="' + f1(cx - w / 2) + ',' + f1(cy) + ' ' + f1(cx + w / 2) + ',' + f1(cy) + ' ' + f1(cx + w / 2) + ',' + f1(cy + dir * h * .7) + ' ' + f1(cx) + ',' + f1(cy + dir * h) + ' ' + f1(cx - w / 2) + ',' + f1(cy + dir * h * .7) + '" fill="url(#dkCrystal)" transform="rotate(' + f1(a) + ' ' + f1(cx) + ' ' + f1(cy) + ')"/>';
      }
      glow.push(g + '</g>');
    }
    for (var c = 0; c < Math.max(5, W / 150); c++) {
      var ccx = between(40, W - 40);
      if (!away(ccx, 150)) continue;
      var ccy = between(y(1080), y(2420)), rw = between(50, 120), rh = between(22, 46);
      out.push('<polygon points="' + blob(ccx, ccy, rw, rh).join(" ") + '" fill="#141312"/>');
      for (var s1 = 0; s1 < 6; s1++) {
        var sx = ccx + between(-rw * .7, rw * .7), sl = between(8, rh * .9), sw = between(3, 7);
        out.push('<polygon points="' + f1(sx - sw) + ',' + f1(ccy - rh * .8) + ' ' + f1(sx + sw) + ',' + f1(ccy - rh * .8) + ' ' + f1(sx) + ',' + f1(ccy - rh * .8 + sl) + '" fill="#3d3b38"/>');
        var gx2 = ccx + between(-rw * .6, rw * .6), gl = between(6, rh * .7);
        out.push('<polygon points="' + f1(gx2 - sw) + ',' + f1(ccy + rh * .8) + ' ' + f1(gx2 + sw) + ',' + f1(ccy + rh * .8) + ' ' + f1(gx2) + ',' + f1(ccy + rh * .8 - gl) + '" fill="#4a4743"/>');
      }
      if (R() < .75) crystals(ccx + between(-rw * .4, rw * .4), ccy + rh * .78, between(.8, 1.3), true);
    }
    // loose crystal geodes in the rock
    for (var gc = 0; gc < W / 220; gc++) {
      var gxx = between(20, W - 20); if (!away(gxx, 110)) continue;
      var gyy = between(y(1100), y(2450));
      out.push('<ellipse cx="' + f1(gxx) + '" cy="' + f1(gyy) + '" rx="16" ry="11" fill="#1d1c1b"/>');
      crystals(gxx, gyy + 6, .6, true);
    }
    speckles(1000, 2500, W / 4, ["#55514b", "#2a2826", "#68645d"], 1.8);
    cracks(1000, 2500, W / 30, "rgba(0,0,0,.4)");

    // the mines: tunnels with timber frames, rails, lanterns, ore veins
    for (var t = 0; t < Math.max(7, W / 150); t++) {
      var tw = between(160, 340), tx = between(-60, W - tw + 60), ty = between(y(2600), y(4400));
      if (tx < W / 2 + 60 && tx + tw > W / 2 - 60) { if (R() < .5) tx = W / 2 + 80; else tx = W / 2 - 80 - tw; }
      var th = 30;
      out.push('<rect x="' + f1(tx) + '" y="' + f1(ty) + '" width="' + f1(tw) + '" height="' + th + '" rx="6" fill="#121110"/>');
      out.push('<line x1="' + f1(tx + 4) + '" y1="' + f1(ty + th - 4) + '" x2="' + f1(tx + tw - 4) + '" y2="' + f1(ty + th - 4) + '" stroke="#77706a" stroke-width="1.6"/>');
      for (var px2 = tx + 18; px2 < tx + tw - 10; px2 += 46) {
        out.push('<rect x="' + f1(px2) + '" y="' + f1(ty + 2) + '" width="5" height="' + (th - 2) + '" fill="#6b4a2b"/><rect x="' + f1(px2 - 8) + '" y="' + f1(ty + 1) + '" width="21" height="5" fill="#7c5634"/>');
      }
      var lx = tx + tw * between(.25, .75);
      glow.push('<g><circle cx="' + f1(lx) + '" cy="' + f1(ty + 10) + '" r="14" fill="#f2c66b" opacity=".25" filter="url(#dkSoft)"/><circle cx="' + f1(lx) + '" cy="' + f1(ty + 10) + '" r="2.6" fill="#ffe2a0"/></g>');
      if (R() < .6) { // a mine cart
        var mx = tx + tw * between(.15, .6);
        out.push('<path d="M' + f1(mx) + ',' + f1(ty + th - 16) + ' h22 l-3,10 h-16 z" fill="#4c4741"/><circle cx="' + f1(mx + 6) + '" cy="' + f1(ty + th - 5) + '" r="2.2" fill="#2a2725"/><circle cx="' + f1(mx + 16) + '" cy="' + f1(ty + th - 5) + '" r="2.2" fill="#2a2725"/>');
      }
    }
    // vertical shafts with ladders between levels
    for (var vs = 0; vs < Math.max(3, W / 400); vs++) {
      var sx2 = between(30, W - 30); if (!away(sx2, 130)) continue;
      var sy = between(y(2600), y(4100)), sh = between(140, 320);
      out.push('<rect x="' + f1(sx2) + '" y="' + f1(sy) + '" width="22" height="' + f1(sh) + '" rx="3" fill="#121110"/>');
      out.push('<path d="M' + f1(sx2 + 6) + ',' + f1(sy) + ' v' + f1(sh) + ' M' + f1(sx2 + 16) + ',' + f1(sy) + ' v' + f1(sh) + '" stroke="#6b4a2b" stroke-width="1.6"/>');
      var rungs = "";
      for (var ry = sy + 8; ry < sy + sh; ry += 12) rungs += "M" + f1(sx2 + 6) + "," + f1(ry) + " h10 ";
      out.push('<path d="' + rungs + '" stroke="#7c5634" stroke-width="1.4"/>');
    }

    // gold veins and flecks
    for (var v = 0; v < W / 160; v++) {
      var vx = between(0, W), vy = between(y(2550), y(4450)), vpts = [f1(vx) + "," + f1(vy)];
      for (var s2 = 0; s2 < 5; s2++) { vx += between(10, 30); vy += between(-10, 10); vpts.push(f1(vx) + "," + f1(vy)); }
      out.push('<polyline points="' + vpts.join(" ") + '" fill="none" stroke="url(#dkGold)" stroke-width="2" opacity=".75"/>');
    }
    speckles(2500, 4500, W / 6, ["#d6b65f", "#a8822f"], 1.4);
    speckles(2500, 4500, W / 5, ["#45413c", "#1f1e1c"], 2);
    cracks(2500, 4500, W / 34, "rgba(0,0,0,.45)");

    // the furnace: glowing magma veins and embers
    // heat rising from below
    out.push('<linearGradient id="dkHeat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c4461a" stop-opacity="0"/><stop offset="1" stop-color="#c4461a" stop-opacity=".32"/></linearGradient>');
    out.push('<rect x="-20" y="' + y(4500) + '" width="' + (W + 40) + '" height="' + (y(6900) - y(4500)) + '" fill="url(#dkHeat)"/>');
    // lava pockets
    for (var lp = 0; lp < Math.max(5, W / 170); lp++) {
      var lx2 = between(30, W - 30); if (!away(lx2, 120)) continue;
      var ly = between(y(5000), y(6800)), lw = between(30, 80), lh = between(12, 26);
      var hotness = (ly - y(5000)) / (y(6800) - y(5000));
      glow.push('<g><ellipse cx="' + f1(lx2) + '" cy="' + f1(ly) + '" rx="' + f1(lw * 1.5) + '" ry="' + f1(lh * 2) + '" fill="#e0642a" opacity="' + f1(.12 + hotness * .25) + '" filter="url(#dkSoft)"/>' +
        '<polygon points="' + blob(lx2, ly, lw, lh).join(" ") + '" fill="' + (hotness > .5 ? "#f08a3a" : "#c4461a") + '"/>' +
        '<polygon points="' + blob(lx2, ly - lh * .2, lw * .55, lh * .4).join(" ") + '" fill="#ffc27a" opacity=".8"/></g>');
    }
    for (var mv = 0; mv < Math.max(14, W / 55); mv++) {
      var mx0 = between(-40, W), my0 = between(y(4600), y(6900)), mp = [f1(mx0) + "," + f1(my0)];
      for (var s3 = 0; s3 < 8; s3++) { mx0 += between(14, 40); my0 += between(-14, 18); mp.push(f1(mx0) + "," + f1(my0)); }
      var hot = my0 > y(6000);
      glow.push('<polyline points="' + mp.join(" ") + '" fill="none" stroke="' + (hot ? "#f08a3a" : "#c4461a") + '" stroke-width="' + f1(between(1.5, hot ? 4.5 : 3)) + '" stroke-linecap="round" stroke-linejoin="round" filter="url(#dkGlow)" opacity="' + (hot ? .95 : .7) + '"/>');
    }
    for (var e = 0; e < W / 12; e++) {
      var ey = between(y(4700), y(7400));
      glow.push('<circle cx="' + f1(between(0, W)) + '" cy="' + f1(ey) + '" r="' + f1(between(.6, 1.8)) + '" fill="' + (R() < .5 ? "#f2a25a" : "#d4541f") + '" opacity="' + f1(between(.4, .9)) + '"/>');
    }
    speckles(4500, 6850, W / 6, ["#1a1512", "#3d2e25"], 2.2);

    // deeper is darker; glows sit on top so they stay bright
    out.push('<rect x="-20" y="0" width="' + (W + 40) + '" height="' + H + '" fill="url(#dkDarken)"/>');
    out.push(glow.join(""));

    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" overflow="visible" style="display:block;overflow:visible">' + out.join("") + "</svg>";
  }

  window.DeepCutWorld = { build: build };
})();

/* Catnap puzzle engine.
   An N×N board split into N coloured beds. Place N cats so that every row, every column
   and every bed has exactly one, and no two cats touch, not even at the corners.
   Every generated board has exactly one solution, so it can always be solved by logic.

   CatnapEngine.generate(n, seed) -> { n, regions: [n*n bed index], solution: [col per row], seed, starter: a solution square }
   CatnapEngine.count(n, regions, limit) -> number of solutions (stops at limit)
   CatnapEngine.LEVELS: the difficulty table */
(function (root) {
  "use strict";

  // Normal and Hard start with one cat already in place (locked); Ultra starts empty
  var LEVELS = {
    normal: { n: 6, name: "Normal", starter: true },
    hard:   { n: 8, name: "Hard", starter: true },
    ultra:  { n: 9, name: "Ultra", starter: false }
  };

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rnd) { for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }

  // A random placement: one cat per row and column, neighbouring rows at least 2 columns apart
  function placeCats(n, rnd) {
    var cols = [], used = [];
    function go(r) {
      if (r === n) return true;
      var order = shuffle(Array.from({ length: n }, function (_, i) { return i; }), rnd);
      for (var k = 0; k < n; k++) {
        var c = order[k];
        if (used[c] || (r > 0 && Math.abs(c - cols[r - 1]) < 2)) continue;
        used[c] = true; cols[r] = c;
        if (go(r + 1)) return true;
        used[c] = false;
      }
      return false;
    }
    go(0);
    return cols;
  }

  // Grow one bed from each cat until the board is covered. Uneven growth gives varied shapes.
  function growBeds(n, cols, rnd) {
    var reg = new Array(n * n).fill(-1), frontier = [];
    var weight = [], size = [], cap = Math.ceil(n * 2.4);
    for (var r = 0; r < n; r++) { reg[r * n + cols[r]] = r; weight[r] = 0.35 + rnd() * 1.3; size[r] = 1; }
    function push(i, b) {
      var x = i % n, y = (i - x) / n;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var nx = x + d[0], ny = y + d[1];
        if (nx >= 0 && ny >= 0 && nx < n && ny < n && reg[ny * n + nx] < 0) frontier.push([ny * n + nx, b]);
      });
    }
    for (r = 0; r < n; r++) push(r * n + cols[r], r);
    var left = n * n - n;
    while (left > 0 && frontier.length) {
      // pick a frontier entry, favouring beds with a higher weight
      // beds stop growing past ~2.4× the average size, unless nothing else can grow
      var total = 0, k, open = false;
      for (k = 0; k < frontier.length; k++) if (size[frontier[k][1]] < cap) { open = true; break; }
      function w(f) { return open && size[f[1]] >= cap ? 0 : weight[f[1]]; }
      for (k = 0; k < frontier.length; k++) total += w(frontier[k]);
      var pick = rnd() * total;
      for (k = 0; k < frontier.length; k++) { pick -= w(frontier[k]); if (pick <= 0 && w(frontier[k]) > 0) break; }
      if (k >= frontier.length) k = frontier.length - 1;
      var f = frontier.splice(k, 1)[0];
      if (reg[f[0]] >= 0) continue;
      reg[f[0]] = f[1]; size[f[1]]++; left--;
      push(f[0], f[1]);
    }
    return reg;
  }

  // Count solutions (row by row), stopping once `limit` is reached
  function count(n, reg, limit, out) {
    limit = limit || 2;
    var usedC = [], usedR = [], cols = [], found = 0;
    function go(r) {
      if (r === n) { found++; if (out && found === 1) out.push(cols.slice()); return; }
      for (var c = 0; c < n && found < limit; c++) {
        var b = reg[r * n + c];
        if (usedC[c] || usedR[b] || (r > 0 && Math.abs(c - cols[r - 1]) < 2)) continue;
        usedC[c] = usedR[b] = true; cols[r] = c;
        go(r + 1);
        usedC[c] = usedR[b] = false;
      }
    }
    go(0);
    return found;
  }

  function generate(n, seed) {
    var rnd = rng(seed);
    for (var tries = 0; tries < 20000; tries++) {
      var cols = placeCats(n, rnd);
      var reg = growBeds(n, cols, rnd);
      if (count(n, reg, 2) === 1) {
        var row = Math.floor(rnd() * n);
        return { n: n, regions: relabel(n, reg), solution: cols, seed: seed, starter: row * n + cols[row] };
      }
    }
    return null;
  }

  // Number beds in reading order, so colours land the same way on every device
  function relabel(n, reg) {
    var map = {}, next = 0;
    return reg.map(function (b) { if (map[b] === undefined) map[b] = next++; return map[b]; });
  }

  // Seeds for numbered levels: level 12 on Hard is the same board for everyone
  function levelSeed(diff, level) { var h = 2166136261; var s = diff + ":" + level; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  var api = { LEVELS: LEVELS, generate: generate, count: count, levelSeed: levelSeed, rng: rng };
  if (typeof module !== "undefined") module.exports = api; else root.CatnapEngine = api;
})(this);

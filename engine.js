/* DEEP CUT game engine: answer matching and the authoritative match state.
   Runs on the host's device (or alone in practice mode). No DOM access here. */
(function (root) {
  "use strict";

  var TIERS = { c: 1, u: 2, r: 3, g: 8 };
  var TIER_NAMES = { c: "common", u: "uncommon", r: "rare", g: "deep cut" };

  function norm(s) {
    return String(s || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/['’`]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .replace(/^(the|a|an) /, "");
  }
  function key(s) { return norm(s).replace(/ /g, ""); }

  function titleCase(s) {
    return s.replace(/(^|[\s\-\/])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); })
      .replace(/\b(And|Of|The|In|A)\b/g, function (w, x, i) { return i === 0 ? w : w.toLowerCase(); })
      .replace(/\b(Suv|Dj|Dr|Btu|Rv|Atv)\b/g, function (w) { return w.toUpperCase(); });
  }

  // Builds a lookup for one category: answers[] and a map from key to answer index.
  function buildCategory(raw) {
    var answers = [], lookup = Object.create(null), keys = [];
    ["c", "u", "r", "g"].forEach(function (tier) {
      var list = raw[tier];
      if (!list) return;
      list.split(",").forEach(function (item) {
        item = item.trim();
        if (!item) return;
        var names = item.split("/").map(function (n) { return n.trim(); }).filter(Boolean);
        var mainKey = key(names[0]);
        if (lookup[mainKey] !== undefined) return; // duplicate entry: keep the first
        var idx = answers.length;
        answers.push({ id: idx, display: titleCase(names[0]), tier: tier, pts: TIERS[tier] });
        names.forEach(function (n) {
          var k = key(n);
          if (!k || lookup[k] !== undefined) return;
          lookup[k] = idx;
          keys.push([k, idx]);
        });
      });
    });
    return { prompt: raw.p, answers: answers, lookup: lookup, keys: keys };
  }

  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      var best = i;
      for (j = 1; j <= b.length; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }

  // Returns the answer index for a guess, or -1.
  function matchGuess(cat, text) {
    var k = key(text);
    if (k.length < 2) return -1;
    var L = cat.lookup;
    if (L[k] !== undefined) return L[k];
    // plurals and singulars
    var variants = [];
    if (/ies$/.test(k)) variants.push(k.slice(0, -3) + "y");
    if (/es$/.test(k)) variants.push(k.slice(0, -2));
    if (/s$/.test(k)) variants.push(k.slice(0, -1));
    variants.push(k + "s", k + "es");
    if (/y$/.test(k)) variants.push(k.slice(0, -1) + "ies");
    for (var v = 0; v < variants.length; v++) if (L[variants[v]] !== undefined) return L[variants[v]];
    // small typos, scaled to word length
    var max = k.length >= 9 ? 2 : k.length >= 5 ? 1 : 0;
    if (!max) return -1;
    var best = -1, bestD = max + 1;
    for (var i = 0; i < cat.keys.length; i++) {
      var cand = cat.keys[i][0];
      if (cand.length < 4) continue;
      var d = lev(k, cand, max);
      if (d < bestD) { bestD = d; best = cat.keys[i][1]; if (d === 1 && max === 1) break; }
    }
    return bestD <= max ? best : -1;
  }

  function shuffle(a, rnd) {
    rnd = rnd || Math.random;
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* Match: host-authoritative game state.
     opts: { categories (raw list), players: [{id, name}], rounds, seconds, send(to, msg), deck (optional array of category indexes) }
     send(to, msg): to is a player id or "all". */
  function Match(opts) {
    this.raw = opts.categories;
    this.players = opts.players;
    this.rounds = opts.rounds || 5;
    this.seconds = opts.seconds || 45;
    this.revealSeconds = opts.revealSeconds || 14;
    this.send = opts.send;
    this.deck = opts.deck || [];
    this.round = 0;
    this.scores = {};
    this.found = {};
    var self = this;
    this.players.forEach(function (p) { self.scores[p.id] = 0; self.found[p.id] = []; });
    this.state = "idle";
    this.timer = null;
  }

  Match.prototype.drawCategory = function () {
    if (!this.deck.length) {
      var all = [];
      for (var i = 0; i < this.raw.length; i++) all.push(i);
      this.deck.push.apply(this.deck, shuffle(all));
    }
    return this.deck.shift();
  };

  Match.prototype.start = function () { this.startRound(); };

  Match.prototype.startRound = function () {
    clearTimeout(this.timer);
    this.round++;
    this.catIndex = this.drawCategory();
    this.cat = buildCategory(this.raw[this.catIndex]);
    this.claims = {};       // answer id -> player id
    this.outOfIdeas = {};
    this.ready = {};
    this.state = "playing";
    var ms = this.seconds * 1000;
    this.endsAt = Date.now() + ms;
    this.send("all", {
      t: "round", n: this.round, of: this.rounds, cat: this.catIndex, prompt: this.cat.prompt,
      total: this.cat.answers.length, ms: ms, scores: this.scores
    });
    var self = this;
    this.timer = setTimeout(function () { self.endRound(); }, ms);
  };

  Match.prototype.guess = function (pid, text) {
    if (this.state !== "playing" || !(pid in this.scores)) return;
    var clean = String(text || "").slice(0, 60);
    var id = matchGuess(this.cat, clean);
    if (id < 0) { this.send(pid, { t: "miss", text: clean }); return; }
    var ans = this.cat.answers[id];
    var owner = this.claims[id];
    if (owner === pid) { this.send(pid, { t: "dupe", display: ans.display }); return; }
    if (owner) { this.send(pid, { t: "taken", display: ans.display, by: owner }); return; }
    this.claims[id] = pid;
    this.scores[pid] += ans.pts;
    this.found[pid].push({ display: ans.display, tier: ans.tier, prompt: this.cat.prompt });
    this.send("all", { t: "claim", id: id, display: ans.display, tier: ans.tier, pts: ans.pts, by: pid, scores: this.scores });
    if (Object.keys(this.claims).length === this.cat.answers.length) this.endRound();
  };

  Match.prototype.giveUp = function (pid) {
    if (this.state !== "playing") return;
    this.outOfIdeas[pid] = true;
    this.send("all", { t: "out", by: pid });
    var self = this;
    if (this.players.every(function (p) { return self.outOfIdeas[p.id]; })) this.endRound();
  };

  Match.prototype.endRound = function () {
    if (this.state !== "playing") return;
    clearTimeout(this.timer);
    this.state = "reveal";
    var claims = this.claims;
    var last = this.round >= this.rounds;
    var list = this.cat.answers.map(function (a) { return [a.display, a.tier, claims[a.id] || null]; });
    this.send("all", {
      t: "reveal", n: this.round, of: this.rounds, prompt: this.cat.prompt, answers: list,
      scores: this.scores, last: last, ms: this.revealSeconds * 1000
    });
    var self = this;
    this.timer = setTimeout(function () { self.next(); }, this.revealSeconds * 1000);
  };

  Match.prototype.setReady = function (pid) {
    if (this.state !== "reveal") return;
    this.ready[pid] = true;
    this.send("all", { t: "ready", by: pid });
    var self = this;
    if (this.players.every(function (p) { return self.ready[p.id]; })) this.next();
  };

  Match.prototype.next = function () {
    if (this.state !== "reveal") return;
    clearTimeout(this.timer);
    if (this.round >= this.rounds) this.finish(); else this.startRound();
  };

  Match.prototype.finish = function () {
    this.state = "done";
    var self = this, best = {};
    var rank = { g: 4, r: 3, u: 2, c: 1 };
    this.players.forEach(function (p) {
      var b = null;
      self.found[p.id].forEach(function (f) { if (!b || rank[f.tier] > rank[b.tier]) b = f; });
      best[p.id] = b;
    });
    var counts = {};
    this.players.forEach(function (p) { counts[p.id] = self.found[p.id].length; });
    this.send("all", { t: "final", scores: this.scores, counts: counts, best: best });
  };

  Match.prototype.stop = function () { clearTimeout(this.timer); this.state = "done"; };

  var api = { norm: norm, key: key, buildCategory: buildCategory, matchGuess: matchGuess, Match: Match, TIERS: TIERS, TIER_NAMES: TIER_NAMES, shuffle: shuffle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DeepCut = api;
})(this);

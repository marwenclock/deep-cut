/* DEEP CUT game engine: answer matching, rarity scoring and the match state.
   One answer per prompt, locked in, scored by how rare it is.
   Runs on the host's device (or alone in solo modes). No DOM access here. */
(function (root) {
  "use strict";

  var ORDER = ["d", "f", "o", "r", "x", "g"];
  var TIERS = {
    none: { name: "Nothing",     pts: 0,   line: "Not in our ground. No points." },
    late: { name: "Out of time", pts: 0,   line: "The clock ran out before you locked in." },
    d:    { name: "Plankton",          pts: 10,  line: "The first thing everyone says." },
    f:    { name: "Too Clever",        pts: 15,  line: "Felt clever. Half the crew thought so too." },
    o:    { name: "Schooler",          pts: 30,  line: "A solid answer, but plenty got there." },
    r:    { name: "Rare",              pts: 60,  line: "Not many people dig this far." },
    x:    { name: "Deep Cut",          pts: 85,  line: "Hardly anyone finds this one." },
    g:    { name: "One in a Million",  pts: 100, line: "The rarest answer in the ground." }
  };
  var M_PER_PT = 10;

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
      .replace(/\b(And|Of|The|In|A|E|Di|De|Da|Al|Alle)\b/g, function (w, x, i) { return i === 0 ? w : w.toLowerCase(); })
      .replace(/\b(Suv|Dj|Dr|Btu|Rv|Atv|Uae|Bbq|Usa|Uk)\b/g, function (w) { return w.toUpperCase(); });
  }

  // Builds a lookup for one category: answers[] and a map from key to answer index.
  function buildCategory(raw) {
    var answers = [], lookup = Object.create(null), keys = [];
    ORDER.forEach(function (tier) {
      var list = raw[tier];
      if (!list) return;
      list.split(",").forEach(function (item) {
        item = item.trim();
        if (!item) return;
        var names = item.split("/").map(function (n) { return n.trim(); }).filter(Boolean);
        var mainKey = key(names[0]);
        if (lookup[mainKey] !== undefined) return; // listed twice: keep the more common tier
        var idx = answers.length;
        answers.push({ id: idx, display: titleCase(names[0]), tier: tier, pts: TIERS[tier].pts });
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
      if (d < bestD) { bestD = d; best = cat.keys[i][1]; }
    }
    return bestD <= max ? best : -1;
  }

  function score(cat, text) {
    var clean = String(text || "").trim().slice(0, 60);
    if (!clean) return { text: "", display: "", tier: "late", pts: 0 };
    var id = matchGuess(cat, clean);
    if (id < 0) return { text: clean, display: clean, tier: "none", pts: 0 };
    var a = cat.answers[id];
    return { text: clean, display: a.display, tier: a.tier, pts: a.pts };
  }

  // Seeded shuffle so the daily dig is the same for everyone.
  function rng(seed) {
    var h = 1779033703 ^ seed.length;
    for (var i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return function () {
      h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
  }
  function shuffle(a, rnd) {
    rnd = rnd || Math.random;
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function deckFor(count, seed) {
    var all = [];
    for (var i = 0; i < count; i++) all.push(i);
    return shuffle(all, seed ? rng(seed) : Math.random);
  }

  /* Match: host-authoritative state.
     opts: { categories, players: [{id}], rounds, seconds, resultSeconds (0 = wait for everyone), send(to, msg), deck } */
  function Match(opts) {
    this.raw = opts.categories;
    this.players = opts.players;
    this.rounds = opts.rounds || 7;
    this.seconds = opts.seconds || 25;
    this.resultSeconds = opts.resultSeconds || 0;
    this.send = opts.send;
    this.deck = opts.deck && opts.deck.length ? opts.deck.slice() : deckFor(this.raw.length);
    this.round = 0;
    this.scores = {};
    this.history = {};
    var self = this;
    this.players.forEach(function (p) { self.scores[p.id] = 0; self.history[p.id] = []; });
    this.state = "idle";
    this.timer = null;
  }

  Match.prototype.start = function () { this.startRound(); };

  Match.prototype.startRound = function () {
    clearTimeout(this.timer);
    this.round++;
    if (!this.deck.length) this.deck = deckFor(this.raw.length);
    this.catIndex = this.deck.shift();
    this.cat = buildCategory(this.raw[this.catIndex]);
    this.picks = {};
    this.ready = {};
    this.state = "playing";
    var ms = this.seconds * 1000;
    this.send("all", { t: "round", n: this.round, of: this.rounds, prompt: this.cat.prompt, ms: ms, scores: this.scores });
    var self = this;
    this.timer = setTimeout(function () { self.resolve(); }, ms + 400); // grace for network lag
  };

  Match.prototype.lock = function (pid, text) {
    if (this.state !== "playing" || !(pid in this.scores) || this.picks[pid]) return;
    if (!String(text || "").trim()) return;
    var pick = score(this.cat, text);
    if (pick.tier === "none") { this.send(pid, { t: "notfound", text: pick.text }); return; } // let them try again
    this.picks[pid] = pick;
    this.send(pid, { t: "locked", text: this.picks[pid].text });
    this.send("all", { t: "lockstatus", by: pid });
    var self = this;
    if (this.players.every(function (p) { return self.picks[p.id]; })) this.resolve();
  };

  Match.prototype.resolve = function () {
    if (this.state !== "playing") return;
    clearTimeout(this.timer);
    this.state = "result";
    var self = this;
    this.players.forEach(function (p) {
      var pick = self.picks[p.id] || score(self.cat, "");
      self.picks[p.id] = pick;
      self.scores[p.id] += pick.pts;
      self.history[p.id].push({ prompt: self.cat.prompt, display: pick.display, tier: pick.tier, pts: pick.pts });
    });
    var top = this.cat.answers.filter(function (a) { return a.tier === "d"; }).slice(0, 3).map(function (a) { return a.display; });
    var gem = this.cat.answers.filter(function (a) { return a.tier === "g"; }).map(function (a) { return a.display; })[0] || "";
    this.send("all", {
      t: "result", n: this.round, of: this.rounds, prompt: this.cat.prompt, picks: this.picks,
      scores: this.scores, last: this.round >= this.rounds, top: top, gem: gem, total: this.cat.answers.length,
      ms: this.resultSeconds * 1000
    });
    if (this.resultSeconds) this.timer = setTimeout(function () { self.next(); }, this.resultSeconds * 1000);
  };

  Match.prototype.setReady = function (pid) {
    if (this.state !== "result") return;
    this.ready[pid] = true;
    this.send("all", { t: "ready", by: pid });
    var self = this;
    if (this.players.every(function (p) { return self.ready[p.id]; })) this.next();
  };

  Match.prototype.next = function () {
    if (this.state !== "result") return;
    clearTimeout(this.timer);
    if (this.round >= this.rounds) this.finish(); else this.startRound();
  };

  Match.prototype.finish = function () {
    this.state = "done";
    this.send("all", { t: "final", scores: this.scores, history: this.history });
  };

  Match.prototype.stop = function () { clearTimeout(this.timer); this.state = "done"; };

  var api = {
    TIERS: TIERS, ORDER: ORDER, M_PER_PT: M_PER_PT, norm: norm, key: key, buildCategory: buildCategory,
    matchGuess: matchGuess, score: score, deckFor: deckFor, shuffle: shuffle, Match: Match
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DeepCut = api;
})(this);

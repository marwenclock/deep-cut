/* DEEP CUT game engine: answer matching, rarity scoring and the match state.
   One answer per prompt, locked in, scored by how rare it is.
   Runs on the host's device (or alone in solo modes). No DOM access here. */
(function (root) {
  "use strict";

  var ORDER = ["d", "f", "o", "r", "x", "g"];
  var TIERS = {
    none: { name: "Not found",   pts: 0,   line: "Not in our ground. No points." },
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
    var answers = [], lookup = Object.create(null), keys = [], squashed = Object.create(null), snd = Object.create(null);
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
          if (!k) return;
          if (squashed[squash(k)] === undefined) squashed[squash(k)] = idx;
          if (snd[sounds(k)] === undefined) snd[sounds(k)] = idx;
          if (lookup[k] !== undefined) return;
          lookup[k] = idx;
          keys.push([k, idx]);
        });
      });
    });
    // the key words of multi-word answers, for phrase-style prompts ("train was cancelled" ~ "train delayed")
    var words = Object.create(null);
    answers.forEach(function (a, i) {
      norm(a.display).split(" ").map(stem).forEach(function (w) {
        if (w.length >= 3 && WEAKWORDS.indexOf(w) < 0) (words[w] = words[w] || []).push(i);
      });
    });
    var multi = answers.filter(function (a) { return norm(a.display).indexOf(" ") > 0; }).length;
    var letter = (/beginning with ([a-z])/i.exec(raw.p) || [])[1];
    return { prompt: raw.p, answers: answers, lookup: lookup, keys: keys, squashed: squashed, sounds: snd,
      words: multi >= answers.length * 0.4 ? words : null, letter: letter ? letter.toLowerCase() : null };
  }

  // Optimal string alignment distance (Levenshtein plus swapped neighbours), capped at max.
  function lev(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var pp = null, prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      var best = i;
      for (j = 1; j <= b.length; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
        cur[j] = v;
        if (v < best) best = v;
      }
      if (best > max) return max + 1;
      pp = prev; prev = cur;
    }
    return prev[b.length];
  }

  function squash(k) { return k.replace(/(.)\1+/g, "$1"); }          // "strawbery" ~ "strawberry"
  function sounds(k) {                                                 // rough spelling-by-ear fixes
    return squash(k.replace(/our/g, "or").replace(/(?<=[a-z]{3})re$/, "er").replace(/ae|oe/g, "e").replace(/ogue$/, "og").replace(/ph/g, "f").replace(/ck/g, "k").replace(/qu/g, "kw").replace(/x/g, "ks")
      .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/z/g, "s").replace(/y$/, "i").replace(/ie$/, "i"));
  }
  // Words people tack on that the answer list leaves off: "oak tree", "tuna fish", "red colour".
  var FILLER = /^(?:the|a|an|some|my)$|^(?:tree|trees|fish|bird|birds|flower|flowers|plant|plants|breed|dog|cat|cheese|bread|pasta|noodles|sauce|soup|dance|boat|game|shape|colour|color|spice|herb|nut|nuts|seed|seeds|state|island|river|desert|city|country|language|bean|beans|mushroom|animal|instrument|sport|fruit|vegetable|veg|tea|cake|pie|drink|juice|flavour|flavor|stone|gem|metal|wood|style|music|sandwich|salad|dish|food)$/;

  var WEAKWORDS = ("and the a an of in on to for with your my his her its out off up down over not no was were is are " +
    "got get did had has have been be too very really just one two new old big small little thing things some any all").split(" ");
  function stem(w) { return w.replace(/(ies)$/, "y").replace(/(?<=[a-z]{3})(es|s)$/, ""); }
  function variants(k) {
    var v = [k];
    if (/ies$/.test(k)) v.push(k.slice(0, -3) + "y");
    if (/es$/.test(k)) v.push(k.slice(0, -2));
    if (/s$/.test(k)) v.push(k.slice(0, -1));
    v.push(k + "s", k + "es");
    if (/y$/.test(k)) v.push(k.slice(0, -1) + "ies");
    return v;
  }

  // Autocorrect. Returns { id, exact } or null. Tries, in order: the exact answer or an alias,
  // singular/plural, doubled letters, dropped filler words, sound-alike spelling, then typos
  // (one slip in 4+ letters, two in 7+, three in 12+; swapped letters count as one).
  function lookup(cat, text) {
    var n = norm(text);
    var k = n.replace(/ /g, "");
    if (k.length < 2) return null;
    var L = cat.lookup, i;
    if (L[k] !== undefined) return { id: L[k], exact: true };
    var keys = [k];
    var words = n.split(" ").filter(function (w) { return !FILLER.test(w); });
    if (words.length && words.length < n.split(" ").length) keys.push(words.join(""));
    for (var a = 0; a < keys.length; a++) {
      var vs = variants(keys[a]);
      for (i = 0; i < vs.length; i++) if (L[vs[i]] !== undefined) return { id: L[vs[i]], exact: false };
      vs = variants(squash(keys[a]));
      for (i = 0; i < vs.length; i++) if (cat.squashed[vs[i]] !== undefined) return { id: cat.squashed[vs[i]], exact: false };
      var snd = sounds(keys[a]);
      if (snd.length >= 4 && cat.sounds[snd] !== undefined) return { id: cat.sounds[snd], exact: false };
    }
    for (a = 0; a < keys.length; a++) {
      var q = keys[a];
      var max = q.length >= 12 ? 3 : q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0;
      if (!max) continue;
      var best = -1, bestD = max + 1, bestFirst = false;
      for (i = 0; i < cat.keys.length; i++) {
        var cand = cat.keys[i][0];
        if (cand.length < 3) continue;
        var d = lev(q, cand, max);
        if (d > max) continue;
        var first = cand[0] === q[0];
        if (d < bestD || (d === bestD && first && !bestFirst)) { bestD = d; best = cat.keys[i][1]; bestFirst = first; }
      }
      // a slip on the very first letter is less likely, so ask for a closer match there
      if (best >= 0 && (bestFirst || bestD < max || max === 1 && q.length >= 6)) return { id: best, exact: false };
    }
    // A listed answer inside a longer phrase: "red apple", "stuck in traffic", "white grapes".
    // Windows nearest the end go first, since the main noun usually comes last.
    var ws = n.split(" ").filter(function (w) { return !FILLER.test(w) || w.length > 3; });
    if (ws.length > 1 && ws.length <= 5) {
      for (var len = ws.length - 1; len >= 1; len--) {
        for (var st = ws.length - len; st >= 0; st--) {
          var sub = ws.slice(st, st + len).join("");
          if (sub.length < 4) continue;
          var sv = variants(sub);
          for (i = 0; i < sv.length; i++) if (L[sv[i]] !== undefined) return { id: L[sv[i]], exact: false, part: true };
        }
      }
    }
    // Shared key word with a listed phrase: pick the listed answer sharing the most words
    // (the more common answer wins a tie). Only for short guesses, so long sentences can't fish.
    var gw = n.split(" ").map(stem).filter(function (w) { return w.length >= 3 && WEAKWORDS.indexOf(w) < 0; });
    if (gw.length && gw.length <= 4 && cat.words) {
      var score = {}, top = -1, topN = 0;
      gw.forEach(function (w) { (cat.words[w] || []).forEach(function (id) { score[id] = (score[id] || 0) + 1; }); });
      Object.keys(score).forEach(function (id) { id = +id; if (score[id] > topN || (score[id] === topN && id < top)) { topN = score[id]; top = id; } });
      if (top >= 0 && norm(cat.answers[top].display).indexOf(" ") > 0) return { id: top, exact: false, part: true };
    }
    return null;
  }
  function matchGuess(cat, text) { var r = lookup(cat, text); return r ? r.id : -1; }
  // "Name an animal beginning with G": the guess itself has to start with G
  var lookupAny = lookup;
  lookup = function (cat, text) {
    if (cat.letter && key(text)[0] !== cat.letter) return null;
    return lookupAny(cat, text);
  };

  function score(cat, text) {
    var clean = String(text || "").trim().slice(0, 60);
    if (!clean) return { text: "", display: "", tier: "late", pts: 0 };
    var r = lookup(cat, clean);
    if (!r) return { text: clean, display: clean, tier: "none", pts: 0 };
    var a = cat.answers[r.id];
    // only flag it as autocorrected when the spelling really changed, not just case or a plural
    var fixed = !r.exact && variants(key(a.display)).indexOf(key(clean)) < 0;
    return { text: clean, display: a.display, tier: a.tier, pts: a.pts, fixed: fixed };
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
    this.verify = opts.verify || null;   // optional (prompt, text, done) check for answers not in the bank
    this.pending = {};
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
    this.pending = {};
    this.state = "playing";
    var ms = this.seconds * 1000;
    this.send("all", { t: "round", n: this.round, of: this.rounds, prompt: this.cat.prompt, ms: ms, scores: this.scores });
    var self = this;
    this.timer = setTimeout(function () { self.resolve(); }, ms + 400); // grace for network lag
  };

  Match.prototype.lock = function (pid, text) {
    if (this.state !== "playing" || !(pid in this.scores) || this.picks[pid] || this.pending[pid]) return;
    if (!String(text || "").trim()) return;
    var pick = score(this.cat, text), self = this;
    if (pick.tier === "none") {
      if (!this.verify) { this.send(pid, { t: "notfound", text: pick.text }); return; } // let them try again
      // not in our bank: check the encyclopedia before saying no
      var round = this.round, cat = this.cat;
      this.pending[pid] = true;
      this.send(pid, { t: "checking", text: pick.text });
      this.verify(cat.prompt, pick.text, function (res) {
        if (self.round !== round) return;
        delete self.pending[pid];
        if (self.state !== "playing" || self.picks[pid]) return;
        if (!res) { self.send(pid, { t: "notfound", text: pick.text }); return; }
        // the encyclopedia name may be one we list ("dprk" -> North Korea): then use our rating
        var known = lookup(cat, res.title);
        if (known) { var k = cat.answers[known.id]; self.accept(pid, { text: pick.text, display: k.display, tier: k.tier, pts: k.pts, fixed: true }); return; }
        self.accept(pid, { text: pick.text, display: res.title, tier: res.tier, pts: TIERS[res.tier].pts, wiki: true });
      });
      return;
    }
    this.accept(pid, pick);
  };
  Match.prototype.accept = function (pid, pick) {
    this.picks[pid] = pick;
    this.send(pid, { t: "locked", text: pick.text, display: pick.display, fixed: !!pick.fixed, wiki: !!pick.wiki });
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
    matchGuess: matchGuess, lookup: lookup, score: score, deckFor: deckFor, shuffle: shuffle, Match: Match
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DeepCut = api;
})(this);

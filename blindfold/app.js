/* Blindfold. Nine treasures come up one at a time, each with its worth on the tag. Both players
   bid in secret from 100 coins. The higher bid wins the treasure and pays; only that winning bid
   is shown, the losing bid stays secret and costs nothing. Equal bids: nobody gets it.
   The most valuable collection after nine treasures wins (coins left over count for nothing). */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var LOTS = 9, COINS = 100, BID_MS = 30000;
  var ITEMS = [["Gold watch", "#d6b65f"], ["Old map", "#c9a676"], ["Silver locket", "#cfd6de"], ["Ruby ring", "#c4463a"], ["Antique vase", "#68bdb0"], ["Rare stamp", "#e2a0bf"],
    ["Pearl necklace", "#ece0bd"], ["Bronze statue", "#b0743c"], ["Jade chess set", "#5fae84"], ["Vintage camera", "#3b3b3b"], ["First edition", "#8a4b2f"], ["Crystal ball", "#b8d4f0"],
    ["Emerald brooch", "#3fa36b"], ["Music box", "#b39ad6"], ["Brass telescope", "#c9a13c"], ["Golden key", "#e8c45a"], ["Sapphire", "#3f6fc4"], ["Old painting", "#9c7a54"]];

  var K = Kit({
    id: "blindfold", title: "Blindfold", share: "Outbid me at Blindfold.",
    partyText: "Nine treasures, 100 coins each, secret bids. Only the winning bid is ever shown.",
    rules: [
      "Nine treasures come up one at a time. Each tag shows what it's worth.",
      "You both bid in secret from your 100 coins. The higher bid wins the treasure and pays that much.",
      "Only the winning bid is shown. The losing bid stays secret and costs nothing.",
      "Equal bids? Nobody gets that treasure.",
      "After nine treasures, the most valuable collection wins. Leftover coins are worth nothing."
    ],
    settings: [{ key: "rounds", label: "Match", options: [[1, "1 game"], [3, "Best of 3"], [5, "Best of 5"]], value: 3 }],
    onPrepare: function (r) { reset("multi", r.seed); B.round = r.round; render(); note("Get ready…"); },
    onRound: function () { nextLot(); },
    referee: referee,
    onGame: function (m) {
      if (m.t === "bidin" && m.id !== K.me) { B.oppIn = true; note(B.phase === "locked" ? "Both bids in…" : K.oppName() + " has bid."); }
      if (m.t === "result") settle(m.winner === K.me ? "me" : m.winner ? "opp" : "", m.price);
    },
    onEnd: function () { clearTimeout(B.bidTimer); B.phase = "over"; render(); },
    onLeave: function () { reset("solo"); nextLot(); }
  });

  var B = {};
  function reset(kind, seed) {
    clearTimeout(B.bidTimer);
    var r = Kit.rng(seed === undefined ? Math.floor(Math.random() * 4294967295) : seed), pool = ITEMS.slice(), lots = [];
    for (var i = 0; i < LOTS; i++) { var k = Math.floor(r() * pool.length), it = pool.splice(k, 1)[0]; lots.push({ name: it[0], color: it[1], worth: 4 + Math.floor(r() * 27) }); }
    B = { kind: kind, lots: lots, n: -1, coins: COINS, oppCoins: COINS, my: 0, opp: 0, bid: 0, phase: "idle", oppIn: false, haul: [], round: B.round || 0 };
  }
  function nextLot() {
    B.n++; B.oppIn = false; B.phase = "bid";
    var L = B.lots[B.n];
    $("lotNo").textContent = "Treasure " + (B.n + 1) + " of " + LOTS;
    $("lotName").textContent = L.name; $("lotWorth").textContent = L.worth;
    $("gem").style.setProperty("--g", L.color);
    $("sold").hidden = true;
    var lot = $("lot"); lot.classList.remove("in"); void lot.offsetWidth; lot.classList.add("in");
    setBid(Math.min(B.coins, Math.round(L.worth * 0.8)));
    note(B.n === 0 ? "Highest bid wins the treasure. Only the winning bid is shown." : "Place your secret bid.");
    render();
    if (B.kind === "multi") { clearTimeout(B.bidTimer); B.bidTimer = setTimeout(function () { if (B.phase === "bid") place(); }, BID_MS); }
  }
  function setBid(v) { B.bid = Math.max(0, Math.min(B.coins, v | 0)); $("bidAmt").textContent = B.bid; $("bidRange").max = B.coins; $("bidRange").value = B.bid; }
  function place() {
    if (B.phase !== "bid") return;
    clearTimeout(B.bidTimer); B.phase = "locked"; render();
    if (B.kind === "multi") { note(B.oppIn ? "Both bids in…" : "Bid placed. Waiting for " + K.oppName() + "…"); K.send({ t: "bid", n: B.n, amt: B.bid }); return; }
    note("Bid placed…");
    var ob = botBid();
    setTimeout(function () {
      var w = B.bid > ob ? "me" : ob > B.bid ? "opp" : "";
      settle(w, w === "me" ? B.bid : w === "opp" ? ob : 0, ob);
    }, 900);
  }
  function botBid() {
    var L = B.lots[B.n], restWorth = 0;
    for (var i = B.n; i < LOTS; i++) restWorth += B.lots[i].worth;
    var fair = B.oppCoins * L.worth / restWorth, bid = Math.round(fair * (.7 + Math.random() * .7));
    if (B.n === LOTS - 1) bid = B.oppCoins;     // spend it all on the last one
    return Math.max(0, Math.min(B.oppCoins, bid));
  }
  function settle(winner, price, botActual) {
    var L = B.lots[B.n], who = B.kind === "multi" ? K.oppName() : "The computer";
    if (winner === "me") { B.coins -= price; B.my += L.worth; }
    if (winner === "opp") { B.oppCoins -= price; B.opp += L.worth; }
    B.haul.push({ who: winner, name: L.name, worth: L.worth });
    var s = $("sold"); s.hidden = false; s.innerHTML = "";
    s.appendChild(document.createTextNode(winner === "me" ? "Yours for " + price : winner === "opp" ? who.replace(/^The /, "the ").replace(/^./, function (c) { return c.toUpperCase(); }) + " won it for " + price : "Tied bids: nobody gets it"));
    var sm = document.createElement("small"); sm.textContent = winner === "opp" ? "Your bid of " + B.bid + " stays secret." : winner === "me" ? "Their bid stays secret." : "Both bids were " + B.bid + "."; s.appendChild(sm);
    B.phase = "sold"; render();
    if (B.n >= LOTS - 1) { setTimeout(gameOver, 1800); return; }
    setTimeout(nextLot, 2200);
  }
  function gameOver() {
    B.phase = "over"; render();
    if (B.kind === "multi") return;
    var won = B.my > B.opp, tie = B.my === B.opp;
    K.overlay({ kicker: "Blindfold", title: tie ? "A draw." : won ? "You win." : "The computer wins.", text: "Your treasure " + B.my + " · the computer's " + B.opp + ".",
      actions: [["Play again", true, function () { K.closeOverlay(); reset("solo"); nextLot(); }], ["Challenge a friend", false, function () { K.closeOverlay(); K.openParty(); }]] });
  }

  /* ---------- 1v1 referee ---------- */
  function referee(from, m) {
    if (m.t !== "bid" || K.decided) return;
    if (!B.ref || B.ref.round !== K.round) B.ref = { round: K.round, n: 0, bids: {}, coins: {}, val: {}, lots: B.lots };
    var R = B.ref; if (m.n !== R.n || R.bids[from] !== undefined) return;
    if (R.coins[from] === undefined) R.coins[from] = COINS;
    R.bids[from] = Math.max(0, Math.min(R.coins[from], m.amt | 0));
    K.broadcast({ t: "bidin", id: from });
    var other = from === K.me ? K.opp : K.me;
    if (R.bids[other] === undefined) return;
    if (R.coins[other] === undefined) R.coins[other] = COINS;
    var a = R.bids[K.me], b = R.bids[K.opp], w = a > b ? K.me : b > a ? K.opp : null, price = w ? R.bids[w] : 0;
    if (w) { R.coins[w] -= price; R.val[w] = (R.val[w] || 0) + R.lots[R.n].worth; }
    R.bids = {}; R.n++;
    K.broadcast({ t: "result", winner: w, price: price });
    if (R.n >= LOTS) {
      var x = R.val[K.me] || 0, y = R.val[K.opp] || 0;
      setTimeout(function () { K.endRound(x > y ? K.me : y > x ? K.opp : null, { text: K.names[K.me] + "'s treasure " + x + " · " + K.names[K.opp] + "'s " + y + ".", delay: 300 }); }, 1800);
    }
  }

  /* ---------- drawing ---------- */
  function note(t, cls) { var n = $("note"); n.textContent = t; n.className = "note" + (cls ? " " + cls : ""); }
  function render() {
    var multi = K.multi();
    $("title").textContent = multi ? "Game " + (B.round || 1) : "Blindfold";
    $("kicker").textContent = multi ? "1v1 · match " + (K.score[K.me] || 0) + "–" + (K.score[K.opp] || 0) : "vs the computer";
    $("coins").textContent = B.coins + " ¢";
    $("myVal").textContent = B.my; $("oppVal").textContent = B.opp;
    $("oppLabel").textContent = (multi ? (K.names[K.opp] || "Rival") : "Computer") + "'s";
    $("bidBox").classList.toggle("locked", B.phase !== "bid");
    $("bidBtn").textContent = B.phase === "locked" ? "Bid placed" : "Place bid";
    var h = $("haul"); h.textContent = "";
    B.haul.forEach(function (x) { h.appendChild(K.el("span", x.who === "opp" ? "opp" : x.who ? "" : "lost", x.name + " " + x.worth)); });
  }

  $("minus").addEventListener("click", function () { setBid(B.bid - 1); });
  $("plus").addEventListener("click", function () { setBid(B.bid + 1); });
  $("bidRange").addEventListener("input", function () { setBid(+this.value); });
  $("bidBtn").addEventListener("click", place);
  ["minus", "plus", "bidBtn"].forEach(function (id) { $(id).addEventListener("touchend", function (e) { e.preventDefault(); this.click(); }, { passive: false }); });
  $("newBtn").addEventListener("click", function () { if (K.multi()) return; reset("solo"); nextLot(); });
  $("raceBtn").addEventListener("click", function () { K.openParty(); });
  $("quitBtn").addEventListener("click", function () { if (K.multi()) K.leave(); else location.href = "../"; });

  window.__bf = { B: function () { return B; } };
  reset("solo"); nextLot();
})();

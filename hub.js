/* [play] hub: the Deep Cut preview's depth counter, and today's dig status. */
(function () {
  "use strict";
  // Depth counter, in step with the 9 s preview loop in hub.css (descent 30% → 72%)
  var out = document.getElementById("dcDepth"), card = document.querySelector(".dc-world"), start = 0;
  if (card) card.addEventListener("animationiteration", function () { start = performance.now(); });
  function ease(x) { return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
  function frame(now) {
    if (!start) start = now;
    var t = ((now - start) % 9000) / 9000, d;
    if (t < .30) d = 0; else if (t < .72) d = ease((t - .30) / .42) * 850; else d = 850;
    out.textContent = Math.round(d / 10) * 10 + " m";
    requestAnimationFrame(frame);
  }
  if (out) requestAnimationFrame(frame);

  // Today's daily dig, from Deep Cut's saved result on this device
  try {
    var d = new Date(), key = "deepcut-daily-" + d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    var done = JSON.parse(localStorage.getItem(key) || "null"), st = document.getElementById("dcStatus");
    if (done && st) { st.textContent = "Today's dig done · " + (done.score * 10).toLocaleString("en-US") + " m"; st.classList.add("done"); }
  } catch (e) {}
})();
// Catnap: the next level to play on this device
(function () {
  try {
    var prog = JSON.parse(localStorage.getItem("catnap-progress") || "null"), diff = JSON.parse(localStorage.getItem("catnap-diff") || '"normal"');
    var st = document.getElementById("cnStatus"); if (!st || !prog) return;
    var s = prog[diff] || {}, l = 1; while (s[l]) l++;
    var names = { easy: "Easy", normal: "Normal", hard: "Hard", ultra: "Ultra" };
    if (l > 1) { st.textContent = (l - 1) + " " + (names[diff] || "") + " level" + (l > 2 ? "s" : "") + " solved · level " + l + " next"; }
  } catch (e) {}
})();
// Recently played: the games opened on this device (saved by each game) move to the top
(function () {
  var grid = document.querySelector(".games"); if (!grid) return;
  var recent = []; try { recent = JSON.parse(localStorage.getItem("play-recent") || "[]"); } catch (e) {}
  var cards = {}; grid.querySelectorAll("a.game").forEach(function (a) { cards[a.getAttribute("href").replace(/\/$/, "")] = a; });
  var picked = recent.filter(function (g) { return cards[g]; }).slice(0, 4);
  if (!picked.length) return;
  function label(text) { var h = document.createElement("h2"); h.className = "row-label"; h.textContent = text; return h; }
  var all = grid.insertBefore(label("All games"), grid.firstElementChild);
  grid.insertBefore(label("Recently played"), all);
  picked.forEach(function (g) { cards[g].classList.add("recent"); grid.insertBefore(cards[g], all); });
})();

// Builds chain/words.js from Deep Cut's answer bank: node tools/chain-words.js
const fs = require("fs"), path = require("path");
const DC = path.join(__dirname, "..", "deep-cut");
global.window = {};
eval(fs.readFileSync(path.join(DC, "categories.js"), "utf8"));
for (const f of fs.readdirSync(path.join(DC, "bank"))) eval(fs.readFileSync(path.join(DC, "bank", f), "utf8"));
const C = window.DEEPCUT_CATEGORIES;
const POOLS = {
  animals: { name: "Animals", re: /animal|bird|mammal|sea creature|creepy crawly|reptile|dog breed|cat breed|snake|rodent|monkey|whale|dinosaur|fish\b|a pet$|horse|bug that/i, not: /sound|baby|collective|nocturnal|crop|product/i },
  food: { name: "Food and drink", re: /fruit|vegetable|dessert|cheese|herb or spice|nut or seed|bread|pasta|snack|cake|cookie|sweet or candy|breakfast food|soup|sauce|seafood|mushroom|bean or legume|pastry|sandwich|salad ingredient|pizza topping|food beginning|a pie$|dumpling|sausage|ice cream|a drink$|hot drink/i, not: /smoothie/i },
  countries: { name: "Countries", re: /country/i, not: /^$/ },
  cities: { name: "Cities", re: /a city in|capital city/i, not: /^$/ },
  home: { name: "Around the house", re: /in a kitchen|in a bathroom|in a bedroom|in a living room|in a garage|furniture|kitchen appliance|a tool$|used for cleaning|container|in a fridge|in a garden/i, not: /^$/ }
};
const norm = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const out = {};
for (const [key, p] of Object.entries(POOLS)) {
  const seen = new Map(), cats = [];
  for (const c of C) {
    if (!p.re.test(c.p) || p.not.test(c.p)) continue;
    cats.push(c.p);
    for (const k of ["d", "f", "o", "r", "x", "g"]) for (const ans of (c[k] || "").split(",").filter(Boolean)) {
      const forms = ans.split("/").map(norm).filter(w => w.length >= 2);
      if (!forms.length) continue;
      if (forms.some(f => seen.has(f))) continue;
      const entry = (["d", "f", "o"].includes(k) ? "1" : "0") + forms.join("|");
      forms.forEach(f => seen.set(f, entry));
    }
  }
  const words = [...new Set(seen.values())].sort();
  const letters = {}; words.forEach(w => { const l = w[1]; letters[l] = (letters[l] || 0) + 1; });
  console.log(key, words.length, "from", cats.length, "categories; letters:", Object.keys(letters).sort().join(""));
  console.log("   " + cats.join(" / "));
  out[key] = { name: p.name, words };
}
fs.writeFileSync(path.join(__dirname, "..", "chain", "words.js"),
  "/* Chain word lists, built from Deep Cut's answer bank by tools/chain-words.js. \"a|b\" means a, also accept b; a leading 1 marks an everyday answer. */\nwindow.CHAIN_POOLS = " + JSON.stringify(out) + ";\n");

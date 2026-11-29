/* DEEP CUT encyclopedia check.
   When an answer isn't in our word bank, look it up on Wikipedia: if an article with that
   name exists and its description, intro or categories fit the prompt, the answer counts.
   It isn't on our list of common answers, so it is rated by how much the article is read:
   well read = Schooler, less read = Rare, rarely read = Deep Cut.

   DeepCutVerify(prompt, text, done) -> done(null) or done({ title, tier }) */
(function (root) {
  "use strict";

  var API = "https://en.wikipedia.org/w/api.php";
  var TIMEOUT = 4500;
  var cache = Object.create(null);

  // prompts where an encyclopedia can't judge the answer
  var SKIP = /rhymes|compound word|word that means|word beginning|say when|reason|afraid|lost|celebrate|scream|before bed|in the morning|pocket|that's|something (red|yellow|green|blue|white|orange|purple|pink|brown|black|soft|cold|hot|sticky|sharp|round)|with (legs|buttons|a key)|you fold|you plug|comes in pairs|desert island|fridge|car boot|didn't exist/i;

  var STOP = ("name a an the something some type kind of you your in at on that with from find would might could see do " +
    "thing things people usually any part piece which can is are be famous found common often make made using used use " +
    "for to and or what inside popular traditional beginning starting letter you'd youd its it there this place").split(" ");

  var SYN = {
    range: ["mountain", "range", "peak", "volcano"], ape: ["ape", "monkey", "primate"], legume: ["legume", "bean", "pea", "lentil"], grain: ["grain", "cereal"], dolphin: ["dolphin", "whale", "porpoise"], goddess: ["god", "goddess", "deity"], appliance: ["appliance", "kitchen", "cooking"], crop: ["crop", "plant", "cultivated"], territory: ["province", "territory"], condiment: ["condiment", "sauce"],
    topping: ["topping", "cheese", "meat", "vegetable", "sauce", "sausage", "fish", "mushroom", "herb", "pizza"],
    drink: ["beverage", "soda", "soft drink", "juice", "liquor", "cocktail", "beer", "wine", "spirit", "tea", "coffee", "liqueur", "milk"],
    job: ["occupation", "profession", "worker", "person who", "people who", "employee", "career", "trade", "practitioner", "specialist"],
    usa: ["united states", "american", "u.s.", "texas", "california", "florida", "new york", "ohio", "illinois", "georgia", "carolina", "virginia", "tennessee", "kentucky", "nevada", "arizona", "colorado", "oregon", "washington", "michigan", "pennsylvania", "massachusetts", "louisiana", "alabama", "missouri", "minnesota", "wisconsin", "indiana", "iowa", "kansas", "oklahoma", "utah", "idaho", "montana", "alaska", "hawaii"], us: ["united states"],
    uk: ["united kingdom", "britain", "british", "england", "scotland", "wales"],
    fruit: ["berry", "berries", "citrus", "fruit", "cultivar", "apple", "melon", "plum", "pear", "grape", "hybrid fruit"],
    vegetable: ["vegetable", "root", "legume", "edible plant", "cultivar", "brassica", "squash", "allium"],
    kitchen: ["cooking", "cookware", "utensil", "kitchenware", "appliance", "food preparation", "tableware", "container"],
    sport: ["sport", "game", "athletic", "racing", "competition", "martial art"],
    body: ["anatomy", "human", "tissue", "organ", "bone", "muscle", "gland", "joint", "limb"],
    wear: ["garment", "undergarment", "clothing", "dress", "trousers", "shirt", "coat", "hat", "shoe", "clothes", "worn", "apparel", "footwear", "headwear", "fashion", "jewellery", "jewelry", "accessory", "underwear", "costume"],
    animal: ["mammal", "reptile", "bird", "fish", "insect", "amphibian", "animal"],
    mammal: ["mammal"], creature: ["marine", "sea", "marine", "sea", "animal", "fish", "mollusc", "crustacean"],
    bird: ["bird", "avian"], dog: ["dog"], cat: ["cat"], horse: ["horse", "pony"],
    tree: ["tree", "conifer"], flower: ["flowering plant", "plant", "flower"],
    plant: ["plant"], houseplant: ["plant"],
    city: ["city", "capital", "town", "metropolis", "municipality", "commune"],
    country: ["sovereign state", "country", "nation", "republic", "kingdom", "island"],
    capital: ["capital", "city"], island: ["island", "archipelago", "atoll"],
    dessert: ["dessert", "sweet", "pudding", "cake", "pastry", "confection"],
    dish: ["dish", "cuisine", "food"], food: ["dish", "cuisine", "food", "edible"],
    cheese: ["cheese"], bread: ["bread", "flatbread", "baked"], soup: ["soup", "stew", "broth"],
    sauce: ["sauce", "condiment", "dip", "dressing"], condiment: ["condiment", "sauce"],
    spice: ["spice", "herb", "seasoning"], herb: ["herb", "spice", "plant"],
    instrument: ["musical instrument", "instrument"], game: ["game"], tool: ["tool"],
    vehicle: ["vehicle", "car", "automobile", "aircraft", "boat", "ship"], wheels: ["vehicle", "car", "cart", "bicycle"],
    boat: ["boat", "ship", "vessel", "watercraft"], language: ["language"], currency: ["currency", "money"],
    element: ["chemical element", "element"], metal: ["metal", "alloy", "element"], gemstone: ["gemstone", "gem", "mineral"],
    dinosaur: ["dinosaur"], reptile: ["reptile", "lizard", "snake", "turtle", "crocodile"], insect: ["insect", "beetle", "fly"],
    bug: ["insect", "arachnid", "spider"], fish: ["fish"], shark: ["shark"], snake: ["snake"],
    river: ["river"], lake: ["lake"], mountain: ["mountain", "peak", "range", "volcano"], volcano: ["volcano"],
    desert: ["desert"], sea: ["sea", "ocean", "gulf", "bay"], ocean: ["ocean", "sea"],
    dance: ["dance"], genre: ["genre", "music"], cuisine: ["cuisine"], pasta: ["pasta"], noodle: ["noodle", "pasta"],
    cake: ["cake"], cookie: ["cookie", "biscuit"], biscuit: ["biscuit", "cookie"], candy: ["confection", "candy", "sweet"],
    pie: ["pie", "tart"], sandwich: ["sandwich"], cocktail: ["cocktail"], tea: ["tea"], coffee: ["coffee"],
    breed: ["breed", "crossbreed", "dog type", "landrace"], monkey: ["monkey", "ape", "primate"], rodent: ["rodent"], whale: ["whale", "dolphin", "cetacean"],
    mushroom: ["mushroom", "fungus", "fungi"], mineral: ["mineral", "rock"], rock: ["rock", "mineral"],
    martial: ["martial art"], card: ["card game"], toy: ["toy"], hat: ["hat", "headwear", "cap"], shoe: ["shoe", "footwear", "boot"],
    furniture: ["furniture"], fabric: ["fabric", "textile"], hairstyle: ["hairstyle", "haircut"], bone: ["bone"], organ: ["organ"],
    illness: ["disease", "infection", "disorder", "syndrome", "condition"], landmark: ["landmark", "monument", "building", "tower"],
    festival: ["festival", "holiday", "celebration"], holiday: ["holiday", "festival", "observance"], constellation: ["constellation"],
    planet: ["planet", "moon", "dwarf planet", "satellite"], space: ["astronomical", "star", "planet", "galaxy", "nebula"],
    weather: ["weather", "meteorolog", "storm", "wind", "precipitation"], cloud: ["cloud"], shape: ["shape", "polygon", "geometr"],
    unit: ["unit"], measurement: ["unit of"], emotion: ["emotion", "feeling"], feeling: ["emotion", "feeling"],
    science: ["science", "study of", "branch"], subject: ["subject", "discipline", "study"], art: ["art"], genre2: ["genre"]
  };

  function norm(s) {
    return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/&/g, " and ").replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(the|a|an) /, "");
  }
  function key(s) { return norm(s).replace(/ /g, ""); }
  function single(w) { return /ies$/.test(w) ? w.slice(0, -3) + "y" : /(ss|us|is)$/.test(w) ? w : /s$/.test(w) ? w.slice(0, -1) : w; }

  // Main nouns too vague to check against an article: those prompts rely on the word bank alone.
  var WEAK = ("item way member mark first pack use put make come grow go want collect before morning reason lost afraid say " +
    "word noun product trait term method white black living round sharp soft sticky cold hot button plug screen glass paper " +
    "red yellow green blue orange purple pink brown sound smell texture style flavour flavor ingredient decoration crawly fly " +
    "wheel car key gear art tv town train first aid").split(" ");
  // Place words must match too: "a city in the USA" needs a city AND the USA.
  var GEO = ["usa", "us", "uk", "america", "europe", "asia", "africa", "australia", "oceania", "canada", "japan", "italy",
    "france", "india", "china", "mexico", "spain", "germany", "england", "scotland", "ireland", "brazil", "caribbean", "arctic", "antarctic"];
  var PREP = /^(in|on|at|from|with|that|you|for|of|by|to|which|who|where|when|beginning|starting)$/;
  function content(w) { return w.length > 1 && STOP.indexOf(w) < 0; }
  // Returns the groups of words an article has to mention: the main noun, plus any place.
  function keywords(prompt) {
    var all = norm(prompt).replace(/^name /, "").split(" ");
    var first = [];
    for (var i = 0; i < all.length && !PREP.test(all[i]); i++) first.push(all[i]);
    var headWords = first.filter(content).map(single);
    var words = all.filter(content).map(single);
    var head = headWords.length ? headWords[headWords.length - 1] : words[0];
    var groups = [];
    var add = function (w) { groups.push([w].concat(SYN[w] || [])); };
    if (head) add(head);
    words.forEach(function (w) { if (w !== head && GEO.indexOf(w) >= 0) add(w); });
    return { groups: groups, words: words };
  }
  function fits(text, kw) {
    text = " " + text.toLowerCase().replace(/[^a-z0-9.]+/g, " ") + " ";
    return kw.groups.length > 0 && kw.groups.every(function (g) { return fitsOne(text, g); });
  }
  function fitsOne(text, keys) {
    return keys.some(function (k) {
      return new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(s|es)?\\b").test(text);
    });
  }

  function lev(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // "Jacksonville, Florida" and "Mercury (planet)" both count as the name before the comma or bracket
  function titleKeys(t) { var base = t.replace(/\s*\(.*\)$/, ""); return [key(t), key(base), key(base.split(",")[0])]; }
  function close(guess, title) {
    var g = key(guess);
    return titleKeys(title).some(function (t) { return t === g || (g.length >= 6 && lev(g, t) <= (g.length >= 10 ? 2 : 1)); });
  }

  function views(p) {
    var v = p.pageviews ? Object.keys(p.pageviews).map(function (d) { return p.pageviews[d]; }).filter(function (x) { return x != null; }) : [];
    return v.length ? v.reduce(function (a, b) { return a + b; }, 0) / v.length : 0;
  }
  function tierFor(v) { return v >= 1500 ? "o" : v >= 250 ? "r" : "x"; }

  function get(params) {
    var q = Object.keys(params).map(function (k) { return k + "=" + encodeURIComponent(params[k]); }).join("&");
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var t = setTimeout(function () { if (ctl) ctl.abort(); }, TIMEOUT);
    return fetch(API + "?" + q, ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(t); return r.json(); });
  }
  var PROPS = { action: "query", format: "json", formatversion: 2, origin: "*", redirects: 1,
    prop: "description|extracts|pageprops|pageviews|categories", exintro: 1, explaintext: 1, exchars: 500,
    exlimit: "max", cllimit: "max", clshow: "!hidden", pvipdays: 30 };
  function withProps(extra) { var o = {}, k; for (k in PROPS) o[k] = PROPS[k]; for (k in extra) o[k] = extra[k]; return o; }

  function judge(pages, prompt, text, byTitle) {
    var keys = keywords(prompt);
    var letter = (/beginning with ([a-z])\b/i.exec(prompt) || [])[1];
    for (var i = 0; i < pages.length; i++) {
      var p = pages[i];
      if (!p || p.missing || p.invalid || (p.pageprops && "disambiguation" in p.pageprops)) continue;
      if (!byTitle && !close(text, p.title)) continue;
      if (letter && key(text)[0] !== letter.toLowerCase()) continue;
      // the article's own one-line description, its first sentence and its categories
      var firstSentence = (p.extract || "").split(/\.\s/)[0];
      var blob = [p.description || "", firstSentence, (p.categories || []).map(function (c) { return c.title.replace(/^Category:/, ""); }).join(". ")].join(" . ");
      if (!fits(blob, keys)) continue;
      // the bare category word itself ("fruit" for "Name a fruit") doesn't count
      if (keys.words.indexOf(single(norm(text))) >= 0) continue;
      return { title: p.title.replace(/\s*\(.*\)$/, "").split(",")[0], tier: tierFor(views(p)) };
    }
    return null;
  }

  function verify(prompt, text, done) {
    var clean = String(text || "").trim().slice(0, 60), k = key(clean);
    var kw = keywords(prompt);
    if (k.length < 3 || SKIP.test(prompt) || /part of|black and white|with (stripes|spots|a shell)/i.test(prompt) ||
        !kw.groups.length || WEAK.indexOf(kw.groups[0][0]) >= 0 || !root.fetch) { done(null); return; }
    var ck = prompt + "|" + k;
    if (ck in cache) { done(cache[ck]); return; }
    var finish = function (r) { cache[ck] = r; done(r); };
    var t = norm(clean);
    var title = function (s) { return s.replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); }); };
    var variants = [clean, t.charAt(0).toUpperCase() + t.slice(1), title(t), t.toUpperCase()]
      .filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join("|");
    // 1) the exact article (following redirects, so "MMA" finds "Mixed martial arts")
    get(withProps({ titles: variants })).then(function (j) {
      var pages = (j.query && j.query.pages) || [];
      var hit = judge(pages, prompt, clean, true);
      if (hit) return finish(hit);
      // 2) a search, accepting only a result whose title is the same word
      return get(withProps({ generator: "search", gsrsearch: clean, gsrlimit: 4 })).then(function (j2) {
        var res = ((j2.query && j2.query.pages) || []).sort(function (a, b) { return a.index - b.index; });
        finish(judge(res, prompt, clean, false));
      });
    }).catch(function () { done(null); });
  }

  root.DeepCutVerify = verify;
  root.DeepCutVerify.keywords = keywords;
})(this);

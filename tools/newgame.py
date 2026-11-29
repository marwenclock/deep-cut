"""Writes the index.html shell for a kit game: python tools/newgame.py <slug>
   The <head> (title, description, link preview, icon) and scripts come from GAMES; the body is
   the game's own markup from <slug>/body.html."""
import os, sys, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://marwenclock.github.io/deep-cut/"
BACK = '<button class="icon-btn" type="button" id="quitBtn" aria-label="All games"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
RACE = '<button class="tool solo-only" type="button" id="raceBtn"><svg viewBox="0 0 24 24"><circle cx="8" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="16" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 19c.6-3 2.6-5 5-5s4.4 2 5 5M11 19c.6-3 2.6-5 5-5s4.4 2 5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>1v1</button>'
GAMES = {
  "pour": ("Pour", "Pour · stop on the line", "Hold to pour, let go on the line. Closest pour wins; spill and you score nothing. Solo or 1v1.", "bankasi/pour/v1/", "%3Cpath d='M20 14h24l-3 38H23z' fill='none' stroke='%23f4f3ef' stroke-width='4' stroke-linejoin='round'/%3E%3Cpath d='M22 34h20l-1.6 16H23.6z' fill='%238fb3dc'/%3E", []),
  "echo": ("Echo", "Echo · play it back", "Watch the pattern, play it back. It grows by one every round, and the first to slip loses. Solo or 1v1.", "bankasi/echo/v1/", "%3Crect x='12' y='12' width='17' height='17' rx='4' fill='%23f4f3ef'/%3E%3Crect x='35' y='12' width='17' height='17' rx='4' fill='%23555'/%3E%3Crect x='12' y='35' width='17' height='17' rx='4' fill='%23555'/%3E%3Crect x='35' y='35' width='17' height='17' rx='4' fill='%23b39ad6'/%3E", []),
  "highball": ("Highball", "Highball · the number mind game", "Both pick a card from 1 to 10 in secret. Higher scores, but if the gap is more than 3, the lower card steals it. Solo or 1v1.", "bankasi/highball/v1/", "%3Crect x='14' y='10' width='26' height='38' rx='5' fill='%23f4f3ef'/%3E%3Crect x='26' y='18' width='26' height='38' rx='5' fill='%239fb4c9' stroke='%23151515' stroke-width='3'/%3E", []),
  "blindfold": ("Blindfold", "Blindfold · secret bids, 100 coins", "Nine treasures, 100 coins each, secret bids. Only the winning bid is ever shown. Richest collection wins. Solo or 1v1.", "bankasi/blindfold/v1/", "%3Ccircle cx='32' cy='32' r='16' fill='%23d6b65f'/%3E%3Cpath d='M10 30h44' stroke='%23151515' stroke-width='8'/%3E", []),
  "hot-seat": ("Hot Seat", "Hot Seat · four doors, one prize", "Hide the prize behind one of four doors, then guess where they hid theirs. A mind-reading game for two.", "bankasi/hotseat/v1/", "%3Crect x='10' y='16' width='10' height='34' rx='2' fill='%23555'/%3E%3Crect x='22' y='16' width='10' height='34' rx='2' fill='%23f4f3ef'/%3E%3Crect x='34' y='16' width='10' height='34' rx='2' fill='%23555'/%3E%3Crect x='46' y='16' width='10' height='34' rx='2' fill='%23555'/%3E", []),
  "odd-one-out": ("Odd One Out", "Odd One Out · which one doesn't belong?", "Four words, one doesn't belong. First to spot it takes the point. Solo or 1v1.", "bankasi/oddoneout/v1/", "%3Ccircle cx='22' cy='22' r='8' fill='%23f4f3ef'/%3E%3Ccircle cx='42' cy='22' r='8' fill='%23f4f3ef'/%3E%3Ccircle cx='22' cy='42' r='8' fill='%23f4f3ef'/%3E%3Crect x='34' y='34' width='16' height='16' rx='3' fill='%23e3987a'/%3E", ["sets.js"]),
  "closer": ("Closer", "Closer · how tall, how many, what year?", "A question with a number for an answer. Closest guess takes the round. Solo or 1v1.", "bankasi/closer/v1/", "%3Cpath d='M12 44h40' stroke='%23f4f3ef' stroke-width='4' stroke-linecap='round'/%3E%3Cpath d='M32 14v22' stroke='%23e3987a' stroke-width='5' stroke-linecap='round'/%3E%3Ccircle cx='32' cy='44' r='5' fill='%23f4f3ef'/%3E", ["questions.js"]),
  "anagram-race": ("Anagram Race", "Anagram Race · unscramble it first", "The same scrambled word for both of you. First to unscramble it wins. Words get longer every round. Solo or 1v1.", "bankasi/anagram/v1/", "%3Crect x='8' y='22' width='14' height='20' rx='3' fill='%23f4f3ef'/%3E%3Crect x='25' y='22' width='14' height='20' rx='3' fill='%23f4f3ef'/%3E%3Crect x='42' y='22' width='14' height='20' rx='3' fill='%239fb4c9'/%3E", ["words.js"]),
}
HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>{title} · [play] by Bankasi Media</title>
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="[play] by Bankasi Media">
<meta property="og:title" content="{ogt}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{base}og/{slug}.png?v=1">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="{base}og/{slug}.png?v=1">
<meta name="theme-color" content="#151515">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%23151515'/%3E{icon}%3C/svg%3E">
<link rel="preload" href="../fonts/geist-v1.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../kit/kit.css?v=2">
<link rel="stylesheet" href="style.css?v=1">
</head>
<body>
<main>
  <section class="screen" id="screen-game">
    <div class="game">
{body}
    </div>
  </section>
</main>
<script src="https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js"></script>
<script>window.BANKASI_NET_BASE = "{chan}";</script>
<script src="../deep-cut/net.js?v=16"></script>
<script src="../kit/kit.js?v=2"></script>
{extra}<script src="app.js?v=1"></script>
</body>
</html>
"""
for slug in (sys.argv[1:] or GAMES):
    t, ogt, desc, chan, icon, extra = GAMES[slug]
    body = open(os.path.join(ROOT, slug, "body.html"), encoding="utf8").read().replace("{BACK}", BACK).replace("{RACE}", RACE)
    out = HEAD.format(title=html.escape(t), ogt=html.escape(ogt), desc=html.escape(desc), base=BASE, slug=slug, icon=icon, chan=chan, body=body.rstrip(),
                      extra="".join('<script src="%s?v=1"></script>\n' % e for e in extra))
    with open(os.path.join(ROOT, slug, "index.html"), "w", encoding="utf8", newline="\n") as f: f.write(out)
    print("wrote", slug)

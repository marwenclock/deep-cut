"""Writes each kit game's join/ invite page (Open Graph card + redirect) and the shared <head>.
   python tools/pages.py"""
import os, html
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://marwenclock.github.io/deep-cut/"
GAMES = {
  "tap-duel": dict(title="Tap Duel", invite="You've been challenged to a Tap Duel", desc="Wait for the word. Tap first. Flinch and you lose the round."),
  "snap-shot": dict(title="Snap Shot", invite="You've been challenged to Snap Shot", desc="A shape flashes up, then it's gone. Redraw it from memory: closest wins."),
  "liars-grid": dict(title="Liar's Grid", invite="You've been challenged to Liar's Grid", desc="Hide three cats, hunt for theirs. Warm or cold? Everyone gets one lie."),
  "chain": dict(title="Chain", invite="You've been challenged to Chain", desc="Name a word that starts with the last letter of theirs, before the clock runs out."),
  "redacted": dict(title="Redacted", invite="You've been challenged to Redacted", desc="A blacked-out saying comes back one word at a time. First to call it wins."),
  "pour": dict(title="Pour", invite="You've been challenged to Pour", desc="Hold to pour, let go on the line. Closest pour wins. Spill and you score nothing."),
  "echo": dict(title="Echo", invite="You've been challenged to Echo", desc="Watch the pattern, play it back. It grows every round. First to slip loses."),
  "highball": dict(title="Highball", invite="You've been challenged to Highball", desc="Pick a card from 1 to 10 in secret. Higher scores, unless the gap is too big."),
  "blindfold": dict(title="Blindfold", invite="You've been challenged to Blindfold", desc="100 coins, 9 treasures, secret bids. Only the winning bid is ever shown."),
  "hot-seat": dict(title="Hot Seat", invite="You've been challenged to Hot Seat", desc="Hide the prize behind one of four doors. Can they read your mind?"),
  "odd-one-out": dict(title="Odd One Out", invite="You've been challenged to Odd One Out", desc="Four words, one doesn't belong. First to spot it takes the point."),
  "closer": dict(title="Closer", invite="You've been challenged to Closer", desc="How tall? How many? What year? Closest guess takes the round."),
  "anagram-race": dict(title="Anagram Race", invite="You've been challenged to an Anagram Race", desc="Same scrambled word for both of you. First to unscramble it wins."),
}
JOIN = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<!-- Invite links point here so iMessage, WhatsApp etc. show an invite card; people are sent straight on to the party -->
<title>You've been challenged · {title} 1v1</title>
<meta name="description" content="{desc}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="[play] by Bankasi Media">
<meta property="og:title" content="{invite}">
<meta property="og:description" content="{desc}">
<meta property="og:image" content="{base}og/{slug}-invite.png?v=1">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="You've been challenged. A {title} 1v1 invite from [play] by Bankasi Media.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{invite}">
<meta name="twitter:image" content="{base}og/{slug}-invite.png?v=1">
<meta name="theme-color" content="#151515">
<script>
  (function () {{
    var q = new URLSearchParams(location.search), c = (q.get("c") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5), b = q.get("b");
    location.replace("../" + (c ? "?join=" + c + (b ? "&b=" + encodeURIComponent(b) : "") : ""));
  }})();
</script>
<style>body {{ margin: 0; min-height: 100vh; display: grid; place-items: center; background: #151515; color: #f4f3ef; font: 600 18px system-ui, sans-serif; }} a {{ color: inherit; }}</style>
</head>
<body><a href="../">Joining the game…</a></body>
</html>
"""
for slug, g in GAMES.items():
    os.makedirs(os.path.join(ROOT, slug, "join"), exist_ok=True)
    e = {k: html.escape(v, quote=True) for k, v in g.items()}
    with open(os.path.join(ROOT, slug, "join", "index.html"), "w", encoding="utf8", newline="\n") as f:
        f.write(JOIN.format(base=BASE, slug=slug, **e))
print("ok")

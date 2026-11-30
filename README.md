# [play] · games by Bankasi Media

The Bankasi Media games room. The front page (`index.html`, `hub.css`, `hub.js`) is the
game picker: each game gets a card with a live preview. Every game lives in its own folder
and shares `fonts/` (Geist). To add a game, make a folder and add a card to `index.html`.
Old Deep Cut invite links at the root (`?join=CODE`) are forwarded to `deep-cut/`.

## Hosting and the 1v1 relay

Live at https://play.bankasimedia.com as one Cloudflare Worker (`wrangler.jsonc`): it serves
the static files and runs the 1v1 relay at `/relay` (`relay/worker.js`). Cloudflare's Git
integration deploys it on every push to `main`; there is no build step. `.assetsignore`
keeps the Worker code, tools and repo files from being served.

Every party is one Durable Object, named after the game's channel and the party code. It
passes messages between the players in order and keeps the last few hundred so a phone that
drops out briefly catches up. Players reach it over a WebSocket on the site's own address
(port 443), and fall back to ordinary web requests (long-polling) on networks that block
WebSockets, such as school Wi-Fi. `deep-cut/net.js` is the client every game uses.

To run it locally: `npx wrangler dev` (no Cloudflare login needed). On a long Windows path,
add `--persist-to` with a short folder, or local storage fails to open.

## Deep Cut · the daily dig (`deep-cut/`)

A word game. Each prompt asks you to name one thing ("Name a fruit").
You get one answer and 25 seconds to lock it in. The rarer your answer, the deeper you dig:
every point is 10 metres, and a perfect 7-prompt dig reaches 7,000 m.

| Grade | Points | Meaning |
|---|---|---|
| Plankton | 10 | the first thing everyone says |
| Too Clever | 15 | feels clever, but lots of people think of it |
| Schooler | 30 | common enough |
| Rare | 60 | genuinely uncommon |
| Deep Cut | 85 | hardly anyone says it |
| One in a Million | 100 | the single rarest answer, hidden |

Answers that aren't in the word bank score 0, as does running out of time.

**Modes**
- **Daily dig:** the same 7 prompts for everyone, once a day, with a shareable result.
- **Endless dig:** unlimited random digs.
- **1v1 party:** one player creates a party and shares the 5-letter code or invite link
  (`deep-cut/?join=CODE`). Both get the same prompts, each locks in one answer, and whoever digs
  deeper wins. The host's browser runs the game, and both players swap messages through
  the site's own relay (`net.js`, see "Hosting and the 1v1 relay" below).

**Word bank:** 325 everyday categories with about 16,600 answers ranked by how common they
are (`categories.js` plus the packs in `bank/`), with no fandoms, brands or celebrities.
Endless and 1v1 digs show prompts you haven't seen first (remembered on your device, and
in a 1v1 both players' history counts), so repeats are rare. The daily is the same for everyone.

**Autocorrect:** answers are matched forgivingly: typos (one slip in 4+ letters, two in 7+,
three in 12+, swapped letters count as one), doubled or missing letters, plurals, spelling by
ear ("chiwawa") and extra words ("oak tree"). The game shows what it corrected your answer to.
It also finds a listed answer inside a longer phrase ("red apple", "stuck in traffic").

**Encyclopedia check:** an answer that still isn't in the word bank is looked up on Wikipedia
(`verify.js`, run by the host or solo player). If the article's description, first sentence or
categories fit the prompt (and any place in it, like "in the USA"), it counts, rated by how much
the article is read: Schooler, Rare or Deep Cut. Prompts an encyclopedia can't judge ("something
red", "a reason you might be late") rely on the word bank alone. The typed answer is sent to Wikipedia.

**Chat:** in a 1v1, the chat button (top right) opens a chat with quick reactions; new messages
pop up as a toast with an unread badge.

Files in `deep-cut/`: `index.html`, `style.css`, `app.js` (UI, dig animation, networking), `engine.js`
(matching, scoring, match state), `verify.js`, `net.js`, `world.js`, `categories.js` and `bank/` (word bank).
Shared: `fonts/` (Geist, OFL).

## Catnap (`catnap/`)

A logic puzzle in the one-per-row-column-and-region family (rules and flow modelled on
Meowdoku, in the Bankasi Media look with original art). An N×N board of rounded tiles is split
into N colours: put one cat in every row, column and colour, with no cats in the eight squares
around a cat. 1st tap marks ✕, 2nd places a cat, 3rd clears; drag to mark several. Red cats
break a rule. The page opens straight onto your next level.

- **Difficulties:** Normal 6×6 and Hard 8×8 (each starts with one locked cat), Ultra 9×9 (no starter).
- **Levels:** numbered levels per difficulty, generated from a fixed seed so level 12 on Hard is
  the same board for everyone; each board has exactly one solution (checked by the solver in
  `engine.js`). Progress and best times are saved on the device. Hint, undo, restart.
- **1v1 race:** the host picks the difficulty and 1 board, best of 3 or best of 5. Both players
  get the same freshly generated board after a countdown, see each other's progress, and the
  host's browser decides who finished first. It uses the Deep Cut relay (`deep-cut/net.js`) on
  its own channel; invite links go through `catnap/join/` for a preview card.

Link-preview images live in `og/` and are drawn from `og/cards.html` (see the comment at its top).

## The game kit (`kit/`)

`kit/kit.js` and `kit/kit.css` give every newer game the same brand bar, How to play dialog and
1v1 flow: name, party code, invite through the share sheet (`<game>/join/` carries the link
preview), a lobby where the host picks the settings, a 3-2-1 countdown, round results, best-of
scoring and rematch. Messages go through the shared relay (`deep-cut/net.js`) on each game's own
channel, and the host's browser referees. `tools/pages.py` writes the `join/` pages.

## Tap Duel (`tap-duel/`)

Wait for DRAW, then tap. Tapping early, or on a decoy word (DRAT, DREW…), loses the round.
Reactions are timed on each player's own device, so lag never decides a round. Solo: best of 5
against the computer (Easy, Quick, Sharp). 1v1: best of 3, 5 or 7.

## Snap Shot (`snap-shot/`)

A shape shows for a couple of seconds, then you redraw it in the same spot. The 0–100 score
compares your lines and the shape both ways (coverage and accuracy). Shapes get harder and show
for less time each round. Solo: 5 shapes. 1v1: higher score takes the round, and you see each
other's drawings.

## Liar's Grid (`liars-grid/`)

Hide 3 cats on a 5×5 grid, then take turns picking squares on the other grid: found, warm (a cat
touches it) or cold. Each player may lie once per game (never about a found cat); lies are shown
at the end. Your cats never leave your phone. Solo: the computer weighs every hiding spot that
fits its answers, allowing for one lie.

## Chain (`chain/`)

Name something in the category that starts with the last letter of the word before. No repeats,
and the clock shrinks from 15 to 6 seconds. Word lists (Animals, Food and drink, Countries,
Cities, Around the house) are built from Deep Cut's bank by `node tools/chain-words.js`.

## Redacted (`redacted/`)

A blacked-out saying comes back one word at a time (little words first). Type it to call it;
small typos are fine, wrong calls lock you out for 2 seconds. Sayings live in `redacted/sayings.js`.

## Pour (`pour/`)

Hold to pour, let go on the line. The pour speeds up the longer you hold and drips a little after
you let go; every 1% off the line costs 8 points and spilling scores nothing. From pour 3 the line
hides once you start. Timed on each player's own phone.

## Echo (`echo/`)

Repeat a growing pattern of lit tiles on a 3×3 pad. Solo: how long can you go. 1v1: same pattern
for both; the first level where one slips and the other doesn't decides the round.

## Highball (`highball/`)

Cards 1–10, each played once, in secret. The higher card scores its value unless the cards are more
than 3 apart, when the lower card steals it. Ten turns.

## Blindfold (`blindfold/`)

Nine treasures with their worth on the tag, 100 coins each, secret bids. The winner pays and only
the winning bid is shown; equal bids mean nobody gets it. Most valuable collection wins.

## Hot Seat (`hot-seat/`)

Ten turns, roles swap each turn: the hider picks one of four doors, the seeker guesses. Found: 3 to
the seeker; missed: 1 to the hider.

## Odd One Out (`odd-one-out/`)

Four words, one doesn't belong. Sets live in `odd-one-out/sets.js` (odd word first, then the three
that belong, then the reason).

## Closer (`closer/`)

Number questions (`closer/questions.js`): heights, years, counts. Closest guess wins; solo scores by
how far off you were.

## Anagram Race (`anagram-race/`)

Unscramble a word (tap tiles or type), 5 to 8 letters as rounds go on, with hints at 20 and 40
seconds. Words in `anagram-race/words.js` are picked to have no common anagram.

New kit games get their page shell from `python tools/newgame.py <slug>` (head, link preview and
scripts) around the game's own `<slug>/body.html`.

# Deep Cut

A 1v1 category game by Bankasi Media. Each round shows a category ("Name a fruit").
Type answers before the timer runs out; the first player to name an answer claims it.
Common answers score 1, uncommon 2, rare 3, and every category hides one deep cut worth 8.

- **Party codes:** one player creates a party and shares the 5-letter code or invite link
  (`?join=CODE`); the other joins. Practice solo mode is also available.
- **No server:** players connect browser to browser over WebRTC (PeerJS public broker),
  so the whole game is static files that run on GitHub Pages.
- **Fair questions:** 34 everyday categories (~2,200 answers) anyone can play, with no
  fandoms, brands, celebrities or niche hobbies. Edit `categories.js` to add more.

Files: `index.html`, `style.css`, `app.js` (UI + networking), `engine.js` (matching and
scoring, runs on the host), `categories.js` (question bank), `fonts/` (Geist, OFL).

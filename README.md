# Deep Cut · the daily dig

A word game by Bankasi Media. Each prompt asks you to name one thing ("Name a fruit").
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
  (`?join=CODE`). Both get the same prompts, each locks in one answer, and whoever digs
  deeper wins. The host's browser runs the game, and both players swap messages through
  a public MQTT broker over secure WebSockets (`net.js`, EMQX with Mosquitto as fallback).
  That works on any network, and the whole game stays static files on GitHub Pages.
  Party messages (names and answers) pass through that public broker.

**Word bank:** 60 everyday categories with about 3,800 answers ranked by how common they
are, with no fandoms, brands, celebrities or niche hobbies. Edit `categories.js`.

Files: `index.html`, `style.css`, `app.js` (UI, dig animation, networking), `engine.js`
(matching, scoring, match state), `categories.js` (word bank), `fonts/` (Geist, OFL).

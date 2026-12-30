# Pong Ultra

Table tennis pong in a three dimensional arena (three.js), with training drills, club night leagues, rally replays, accounts, leaderboards and match analysis. Plain HTML, CSS and JavaScript modules with no build step, and a small serverless API on Postgres.

![Pong Ultra home page](PongGameUltra.png)

Full documentation: [docs/PongUltra-Documentation.pdf](docs/PongUltra-Documentation.pdf)

## What is in it
- Quick matches (four difficulties, first to 3, 5, 7 or 10, optional win by two and power-ups), two players on one screen, a practice wall
- Training drills: three 20 ball exercises with a target zone on the far side of the table, and saved best scores
- Club night: a round robin for 3 to 8 named players, played on screen or with scores typed in from a real table, standings and CSV download
- Replay studio: the longest rally of your last 12 matches, with slow motion, scrubbing, four cameras and video download
- Player cards: anyone's ranked record, side by side with yours
- The Circuit, a three round knockout against named computer players, and a daily challenge with the same rules for everyone
- Career statistics, coach's notes drawn from your own point records, match history with a 3D point map, 13 medals, five bats, four tables, three cameras
- Accounts (player name and password), server-side saving, leaderboards, CSV export, account deletion
- Works signed out, with everything saved on the device; a 2D table is used when WebGL is unavailable

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | Mouse, touch, W / S (arrow keys too when playing alone) | Arrow keys, or a finger on the far half |
| Pause | Space, P, Esc | Space, P, Esc |

On a phone held upright the table is turned: you play from the bottom and slide left and right.

## Run
```
npm install
npm start      # http://localhost:3000, with an in-memory database (PGlite)
npm test
```
Set `PGLITE_DIR` to keep local data between restarts.

## Deploy
Vercel serves `public/` and runs `api/index.js`. Set `DATABASE_URL` to a Postgres connection string. All tables are created in the `pong` schema on first use. Without it the game still works signed out and the account pages say accounts are unavailable. No new environment variables or schema changes are needed for this version. A page that was already open during a deploy plays unranked until it is reloaded.

## Limits
- A match counts for the leaderboards only if the player is signed in, it was against the computer, and the server can verify it. The server issues a ticket that seeds the match, the browser records the input for every step, and the server replays those steps with the same engine. The score, rally, hits and time shown on the leaderboards come from that replay, and at least that much real time must have passed.
- Verification proves the result was produced by the game's own rules, not that a person produced it: a program that plays the game (or works out the inputs in advance) would still be accepted.
- Results ranked before replay verification stay on the leaderboards.
- Replays stay in the browser that played them.
- A club night is one per device (or per account when signed in).
- Saving a replay as video needs a browser with MediaRecorder.
- There is no online multiplayer.

## Credits
See [public/assets/CREDITS.md](public/assets/CREDITS.md).

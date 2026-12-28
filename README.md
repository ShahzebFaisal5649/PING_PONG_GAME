# Pong Ultra

Pong on a 3D table (three.js) with accounts, leaderboards and match analysis. Plain HTML, CSS and JavaScript modules with no build step, and a small serverless API on Postgres.

![Pong Ultra home page](PongGameUltra.png)

## What is in it
- Quick matches (four difficulties, first to 3, 5, 7 or 10, optional win by two and power-ups), two players on one screen, a practice wall
- The Circuit, a three round knockout against named computer players, and a daily challenge with the same rules for everyone
- Career statistics, match history with point by point charts and a 3D point map, 13 medals, five bats to unlock, four tables, three cameras
- Accounts (player name and password), server-side saving, leaderboards, CSV export, account deletion
- Works signed out, with everything saved on the device; a 2D table is used when WebGL is unavailable

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | Mouse, touch, W / S | Arrow keys, a finger on the far half |
| Pause | Space, P, Esc | Space, P, Esc |

## Run
```
npm install
npm start      # http://localhost:3000, with an in-memory database (PGlite)
npm test
```
Set `PGLITE_DIR` to keep local data between restarts.

## Deploy
Vercel serves `public/` and runs `api/index.js`. Set `DATABASE_URL` to a Postgres connection string. All tables are created in the `pong` schema on first use. Without it the game still works signed out and the account pages say accounts are unavailable.

## Leaderboards
A match counts only if the player is signed in, it was against the computer, and the server issued a ticket before it started with enough time passing. Scores are still reported by the browser, so a determined person could submit a false one.

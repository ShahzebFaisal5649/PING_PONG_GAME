# Pong Ultra

Pong on a 3D table (three.js), in plain HTML, CSS and JavaScript with no build step. Falls back to a flat 2D table when WebGL is unavailable.

![Pong Ultra preview](PongGameUltra.png)

## Play
- Against the computer (Easy, Medium, Hard, Insane) or two players on one keyboard or touch screen
- First to 3, 5, 7 or 10 points, with an optional win-by-two rule
- Power-ups for whoever hit the ball last: big paddle, small rival, speed boost, multi ball
- Four table colours, angled or top-down view, synthesised sound
- Match statistics, recent results and longest rally saved in localStorage

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | Mouse, touch, W / S | Arrow keys, touch right half |
| Pause | Space, P, Esc | Space, P, Esc |

## Run
Serve the folder with any static server, for example `npx serve .` (opening the file directly will not load the modules).

## Files
- `index.html`, `style.css`: layout
- `game.js`: fixed-step simulation, computer opponent, input and records
- `render3d.js`: three.js 0.180.0 view (loaded from jsDelivr)

# 🏓 PONG ULTRA — Arcade Edition

A fully-featured, industry-level Pong game built with **vanilla HTML, CSS, and Canvas API** — no frameworks, no dependencies.

![Pong Ultra Preview](PongGameUltra.png)

## 🌐 Live Demo

[**Play Now →**](https://ShahzebFaisal5649.github.io/Pong-Game-Ultra)

---

## ✨ Features

### Gameplay
- **1 Player vs CPU** — 4 difficulty levels (Easy / Medium / Hard / Insane)
- **2 Player Local** — play on the same keyboard
- **Win Score** — choose 3, 5, 7, or 10 points to win
- **Power-ups** — Big Paddle, Tiny Enemy, Speed Boost, Multi-Ball
- **Combo System** — chain hits for combo bonuses
- **3-2-1-GO! Countdown** before every serve

### Visual
- **4 Themes** — Neon, Retro, Matrix, Gold (CSS variable theming)
- **Particle explosions** on every goal
- **Screen shake** on scoring
- **Ball trail** effect
- **Animated menu background** (particle network)
- **Glass-morphism UI** panels and overlays
- **Score pip indicators** — see win progress at a glance

### Audio
- **Web Audio API** synthesised sounds — no audio files needed
- Hit beep, score chord, power-up chirp
- Toggle sound on/off

### UX
- **Pause / Resume** — ESC or Space bar
- **Main Menu** → **Game** → **Game Over** screen flow
- **Best score** saved with `localStorage` per mode & difficulty
- Fully **responsive** — works on any screen size
- **Touch support** for mobile

---

## 🎮 Controls

| Action | Player 1 | Player 2 |
|---|---|---|
| Move Up | `W` or Mouse | `↑ Arrow` |
| Move Down | `S` or Mouse | `↓ Arrow` |
| Pause | `Space` / `ESC` | `Space` / `ESC` |

---

## 🚀 Run Locally

No build step required — just open `index.html` in any modern browser.

```bash
git clone https://github.com/ShahzebFaisal5649/Pong-Game-Ultra.git
cd Pong-Game-Ultra
# Open index.html in your browser
start index.html        # Windows
open index.html         # macOS
xdg-open index.html     # Linux
```

Or serve with a local dev server:

```bash
npx serve .
# then visit http://localhost:3000
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Markup | HTML5 |
| Styling | CSS3 (Custom Properties, Glass-morphism, Keyframe Animations) |
| Logic | Vanilla JavaScript (ES6+) |
| Rendering | HTML5 Canvas API |
| Audio | Web Audio API |
| Storage | localStorage |
| Font | Google Fonts — Orbitron, Rajdhani |
| Deploy | GitHub Pages |

---

## 📁 Project Structure

```
Pong-Game-Ultra/
├── index.html       # App shell — menu, game screen, overlays
├── style.css        # Full UI stylesheet with theme variables
├── game.js          # Game engine — physics, AI, rendering, audio
└── README.md
```

---

## 🤖 AI Difficulty Reference

| Level | Reaction | Error Range | Ball Speed |
|---|---|---|---|
| Easy | Very slow | ±90 px | ×0.70 |
| Medium | Moderate | ±44 px | ×0.88 |
| Hard | Fast | ±15 px | ×1.02 |
| Insane | Very fast | ±3 px | ×1.18 |

---

## 📜 License

MIT — free to use, modify, and distribute.

---

> Built with ❤️ by **Shahzeb Faisal**

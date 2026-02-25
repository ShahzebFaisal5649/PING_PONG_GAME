/* ════════════════════════════════════════════════════════
   PONG ULTRA — game.js
   Features: 2-Player, 4 Difficulty Levels, 4 Themes,
             Web Audio API, Particles, Screen Shake,
             Score Pips, Combo System, Power-ups,
             localStorage Best Scores, Countdown 3-2-1-GO
   ════════════════════════════════════════════════════════ */

'use strict';

// ── Theme Definitions ─────────────────────────────────────
const THEMES = {
  neon:   { p1:'#00fff7', p2:'#ff00ff', ball:'#fff', ballGlow:'#00fff7',
            trail:'#00fff7', net:'rgba(0,255,247,0.16)',
            bg1:'#060618', bg2:'#120930', particle:'#00fff7', particle2:'#ff00ff' },
  retro:  { p1:'#ff6b35', p2:'#ffd700', ball:'#fff', ballGlow:'#ff6b35',
            trail:'#ff6b35', net:'rgba(255,107,53,0.16)',
            bg1:'#0e0400', bg2:'#1c0a00', particle:'#ff6b35', particle2:'#ffd700' },
  matrix: { p1:'#00ff41', p2:'#00cc33', ball:'#00ff41', ballGlow:'#00ff41',
            trail:'#00ff41', net:'rgba(0,255,65,0.16)',
            bg1:'#000900', bg2:'#001400', particle:'#00ff41', particle2:'#33ff66' },
  gold:   { p1:'#ffd700', p2:'#ff8c00', ball:'#fff', ballGlow:'#ffd700',
            trail:'#ffd700', net:'rgba(255,215,0,0.16)',
            bg1:'#090600', bg2:'#140e00', particle:'#ffd700', particle2:'#ff8c00' }
};

// ── Difficulty Definitions ────────────────────────────────
const DIFFICULTY = {
  easy:   { react: 0.055, errorRange: 90, speedMult: 0.70 },
  medium: { react: 0.15,  errorRange: 44, speedMult: 0.88 },
  hard:   { react: 0.30,  errorRange: 15, speedMult: 1.02 },
  insane: { react: 0.55,  errorRange: 3,  speedMult: 1.18 }
};

// ── Game Config ───────────────────────────────────────────
const CFG = {
  PADDLE_W: 16, PADDLE_H: 110, PADDLE_R: 10,
  BALL_SIZE: 16, BASE_SPEED: 6.5, BALL_ACC: 0.08, MAX_SPEED: 15,
  PAD_ACC: 1.8, PAD_MAX_SPD: 14
};

// ── Powerup Types ─────────────────────────────────────────
const POWERUP_DEFS = [
  { type: 'big',   label: 'BIG PADDLE',  color: '#00ff88', duration: 400 },
  { type: 'small', label: 'TINY ENEMY',  color: '#ff4466', duration: 380 },
  { type: 'speed', label: 'SPEED BOOST', color: '#ffdd00', duration: 350 },
  { type: 'multi', label: 'MULTI BALL',  color: '#00ccff', duration: 220 }
];

// ── State Variables ───────────────────────────────────────
let gameMode = '1p', diffLevel = 'medium', winScore = 7, themeName = 'neon';
let theme = THEMES.neon;
let soundOn = true;
let aiTargetY = -1, aiBallVxSign = 0;   // AI tracking state
let canvas, ctx, W, H;
let running = false, paused = false;
let animId = null;
let score = { left: 0, right: 0 };
let playerPad, enemyPad;
let balls = [];
let powerup = null, powerupActive = null;
let particles = [];
let shakeAmt = 0, shakeX = 0, shakeY = 0;
let countdown = 0;                 // frames remaining in countdown
let countdownStage = 0;            // 3→2→1→0=GO
let cdDisplayTimer = 0;            // frames to show "GO!"
let combo = 0, comboTimer = 0;
let lastTs = 0, fpsFrames = 0, fps = 60;
let achievements = {};
let bgOffset = 0;                  // for animated background
const keys = {};                   // keyboard state
let menuAnimId = null;
let menuParticles = [];
let menuCanvas, menuCtx;

// ════════════════════════════════════════════════════════
//  BOOT
// ════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', () => {
  canvas = document.getElementById('pong');
  ctx    = canvas.getContext('2d');

  menuCanvas = document.getElementById('menu-bg-canvas');
  menuCtx    = menuCanvas.getContext('2d');

  applyTheme(themeName);
  handleResize();
  window.addEventListener('resize', handleResize);

  initMenuParticles();
  runMenuBg();

  wireOptionGroup('mode-group', v => {
    gameMode = v;
    const diffSec = document.getElementById('difficulty-section');
    diffSec.style.display = (v === '2p') ? 'none' : '';
    const p2Name = document.getElementById('p2-name');
    if (p2Name) p2Name.textContent = (v === '2p') ? 'PLAYER 2' : 'CPU';
  });
  wireOptionGroup('diff-group',        v => { diffLevel = v; });
  wireOptionGroup('score-limit-group', v => { winScore = parseInt(v); });
  wireOptionGroup('theme-group',       v => { themeName = v; applyTheme(v); });

  document.getElementById('btn-play').onclick           = startFromMenu;
  document.getElementById('btn-resume').onclick         = resumeGame;
  document.getElementById('btn-restart').onclick        = () => { hideOverlays(); startRound(); };
  document.getElementById('btn-pause-to-menu').onclick  = goToMenu;
  document.getElementById('btn-pause-hud').onclick      = togglePause;
  document.getElementById('btn-to-menu').onclick        = confirmGoToMenu;
  document.getElementById('btn-play-again').onclick     = playAgain;
  document.getElementById('btn-gameover-to-menu').onclick = goToMenu;
  document.getElementById('btn-sound').onclick          = toggleSound;

  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('keydown',   onKeyDown);
  window.addEventListener('keyup',     e => { keys[e.key] = false; });

  updateBestScoreDisplay();
  showScreen('menu-screen');
});

// ════════════════════════════════════════════════════════
//  THEME
// ════════════════════════════════════════════════════════
function applyTheme(name) {
  themeName = name;
  theme = THEMES[name] || THEMES.neon;
  document.body.setAttribute('data-theme', name);
  // Keep all active opt-btn[data-theme] indicators correct
  if (playerPad) playerPad.color = theme.p1;
  if (enemyPad)  enemyPad.color  = theme.p2;
  balls.forEach(b => { b.color = theme.ball; b.glow = theme.ballGlow; });
}

// ════════════════════════════════════════════════════════
//  SCREEN MANAGEMENT
// ════════════════════════════════════════════════════════
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}
function hideOverlays() {
  document.getElementById('pause-overlay').style.display   = 'none';
  document.getElementById('gameover-overlay').style.display = 'none';
}

// ════════════════════════════════════════════════════════
//  MENU BACKGROUND ANIMATION
// ════════════════════════════════════════════════════════
function initMenuParticles() {
  menuParticles = [];
  const count = 55;
  for (let i = 0; i < count; i++) {
    menuParticles.push({
      x: Math.random(), y: Math.random(),
      r: 1.5 + Math.random() * 3,
      vx: (Math.random() - 0.5) * 0.0003,
      vy: (Math.random() - 0.5) * 0.0003,
      alpha: 0.15 + Math.random() * 0.45
    });
  }
}
function runMenuBg() {
  if (menuAnimId) cancelAnimationFrame(menuAnimId);
  function frame() {
    if (!menuCanvas) return;
    menuCanvas.width  = menuCanvas.offsetWidth  || window.innerWidth;
    menuCanvas.height = menuCanvas.offsetHeight || window.innerHeight;
    const mw = menuCanvas.width, mh = menuCanvas.height;
    menuCtx.clearRect(0, 0, mw, mh);
    menuParticles.forEach((p, i) => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = 1; if (p.x > 1) p.x = 0;
      if (p.y < 0) p.y = 1; if (p.y > 1) p.y = 0;
      menuCtx.save();
      menuCtx.globalAlpha = p.alpha;
      menuCtx.beginPath();
      menuCtx.arc(p.x * mw, p.y * mh, p.r, 0, Math.PI * 2);
      menuCtx.fillStyle = theme.p1;
      menuCtx.shadowColor = theme.p1;
      menuCtx.shadowBlur = 8;
      menuCtx.fill();
      menuCtx.restore();
      // Draw lines to nearby particles
      for (let j = i + 1; j < menuParticles.length; j++) {
        const q = menuParticles[j];
        const dx = (p.x - q.x) * mw, dy = (p.y - q.y) * mh;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 120) {
          menuCtx.save();
          menuCtx.globalAlpha = (1 - dist / 120) * 0.18;
          menuCtx.strokeStyle = theme.p1;
          menuCtx.lineWidth = 0.8;
          menuCtx.beginPath();
          menuCtx.moveTo(p.x * mw, p.y * mh);
          menuCtx.lineTo(q.x * mw, q.y * mh);
          menuCtx.stroke();
          menuCtx.restore();
        }
      }
    });
    menuAnimId = requestAnimationFrame(frame);
  }
  frame();
}

// ════════════════════════════════════════════════════════
//  OPTION GROUP WIRING
// ════════════════════════════════════════════════════════
function wireOptionGroup(groupId, callback) {
  const group = document.getElementById(groupId);
  if (!group) return;
  group.querySelectorAll('.opt-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      group.querySelectorAll('.opt-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      callback(btn.dataset.value);
    });
  });
}

// ════════════════════════════════════════════════════════
//  GAME FLOW
// ════════════════════════════════════════════════════════
function startFromMenu() {
  if (menuAnimId) { cancelAnimationFrame(menuAnimId); menuAnimId = null; }
  showScreen('game-screen');
  const p2Name = document.getElementById('p2-name');
  if (p2Name) p2Name.textContent = (gameMode === '2p') ? 'PLAYER 2' : 'CPU';
  document.getElementById('p1-name').textContent = 'PLAYER 1';
  resetScores();
  initPaddles();
  buildPips();
  startRound();
}

function startRound() {
  hideOverlays();
  balls = [makeBall()];
  resetBall(balls[0], Math.random() > 0.5 ? 1 : -1);
  powerup = null;
  powerupActive = null;
  document.getElementById('powerup-bar-wrap').style.display = 'none';
  combo = 0; comboTimer = 0;
  aiTargetY = H / 2;   // reset AI to center
  aiBallVxSign = 0;
  beginCountdown();
}

function beginCountdown() {
  running = false; paused = false;
  // Cancel any stale animation frame so the restart below is always clean
  if (animId) { cancelAnimationFrame(animId); animId = null; }
  countdownStage = 3; cdDisplayTimer = 0;
  setStatus('3');
  const STEP = 700;
  setTimeout(() => { countdownStage = 2; setStatus('2'); }, STEP);
  setTimeout(() => { countdownStage = 1; setStatus('1'); }, STEP * 2);
  setTimeout(() => {
    countdownStage = 0;
    setStatus('GO!');
    cdDisplayTimer = 50;
    running = true;
    animId = requestAnimationFrame(gameLoop); // always start fresh
  }, STEP * 3);
}

function pauseGame() {
  if (!running) return;
  paused = true;
  document.getElementById('pause-overlay').style.display = 'flex';
}
function resumeGame() {
  paused = false;
  document.getElementById('pause-overlay').style.display = 'none';
}
function togglePause() {
  if (paused) resumeGame(); else pauseGame();
}

function playAgain() {
  hideOverlays();
  resetScores();
  buildPips();
  startRound();
}

function goToMenu() {
  running = false; paused = false;
  if (animId) { cancelAnimationFrame(animId); animId = null; }
  hideOverlays();
  showScreen('menu-screen');
  updateBestScoreDisplay();
  runMenuBg();
}

function confirmGoToMenu() {
  // If mid-game, pause first then show pause overlay (which has main menu button)
  if (running && !paused) { pauseGame(); return; }
  goToMenu();
}

function endGame(winnerSide) {
  running = false;
  if (animId) { cancelAnimationFrame(animId); animId = null; }
  saveRecord(winnerSide);
  showGameOver(winnerSide);
}

function resetScores() {
  score.left = 0; score.right = 0;
  document.getElementById('score-left').textContent  = '0';
  document.getElementById('score-right').textContent = '0';
}

// ════════════════════════════════════════════════════════
//  PADDLES & BALL FACTORIES
// ════════════════════════════════════════════════════════
function initPaddles() {
  const pw = CFG.PADDLE_W * (W / 900);
  const ph = CFG.PADDLE_H * (H / 540);
  playerPad = {
    x: 28, y: H / 2 - ph / 2,
    w: pw, h: ph, baseH: ph,
    vy: 0, color: theme.p1, targetY: H / 2 - ph / 2,
    powerTimer: 0
  };
  enemyPad = {
    x: W - 28 - pw, y: H / 2 - ph / 2,
    w: pw, h: ph, baseH: ph,
    vy: 0, color: theme.p2, targetY: H / 2 - ph / 2,
    powerTimer: 0, aiError: 0
  };
}

function makeBall() {
  const sz = CFG.BALL_SIZE * Math.sqrt((W * H) / (900 * 540));
  return {
    x: W / 2 - sz / 2, y: H / 2 - sz / 2,
    vx: 0, vy: 0, size: sz,
    color: theme.ball, glow: theme.ballGlow,
    speed: CFG.BASE_SPEED * DIFFICULTY[diffLevel].speedMult,
    trail: []
  };
}

function resetBall(b, dir) {
  b.x = W / 2 - b.size / 2;
  b.y = H / 2 - b.size / 2;
  b.speed = CFG.BASE_SPEED * DIFFICULTY[diffLevel].speedMult + Math.random() * 0.4;
  const angle = (Math.random() * Math.PI / 3) - Math.PI / 6;
  b.vx = dir * b.speed * Math.cos(angle);
  b.vy = b.speed * Math.sin(angle);
  b.trail = [];
}

// ════════════════════════════════════════════════════════
//  GAME LOOP
// ════════════════════════════════════════════════════════
function gameLoop(ts) {
  if (!running) return;
  animId = requestAnimationFrame(gameLoop);

  // FPS tracking
  fpsFrames++;
  if (ts - lastTs >= 1000) {
    fps = fpsFrames;
    fpsFrames = 0;
    lastTs = ts;
    document.getElementById('fps-counter').textContent = fps + ' FPS';
  }

  if (!paused) {
    update();
    draw();
  }
}

// ════════════════════════════════════════════════════════
//  UPDATE
// ════════════════════════════════════════════════════════
function update() {
  // "GO!" display timer
  if (cdDisplayTimer > 0) {
    cdDisplayTimer--;
    if (cdDisplayTimer === 0) setStatus('');
  }

  bgOffset += 0.0004;
  updateShake();

  // Player 1 paddle (mouse / W-S keys)
  movePaddlePlayer(playerPad);

  // Player 2 / AI
  if (gameMode === '2p') movePaddleP2(enemyPad);
  else moveAI(enemyPad);

  // Balls
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    b.x += b.vx;
    b.y += b.vy;

    // Guard NaN
    if (!isFinite(b.vx)) b.vx = CFG.BASE_SPEED;
    if (!isFinite(b.vy)) b.vy = 0;

    // Trail
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 20) b.trail.shift();

    // Wall bounce (top / bottom)
    if (b.y <= 0) {
      b.y = 0; b.vy = Math.abs(b.vy);
      playSound('hit');
    } else if (b.y + b.size >= H) {
      b.y = H - b.size; b.vy = -Math.abs(b.vy);
      playSound('hit');
    }

    // Paddle collision — left paddle
    if (b.vx < 0 && collides(b, playerPad)) {
      b.x = playerPad.x + playerPad.w + 0.5;
      reflectBall(b, playerPad, 1);
      playSound('hit');
      combo++; comboTimer = 55;
      if (combo === 5)  unlockAchievement('combo5',  '🔥 5 Hit Combo!');
      if (combo === 10) unlockAchievement('combo10', '💥 10 Hit Combo!');
      if (combo === 20) unlockAchievement('combo20', '⚡ 20 Hit Combo!');
      updateComboDisplay();
    }

    // Paddle collision — right paddle
    if (b.vx > 0 && collides(b, enemyPad)) {
      b.x = enemyPad.x - b.size - 0.5;
      reflectBall(b, enemyPad, -1);
      playSound('hit');
      combo = 0; comboTimer = 0;
      updateComboDisplay();
    }

    // Powerup pickup
    if (powerup && circleRect(powerup.x, powerup.y, powerup.r, b)) {
      activatePowerup(powerup.def);
      powerup = null;
      playSound('powerup');
    }

    // Scoring — left wall (enemy scores)
    if (b.x + b.size < 0) {
      score.right++;
      triggerShake(18);
      spawnScoreParticles(0, b.y + b.size / 2, theme.p2);
      playSound('score');
      balls.splice(i, 1);
      if (score.right >= winScore) {
        updateScoreUI();
        endGame('right');
        return;
      }
      updateScoreUI();
      if (balls.length === 0) { startRound(); return; }
    }

    // Scoring — right wall (player scores)
    if (b.x > W) {
      score.left++;
      triggerShake(18);
      spawnScoreParticles(W, b.y + b.size / 2, theme.p1);
      playSound('score');
      balls.splice(i, 1);
      if (score.left >= winScore) {
        updateScoreUI();
        endGame('left');
        return;
      }
      updateScoreUI();
      if (balls.length === 0) { startRound(); return; }
    }
  }

  // Powerup spawn
  if (!powerup && !powerupActive && running && Math.random() < 0.004) {
    spawnPowerup();
  }

  // Powerup timer
  if (powerupActive) {
    powerupActive.remaining--;
    const fill = document.getElementById('powerup-bar-fill');
    if (fill) fill.style.width = (powerupActive.remaining / powerupActive.total * 100) + '%';
    if (powerupActive.remaining <= 0) deactivatePowerup();
  }

  // Combo decay
  if (comboTimer > 0) {
    comboTimer--;
    if (comboTimer === 0) { combo = 0; updateComboDisplay(); }
  }

  // Particles
  updateParticles();
}

// ── Paddle movement helpers ──────────────────────────────
let mouseTargetY = -1;
const PAD_KEY_SPEED = 13; // flat px/frame for keyboard control

function movePaddlePlayer(p) {
  if (mouseTargetY >= 0) {
    // Mouse/touch: smooth direct lerp — fast and precise
    const target = clamp(mouseTargetY - p.h / 2, 0, H - p.h);
    p.y += (target - p.y) * 0.32;
  } else {
    // Keyboard: flat speed, no inertia
    const speed = PAD_KEY_SPEED * (H / 540);
    if (keys['w'] || keys['W']) p.y = clamp(p.y - speed, 0, H - p.h);
    if (keys['s'] || keys['S']) p.y = clamp(p.y + speed, 0, H - p.h);
  }
}

function movePaddleP2(p) {
  const speed = PAD_KEY_SPEED * (H / 540);
  if (keys['ArrowUp'])   p.y = clamp(p.y - speed, 0, H - p.h);
  if (keys['ArrowDown']) p.y = clamp(p.y + speed, 0, H - p.h);
}

function moveAI(p) {
  const d    = DIFFICULTY[diffLevel];
  const lead = balls[0];
  if (!lead) return;

  const curSign = Math.sign(lead.vx);

  // Recalculate target whenever ball direction changes or on first frame
  if (curSign !== aiBallVxSign) {
    aiBallVxSign = curSign;
    if (lead.vx > 0) {
      // Ball heading toward AI — predict landing Y and add deliberate error
      const predictY = predictBallY(lead, p.x);
      aiTargetY = clamp(
        predictY - p.h / 2 + (Math.random() - 0.5) * d.errorRange,
        0, H - p.h
      );
    } else {
      // Ball moving away — drift back toward center
      aiTargetY = H / 2 - p.h / 2;
    }
  }

  // Move toward target at a speed capped by difficulty
  // Deliberately lower than player speed so the AI can be beaten
  const diff     = aiTargetY - p.y;
  const maxSpeed = (3.5 + d.react * 14) * (H / 540);
  const step     = clamp(diff * (d.react * 6), -maxSpeed, maxSpeed);
  p.y = clamp(p.y + step, 0, H - p.h);
}

// ════════════════════════════════════════════════════════
//  PHYSICS
// ════════════════════════════════════════════════════════
function reflectBall(b, pad, dir) {
  const rel   = ((b.y + b.size / 2) - (pad.y + pad.h / 2)) / (pad.h / 2);
  const angle = rel * (Math.PI / 3.8);
  const spin  = pad.vy * 0.14;
  b.speed = Math.min(b.speed + CFG.BALL_ACC, CFG.MAX_SPEED);
  b.vx = dir * b.speed * Math.cos(angle);
  b.vy = b.speed * Math.sin(angle) + spin;
  if (!isFinite(b.vx) || Math.abs(b.vx) < 0.5) b.vx = dir * CFG.BASE_SPEED;
  if (!isFinite(b.vy)) b.vy = 0;
  // tiny random nudge to avoid infinite loops
  b.vy += (Math.random() - 0.5) * 0.5;
}

function collides(b, p) {
  return b.x < p.x + p.w && b.x + b.size > p.x &&
         b.y < p.y + p.h && b.y + b.size > p.y;
}

function circleRect(cx, cy, cr, b) {
  const bx = b.x + b.size / 2, by = b.y + b.size / 2;
  return Math.hypot(cx - bx, cy - by) < cr + b.size / 2;
}

function predictBallY(b, targetX) {
  let bx = b.x + b.size / 2, by = b.y + b.size / 2;
  let vx = b.vx, vy = b.vy;
  let bounces = 0;
  while (bounces < 12) {
    if (vx === 0) break;
    const t = (targetX - bx) / vx;
    if (t < 0) break;
    let ny = by + vy * t;
    // Fold reflections within bounds
    ny = ((ny % (H * 2)) + H * 2) % (H * 2);
    if (ny > H) ny = H * 2 - ny;
    return ny;
  }
  return H / 2;
}

// ════════════════════════════════════════════════════════
//  DRAW
// ════════════════════════════════════════════════════════
function draw() {
  ctx.save();
  if (shakeAmt > 0.5) ctx.translate(shakeX, shakeY);

  drawBackground();
  drawNet();
  drawParticles();
  balls.forEach(drawBallTrail);
  balls.forEach(drawBall);
  if (powerup) drawPowerupOrb(powerup);
  drawPaddle(playerPad);
  drawPaddle(enemyPad);

  ctx.restore();
}

function drawBackground() {
  const t = bgOffset;
  const grad = ctx.createLinearGradient(
    W * 0.3 * Math.sin(t), H * 0.7 * Math.cos(t),
    W * 0.7 * Math.cos(t), H * 0.3 * Math.sin(t)
  );
  grad.addColorStop(0,   theme.bg1);
  grad.addColorStop(0.5, theme.bg2);
  grad.addColorStop(1,   theme.bg1);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle floating orbs
  for (let i = 0; i < 8; i++) {
    const ox = W * (0.1 + 0.8 * ((i * 137.5) % 100) / 100);
    const oy = H * (0.5 + 0.4 * Math.sin(t * 0.7 + i));
    ctx.save();
    ctx.globalAlpha = 0.04 + 0.04 * Math.abs(Math.sin(t + i));
    const r = 40 + 30 * Math.abs(Math.sin(t * 0.5 + i * 0.7));
    const g2 = ctx.createRadialGradient(ox, oy, 0, ox, oy, r);
    g2.addColorStop(0, theme.p1);
    g2.addColorStop(1, 'transparent');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawNet() {
  ctx.save();
  ctx.setLineDash([14, 16]);
  ctx.strokeStyle = theme.net;
  ctx.lineWidth   = 3;
  ctx.shadowColor = theme.p1;
  ctx.shadowBlur  = 6;
  ctx.beginPath();
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  ctx.restore();
}

function drawPaddle(p) {
  ctx.save();
  // Gradient fill
  const gx = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
  gx.addColorStop(0, lighten(p.color, 0.3));
  gx.addColorStop(1, p.color);
  ctx.fillStyle = gx;
  ctx.shadowColor = p.color;
  ctx.shadowBlur  = 20;
  roundRect(ctx, p.x, p.y, p.w, p.h, CFG.PADDLE_R * (H / 540));
  ctx.fill();
  // Inner highlight
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#fff';
  roundRect(ctx, p.x + 2, p.y + 2, p.w - 4, p.h * 0.4, CFG.PADDLE_R * (H / 540));
  ctx.fill();
  ctx.restore();
}

function drawBall(b) {
  const cx = b.x + b.size / 2, cy = b.y + b.size / 2;
  ctx.save();
  // Outer glow
  ctx.shadowColor = b.glow;
  ctx.shadowBlur  = 28;
  // Radial gradient
  const rg = ctx.createRadialGradient(cx - b.size * 0.2, cy - b.size * 0.2, 0, cx, cy, b.size / 2);
  rg.addColorStop(0, '#fff');
  rg.addColorStop(1, b.color);
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(cx, cy, b.size / 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBallTrail(b) {
  const len = b.trail.length;
  ctx.save();
  for (let i = 0; i < len; i++) {
    const t  = b.trail[i];
    const pct = i / len;
    ctx.globalAlpha = pct * 0.45;
    ctx.fillStyle   = theme.trail;
    ctx.shadowColor = theme.trail;
    ctx.shadowBlur  = 8;
    const r = (b.size / 2) * (0.25 + pct * 0.6);
    ctx.beginPath();
    ctx.arc(t.x + b.size / 2, t.y + b.size / 2, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPowerupOrb(p) {
  const t = Date.now() * 0.003;
  ctx.save();
  ctx.globalAlpha = 0.88;
  // Pulsing outer ring
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r + 4 * Math.sin(t * 3), 0, Math.PI * 2);
  ctx.strokeStyle = p.def.color;
  ctx.lineWidth   = 2;
  ctx.shadowColor = p.def.color;
  ctx.shadowBlur  = 22;
  ctx.stroke();
  // Fill
  const rg = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, 0, p.x, p.y, p.r);
  rg.addColorStop(0, '#fff');
  rg.addColorStop(1, p.def.color);
  ctx.fillStyle = rg;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  ctx.fill();
  // Label
  ctx.globalAlpha = 1;
  ctx.fillStyle   = '#000';
  ctx.shadowBlur  = 0;
  ctx.font        = `bold ${clamp(p.r * 0.75, 8, 14)}px Orbitron, monospace`;
  ctx.textAlign   = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.def.label.split(' ')[0].charAt(0), p.x, p.y + 1);
  ctx.restore();
}

// ════════════════════════════════════════════════════════
//  PARTICLES
// ════════════════════════════════════════════════════════
function spawnScoreParticles(x, y, color) {
  const count = 30;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 8;
    particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1.0,
      decay: 0.018 + Math.random() * 0.025,
      size: 2.5 + Math.random() * 4,
      color
    });
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x  += p.vx;
    p.y  += p.vy;
    p.vy += 0.18;    // gravity
    p.vx *= 0.97;    // air drag
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function drawParticles() {
  ctx.save();
  particles.forEach(p => {
    ctx.globalAlpha = p.life * 0.9;
    ctx.fillStyle   = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur  = 6;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

// ════════════════════════════════════════════════════════
//  SCREEN SHAKE
// ════════════════════════════════════════════════════════
function triggerShake(amount) { shakeAmt = amount; }

function updateShake() {
  if (shakeAmt > 0.5) {
    shakeX = (Math.random() - 0.5) * shakeAmt;
    shakeY = (Math.random() - 0.5) * shakeAmt;
    shakeAmt *= 0.82;
  } else {
    shakeAmt = 0; shakeX = 0; shakeY = 0;
  }
}

// ════════════════════════════════════════════════════════
//  POWERUPS
// ════════════════════════════════════════════════════════
function spawnPowerup() {
  const def = POWERUP_DEFS[Math.floor(Math.random() * POWERUP_DEFS.length)];
  powerup = {
    x: W * 0.2 + Math.random() * W * 0.6,
    y: H * 0.15 + Math.random() * H * 0.7,
    r: 18,
    def
  };
}

function activatePowerup(def) {
  const dur = def.duration;
  if (def.type === 'big') {
    playerPad.h = playerPad.baseH * 1.72;
    playerPad.y = clamp(playerPad.y, 0, H - playerPad.h);
  } else if (def.type === 'small') {
    enemyPad.h  = enemyPad.baseH * 0.52;
  } else if (def.type === 'speed') {
    balls.forEach(b => {
      b.speed = Math.min(b.speed * 1.7, CFG.MAX_SPEED);
      const mag = Math.hypot(b.vx, b.vy);
      b.vx = b.vx / mag * b.speed;
      b.vy = b.vy / mag * b.speed;
    });
  } else if (def.type === 'multi') {
    if (balls.length < 3) {
      const src = balls[0];
      const nb  = makeBall();
      nb.x = src.x; nb.y = src.y + src.size + 2;
      nb.vx = -src.vx * 1.05; nb.vy = src.vy * 0.9;
      nb.speed = src.speed;
      balls.push(nb);
    }
  }
  powerupActive = { def, remaining: dur, total: dur };
  const wrap  = document.getElementById('powerup-bar-wrap');
  const label = document.getElementById('powerup-bar-label');
  if (wrap)  wrap.style.display  = 'flex';
  if (label) label.textContent   = def.label;
  const fill = document.getElementById('powerup-bar-fill');
  if (fill)  fill.style.width    = '100%';
  unlockAchievement('powerup', '⚡ Power-Up!');
}

function deactivatePowerup() {
  if (!powerupActive) return;
  const type = powerupActive.def.type;
  if (type === 'big')   playerPad.h = playerPad.baseH;
  if (type === 'small') enemyPad.h  = enemyPad.baseH;
  if (type === 'multi') balls = [balls[0]];
  if (type === 'speed') {
    balls.forEach(b => {
      b.speed = CFG.BASE_SPEED * DIFFICULTY[diffLevel].speedMult;
      const mag = Math.hypot(b.vx, b.vy) || 1;
      b.vx = b.vx / mag * b.speed;
      b.vy = b.vy / mag * b.speed;
    });
  }
  powerupActive = null;
  document.getElementById('powerup-bar-wrap').style.display = 'none';
}

// ════════════════════════════════════════════════════════
//  WEB AUDIO API — SOUNDS
// ════════════════════════════════════════════════════════
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || /** @type {any} */(window).webkitAudioContext)();
  return audioCtx;
}

function playSound(type) {
  if (!soundOn) return;
  try {
    const ac   = getAudioCtx();
    const osc  = ac.createOscillator();
    const gain = ac.createGain();
    osc.connect(gain);
    gain.connect(ac.destination);

    if (type === 'hit') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(520, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(260, ac.currentTime + 0.08);
      gain.gain.setValueAtTime(0.22, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.08);
      osc.start(ac.currentTime);
      osc.stop(ac.currentTime + 0.08);
    } else if (type === 'score') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, ac.currentTime);
      osc.frequency.setValueAtTime(500, ac.currentTime + 0.1);
      osc.frequency.setValueAtTime(700, ac.currentTime + 0.2);
      gain.gain.setValueAtTime(0.3, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.38);
      osc.start(ac.currentTime);
      osc.stop(ac.currentTime + 0.38);
    } else if (type === 'powerup') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(400, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(900, ac.currentTime + 0.18);
      gain.gain.setValueAtTime(0.28, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.28);
      osc.start(ac.currentTime);
      osc.stop(ac.currentTime + 0.28);
    }
  } catch (_) { /* silent fallback */ }
}

function toggleSound() {
  soundOn = !soundOn;
  document.getElementById('btn-sound').textContent = soundOn ? '🔊' : '🔇';
}

// ════════════════════════════════════════════════════════
//  SCORE UI
// ════════════════════════════════════════════════════════
function updateScoreUI() {
  const left  = document.getElementById('score-left');
  const right = document.getElementById('score-right');
  left.textContent  = score.left;
  right.textContent = score.right;

  // Bump animation on whichever side just scored
  [left, right].forEach(el => {
    el.classList.remove('bump');
    void el.offsetWidth;
  });
  if (parseInt(left.textContent)  > parseInt(left.dataset.prev  || 0)) bumpEl(left);
  if (parseInt(right.textContent) > parseInt(right.dataset.prev || 0)) bumpEl(right);
  left.dataset.prev  = score.left;
  right.dataset.prev = score.right;

  updatePips();
}

function bumpEl(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

function buildPips() {
  ['pips-left', 'pips-right'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '';
    for (let i = 0; i < winScore; i++) {
      const d = document.createElement('div');
      d.className = 'pip';
      el.appendChild(d);
    }
  });
}

function updatePips() {
  const pL = document.getElementById('pips-left');
  const pR = document.getElementById('pips-right');
  if (pL) [...pL.children].forEach((p, i) => p.classList.toggle('filled', i < score.left));
  if (pR) [...pR.children].forEach((p, i) => p.classList.toggle('filled', i < score.right));
}

// ════════════════════════════════════════════════════════
//  COMBO DISPLAY
// ════════════════════════════════════════════════════════
function updateComboDisplay() {
  const el = document.getElementById('combo-display');
  if (!el) return;
  el.textContent = combo >= 3 ? `${combo}× COMBO` : '';
}

// ════════════════════════════════════════════════════════
//  ACHIEVEMENTS
// ════════════════════════════════════════════════════════
let achTimer = null;

function unlockAchievement(key, message) {
  if (achievements[key]) return;
  achievements[key] = true;
  const el = document.getElementById('achievement-popup');
  if (!el) return;
  el.textContent = '🏅 ' + message;
  el.classList.add('visible');
  if (achTimer) clearTimeout(achTimer);
  achTimer = setTimeout(() => el.classList.remove('visible'), 2200);
}

// ════════════════════════════════════════════════════════
//  GAME OVER & RECORDS
// ════════════════════════════════════════════════════════
function showGameOver(winnerSide) {
  const p1Name = gameMode === '2p' ? 'PLAYER 1' : 'PLAYER 1';
  const p2Name = gameMode === '2p' ? 'PLAYER 2' : 'CPU';
  const winName = winnerSide === 'left' ? p1Name : p2Name;

  document.getElementById('winner-title').textContent = `🏆 ${winName} WINS!`;
  document.getElementById('final-scores').textContent = `${score.left}  —  ${score.right}`;

  const best = loadRecord();
  const newRec = document.getElementById('new-record-badge');
  if (newRec) newRec.style.display = (best && best.isNew) ? 'block' : 'none';

  document.getElementById('gameover-overlay').style.display = 'flex';
}

function saveRecord(winnerSide) {
  const key  = `pong_best_${gameMode}_${diffLevel}`;
  const wins = parseInt(localStorage.getItem(key + '_wins') || '0');
  localStorage.setItem(key + '_wins', wins + (winnerSide === 'left' ? 1 : 0));
  const rallyBest = parseInt(localStorage.getItem(key + '_combo') || '0');
  if (combo > rallyBest) localStorage.setItem(key + '_combo', combo);
}

function loadRecord() {
  const key  = `pong_best_${gameMode}_${diffLevel}`;
  const wins = parseInt(localStorage.getItem(key + '_wins') || '0');
  return { wins };
}

function updateBestScoreDisplay() {
  const el  = document.getElementById('best-score-display');
  if (!el) return;
  const key  = `pong_best_${gameMode}_${diffLevel}`;
  const wins = parseInt(localStorage.getItem(key + '_wins') || '0');
  el.textContent = wins > 0 ? `Best: ${wins} win${wins !== 1 ? 's' : ''}` : '';
}

// ════════════════════════════════════════════════════════
//  INPUT
// ════════════════════════════════════════════════════════
function onMouseMove(e) {
  const rect = canvas.getBoundingClientRect();
  const scaleY = H / rect.height;
  mouseTargetY = (e.clientY - rect.top) * scaleY;
}

function onTouchMove(e) {
  e.preventDefault();
  const rect   = canvas.getBoundingClientRect();
  const scaleY = H / rect.height;
  mouseTargetY = (e.touches[0].clientY - rect.top) * scaleY;
}

function onKeyDown(e) {
  keys[e.key] = true;
  if (e.key === ' ' || e.key === 'Escape') {
    if (!running && !paused) return;
    togglePause();
    e.preventDefault();
  }
}

// ════════════════════════════════════════════════════════
//  RESIZE
// ════════════════════════════════════════════════════════
function handleResize() {
  const container = document.getElementById('canvas-container');
  if (!container) return;
  const cw = container.clientWidth  || window.innerWidth;
  const ch = container.clientHeight || window.innerHeight * 0.75;
  const ratio = 5 / 3;
  let nw = cw, nh = cw / ratio;
  if (nh > ch) { nh = ch; nw = nh * ratio; }

  canvas.width  = Math.round(nw);
  canvas.height = Math.round(nh);
  W = canvas.width;
  H = canvas.height;

  if (playerPad && enemyPad) {
    const scaleW = W / 900, scaleH = H / 540;
    playerPad.w = enemyPad.w = CFG.PADDLE_W * scaleW;
    playerPad.baseH = enemyPad.baseH = CFG.PADDLE_H * scaleH;
    if (!powerupActive || powerupActive.def.type !== 'big')   playerPad.h = playerPad.baseH;
    if (!powerupActive || powerupActive.def.type !== 'small') enemyPad.h  = enemyPad.baseH;
    playerPad.x = 28 * scaleW;
    enemyPad.x  = W - 28 * scaleW - enemyPad.w;
    playerPad.y = clamp(playerPad.y, 0, H - playerPad.h);
    enemyPad.y  = clamp(enemyPad.y,  0, H - enemyPad.h);
    balls.forEach(b => { b.size = CFG.BALL_SIZE * Math.sqrt((W * H) / (900 * 540)); });
  }
}

// ════════════════════════════════════════════════════════
//  UTILITIES
// ════════════════════════════════════════════════════════
function clamp(v, mn, mx) { return Math.max(mn, Math.min(mx, v)); }

function setStatus(txt) {
  const el = document.getElementById('status-text');
  if (el) el.textContent = txt;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y,     x + w, y + r,     r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x,     y + h, x,     y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y,         x + r, y,         r);
  ctx.closePath();
}

function lighten(hex, amt) {
  // Simple hex lighten
  let n = parseInt(hex.replace('#', ''), 16);
  let r = Math.min(255, ((n >> 16) & 0xff) + Math.round(amt * 255));
  let g = Math.min(255, ((n >> 8)  & 0xff) + Math.round(amt * 255));
  let b = Math.min(255, ( n        & 0xff) + Math.round(amt * 255));
  return `rgb(${r},${g},${b})`;
}

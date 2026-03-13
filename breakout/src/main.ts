import { Application, Graphics, Container } from 'pixi.js';

// ─── Constants ────────────────────────────────────────────────────────────────
const W = 800;
const H = 600;

const BRICK_COLS = 10;
const BRICK_ROWS = 6;
const BRICK_W = 64;
const BRICK_H = 20;
const BRICK_PAD = 4;
const BRICK_OFFSET_X = (W - (BRICK_COLS * (BRICK_W + BRICK_PAD) - BRICK_PAD)) / 2;
const BRICK_OFFSET_Y = 70;

const PADDLE_W_BASE = 110;
const PADDLE_H = 14;
const PADDLE_Y = H - 50;
const BALL_R = 8;
const BASE_SPEED = 340;

// Row colours (top → bottom)
const COLORS  = [0xff2244, 0xff6600, 0xffaa00, 0xaaff00, 0x00ffaa, 0x0088ff];
const POINTS  = [60, 50, 40, 30, 20, 10];

// ─── Types ────────────────────────────────────────────────────────────────────
interface Brick {
  gfx: Graphics;
  color: number;
  points: number;
  x: number; y: number;
}

interface Particle {
  gfx: Graphics;
  vx: number; vy: number;
  life: number;
}

interface PowerUp {
  gfx: Graphics;
  x: number; y: number;
  vy: number;
  type: 'wide' | 'multi';
}

// ─── State ────────────────────────────────────────────────────────────────────
let app: Application;
let gameContainer: Container;

let paddleX = W / 2 - PADDLE_W_BASE / 2;
let paddleW = PADDLE_W_BASE;
let wideTimer = 0;

let ballX = W / 2, ballY = PADDLE_Y - BALL_R - 1;
let ballVX = 0, ballVY = 0;
let ballLaunched = false;
let extraBalls: { x: number; y: number; vx: number; vy: number; gfx: Graphics }[] = [];

let score = 0;
let lives = 3;
let level = 1;
let running = false;

const bricks: Brick[] = [];
const particles: Particle[] = [];
const powerUps: PowerUp[] = [];

let paddleGfx: Graphics;
let ballGfx: Graphics;

const keys = new Set<string>();

// ─── UI ───────────────────────────────────────────────────────────────────────
const scoreEl  = document.getElementById('score')!  as HTMLElement;
const livesEl  = document.getElementById('lives')!  as HTMLElement;
const levelEl  = document.getElementById('level')!  as HTMLElement;
const overlay  = document.getElementById('overlay')! as HTMLElement;
const startBtn = document.getElementById('start-btn')! as HTMLButtonElement;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function currentSpeed() { return BASE_SPEED * (1 + (level - 1) * 0.18); }

function spawnParticles(x: number, y: number, color: number) {
  for (let i = 0; i < 10; i++) {
    const g = new Graphics();
    const sz = 2 + Math.random() * 4;
    g.rect(-sz / 2, -sz / 2, sz, sz).fill({ color });
    g.x = x; g.y = y;
    gameContainer.addChild(g);
    const angle = Math.random() * Math.PI * 2;
    const spd = 60 + Math.random() * 180;
    particles.push({
      gfx: g,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 0.5 + Math.random() * 0.5,
    });
  }
}

// ─── Bricks ───────────────────────────────────────────────────────────────────
function createBricks() {
  for (const b of bricks) gameContainer.removeChild(b.gfx);
  bricks.length = 0;

  for (let row = 0; row < BRICK_ROWS; row++) {
    for (let col = 0; col < BRICK_COLS; col++) {
      const color = COLORS[row];
      const g = new Graphics();
      const bx = BRICK_OFFSET_X + col * (BRICK_W + BRICK_PAD);
      const by = BRICK_OFFSET_Y + row * (BRICK_H + BRICK_PAD);
      // Body
      g.roundRect(0, 0, BRICK_W, BRICK_H, 3).fill({ color });
      // Shine
      g.roundRect(4, 3, BRICK_W - 8, 5, 2).fill({ color: 0xffffff, alpha: 0.25 });
      g.x = bx; g.y = by;
      gameContainer.addChild(g);
      bricks.push({ gfx: g, color, points: POINTS[row], x: bx, y: by });
    }
  }
}

function breakBrick(i: number) {
  const b = bricks[i];
  spawnParticles(b.x + BRICK_W / 2, b.y + BRICK_H / 2, b.color);
  score += b.points * level;
  scoreEl.textContent = String(score);
  gameContainer.removeChild(b.gfx);
  bricks.splice(i, 1);

  // 20% chance to drop a power-up
  if (Math.random() < 0.20) {
    const type: 'wide' | 'multi' = Math.random() < 0.5 ? 'wide' : 'multi';
    const g = new Graphics();
    g.roundRect(-14, -8, 28, 16, 4).fill({ color: type === 'wide' ? 0x00ffff : 0xffff00 });
    g.x = b.x + BRICK_W / 2;
    g.y = b.y + BRICK_H / 2;
    gameContainer.addChild(g);
    powerUps.push({ gfx: g, x: g.x, y: g.y, vy: 90, type });
  }
}

// ─── Ball bounce ─────────────────────────────────────────────────────────────
function bounceBallOffBrick(bi: number, bx: number, by: number) {
  const overlapL = ballX + BALL_R - bx;
  const overlapR = bx + BRICK_W - (ballX - BALL_R);
  const overlapT = ballY + BALL_R - by;
  const overlapB = by + BRICK_H - (ballY - BALL_R);
  const min = Math.min(overlapL, overlapR, overlapT, overlapB);
  if (min === overlapT || min === overlapB) ballVY = -ballVY;
  else ballVX = -ballVX;
  breakBrick(bi);
}

// ─── Paddle drawing ──────────────────────────────────────────────────────────
function redrawPaddle() {
  paddleGfx.clear();
  const color = wideTimer > 0 ? 0x00ffff : 0xffffff;
  paddleGfx.roundRect(0, 0, paddleW, PADDLE_H, 6).fill({ color });
  paddleGfx.roundRect(4, 2, paddleW - 8, 5, 3).fill({ color: 0xffffff, alpha: 0.4 });
  paddleGfx.x = paddleX;
  paddleGfx.y = PADDLE_Y;
}

// ─── Game flow ────────────────────────────────────────────────────────────────
function resetBall() {
  ballLaunched = false;
  ballX = paddleX + paddleW / 2;
  ballY = PADDLE_Y - BALL_R - 1;
  ballVX = 0;
  ballVY = 0;
  for (const eb of extraBalls) gameContainer.removeChild(eb.gfx);
  extraBalls = [];
}

function launchBall() {
  if (ballLaunched) return;
  ballLaunched = true;
  const angle = -Math.PI / 2 + (Math.random() - 0.5) * (Math.PI / 3);
  const spd = currentSpeed();
  ballVX = Math.cos(angle) * spd;
  ballVY = Math.sin(angle) * spd;
}

function startGame() {
  score = 0; lives = 3; level = 1; wideTimer = 0; paddleW = PADDLE_W_BASE;
  scoreEl.textContent = '0'; livesEl.textContent = '3'; levelEl.textContent = '1';
  for (const p of particles) gameContainer.removeChild(p.gfx);
  for (const p of powerUps)  gameContainer.removeChild(p.gfx);
  particles.length = 0;
  powerUps.length = 0;
  running = true;
  overlay.style.display = 'none';
  createBricks();
  resetBall();
  redrawPaddle();
}

function endGame(win = false) {
  running = false;
  const h1 = overlay.querySelector('h1')!;
  const p  = overlay.querySelector('p')!;
  h1.textContent = win ? 'YOU WIN!' : 'GAME OVER';
  p.textContent  = `SCORE: ${score}`;
  startBtn.textContent = 'PLAY AGAIN';
  overlay.style.display = 'flex';
}

function nextLevel() {
  level++;
  levelEl.textContent = String(level);
  for (const p of powerUps) gameContainer.removeChild(p.gfx);
  powerUps.length = 0;
  wideTimer = 0;
  paddleW = PADDLE_W_BASE;
  createBricks();
  resetBall();
  redrawPaddle();
}

// ─── Tick ─────────────────────────────────────────────────────────────────────
function tick({ deltaMS }: { deltaMS: number }) {
  const dt = Math.min(deltaMS / 1000, 0.05);
  if (!running) return;

  // ── Paddle ──
  if (keys.has('ArrowLeft')  || keys.has('a') || keys.has('A')) paddleX -= 450 * dt;
  if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) paddleX += 450 * dt;
  paddleX = Math.max(0, Math.min(W - paddleW, paddleX));

  if (wideTimer > 0) {
    wideTimer -= dt;
    if (wideTimer <= 0) { paddleW = PADDLE_W_BASE; wideTimer = 0; }
  }
  redrawPaddle();

  // ── Launch ──
  if ((keys.has(' ') || keys.has('Space')) && !ballLaunched) launchBall();

  // ── Main ball ──
  if (!ballLaunched) {
    ballX = paddleX + paddleW / 2;
  } else {
    ballX += ballVX * dt;
    ballY += ballVY * dt;

    // Wall bounces
    if (ballX - BALL_R < 0)  { ballX = BALL_R;     ballVX = Math.abs(ballVX); }
    if (ballX + BALL_R > W)  { ballX = W - BALL_R; ballVX = -Math.abs(ballVX); }
    if (ballY - BALL_R < 0)  { ballY = BALL_R;     ballVY = Math.abs(ballVY); }

    // Paddle bounce
    if (
      ballVY > 0 &&
      ballY + BALL_R >= PADDLE_Y &&
      ballY - BALL_R <= PADDLE_Y + PADDLE_H &&
      ballX + BALL_R >= paddleX &&
      ballX - BALL_R <= paddleX + paddleW
    ) {
      ballVY = -Math.abs(ballVY);
      const rel = (ballX - (paddleX + paddleW / 2)) / (paddleW / 2);
      ballVX = rel * Math.abs(ballVY) * 1.4;
      const spd = currentSpeed();
      const mag = Math.hypot(ballVX, ballVY);
      ballVX = ballVX / mag * spd;
      ballVY = ballVY / mag * spd;
    }

    // Brick collisions
    for (let i = bricks.length - 1; i >= 0; i--) {
      const b = bricks[i];
      if (
        ballX + BALL_R > b.x && ballX - BALL_R < b.x + BRICK_W &&
        ballY + BALL_R > b.y && ballY - BALL_R < b.y + BRICK_H
      ) {
        bounceBallOffBrick(i, b.x, b.y);
        break;
      }
    }

    // Lost ball
    if (ballY - BALL_R > H) {
      if (extraBalls.length === 0) {
        lives--;
        livesEl.textContent = String(lives);
        if (lives <= 0) { endGame(); return; }
        resetBall();
      } else {
        ballX = extraBalls[0].x;
        ballY = extraBalls[0].y;
        ballVX = extraBalls[0].vx;
        ballVY = extraBalls[0].vy;
        gameContainer.removeChild(extraBalls[0].gfx);
        extraBalls.splice(0, 1);
      }
    }
  }

  ballGfx.x = ballX;
  ballGfx.y = ballY;

  // ── Extra balls ──
  for (let i = extraBalls.length - 1; i >= 0; i--) {
    const eb = extraBalls[i];
    eb.x += eb.vx * dt; eb.y += eb.vy * dt;
    if (eb.x - BALL_R < 0) { eb.x = BALL_R;     eb.vx = Math.abs(eb.vx); }
    if (eb.x + BALL_R > W) { eb.x = W - BALL_R; eb.vx = -Math.abs(eb.vx); }
    if (eb.y - BALL_R < 0) { eb.y = BALL_R;     eb.vy = Math.abs(eb.vy); }
    if (
      eb.vy > 0 &&
      eb.y + BALL_R >= PADDLE_Y && eb.y - BALL_R <= PADDLE_Y + PADDLE_H &&
      eb.x + BALL_R >= paddleX  && eb.x - BALL_R <= paddleX + paddleW
    ) {
      eb.vy = -Math.abs(eb.vy);
    }
    for (let bi = bricks.length - 1; bi >= 0; bi--) {
      const b = bricks[bi];
      if (
        eb.x + BALL_R > b.x && eb.x - BALL_R < b.x + BRICK_W &&
        eb.y + BALL_R > b.y && eb.y - BALL_R < b.y + BRICK_H
      ) {
        const oL = eb.x + BALL_R - b.x, oR = b.x + BRICK_W - (eb.x - BALL_R);
        const oT = eb.y + BALL_R - b.y, oB = b.y + BRICK_H - (eb.y - BALL_R);
        if (Math.min(oL, oR, oT, oB) === oT || Math.min(oL, oR, oT, oB) === oB) eb.vy = -eb.vy;
        else eb.vx = -eb.vx;
        breakBrick(bi);
        break;
      }
    }
    if (eb.y - BALL_R > H) {
      gameContainer.removeChild(eb.gfx);
      extraBalls.splice(i, 1);
    }
    eb.gfx.x = eb.x;
    eb.gfx.y = eb.y;
  }

  // ── Power-ups ──
  for (let i = powerUps.length - 1; i >= 0; i--) {
    const p = powerUps[i];
    p.y += p.vy * dt;
    p.gfx.y = p.y;
    // Caught by paddle?
    if (
      p.y + 8 >= PADDLE_Y && p.y - 8 <= PADDLE_Y + PADDLE_H &&
      p.x + 14 >= paddleX && p.x - 14 <= paddleX + paddleW
    ) {
      if (p.type === 'wide') {
        paddleW = PADDLE_W_BASE * 1.7;
        wideTimer = 8;
        redrawPaddle();
      } else {
        // Multi-ball: spawn 2 extra balls
        for (let k = 0; k < 2; k++) {
          const g = new Graphics();
          g.circle(0, 0, BALL_R).fill({ color: 0xffff00 });
          g.x = ballX; g.y = ballY;
          gameContainer.addChild(g);
          const a = -Math.PI / 2 + (k === 0 ? -0.5 : 0.5);
          const spd = currentSpeed();
          extraBalls.push({ x: ballX, y: ballY, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, gfx: g });
        }
        if (!ballLaunched) launchBall();
      }
      gameContainer.removeChild(p.gfx);
      powerUps.splice(i, 1);
      continue;
    }
    if (p.y > H) {
      gameContainer.removeChild(p.gfx);
      powerUps.splice(i, 1);
    }
  }

  // ── Particles ──
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.gfx.x += p.vx * dt;
    p.gfx.y += p.vy * dt;
    p.vy += 200 * dt;
    p.gfx.alpha = Math.max(0, p.life);
    if (p.life <= 0) { gameContainer.removeChild(p.gfx); particles.splice(i, 1); }
  }

  // ── Level complete ──
  if (bricks.length === 0) {
    if (level >= 5) { endGame(true); return; }
    nextLevel();
  }
}

// ─── Input ────────────────────────────────────────────────────────────────────
window.addEventListener('keydown', e => {
  keys.add(e.key);
  if ([' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key));

// Mouse control
window.addEventListener('mousemove', e => {
  if (!running || !app) return;
  const rect = (app.canvas as HTMLCanvasElement).getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (W / rect.width);
  paddleX = Math.max(0, Math.min(W - paddleW, mx - paddleW / 2));
});
window.addEventListener('click', () => { if (running) launchBall(); });

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  app = new Application();
  await app.init({ width: W, height: H, backgroundColor: 0x05050f, antialias: true });
  document.getElementById('game-container')!.appendChild(app.canvas);

  gameContainer = new Container();
  app.stage.addChild(gameContainer);

  paddleGfx = new Graphics();
  gameContainer.addChild(paddleGfx);

  ballGfx = new Graphics();
  ballGfx.circle(0, 0, BALL_R).fill({ color: 0xffffff });
  ballGfx.circle(-2, -2, BALL_R * 0.4).fill({ color: 0xffffff, alpha: 0.5 });
  ballGfx.x = W / 2;
  ballGfx.y = PADDLE_Y - BALL_R - 1;
  gameContainer.addChild(ballGfx);

  startBtn.addEventListener('click', startGame);
  app.ticker.add(tick);
}

main();

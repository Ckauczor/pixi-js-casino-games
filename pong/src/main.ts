import { Application, Graphics, Text, TextStyle, Container } from 'pixi.js';

// ─── Constants ────────────────────────────────────────────────────────────────
const W = 800;
const H = 520;
const PADDLE_W = 14;
const PADDLE_H = 90;
const PADDLE_MARGIN = 24;
const BALL_R = 9;
const WIN_SCORE = 7;

const PLAYER_SPEED = 480;
const BASE_BALL_SPEED = 340;
const MAX_BALL_SPEED = 700;

// ─── State ────────────────────────────────────────────────────────────────────
let app: Application;
let gameContainer: Container;

let playerY = H / 2 - PADDLE_H / 2;
let aiY     = H / 2 - PADDLE_H / 2;

let ballX = W / 2, ballY = H / 2;
let ballVX = 0, ballVY = 0;

let playerScore = 0;
let aiScore = 0;
let running = false;
let serving = true;
let serveTimer = 0;

const keys = new Set<string>();

// ─── Gfx objects ─────────────────────────────────────────────────────────────
let playerPaddle: Graphics;
let aiPaddle: Graphics;
let ballGfx: Graphics;
let trailDots: Graphics[] = [];
let playerScoreText: Text;
let aiScoreText: Text;
let centerLine: Graphics;

// ─── UI ───────────────────────────────────────────────────────────────────────
const overlay  = document.getElementById('overlay')! as HTMLElement;
const startBtn = document.getElementById('start-btn')! as HTMLButtonElement;

// ─── Helpers ──────────────────────────────────────────────────────────────────
const textStyle = () => new TextStyle({ fontFamily: 'Courier New', fontSize: 64, fill: 0xffffff });

function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

function serveTowards(side: 'player' | 'ai') {
  const angle = (Math.random() - 0.5) * (Math.PI / 3);
  const speed = BASE_BALL_SPEED;
  ballVX = (side === 'ai' ? 1 : -1) * Math.cos(angle) * speed;
  ballVY = Math.sin(angle) * speed;
}

function resetBall() {
  ballX = W / 2;
  ballY = H / 2;
  ballVX = 0;
  ballVY = 0;
  serving = true;
  serveTimer = 1.2; // 1.2s pause before serve
}

function startGame() {
  playerScore = 0; aiScore = 0;
  playerY = H / 2 - PADDLE_H / 2;
  aiY     = H / 2 - PADDLE_H / 2;
  running = true;
  overlay.style.display = 'none';
  updateScoreText();
  resetBall();
}

function endGame(winner: 'player' | 'ai') {
  running = false;
  const h1 = overlay.querySelector('h1')!;
  const p  = overlay.querySelector('p')!;
  h1.textContent = winner === 'player' ? 'YOU WIN!' : 'AI WINS!';
  p.textContent  = `${playerScore} – ${aiScore}`;
  startBtn.textContent = 'AGAIN';
  overlay.style.display = 'flex';
}

function updateScoreText() {
  playerScoreText.text = String(playerScore);
  aiScoreText.text     = String(aiScore);
}

// ─── Ball trail ───────────────────────────────────────────────────────────────
const TRAIL_LEN = 8;
const trailPositions: { x: number; y: number }[] = [];

function updateTrail() {
  trailPositions.unshift({ x: ballX, y: ballY });
  if (trailPositions.length > TRAIL_LEN) trailPositions.pop();

  for (let i = 0; i < trailDots.length; i++) {
    const g = trailDots[i];
    if (i < trailPositions.length) {
      g.visible = true;
      g.x = trailPositions[i].x;
      g.y = trailPositions[i].y;
      g.alpha = (1 - i / TRAIL_LEN) * 0.4;
      const s = (1 - i / TRAIL_LEN) * BALL_R;
      g.scale.set(s / BALL_R);
    } else {
      g.visible = false;
    }
  }
}

// ─── AI ───────────────────────────────────────────────────────────────────────
function updateAI(dt: number) {
  // Predict ball landing Y when heading towards AI
  let targetY = H / 2 - PADDLE_H / 2;
  if (ballVX > 0) {
    // Simple lookahead with wall bounces
    let px = ballX, py = ballY, pvx = ballVX, pvy = ballVY;
    const aiPaddleX = W - PADDLE_MARGIN - PADDLE_W;
    while (px < aiPaddleX) {
      const steps = Math.min((aiPaddleX - px) / pvx, 60);
      px += pvx * steps;
      py += pvy * steps;
      if (py - BALL_R < 0)  { py = BALL_R;     pvy = Math.abs(pvy); }
      if (py + BALL_R > H)  { py = H - BALL_R; pvy = -Math.abs(pvy); }
    }
    targetY = py - PADDLE_H / 2;
  }

  // Difficulty: AI has a speed cap so it can miss on faster balls
  const aiSpeed = clamp(BASE_BALL_SPEED * 0.82, 200, 440);
  const center = aiY + PADDLE_H / 2;
  const diff = (targetY + PADDLE_H / 2) - center;
  aiY += Math.sign(diff) * Math.min(Math.abs(diff), aiSpeed * dt);
  aiY = clamp(aiY, 0, H - PADDLE_H);
}

// ─── Tick ─────────────────────────────────────────────────────────────────────
function tick({ deltaMS }: { deltaMS: number }) {
  const dt = Math.min(deltaMS / 1000, 0.05);
  if (!running) return;

  // ── Serve countdown ──
  if (serving) {
    serveTimer -= dt;
    if (serveTimer <= 0) {
      serving = false;
      serveTowards(aiScore > playerScore ? 'player' : 'ai');
    }
  }

  // ── Player paddle ──
  if (keys.has('ArrowUp')   || keys.has('w') || keys.has('W')) playerY -= PLAYER_SPEED * dt;
  if (keys.has('ArrowDown') || keys.has('s') || keys.has('S')) playerY += PLAYER_SPEED * dt;
  playerY = clamp(playerY, 0, H - PADDLE_H);

  // ── AI paddle ──
  updateAI(dt);

  // ── Ball ──
  if (!serving) {
    ballX += ballVX * dt;
    ballY += ballVY * dt;

    // Top/bottom wall bounces
    if (ballY - BALL_R < 0)  { ballY = BALL_R;     ballVY =  Math.abs(ballVY); }
    if (ballY + BALL_R > H)  { ballY = H - BALL_R; ballVY = -Math.abs(ballVY); }

    const pPaddleX = PADDLE_MARGIN;
    const aPaddleX = W - PADDLE_MARGIN - PADDLE_W;

    // Player paddle collision
    if (
      ballVX < 0 &&
      ballX - BALL_R <= pPaddleX + PADDLE_W &&
      ballX + BALL_R >= pPaddleX &&
      ballY + BALL_R >= playerY &&
      ballY - BALL_R <= playerY + PADDLE_H
    ) {
      ballX = pPaddleX + PADDLE_W + BALL_R;
      const rel = (ballY - (playerY + PADDLE_H / 2)) / (PADDLE_H / 2);
      const bounceAngle = rel * (Math.PI / 3);
      const spd = Math.min(Math.hypot(ballVX, ballVY) * 1.06, MAX_BALL_SPEED);
      ballVX =  Math.cos(bounceAngle) * spd;
      ballVY =  Math.sin(bounceAngle) * spd;
    }

    // AI paddle collision
    if (
      ballVX > 0 &&
      ballX + BALL_R >= aPaddleX &&
      ballX - BALL_R <= aPaddleX + PADDLE_W &&
      ballY + BALL_R >= aiY &&
      ballY - BALL_R <= aiY + PADDLE_H
    ) {
      ballX = aPaddleX - BALL_R;
      const rel = (ballY - (aiY + PADDLE_H / 2)) / (PADDLE_H / 2);
      const bounceAngle = Math.PI - rel * (Math.PI / 3);
      const spd = Math.min(Math.hypot(ballVX, ballVY) * 1.06, MAX_BALL_SPEED);
      ballVX = Math.cos(bounceAngle) * spd;
      ballVY = Math.sin(bounceAngle) * spd;
    }

    // Scoring
    if (ballX + BALL_R < 0) {
      aiScore++;
      updateScoreText();
      if (aiScore >= WIN_SCORE) { endGame('ai'); return; }
      resetBall();
    }
    if (ballX - BALL_R > W) {
      playerScore++;
      updateScoreText();
      if (playerScore >= WIN_SCORE) { endGame('player'); return; }
      resetBall();
    }
  }

  // ── Update graphics ──
  playerPaddle.y = playerY;
  aiPaddle.y     = aiY;
  ballGfx.x      = ballX;
  ballGfx.y      = ballY;
  updateTrail();
}

// ─── Input ────────────────────────────────────────────────────────────────────
window.addEventListener('keydown', e => {
  keys.add(e.key);
  if (['ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
});
window.addEventListener('keyup', e => keys.delete(e.key));

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  app = new Application();
  await app.init({ width: W, height: H, backgroundColor: 0x000000, antialias: true });
  document.getElementById('game-container')!.appendChild(app.canvas);

  gameContainer = new Container();
  app.stage.addChild(gameContainer);

  // Center dashed line
  centerLine = new Graphics();
  for (let y = 10; y < H; y += 28) {
    centerLine.rect(W / 2 - 2, y, 4, 16).fill({ color: 0xffffff, alpha: 0.15 });
  }
  gameContainer.addChild(centerLine);

  // Score texts
  playerScoreText = new Text({ text: '0', style: textStyle() });
  playerScoreText.alpha = 0.3;
  playerScoreText.x = W / 2 - 80 - playerScoreText.width;
  playerScoreText.y = 20;
  gameContainer.addChild(playerScoreText);

  aiScoreText = new Text({ text: '0', style: textStyle() });
  aiScoreText.alpha = 0.3;
  aiScoreText.x = W / 2 + 80;
  aiScoreText.y = 20;
  gameContainer.addChild(aiScoreText);

  // Paddles
  playerPaddle = new Graphics();
  playerPaddle.roundRect(0, 0, PADDLE_W, PADDLE_H, 4).fill({ color: 0xffffff });
  playerPaddle.x = PADDLE_MARGIN;
  gameContainer.addChild(playerPaddle);

  aiPaddle = new Graphics();
  aiPaddle.roundRect(0, 0, PADDLE_W, PADDLE_H, 4).fill({ color: 0xff4444 });
  aiPaddle.x = W - PADDLE_MARGIN - PADDLE_W;
  gameContainer.addChild(aiPaddle);

  // Ball trail
  for (let i = 0; i < TRAIL_LEN; i++) {
    const g = new Graphics();
    g.circle(0, 0, BALL_R).fill({ color: 0xffffff });
    g.visible = false;
    gameContainer.addChild(g);
    trailDots.push(g);
  }

  // Ball
  ballGfx = new Graphics();
  ballGfx.circle(0, 0, BALL_R).fill({ color: 0xffffff });
  ballGfx.x = W / 2; ballGfx.y = H / 2;
  gameContainer.addChild(ballGfx);

  startBtn.addEventListener('click', startGame);
  app.ticker.add(tick);
}

main();

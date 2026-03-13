import { Application, Graphics, Container } from 'pixi.js';

// ─── Constants ────────────────────────────────────────────────────────────────
const COLS = 24;
const ROWS = 24;
const CELL = 28;
const W = COLS * CELL;
const H = ROWS * CELL;
const INITIAL_SPEED = 7; // moves per second

// ─── State ────────────────────────────────────────────────────────────────────
let snake: { x: number; y: number }[] = [];
let dir  = { x: 1, y: 0 };
let nextDir = { x: 1, y: 0 };
let food = { x: 0, y: 0 };
let score = 0;
let highScore = 0;
let running = false;
let timeSinceMove = 0;
let speed = INITIAL_SPEED;
let moveInterval = 1 / INITIAL_SPEED;

// ─── Graphics ─────────────────────────────────────────────────────────────────
let app: Application;
let gameContainer: Container;
let snakeSegments: Graphics[] = [];
let foodGfx: Graphics;
let foodPulse = 0; // for food animation

// ─── UI ───────────────────────────────────────────────────────────────────────
const scoreEl  = document.getElementById('score')!  as HTMLElement;
const highEl   = document.getElementById('high')!   as HTMLElement;
const overlay  = document.getElementById('overlay')! as HTMLElement;
const startBtn = document.getElementById('start-btn')! as HTMLButtonElement;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function randInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function placeFood() {
  let pos: { x: number; y: number };
  do {
    pos = { x: randInt(0, COLS - 1), y: randInt(0, ROWS - 1) };
  } while (snake.some(s => s.x === pos.x && s.y === pos.y));
  food = pos;
}

// ─── Rendering ────────────────────────────────────────────────────────────────
function redrawSnake() {
  for (const g of snakeSegments) gameContainer.removeChild(g);
  snakeSegments = [];

  for (let i = 0; i < snake.length; i++) {
    const g = new Graphics();
    const t = 1 - i / snake.length; // 1 at head, 0 at tail
    const isHead = i === 0;

    // Color gradient: bright cyan at head → dark green at tail
    const r = Math.round(0 * t);
    const gr = Math.round(200 + 55 * t);
    const b  = Math.round(isHead ? 255 : 100 * t);
    const color = (r << 16) | (gr << 8) | b;

    const margin = isHead ? 1 : 3;
    g.roundRect(margin, margin, CELL - margin * 2, CELL - margin * 2, isHead ? 6 : 4)
      .fill({ color });

    // "Eye" on head
    if (isHead) {
      const eyeOffsets = getEyeOffsets();
      g.circle(eyeOffsets[0].x, eyeOffsets[0].y, 3).fill({ color: 0x000000 });
      g.circle(eyeOffsets[1].x, eyeOffsets[1].y, 3).fill({ color: 0x000000 });
    }

    g.x = snake[i].x * CELL;
    g.y = snake[i].y * CELL;
    gameContainer.addChild(g);
    snakeSegments.push(g);
  }
}

function getEyeOffsets(): { x: number; y: number }[] {
  const c = CELL / 2;
  const d = 5;
  if (dir.x === 1)  return [{ x: c + d, y: c - d }, { x: c + d, y: c + d }];
  if (dir.x === -1) return [{ x: c - d, y: c - d }, { x: c - d, y: c + d }];
  if (dir.y === 1)  return [{ x: c - d, y: c + d }, { x: c + d, y: c + d }];
  return              [{ x: c - d, y: c - d }, { x: c + d, y: c - d }];
}

function redrawFood(pulse: number) {
  foodGfx.clear();
  const scale = 1 + Math.sin(pulse * 4) * 0.15;
  const r = (CELL / 2 - 5) * scale;
  const cx = food.x * CELL + CELL / 2;
  const cy = food.y * CELL + CELL / 2;
  // Glow
  foodGfx.circle(cx, cy, r + 5).fill({ color: 0xff2244, alpha: 0.25 });
  foodGfx.circle(cx, cy, r).fill({ color: 0xff2244 });
  foodGfx.circle(cx - r * 0.3, cy - r * 0.3, r * 0.3).fill({ color: 0xff8899, alpha: 0.7 });
}

// ─── Game logic ───────────────────────────────────────────────────────────────
function moveSnake() {
  dir = { ...nextDir };
  const head = snake[0];
  const newHead = { x: head.x + dir.x, y: head.y + dir.y };

  // Wall collision
  if (newHead.x < 0 || newHead.x >= COLS || newHead.y < 0 || newHead.y >= ROWS) {
    endGame(); return;
  }
  // Self collision
  if (snake.some(s => s.x === newHead.x && s.y === newHead.y)) {
    endGame(); return;
  }

  snake.unshift(newHead);

  if (newHead.x === food.x && newHead.y === food.y) {
    score++;
    scoreEl.textContent = String(score * 10);
    if (score * 10 > highScore) {
      highScore = score * 10;
      highEl.textContent = String(highScore);
    }
    speed = INITIAL_SPEED + Math.floor(score / 3) * 0.8;
    moveInterval = 1 / speed;
    placeFood();
  } else {
    snake.pop();
  }

  redrawSnake();
}

function startGame() {
  snake = [
    { x: Math.floor(COLS / 2),     y: Math.floor(ROWS / 2) },
    { x: Math.floor(COLS / 2) - 1, y: Math.floor(ROWS / 2) },
    { x: Math.floor(COLS / 2) - 2, y: Math.floor(ROWS / 2) },
  ];
  dir     = { x: 1, y: 0 };
  nextDir = { x: 1, y: 0 };
  score   = 0;
  speed   = INITIAL_SPEED;
  moveInterval   = 1 / speed;
  timeSinceMove  = 0;
  scoreEl.textContent = '0';
  running = true;

  overlay.style.display = 'none';
  for (const g of snakeSegments) gameContainer.removeChild(g);
  snakeSegments = [];

  placeFood();
  redrawSnake();
}

function endGame() {
  running = false;
  const h1 = overlay.querySelector('h1')!;
  const p  = overlay.querySelector('p')!;
  h1.textContent = 'GAME OVER';
  p.textContent  = `SCORE: ${score * 10}`;
  startBtn.textContent = 'PLAY AGAIN';
  overlay.style.display = 'flex';
}

// ─── Tick ─────────────────────────────────────────────────────────────────────
function tick({ deltaMS }: { deltaMS: number }) {
  const dt = Math.min(deltaMS / 1000, 0.05);

  foodPulse += dt;
  redrawFood(foodPulse);

  if (!running) return;

  timeSinceMove += dt;
  if (timeSinceMove >= moveInterval) {
    timeSinceMove -= moveInterval;
    moveSnake();
  }
}

// ─── Input ────────────────────────────────────────────────────────────────────
window.addEventListener('keydown', e => {
  switch (e.key) {
    case 'ArrowUp':    case 'w': case 'W': if (dir.y !== 1)  nextDir = { x: 0, y: -1 }; break;
    case 'ArrowDown':  case 's': case 'S': if (dir.y !== -1) nextDir = { x: 0, y:  1 }; break;
    case 'ArrowLeft':  case 'a': case 'A': if (dir.x !== 1)  nextDir = { x: -1, y: 0 }; break;
    case 'ArrowRight': case 'd': case 'D': if (dir.x !== -1) nextDir = { x:  1, y: 0 }; break;
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
    e.preventDefault();
  }
});

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  app = new Application();
  await app.init({
    width: W,
    height: H,
    backgroundColor: 0x050a05,
    antialias: true,
  });
  document.getElementById('game-container')!.appendChild(app.canvas);

  // Grid lines
  const grid = new Graphics();
  grid.setStrokeStyle({ width: 0.5, color: 0x0a1a0a });
  for (let x = 0; x <= W; x += CELL) grid.moveTo(x, 0).lineTo(x, H);
  for (let y = 0; y <= H; y += CELL) grid.moveTo(0, y).lineTo(W, y);
  grid.stroke();
  app.stage.addChild(grid);

  gameContainer = new Container();
  app.stage.addChild(gameContainer);

  // Food graphics (persistent, redrawn each frame)
  foodGfx = new Graphics();
  gameContainer.addChild(foodGfx);

  startBtn.addEventListener('click', startGame);
  app.ticker.add(tick);
}

main();

import { Application, Graphics, Container, Text, TextStyle } from 'pixi.js';

// ─── Constants ────────────────────────────────────────────────────────────────
const W = 800;
const H = 600;
const SHIP_SPEED = 250;
const BULLET_SPEED = 500;
const BULLET_COOLDOWN = 0.25; // seconds
const STAR_COUNT = 120;
const PARTICLE_COUNT = 20; // per explosion

// ─── Types ────────────────────────────────────────────────────────────────────
interface Vec2 { x: number; y: number; }

interface Bullet {
  gfx: Graphics;
  vel: Vec2;
  life: number;
}

interface Asteroid {
  gfx: Graphics;
  vel: Vec2;
  radius: number;
  rotation: number;
  rotSpeed: number;
}

interface Particle {
  gfx: Graphics;
  vel: Vec2;
  life: number;
  maxLife: number;
  color: number;
}

interface Star {
  gfx: Graphics;
  speed: number;
  baseAlpha: number;
}

// ─── State ────────────────────────────────────────────────────────────────────
let app: Application;
let gameContainer: Container;
let starLayer: Container;

const keys = new Set<string>();
let playerGfx: Graphics;
let playerPos: Vec2 = { x: W / 2, y: H / 2 };
let playerAngle = 0; // radians, pointing up
let playerInvincible = 0; // seconds remaining

const bullets: Bullet[] = [];
const asteroids: Asteroid[] = [];
const particles: Particle[] = [];
const stars: Star[] = [];

let score = 0;
let lives = 3;
let level = 1;
let bulletCooldown = 0;
let running = false;
let asteroidsRemaining = 0;

// ─── UI refs ──────────────────────────────────────────────────────────────────
const scoreEl  = document.getElementById('score')!  as HTMLElement;
const livesEl  = document.getElementById('lives')!  as HTMLElement;
const levelEl  = document.getElementById('level')!  as HTMLElement;
const overlay  = document.getElementById('overlay')! as HTMLElement;
const startBtn = document.getElementById('start-btn')! as HTMLButtonElement;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function rand(min: number, max: number) { return min + Math.random() * (max - min); }

function wrap(v: Vec2) {
  if (v.x < 0) v.x += W;
  if (v.x > W) v.x -= W;
  if (v.y < 0) v.y += H;
  if (v.y > H) v.y -= H;
}

function dist(a: Vec2, b: Vec2) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// ─── Drawing helpers ──────────────────────────────────────────────────────────
function drawShip(g: Graphics, alpha = 1) {
  g.clear();
  g.setStrokeStyle({ width: 2, color: 0x00ffff, alpha });
  g.moveTo(0, -18);
  g.lineTo(12, 14);
  g.lineTo(0, 8);
  g.lineTo(-12, 14);
  g.closePath();
  g.stroke();
}

function drawAsteroid(g: Graphics, r: number) {
  g.clear();
  g.setStrokeStyle({ width: 2, color: 0xffaa00 });
  const sides = 8 + Math.floor(Math.random() * 4);
  const verts: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2;
    const noise  = rand(0.7, 1.0);
    verts.push({
      x: Math.cos(angle) * r * noise,
      y: Math.sin(angle) * r * noise,
    });
  }
  g.moveTo(verts[0].x, verts[0].y);
  for (let i = 1; i < verts.length; i++) g.lineTo(verts[i].x, verts[i].y);
  g.closePath();
  g.stroke();
}

// ─── Stars ────────────────────────────────────────────────────────────────────
function createStars() {
  for (let i = 0; i < STAR_COUNT; i++) {
    const g = new Graphics();
    const sz = rand(0.5, 2);
    const alpha = rand(0.3, 1);
    g.circle(0, 0, sz).fill({ color: 0xffffff, alpha });
    g.x = rand(0, W);
    g.y = rand(0, H);
    const star: Star = { gfx: g, speed: rand(5, 30), baseAlpha: alpha };
    stars.push(star);
    starLayer.addChild(g);
  }
}

function updateStars(dt: number) {
  for (const s of stars) {
    s.gfx.y += s.speed * dt;
    if (s.gfx.y > H) {
      s.gfx.y = 0;
      s.gfx.x = rand(0, W);
    }
  }
}

// ─── Player ───────────────────────────────────────────────────────────────────
function spawnPlayer() {
  playerPos = { x: W / 2, y: H / 2 };
  playerAngle = -Math.PI / 2;
  playerInvincible = 2.5;
  drawShip(playerGfx);
}

function updatePlayer(dt: number) {
  // Rotation
  if (keys.has('ArrowLeft') || keys.has('a') || keys.has('A')) playerAngle -= 3 * dt;
  if (keys.has('ArrowRight') || keys.has('d') || keys.has('D')) playerAngle += 3 * dt;

  // Thrust
  if (keys.has('ArrowUp') || keys.has('w') || keys.has('W')) {
    playerPos.x += Math.cos(playerAngle) * SHIP_SPEED * dt;
    playerPos.y += Math.sin(playerAngle) * SHIP_SPEED * dt;
  }
  if (keys.has('ArrowDown') || keys.has('s') || keys.has('S')) {
    playerPos.x -= Math.cos(playerAngle) * SHIP_SPEED * dt * 0.5;
    playerPos.y -= Math.sin(playerAngle) * SHIP_SPEED * dt * 0.5;
  }

  wrap(playerPos);

  playerGfx.x = playerPos.x;
  playerGfx.y = playerPos.y;
  playerGfx.rotation = playerAngle + Math.PI / 2;

  // Invincibility flicker
  if (playerInvincible > 0) {
    playerInvincible -= dt;
    playerGfx.visible = Math.floor(playerInvincible * 10) % 2 === 0;
  } else {
    playerGfx.visible = true;
  }

  // Shooting
  bulletCooldown -= dt;
  if ((keys.has(' ') || keys.has('Space')) && bulletCooldown <= 0) {
    fireBullet();
    bulletCooldown = BULLET_COOLDOWN;
  }
}

// ─── Bullets ──────────────────────────────────────────────────────────────────
function fireBullet() {
  const g = new Graphics();
  g.circle(0, 0, 3).fill({ color: 0x00ffff });
  g.x = playerPos.x + Math.cos(playerAngle) * 20;
  g.y = playerPos.y + Math.sin(playerAngle) * 20;
  gameContainer.addChild(g);

  bullets.push({
    gfx: g,
    vel: {
      x: Math.cos(playerAngle) * BULLET_SPEED,
      y: Math.sin(playerAngle) * BULLET_SPEED,
    },
    life: 1.2,
  });
}

function updateBullets(dt: number) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    b.gfx.x += b.vel.x * dt;
    b.gfx.y += b.vel.y * dt;
    wrap(b.gfx);

    if (b.life <= 0) {
      gameContainer.removeChild(b.gfx);
      bullets.splice(i, 1);
    }
  }
}

// ─── Asteroids ────────────────────────────────────────────────────────────────
function spawnAsteroid(x?: number, y?: number, radius = rand(28, 45)) {
  const g = new Graphics();
  drawAsteroid(g, radius);

  // Spawn off-screen or at given coords
  if (x === undefined) {
    const side = Math.floor(Math.random() * 4);
    if (side === 0) { x = rand(0, W); y = -radius; }
    else if (side === 1) { x = W + radius; y = rand(0, H); }
    else if (side === 2) { x = rand(0, W); y = H + radius; }
    else { x = -radius; y = rand(0, H); }
  }

  g.x = x;
  g.y = y!;

  const speed = rand(40, 90 + level * 10);
  const angle = Math.atan2(H / 2 - y!, W / 2 - x!) + rand(-1, 1);

  const asteroid: Asteroid = {
    gfx: g,
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    radius,
    rotation: 0,
    rotSpeed: rand(-2, 2),
  };

  gameContainer.addChild(g);
  asteroids.push(asteroid);
  asteroidsRemaining++;
}

function updateAsteroids(dt: number) {
  for (const a of asteroids) {
    a.gfx.x += a.vel.x * dt;
    a.gfx.y += a.vel.y * dt;
    a.rotation += a.rotSpeed * dt;
    a.gfx.rotation = a.rotation;
    wrap(a.gfx);
  }
}

function splitAsteroid(index: number) {
  const a = asteroids[index];
  const pos = { x: a.gfx.x, y: a.gfx.y };
  eruption(pos, a.radius > 20 ? 0xffaa00 : 0xff4400);
  gameContainer.removeChild(a.gfx);
  asteroids.splice(index, 1);
  asteroidsRemaining--;

  // Score
  score += a.radius > 35 ? 20 : a.radius > 20 ? 50 : 100;
  scoreEl.textContent = String(score);

  // Split large/medium into smaller
  if (a.radius > 20) {
    const newR = a.radius * 0.55;
    spawnAsteroid(pos.x, pos.y, newR);
    spawnAsteroid(pos.x, pos.y, newR);
  }
}

// ─── Particles ────────────────────────────────────────────────────────────────
function eruption(pos: Vec2, color: number) {
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = rand(40, 160);
    const g = new Graphics();
    g.circle(0, 0, rand(1.5, 3.5)).fill({ color });
    g.x = pos.x;
    g.y = pos.y;
    gameContainer.addChild(g);

    particles.push({
      gfx: g,
      vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
      life: rand(0.4, 1.0),
      maxLife: 1.0,
      color,
    });
  }
}

function updateParticles(dt: number) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.gfx.x += p.vel.x * dt;
    p.gfx.y += p.vel.y * dt;
    p.gfx.alpha = Math.max(0, p.life / p.maxLife);

    if (p.life <= 0) {
      gameContainer.removeChild(p.gfx);
      particles.splice(i, 1);
    }
  }
}

// ─── Collision ────────────────────────────────────────────────────────────────
function checkCollisions() {
  // Bullet vs asteroid
  for (let bi = bullets.length - 1; bi >= 0; bi--) {
    const b = bullets[bi];
    const bPos = { x: b.gfx.x, y: b.gfx.y };
    for (let ai = asteroids.length - 1; ai >= 0; ai--) {
      const a = asteroids[ai];
      const aPos = { x: a.gfx.x, y: a.gfx.y };
      if (dist(bPos, aPos) < a.radius + 4) {
        gameContainer.removeChild(b.gfx);
        bullets.splice(bi, 1);
        splitAsteroid(ai);
        break;
      }
    }
  }

  // Player vs asteroid
  if (playerInvincible > 0) return;
  for (let ai = asteroids.length - 1; ai >= 0; ai--) {
    const a = asteroids[ai];
    if (dist(playerPos, { x: a.gfx.x, y: a.gfx.y }) < a.radius + 12) {
      eruption(playerPos, 0x00ffff);
      lives--;
      livesEl.textContent = String(lives);
      if (lives <= 0) {
        gameOver();
      } else {
        spawnPlayer();
      }
      break;
    }
  }
}

// ─── Level progression ────────────────────────────────────────────────────────
function startLevel() {
  // Clear remaining
  for (const a of asteroids) gameContainer.removeChild(a.gfx);
  asteroids.length = 0;
  asteroidsRemaining = 0;

  const count = 3 + level;
  for (let i = 0; i < count; i++) spawnAsteroid();
  levelEl.textContent = String(level);
}

function checkNextLevel() {
  if (asteroids.length === 0 && asteroidsRemaining === 0 && running) {
    level++;
    startLevel();
  }
}

// ─── Game flow ────────────────────────────────────────────────────────────────
function startGame() {
  // Clean up previous session
  for (const a of asteroids) gameContainer.removeChild(a.gfx);
  for (const b of bullets)   gameContainer.removeChild(b.gfx);
  for (const p of particles) gameContainer.removeChild(p.gfx);
  asteroids.length = 0;
  bullets.length = 0;
  particles.length = 0;
  stars.length = 0;
  starLayer.removeChildren();

  score = 0; lives = 3; level = 1;
  scoreEl.textContent = '0';
  livesEl.textContent = '3';
  levelEl.textContent = '1';
  bulletCooldown = 0;
  running = true;

  overlay.style.display = 'none';
  createStars();
  spawnPlayer();
  startLevel();
}

function gameOver() {
  running = false;
  const h1 = overlay.querySelector('h1')!;
  const p  = overlay.querySelector('p')!;
  h1.textContent = 'GAME OVER';
  p.textContent  = `SCORE: ${score}`;
  startBtn.textContent = 'PLAY AGAIN';
  overlay.style.display = 'flex';
}

// ─── Main tick ────────────────────────────────────────────────────────────────
function tick(ticker: { deltaMS: number }) {
  const dt = Math.min(ticker.deltaMS / 1000, 0.05); // cap at 50ms
  if (!running) return;

  updateStars(dt);
  updatePlayer(dt);
  updateBullets(dt);
  updateAsteroids(dt);
  updateParticles(dt);
  checkCollisions();
  checkNextLevel();
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  app = new Application();
  await app.init({
    width: W,
    height: H,
    backgroundColor: 0x000010,
    antialias: true,
  });

  document.getElementById('game-container')!.appendChild(app.canvas);

  starLayer = new Container();
  gameContainer = new Container();
  app.stage.addChild(starLayer);
  app.stage.addChild(gameContainer);

  // Player graphics (persistent)
  playerGfx = new Graphics();
  drawShip(playerGfx);
  playerGfx.x = W / 2;
  playerGfx.y = H / 2;
  gameContainer.addChild(playerGfx);

  // Input
  window.addEventListener('keydown', e => keys.add(e.key));
  window.addEventListener('keyup',   e => keys.delete(e.key));

  // Prevent page scroll on space/arrows
  window.addEventListener('keydown', e => {
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
    }
  });

  startBtn.addEventListener('click', startGame);

  // Show initial stars on overlay
  createStars();

  app.ticker.add(tick);
}

main();

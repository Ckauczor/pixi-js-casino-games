import { Application, Graphics, Container, Ticker } from 'pixi.js';

// ─── Animated particle background for the dashboard ───────────────────────────

const W = window.innerWidth;
const H = window.innerHeight;

interface Orb {
  x: number; y: number;
  vx: number; vy: number;
  r: number;
  color: number;
  gfx: Graphics;
  pulse: number;
  pulseSpeed: number;
}

interface ShootingStar {
  x: number; y: number;
  vx: number; vy: number;
  len: number;
  life: number;
  maxLife: number;
  gfx: Graphics;
}

const COLORS = [0x00ffff, 0x00ff44, 0xff6600, 0xffffff, 0x8844ff, 0xff2244];

async function main() {
  const app = new Application();
  await app.init({
    width: W,
    height: H,
    backgroundColor: 0x000008,
    antialias: true,
    resizeTo: window,
  });

  document.getElementById('pixi-bg')!.appendChild(app.canvas);

  const bgContainer = new Container();
  app.stage.addChild(bgContainer);

  // ── Starfield ──
  const starGfx = new Graphics();
  bgContainer.addChild(starGfx);
  const stars: { x: number; y: number; r: number; alpha: number }[] = [];
  for (let i = 0; i < 220; i++) {
    stars.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.4 + 0.3,
      alpha: Math.random() * 0.7 + 0.15,
    });
  }
  function drawStars() {
    starGfx.clear();
    for (const s of stars) {
      starGfx.circle(s.x, s.y, s.r).fill({ color: 0xffffff, alpha: s.alpha });
    }
  }
  drawStars(); // static, draw once

  // ── Floating color orbs ──
  const orbContainer = new Container();
  bgContainer.addChild(orbContainer);
  const orbs: Orb[] = [];

  for (let i = 0; i < 18; i++) {
    const color = COLORS[i % COLORS.length];
    const g = new Graphics();
    g.circle(0, 0, 1).fill({ color });
    orbContainer.addChild(g);

    const r = Math.random() * 90 + 30;
    orbs.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 18,
      vy: (Math.random() - 0.5) * 18,
      r,
      color,
      gfx: g,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: Math.random() * 0.8 + 0.4,
    });
  }

  function updateOrbs(dt: number) {
    for (const o of orbs) {
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.pulse += o.pulseSpeed * dt;

      // Bounce off edges
      if (o.x < 0 || o.x > W) o.vx *= -1;
      if (o.y < 0 || o.y > H) o.vy *= -1;
      o.x = Math.max(0, Math.min(W, o.x));
      o.y = Math.max(0, Math.min(H, o.y));

      const scale = 1 + Math.sin(o.pulse) * 0.18;
      const currentR = o.r * scale;
      o.gfx.clear();
      // Outer glow
      o.gfx.circle(0, 0, currentR * 2.5).fill({ color: o.color, alpha: 0.03 });
      o.gfx.circle(0, 0, currentR * 1.5).fill({ color: o.color, alpha: 0.07 });
      o.gfx.circle(0, 0, currentR).fill({ color: o.color, alpha: 0.12 });
      // Core
      o.gfx.circle(0, 0, Math.max(4, currentR * 0.3)).fill({ color: o.color, alpha: 0.6 });
      o.gfx.x = o.x;
      o.gfx.y = o.y;
    }
  }

  // ── Shooting stars ──
  const shootingContainer = new Container();
  bgContainer.addChild(shootingContainer);
  const shootingStars: ShootingStar[] = [];
  let shootingSpawnTimer = 0;

  function spawnShootingStar() {
    const g = new Graphics();
    shootingContainer.addChild(g);
    const angle = Math.PI / 6 + (Math.random() - 0.5) * 0.4;
    const speed = 400 + Math.random() * 300;
    const life = 0.6 + Math.random() * 0.6;
    shootingStars.push({
      x: Math.random() * W * 1.2 - W * 0.1,
      y: -20,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      len: 60 + Math.random() * 100,
      life,
      maxLife: life,
      gfx: g,
    });
  }

  function updateShootingStars(dt: number) {
    shootingSpawnTimer -= dt;
    if (shootingSpawnTimer <= 0) {
      spawnShootingStar();
      shootingSpawnTimer = 1.5 + Math.random() * 3;
    }

    for (let i = shootingStars.length - 1; i >= 0; i--) {
      const s = shootingStars[i];
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (s.life <= 0) {
        shootingContainer.removeChild(s.gfx);
        shootingStars.splice(i, 1);
        continue;
      }

      const alpha = s.life / s.maxLife;
      const tailX = s.x - Math.cos(Math.atan2(s.vy, s.vx)) * s.len;
      const tailY = s.y - Math.sin(Math.atan2(s.vy, s.vx)) * s.len;

      s.gfx.clear();
      // Gradient trail (simulate with two lines)
      s.gfx.setStrokeStyle({ width: 2, color: 0xffffff, alpha: alpha * 0.9 });
      s.gfx.moveTo(s.x, s.y).lineTo(
        s.x - (s.x - tailX) * 0.5,
        s.y - (s.y - tailY) * 0.5,
      ).stroke();
      s.gfx.setStrokeStyle({ width: 1, color: 0xaaccff, alpha: alpha * 0.4 });
      s.gfx.moveTo(s.x - (s.x - tailX) * 0.5, s.y - (s.y - tailY) * 0.5)
        .lineTo(tailX, tailY).stroke();
    }
  }

  // ── Floating grid lines ──
  const gridGfx = new Graphics();
  bgContainer.addChild(gridGfx);
  (function drawGrid() {
    gridGfx.clear();
    const spacing = 80;
    for (let x = 0; x < W; x += spacing) {
      gridGfx.setStrokeStyle({ width: 0.5, color: 0x1a1a3a, alpha: 1 });
      gridGfx.moveTo(x, 0).lineTo(x, H).stroke();
    }
    for (let y = 0; y < H; y += spacing) {
      gridGfx.setStrokeStyle({ width: 0.5, color: 0x1a1a3a, alpha: 1 });
      gridGfx.moveTo(0, y).lineTo(W, y).stroke();
    }
  })();

  // ── Ticker ──
  let time = 0;
  app.ticker.add(({ deltaMS }: { deltaMS: number }) => {
    const dt = Math.min(deltaMS / 1000, 0.05);
    time += dt;

    // Slowly drift stars with parallax
    for (const s of stars) {
      s.y += s.r * 4 * dt; // slower stars are smaller (parallax)
      if (s.y > H) { s.y = 0; s.x = Math.random() * W; }
    }
    drawStars();

    updateOrbs(dt);
    updateShootingStars(dt);
  });
}

main();

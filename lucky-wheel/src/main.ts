import { Application, Graphics, Container, Text, TextStyle } from 'pixi.js';

const W = 640;
const H = 820;
const CX = W / 2;
const CY = 310;
const RADIUS = 220;

// ─── Wheel segments ───────────────────────────────────────────────────────────
const SEGMENTS = [
  { label: '💰 ×10',  value: 10,   color: 0xffd700 },
  { label: '×2',       value: 2,    color: 0x1155cc },
  { label: '×3',       value: 3,    color: 0x22aa44 },
  { label: '×0',       value: 0,    color: 0x333333 },
  { label: '×5',       value: 5,    color: 0xcc2200 },
  { label: '×2',       value: 2,    color: 0x1155cc },
  { label: '🎁 ×25',  value: 25,   color: 0xaa00cc },
  { label: '×1',       value: 1,    color: 0x887700 },
  { label: '×3',       value: 3,    color: 0x22aa44 },
  { label: '×0',       value: 0,    color: 0x333333 },
  { label: '×4',       value: 4,    color: 0xcc5500 },
  { label: '💎 ×50',  value: 50,   color: 0x00ccee },
];

const N = SEGMENTS.length;
const SLICE = (Math.PI * 2) / N;

// ─── State ────────────────────────────────────────────────────────────────────
let credits = 100;
let bet = 5;
let wheelAngle = 0;
let angularVelocity = 0;
let spinning = false;
let resultShown = false;

// ─── Gfx refs ─────────────────────────────────────────────────────────────────
let wheelContainer!: Container;
let creditsText!: Text;
let betText!: Text;
let messageText!: Text;
let spinBtnContainer!: Container;
let glowRing!: Graphics;
let glowPhase = 0;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function lerpColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 0xff, ag = (a >> 8) & 0xff, ab = a & 0xff;
  const br = (b >> 16) & 0xff, bg = (b >> 8) & 0xff, bb = b & 0xff;
  return (
    (Math.round(ar + (br - ar) * t) << 16) |
    (Math.round(ag + (bg - ag) * t) << 8)  |
     Math.round(ab + (bb - ab) * t)
  );
}

function lighten(c: number, amt: number): number {
  return lerpColor(c, 0xffffff, amt);
}

// ─── Draw wheel ───────────────────────────────────────────────────────────────
function buildWheel(): Container {
  const c = new Container();
  c.x = CX;
  c.y = CY;

  const gfx = new Graphics();
  c.addChild(gfx);

  // Draw each segment
  for (let i = 0; i < N; i++) {
    const startA = i * SLICE - Math.PI / 2;
    const endA   = startA + SLICE;
    const seg = SEGMENTS[i];

    // Fill
    gfx.moveTo(0, 0);
    gfx.arc(0, 0, RADIUS, startA, endA);
    gfx.closePath();
    gfx.fill({ color: seg.color });

    // Lighter inner arc for shine
    gfx.moveTo(0, 0);
    gfx.arc(0, 0, RADIUS * 0.55, startA, endA);
    gfx.closePath();
    gfx.fill({ color: lighten(seg.color, 0.25), alpha: 0.25 });

    // Separator line
    gfx.setStrokeStyle({ width: 2, color: 0x000000, alpha: 0.5 });
    gfx.moveTo(0, 0);
    gfx.lineTo(Math.cos(startA) * RADIUS, Math.sin(startA) * RADIUS);
    gfx.stroke();
  }

  // Outer ring
  gfx.setStrokeStyle({ width: 6, color: 0xffd700 });
  gfx.circle(0, 0, RADIUS).stroke();

  // Rim studs
  for (let i = 0; i < N * 2; i++) {
    const a = (i / (N * 2)) * Math.PI * 2 - Math.PI / 2;
    const sx = Math.cos(a) * (RADIUS + 8);
    const sy = Math.sin(a) * (RADIUS + 8);
    gfx.circle(sx, sy, 5).fill({ color: i % 2 === 0 ? 0xffd700 : 0xff4400 });
  }

  // Hub
  gfx.circle(0, 0, 22).fill({ color: 0x1a1a1a });
  gfx.circle(0, 0, 22).setStrokeStyle({ width: 3, color: 0xffd700 }).stroke();
  gfx.circle(0, 0, 8).fill({ color: 0xffd700 });

  // Labels
  for (let i = 0; i < N; i++) {
    const midA = i * SLICE - Math.PI / 2 + SLICE / 2;
    const dist = RADIUS * 0.68;
    const t = new Text({
      text: SEGMENTS[i].label,
      style: new TextStyle({
        fontFamily: 'Courier New',
        fontSize: SEGMENTS[i].value >= 25 ? 13 : 15,
        fontWeight: 'bold',
        fill: 0xffffff,
        stroke: { color: 0x000000, width: 3 },
        align: 'center',
      }),
    });
    t.anchor.set(0.5);
    t.x = Math.cos(midA) * dist;
    t.y = Math.sin(midA) * dist;
    t.rotation = midA + Math.PI / 2;
    c.addChild(t);
  }

  return c;
}

// ─── Pointer (fixed, top of wheel) ───────────────────────────────────────────
function buildPointer(app: Application) {
  const g = new Graphics();
  // Triangle pointing down at the wheel top
  g.moveTo(CX, CY - RADIUS - 4);
  g.lineTo(CX - 16, CY - RADIUS - 38);
  g.lineTo(CX + 16, CY - RADIUS - 38);
  g.closePath();
  g.fill({ color: 0xff2200 });
  g.setStrokeStyle({ width: 2, color: 0xffd700 });
  g.stroke();
  app.stage.addChild(g);
}

// ─── Spin logic ───────────────────────────────────────────────────────────────
function getResultSegment(): number {
  // The pointer is at angle -π/2 (top). Normalize wheelAngle.
  const normalized = (((-wheelAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
  const segIdx = Math.floor(normalized / SLICE) % N;
  return segIdx;
}

function startSpin() {
  if (spinning) return;
  if (credits < bet) {
    showMessage('NOT ENOUGH CREDITS!', 0xff4444);
    return;
  }
  credits -= bet;
  updateCreditsText();
  showMessage('', 0xffffff);
  spinning = true;
  resultShown = false;
  setSpin(false);

  // Random speed between 18–28 full rotations + partial
  const extraAngle = Math.random() * Math.PI * 2;
  const totalRotation = (18 + Math.random() * 10) * Math.PI * 2 + extraAngle;
  angularVelocity = totalRotation / 4; // will decelerate over ~4s
}

function updateWheel(dt: number) {
  if (!spinning) return;

  const decel = 1.8;
  angularVelocity = Math.max(0, angularVelocity - decel * angularVelocity * dt);
  wheelAngle += angularVelocity * dt;
  wheelContainer.rotation = wheelAngle;

  if (angularVelocity < 0.05 && !resultShown) {
    spinning = false;
    resultShown = true;
    const idx = getResultSegment();
    const seg = SEGMENTS[idx];
    const prize = seg.value * bet;
    credits += prize;
    updateCreditsText();

    if (seg.value === 0) {
      showMessage('💀 No win! Better luck next spin!', 0x888888);
    } else if (seg.value >= 25) {
      showMessage(`🎉 JACKPOT! ${seg.label} = +${prize} credits!`, 0xff44ff);
    } else if (seg.value >= 10) {
      showMessage(`🌟 BIG WIN! ${seg.label} = +${prize} credits!`, 0xffaa00);
    } else {
      showMessage(`✨ ${seg.label} = +${prize} credits!`, 0xffdd00);
    }
    setSpin(true);
  }
}

// ─── UI ───────────────────────────────────────────────────────────────────────
function updateCreditsText() {
  creditsText.text = `CREDITS: ${credits}`;
  creditsText.x = (W - creditsText.width) / 2;
}

function showMessage(msg: string, color: number) {
  messageText.text = msg;
  (messageText.style as TextStyle).fill = color;
  messageText.x = (W - messageText.width) / 2;
}

function setSpin(enabled: boolean) {
  spinBtnContainer.eventMode = enabled ? 'static' : 'none';
  spinBtnContainer.alpha = enabled ? 1 : 0.45;
}

function makeBtn(label: string, w: number, h: number, color: number, onClick: () => void): Container {
  const c = new Container();
  c.eventMode = 'static';
  c.cursor = 'pointer';
  const bg = new Graphics();
  bg.roundRect(0, 0, w, h, 12).fill({ color });
  bg.roundRect(5, 4, w - 10, h / 2 - 3, 8).fill({ color: 0xffffff, alpha: 0.18 });
  c.addChild(bg);
  const t = new Text({
    text: label,
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 18, fontWeight: 'bold', fill: 0xffffff, letterSpacing: 2 }),
  });
  t.x = (w - t.width) / 2;
  t.y = (h - t.height) / 2;
  c.addChild(t);
  c.on('pointerdown', onClick);
  c.on('pointerover', () => { bg.tint = 0xcccccc; });
  c.on('pointerout', () => { bg.tint = 0xffffff; });
  return c;
}

function buildUI(app: Application) {
  // Title
  const title = new Text({
    text: '🎡  LUCKY WHEEL',
    style: new TextStyle({
      fontFamily: 'Courier New', fontSize: 32, fontWeight: 'bold',
      fill: 0xffd700, letterSpacing: 4,
      dropShadow: { blur: 16, color: 0xcc44ff, distance: 0, alpha: 0.9 },
    }),
  });
  title.x = (W - title.width) / 2;
  title.y = 24;
  app.stage.addChild(title);

  // Glow ring behind wheel
  glowRing = new Graphics();
  app.stage.addChild(glowRing);

  // Credits
  creditsText = new Text({
    text: '',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 22, fill: 0x00ffcc, letterSpacing: 2 }),
  });
  creditsText.y = CY + RADIUS + 32;
  app.stage.addChild(creditsText);
  updateCreditsText();

  // Bet row
  const betLabel = new Text({
    text: 'BET:',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 18, fill: 0xcccccc }),
  });
  betLabel.x = 90;
  betLabel.y = CY + RADIUS + 76;
  app.stage.addChild(betLabel);

  betText = new Text({
    text: String(bet),
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 22, fontWeight: 'bold', fill: 0xffd700 }),
  });
  betText.x = 148;
  betText.y = CY + RADIUS + 73;
  app.stage.addChild(betText);

  const bDown = makeBtn('−', 40, 36, 0x550022, () => { if (!spinning) { bet = Math.max(1, bet - 1); betText.text = String(bet); } });
  bDown.x = 190; bDown.y = CY + RADIUS + 73;
  app.stage.addChild(bDown);

  const bUp = makeBtn('+', 40, 36, 0x225500, () => { if (!spinning) { bet = Math.min(20, bet + 1); betText.text = String(bet); } });
  bUp.x = 238; bUp.y = CY + RADIUS + 73;
  app.stage.addChild(bUp);

  const maxBtn = makeBtn('MAX', 80, 36, 0x442200, () => { if (!spinning) { bet = 20; betText.text = '20'; } });
  maxBtn.x = 286; maxBtn.y = CY + RADIUS + 73;
  app.stage.addChild(maxBtn);

  // Message
  messageText = new Text({
    text: 'PRESS SPIN!',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 17, fill: 0xffffff, letterSpacing: 1 }),
  });
  messageText.y = CY + RADIUS + 122;
  app.stage.addChild(messageText);
  showMessage('PRESS SPIN!', 0xffffff);

  // Spin button
  spinBtnContainer = makeBtn('🎡  SPIN', 200, 52, 0x6600cc, startSpin);
  spinBtnContainer.x = (W - 200) / 2;
  spinBtnContainer.y = CY + RADIUS + 158;
  app.stage.addChild(spinBtnContainer);
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  const app = new Application();
  await app.init({ width: W, height: H, backgroundColor: 0x060010, antialias: true });
  app.stage.eventMode = 'static';
  document.body.appendChild(app.canvas);

  buildUI(app);

  wheelContainer = buildWheel();
  app.stage.addChild(wheelContainer);

  buildPointer(app);

  app.ticker.add(({ deltaMS }) => {
    const dt = Math.min(deltaMS / 1000, 0.05);
    updateWheel(dt);

    // Pulsing glow ring
    glowPhase += dt * 2;
    const alpha = 0.12 + Math.sin(glowPhase) * 0.08;
    glowRing.clear();
    glowRing.circle(CX, CY, RADIUS + 18).fill({ color: 0xcc88ff, alpha });
    messageText.x = (W - messageText.width) / 2;
  });

  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); startSpin(); }
  });
}

main();

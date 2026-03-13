import {
  Application, Graphics, Container, Text, TextStyle,
  RenderTexture, Sprite,
} from 'pixi.js';

// ─── Layout ───────────────────────────────────────────────────────────────────
const W = 640;
const H = 820;

// Card grid: 3 × 3 cells
const COLS = 3;
const ROWS = 3;
const CELL_W = 140;
const CELL_H = 110;
const CELL_GAP = 14;
const GRID_W = COLS * CELL_W + (COLS - 1) * CELL_GAP;
const GRID_H = ROWS * CELL_H + (ROWS - 1) * CELL_GAP;
const GRID_X = (W - GRID_W) / 2;
const GRID_Y = 160;

const SCRATCH_RADIUS = 22; // brush size

// ─── Prizes ───────────────────────────────────────────────────────────────────
const PRIZE_POOL = [
  { sym: '💎', value: 500, weight: 1  },
  { sym: '⭐', value: 100, weight: 3  },
  { sym: '🍀', value: 50,  weight: 6  },
  { sym: '🎁', value: 20,  weight: 10 },
  { sym: '🪙', value: 10,  weight: 18 },
  { sym: '🍋', value: 5,   weight: 25 },
  { sym: '❌', value: 0,   weight: 37 },
];

// ─── State ────────────────────────────────────────────────────────────────────
let credits = 50;
let cardCost = 5;
let cardRevealed = false;
let isPointerDown = false;
let scratchedPixels = 0;
let totalScratchPixels = 0;
let autoRevealTriggered = false;

interface Cell {
  sym: string;
  value: number;
  revealed: boolean;
}

let cells: Cell[] = [];

// ─── PixiJS objects ───────────────────────────────────────────────────────────
let app: Application;
let cardContainer!: Container;
// Foil sprite + its alpha-mask texture (white = opaque foil, black = revealed)
let foilSprite!: Sprite;
let maskTexture!: RenderTexture;
let scratchBrush!: Graphics; // black circle rendered onto maskTexture to reveal

let creditsText!: Text;
let messageText!: Text;
let newCardBtn!: Container;

// ─── Helpers ──────────────────────────────────────────────────────────────────
function weightedRandom(): typeof PRIZE_POOL[number] {
  const total = PRIZE_POOL.reduce((s, p) => s + p.weight, 0);
  let r = Math.random() * total;
  for (const p of PRIZE_POOL) { r -= p.weight; if (r <= 0) return p; }
  return PRIZE_POOL[PRIZE_POOL.length - 1];
}

function generateCard(): Cell[] {
  // Randomly pick one prize that will appear 3× (jackpot structure)
  const jackpotSym = weightedRandom();
  const out: Cell[] = [];

  // Place 3 matching symbols at random positions
  const jackpotPositions = new Set<number>();
  while (jackpotPositions.size < 3) jackpotPositions.add(Math.floor(Math.random() * 9));

  for (let i = 0; i < 9; i++) {
    if (jackpotPositions.has(i)) {
      out.push({ sym: jackpotSym.sym, value: jackpotSym.value, revealed: false });
    } else {
      // Fill rest with random non-matching symbols
      let p: typeof PRIZE_POOL[number];
      do { p = weightedRandom(); } while (p.sym === jackpotSym.sym);
      out.push({ sym: p.sym, value: p.value, revealed: false });
    }
  }
  return out;
}

// ─── Build scene ──────────────────────────────────────────────────────────────
function buildStaticUI() {
  // Title
  const title = new Text({
    text: '🃏  SCRATCH CARD',
    style: new TextStyle({
      fontFamily: 'Courier New', fontSize: 30, fontWeight: 'bold',
      fill: 0xffd700, letterSpacing: 4,
      dropShadow: { blur: 14, color: 0x00ffaa, distance: 0, alpha: 0.8 },
    }),
  });
  title.x = (W - title.width) / 2;
  title.y = 24;
  app.stage.addChild(title);

  const hint = new Text({
    text: 'SCRATCH TO REVEAL  •  3 MATCHING = WIN',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 10, fill: 0x888888, letterSpacing: 2 }),
  });
  hint.x = (W - hint.width) / 2;
  hint.y = 70;
  app.stage.addChild(hint);

  // Credits
  creditsText = new Text({
    text: '',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 22, fill: 0x00ffcc, letterSpacing: 2 }),
  });
  creditsText.y = GRID_Y + GRID_H + 28;
  app.stage.addChild(creditsText);

  // Message
  messageText = new Text({
    text: '',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 19, fill: 0xffffff, letterSpacing: 1 }),
  });
  messageText.y = GRID_Y + GRID_H + 70;
  app.stage.addChild(messageText);

  // New card button
  newCardBtn = makeBtn('🃏  NEW CARD  (−' + cardCost + ' credits)', 340, 52, 0x006633, buyCard);
  newCardBtn.x = (W - 340) / 2;
  newCardBtn.y = GRID_Y + GRID_H + 110;
  app.stage.addChild(newCardBtn);

  // Reveal All button
  const revealBtn = makeBtn('👁  REVEAL ALL', 200, 40, 0x333333, revealAll);
  revealBtn.x = (W - 200) / 2;
  revealBtn.y = GRID_Y + GRID_H + 172;
  app.stage.addChild(revealBtn);

  updateCreditsText();
}

function makeBtn(label: string, w: number, h: number, color: number, onClick: () => void): Container {
  const c = new Container();
  c.eventMode = 'static';
  c.cursor = 'pointer';
  const bg = new Graphics();
  bg.roundRect(0, 0, w, h, 10).fill({ color });
  bg.roundRect(5, 4, w - 10, h / 2 - 3, 8).fill({ color: 0xffffff, alpha: 0.15 });
  c.addChild(bg);
  const t = new Text({
    text: label,
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 14, fontWeight: 'bold', fill: 0xffffff, letterSpacing: 1 }),
  });
  t.x = (w - t.width) / 2;
  t.y = (h - t.height) / 2;
  c.addChild(t);
  c.on('pointerdown', onClick);
  c.on('pointerover', () => { bg.tint = 0xcccccc; });
  c.on('pointerout',  () => { bg.tint = 0xffffff; });
  return c;
}

// ─── Card rendering ───────────────────────────────────────────────────────────
function buildCard() {
  if (cardContainer) {
    app.stage.removeChild(cardContainer);
  }
  cardContainer = new Container();
  app.stage.addChildAt(cardContainer, 1);

  // Card background
  const cardBg = new Graphics();
  cardBg.roundRect(GRID_X - 20, GRID_Y - 20, GRID_W + 40, GRID_H + 40, 16)
    .fill({ color: 0x1a1000 })
    .setStrokeStyle({ width: 2, color: 0xffd700, alpha: 0.6 })
    .stroke();
  cardContainer.addChild(cardBg);

  // Symbol cells (revealed layer)
  for (let i = 0; i < 9; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const cx = GRID_X + col * (CELL_W + CELL_GAP);
    const cy = GRID_Y + row * (CELL_H + CELL_GAP);

    const cell = cells[i];

    // Cell bg
    const cellBg = new Graphics();
    cellBg.roundRect(cx, cy, CELL_W, CELL_H, 8).fill({ color: 0x0d1a0d })
      .setStrokeStyle({ width: 1, color: 0x445544 }).stroke();
    cardContainer.addChild(cellBg);

    // Symbol
    const symText = new Text({
      text: cell.sym,
      style: new TextStyle({ fontSize: 44 }),
    });
    symText.x = cx + (CELL_W - symText.width) / 2;
    symText.y = cy + 8;
    cardContainer.addChild(symText);

    // Value
    const valText = new Text({
      text: cell.value > 0 ? `+${cell.value}` : '',
      style: new TextStyle({
        fontFamily: 'Courier New', fontSize: 13,
        fill: cell.value >= 100 ? 0xffd700 : cell.value > 0 ? 0x00ffcc : 0x666666,
        fontWeight: 'bold',
      }),
    });
    valText.x = cx + (CELL_W - valText.width) / 2;
    valText.y = cy + CELL_H - 24;
    cardContainer.addChild(valText);
  }

  buildScratchLayer();
}

function buildScratchLayer() {
  const tw = GRID_W + 40;
  const th = GRID_H + 40;

  // 1. Draw the static silver foil into a RenderTexture so it becomes a Sprite
  const foilGfx = new Graphics();
  foilGfx.roundRect(0, 0, tw, th, 16).fill({ color: 0xb0b0b0 });
  foilGfx.setStrokeStyle({ width: 1, color: 0x999999, alpha: 0.35 });
  for (let iy = 0; iy < th; iy += 4) {
    foilGfx.moveTo(0, iy).lineTo(tw, iy).stroke();
  }
  const foilTexture = RenderTexture.create({ width: tw, height: th });
  app.renderer.render({ container: foilGfx, target: foilTexture, clear: true });

  foilSprite = new Sprite(foilTexture);
  foilSprite.x = GRID_X - 20;
  foilSprite.y = GRID_Y - 20;
  cardContainer.addChild(foilSprite);

  // 2. Mask texture: starts all-white (foil fully visible).
  //    We render black circles onto it to hide the foil where scratched.
  maskTexture = RenderTexture.create({ width: tw, height: th });
  const whiteFill = new Graphics().roundRect(0, 0, tw, th, 16).fill({ color: 0xffffff });
  app.renderer.render({ container: whiteFill, target: maskTexture, clear: true });

  const maskSprite = new Sprite(maskTexture);
  foilSprite.mask = maskSprite;

  // 3. Reusable black circle brush
  scratchBrush = new Graphics();
  scratchBrush.circle(0, 0, SCRATCH_RADIUS).fill({ color: 0x000000 });

  totalScratchPixels = tw * th;
  scratchedPixels = 0;
  autoRevealTriggered = false;
}

function scratchAt(wx: number, wy: number) {
  if (cardRevealed) return;
  // Coords relative to the mask texture origin
  const lx = wx - (GRID_X - 20);
  const ly = wy - (GRID_Y - 20);
  scratchBrush.x = lx;
  scratchBrush.y = ly;
  // Render the black circle onto the mask — makes that area transparent on the foil
  app.renderer.render({ container: scratchBrush, target: maskTexture, clear: false });

  scratchedPixels += Math.PI * SCRATCH_RADIUS * SCRATCH_RADIUS * 0.7;
  const ratio = scratchedPixels / totalScratchPixels;

  if (ratio > 0.55 && !autoRevealTriggered) {
    autoRevealTriggered = true;
    revealAll();
  }
}

// ─── Game logic ───────────────────────────────────────────────────────────────
function buyCard() {
  if (credits < cardCost) {
    setMessage('NOT ENOUGH CREDITS!', 0xff4444);
    return;
  }
  credits -= cardCost;
  updateCreditsText();
  cardRevealed = false;
  isPointerDown = false;
  cells = generateCard();
  buildCard();
  setMessage('SCRATCH TO REVEAL!', 0xaaaaaa);
}

function revealAll() {
  if (cardRevealed) return;
  cardRevealed = true;
  // Fill the mask entirely black → foil becomes fully transparent
  const tw = GRID_W + 40;
  const th = GRID_H + 40;
  const blackFill = new Graphics().rect(0, 0, tw, th).fill({ color: 0x000000 });
  app.renderer.render({ container: blackFill, target: maskTexture, clear: true });
  evaluateCard();
}

function evaluateCard() {
  // Count matching symbols
  const counts: Record<string, number> = {};
  for (const c of cells) counts[c.sym] = (counts[c.sym] ?? 0) + 1;

  let win = 0;
  let bestSym = '';
  for (const [sym, cnt] of Object.entries(counts)) {
    if (cnt >= 3) {
      const prize = PRIZE_POOL.find(p => p.sym === sym);
      if (prize && prize.value > win) { win = prize.value; bestSym = sym; }
    }
  }

  credits += win;
  updateCreditsText();

  if (win === 0) {
    setMessage('No match. Try again!', 0x888888);
  } else if (win >= 500) {
    setMessage(`🎉 JACKPOT! ${bestSym} ×3 = +${win} credits!`, 0xff44ff);
  } else if (win >= 100) {
    setMessage(`⭐ BIG WIN! ${bestSym} ×3 = +${win} credits!`, 0xffaa00);
  } else {
    setMessage(`✨ ${bestSym} ×3 = +${win} credits!`, 0xffdd00);
  }
}

function updateCreditsText() {
  creditsText.text = `CREDITS: ${credits}`;
  creditsText.x = (W - creditsText.width) / 2;
}

function setMessage(msg: string, color: number) {
  messageText.text = msg;
  (messageText.style as TextStyle).fill = color;
  messageText.x = (W - messageText.width) / 2;
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  app = new Application();
  await app.init({ width: W, height: H, backgroundColor: 0x04080a, antialias: true });
  document.body.appendChild(app.canvas);
  app.stage.eventMode = 'static';

  // Dark background decoration
  const bgDeco = new Graphics();
  for (let i = 0; i < 40; i++) {
    bgDeco.circle(Math.random() * W, Math.random() * H, 1 + Math.random())
      .fill({ color: 0xffffff, alpha: 0.08 + Math.random() * 0.12 });
  }
  app.stage.addChildAt(bgDeco, 0);

  buildStaticUI();

  // Buy first card automatically
  cells = generateCard();
  buildCard();
  setMessage('SCRATCH TO REVEAL!', 0xaaaaaa);
  credits += cardCost; // refund so first card is free intro

  // Pointer events on canvas
  app.canvas.addEventListener('pointerdown', e => {
    if (cardRevealed) return;
    isPointerDown = true;
    const r = (app.canvas as HTMLCanvasElement).getBoundingClientRect();
    scratchAt(
      (e.clientX - r.left) * (W / r.width),
      (e.clientY - r.top)  * (H / r.height),
    );
  });
  app.canvas.addEventListener('pointerup',   () => { isPointerDown = false; });
  app.canvas.addEventListener('pointerleave',() => { isPointerDown = false; });
  app.canvas.addEventListener('pointermove', e => {
    if (!isPointerDown || cardRevealed) return;
    const r = (app.canvas as HTMLCanvasElement).getBoundingClientRect();
    scratchAt(
      (e.clientX - r.left) * (W / r.width),
      (e.clientY - r.top)  * (H / r.height),
    );
  });
}

main();

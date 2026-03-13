import {
  Application, Graphics, Container, Text, TextStyle,
} from 'pixi.js';

// ─── Canvas / Layout ──────────────────────────────────────────────────────────
const W = 640;
const H = 820;

// ─── Symbols ──────────────────────────────────────────────────────────────────
const SYMBOLS = ['🍒', '🍋', '🍊', '🍇', '🔔', '⭐', '💎', '7️⃣'];
const WEIGHTS  = [28,   22,   18,   14,   10,   5,    2,    1 ]; // higher = more common

// Pay table: how much each 3-of-a-kind pays (× bet)
const PAYOUTS: Record<string, number> = {
  '🍒': 3, '🍋': 4, '🍊': 5, '🍇': 8,
  '🔔': 12, '⭐': 20, '💎': 50, '7️⃣': 100,
};
// 2×cherry anywhere on payline = 2× bet
const TWO_CHERRY_PAY = 2;

// ─── Reel config ──────────────────────────────────────────────────────────────
const REEL_COUNT    = 3;
const VISIBLE_ROWS  = 3;   // rows shown (middle row = payline)
const CELL_H        = 110; // px per symbol slot
const REEL_W        = 140;
const REEL_GAP      = 10;
const STRIP_LEN     = 30;  // symbols per reel strip

// ─── Machine layout ───────────────────────────────────────────────────────────
const MACHINE_X     = 60;
const REEL_AREA_Y   = 160;
const REEL_AREA_H   = VISIBLE_ROWS * CELL_H;

// ─── State ────────────────────────────────────────────────────────────────────
let credits = 100;
let bet     = 1;
let spinning = false;

interface Reel {
  strip: string[];          // repeated symbol strip
  container: Container;     // scrolled container
  symbolTexts: Text[];      // text nodes inside the container
  offset: number;           // current Y scroll offset (px)
  targetOffset: number;
  speed: number;
  decelStart: number;
  done: boolean;
}

const reels: Reel[] = [];
let spinResult: string[][] = []; // [reelIdx][rowIdx]

// ─── UI text refs ─────────────────────────────────────────────────────────────
let creditsText!: Text;
let betText!: Text;
let messageText!: Text;
let spinBtn!: Container;
let spinBtnLabel!: Text;

// ─── Weighted random symbol ───────────────────────────────────────────────────
function randomSymbol(): string {
  const total = WEIGHTS.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < SYMBOLS.length; i++) {
    r -= WEIGHTS[i];
    if (r <= 0) return SYMBOLS[i];
  }
  return SYMBOLS[0];
}

function generateStrip(): string[] {
  const strip: string[] = [];
  for (let i = 0; i < STRIP_LEN; i++) strip.push(randomSymbol());
  return strip;
}

// ─── Draw helpers ─────────────────────────────────────────────────────────────
function makeSymbolText(sym: string): Text {
  return new Text({
    text: sym,
    style: new TextStyle({ fontSize: 64, align: 'center' }),
  });
}

function btn(
  label: string, w: number, h: number, color: number,
  onClick: () => void,
): Container {
  const c = new Container();
  c.eventMode = 'static';
  c.cursor = 'pointer';

  const bg = new Graphics();
  bg.roundRect(0, 0, w, h, 10).fill({ color });
  bg.roundRect(4, 3, w - 8, h / 2 - 2, 8).fill({ color: 0xffffff, alpha: 0.18 });
  c.addChild(bg);

  const t = new Text({
    text: label,
    style: new TextStyle({
      fontFamily: 'Courier New',
      fontSize: 18,
      fontWeight: 'bold',
      fill: 0xffffff,
      letterSpacing: 2,
    }),
  });
  t.x = (w - t.width) / 2;
  t.y = (h - t.height) / 2;
  c.addChild(t);

  c.on('pointerdown', onClick);
  c.on('pointerover', () => { bg.tint = 0xcccccc; });
  c.on('pointerout',  () => { bg.tint = 0xffffff; });

  return c;
}

// ─── Build reels ──────────────────────────────────────────────────────────────
function buildReels(app: Application) {
  const totalReelW = REEL_COUNT * REEL_W + (REEL_COUNT - 1) * REEL_GAP;
  const reelAreaX  = (W - totalReelW) / 2;

  for (let ri = 0; ri < REEL_COUNT; ri++) {
    const strip = generateStrip();
    // Extend strip so animation can always find enough symbols
    const extended = [...strip, ...strip, ...strip];

    const reelContainer = new Container();
    reelContainer.x = reelAreaX + ri * (REEL_W + REEL_GAP);

    // Clip mask for visible area
    const mask = new Graphics();
    mask.rect(0, -CELL_H, REEL_W, REEL_AREA_H + CELL_H * 2).fill({ color: 0xffffff });
    mask.x = reelContainer.x;
    mask.y = REEL_AREA_Y - CELL_H;
    app.stage.addChild(mask);
    reelContainer.mask = mask;

    const inner = new Container();
    reelContainer.addChild(inner);

    const symbolTexts: Text[] = [];
    for (let si = 0; si < extended.length; si++) {
      const t = makeSymbolText(extended[si]);
      t.x = (REEL_W - t.width) / 2;
      t.y = si * CELL_H + (CELL_H - t.height) / 2;
      inner.addChild(t);
      symbolTexts.push(t);
    }

    reelContainer.y = REEL_AREA_Y;
    app.stage.addChild(reelContainer);

    reels.push({
      strip: extended,
      container: inner,
      symbolTexts,
      offset: 0,
      targetOffset: 0,
      speed: 0,
      decelStart: 0,
      done: true,
    });
  }
}

// ─── Spin logic ───────────────────────────────────────────────────────────────
function startSpin() {
  if (spinning) return;
  if (credits < bet) {
    setMessage('NOT ENOUGH CREDITS!', 0xff4444);
    return;
  }

  credits -= bet;
  updateCredits();
  setMessage('', 0xffffff);
  spinning = true;
  spinResult = [];
  setSpin(false);

  // Regenerate strips so each spin is fresh
  for (let ri = 0; ri < REEL_COUNT; ri++) {
    const r = reels[ri];
    const newStrip = [...generateStrip(), ...generateStrip(), ...generateStrip()];
    r.strip = newStrip;
    // Rebuild symbol texts
    for (let si = 0; si < r.symbolTexts.length && si < newStrip.length; si++) {
      r.symbolTexts[si].text = newStrip[si];
      r.symbolTexts[si].x = (REEL_W - r.symbolTexts[si].width) / 2;
    }
    // Extra symbols if strip grew
    while (r.symbolTexts.length < newStrip.length) {
      const t = makeSymbolText(newStrip[r.symbolTexts.length]);
      t.x = (REEL_W - t.width) / 2;
      t.y = r.symbolTexts.length * CELL_H + (CELL_H - t.height) / 2;
      r.container.addChild(t);
      r.symbolTexts.push(t);
    }
    r.offset = 0;
    r.container.y = 0;
    r.done = false;
    r.speed = 2200 + ri * 400; // staggered stops
    r.decelStart = 18 + ri * 8; // cells before stop
    // Choose landing row (middle = payline index 1)
    const stopIdx = 3 + Math.floor(Math.random() * (STRIP_LEN - 6));
    r.targetOffset = stopIdx * CELL_H;
  }
}

function updateReels(dt: number) {
  if (!spinning) return;

  let allDone = true;
  for (let ri = 0; ri < REEL_COUNT; ri++) {
    const r = reels[ri];
    if (r.done) continue;
    allDone = false;

    const remaining = r.targetOffset - r.offset;
    // Still far away: full speed
    if (remaining > r.decelStart * CELL_H) {
      r.offset += r.speed * dt;
    } else {
      // Ease in to stop
      const ease = Math.max(0.08, remaining / (r.decelStart * CELL_H));
      r.offset += Math.max(60, r.speed * ease) * dt;
    }

    if (r.offset >= r.targetOffset) {
      r.offset = r.targetOffset;
      r.done = true;
    }

    r.container.y = -r.offset;
  }

  if (allDone) {
    spinning = false;
    collectResult();
    setSpin(true);
  }
}

function collectResult() {
  for (let ri = 0; ri < REEL_COUNT; ri++) {
    const r = reels[ri];
    const topIdx = Math.round(r.offset / CELL_H); // index of top visible row
    const row: string[] = [];
    for (let row2 = 0; row2 < VISIBLE_ROWS; row2++) {
      const idx = (topIdx + row2) % r.strip.length;
      row.push(r.strip[idx] ?? '?');
    }
    spinResult.push(row);
  }
  evaluateResult();
}

function evaluateResult() {
  // Payline = middle row (index 1)
  const line = [spinResult[0][1], spinResult[1][1], spinResult[2][1]];

  let win = 0;
  let msg = '';
  let color = 0xffdd00;

  if (line[0] === line[1] && line[1] === line[2]) {
    const payout = PAYOUTS[line[0]] ?? 2;
    win = bet * payout;
    if (payout >= 50)     { msg = `🎉 JACKPOT! +${win}`; color = 0xff44ff; }
    else if (payout >= 20){ msg = `⭐ BIG WIN! +${win}`;  color = 0xffaa00; }
    else                  { msg = `✨ WIN! +${win}`;       color = 0xffdd00; }
  } else {
    // 2× cherry anywhere
    const cherries = line.filter(s => s === '🍒').length;
    if (cherries >= 2) {
      win = bet * TWO_CHERRY_PAY;
      msg = `🍒 Two Cherries +${win}`;
      color = 0xff6688;
    } else {
      msg = 'No win. Try again!';
      color = 0x888888;
    }
  }

  credits += win;
  updateCredits();
  setMessage(msg, color);
}

// ─── UI helpers ───────────────────────────────────────────────────────────────
function updateCredits() {
  creditsText.text = `CREDITS: ${credits}`;
}

function setMessage(msg: string, color: number) {
  messageText.text = msg;
  messageText.style.fill = color;
  messageText.x = (W - messageText.width) / 2;
}

function setSpin(enabled: boolean) {
  spinBtn.eventMode = enabled ? 'static' : 'none';
  spinBtn.alpha = enabled ? 1 : 0.5;
}

// ─── Build UI ─────────────────────────────────────────────────────────────────
function buildUI(app: Application) {
  // Title
  const title = new Text({
    text: '🎰  LUCKY SLOTS',
    style: new TextStyle({
      fontFamily: 'Courier New',
      fontSize: 32,
      fontWeight: 'bold',
      fill: 0xffd700,
      letterSpacing: 4,
      dropShadow: { blur: 12, color: 0xff6600, distance: 0, alpha: 0.8 },
    }),
  });
  title.x = (W - title.width) / 2;
  title.y = 24;
  app.stage.addChild(title);

  // Machine cabinet background
  const cab = new Graphics();
  cab.roundRect(MACHINE_X, REEL_AREA_Y - 24, W - MACHINE_X * 2, REEL_AREA_H + 48, 16)
    .fill({ color: 0x1a0030 })
    .setStrokeStyle({ width: 3, color: 0xffd700 })
    .stroke();
  // Payline indicator
  cab.setStrokeStyle({ width: 2, color: 0xff4444, alpha: 0.8 });
  cab.moveTo(MACHINE_X + 8, REEL_AREA_Y + CELL_H + CELL_H / 2);
  cab.lineTo(W - MACHINE_X - 8, REEL_AREA_Y + CELL_H + CELL_H / 2);
  cab.stroke();
  app.stage.addChild(cab);

  // PAYLINE label
  const pl = new Text({
    text: '◀ PAYLINE ▶',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 11, fill: 0xff8888, letterSpacing: 2 }),
  });
  pl.x = W - MACHINE_X - 8 - pl.width - 4;
  pl.y = REEL_AREA_Y + CELL_H + CELL_H / 2 + 4;
  app.stage.addChild(pl);

  // Credits
  creditsText = new Text({
    text: `CREDITS: ${credits}`,
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 22, fill: 0x00ffcc, letterSpacing: 2 }),
  });
  creditsText.x = (W - creditsText.width) / 2;
  creditsText.y = REEL_AREA_Y + REEL_AREA_H + 56;
  app.stage.addChild(creditsText);

  // Bet controls
  const betLabel = new Text({
    text: 'BET:',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 18, fill: 0xcccccc }),
  });
  betLabel.x = 80;
  betLabel.y = REEL_AREA_Y + REEL_AREA_H + 100;
  app.stage.addChild(betLabel);

  betText = new Text({
    text: String(bet),
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 22, fill: 0xffd700, fontWeight: 'bold' }),
  });
  betText.x = 140;
  betText.y = REEL_AREA_Y + REEL_AREA_H + 97;
  app.stage.addChild(betText);

  const betDown = btn('−', 40, 36, 0x550022, () => {
    if (spinning) return;
    bet = Math.max(1, bet - 1);
    betText.text = String(bet);
  });
  betDown.x = 184;
  betDown.y = REEL_AREA_Y + REEL_AREA_H + 97;
  app.stage.addChild(betDown);

  const betUp = btn('+', 40, 36, 0x225500, () => {
    if (spinning) return;
    bet = Math.min(10, bet + 1);
    betText.text = String(bet);
  });
  betUp.x = 232;
  betUp.y = REEL_AREA_Y + REEL_AREA_H + 97;
  app.stage.addChild(betUp);

  // Max bet
  const maxBtn = btn('MAX BET', 100, 36, 0x442200, () => {
    if (spinning) return;
    bet = 10;
    betText.text = '10';
  });
  maxBtn.x = 284;
  maxBtn.y = REEL_AREA_Y + REEL_AREA_H + 97;
  app.stage.addChild(maxBtn);

  // Message
  messageText = new Text({
    text: 'PRESS SPIN TO PLAY!',
    style: new TextStyle({ fontFamily: 'Courier New', fontSize: 18, fill: 0xffffff, letterSpacing: 1 }),
  });
  messageText.x = (W - messageText.width) / 2;
  messageText.y = REEL_AREA_Y + REEL_AREA_H + 148;
  app.stage.addChild(messageText);

  // SPIN button
  spinBtn = btn('🎰  SPIN', 220, 52, 0xcc2200, startSpin);
  spinBtn.x = (W - 220) / 2;
  spinBtn.y = REEL_AREA_Y + REEL_AREA_H + 188;
  app.stage.addChild(spinBtn);

  // Pay table (small)
  const payY = 100;
  const payStyle = new TextStyle({ fontFamily: 'Courier New', fontSize: 11, fill: 0xaaaaaa });
  const payHeader = new Text({ text: 'PAY TABLE  3× →', style: payStyle });
  payHeader.x = 16;
  payHeader.y = payY - 14;
  app.stage.addChild(payHeader);

  const perRow = Math.ceil(SYMBOLS.length / 2);
  SYMBOLS.forEach((sym, i) => {
    const col = Math.floor(i / perRow);
    const row2 = i % perRow;
    const t = new Text({
      text: `${sym} ×${PAYOUTS[sym]}`,
      style: new TextStyle({ fontFamily: 'Courier New', fontSize: 12, fill: 0xdddddd }),
    });
    t.x = 16 + col * 130;
    t.y = payY + row2 * 18;
    app.stage.addChild(t);
  });
}

// ─── Background ───────────────────────────────────────────────────────────────
function buildBg(app: Application) {
  const bg = new Graphics();
  // Deep purple gradient feel
  bg.rect(0, 0, W, H).fill({ color: 0x0a0005 });
  // Decorative corner lights
  for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]] as [number, number][]) {
    bg.circle(cx, cy, 80).fill({ color: 0xff6600, alpha: 0.08 });
  }
  app.stage.addChildAt(bg, 0);

  // Coin rain particles (decorative)
  const coins: { x: number; y: number; vy: number; r: number; alpha: number }[] = [];
  for (let i = 0; i < 28; i++) {
    coins.push({
      x: Math.random() * W,
      y: Math.random() * H,
      vy: 18 + Math.random() * 40,
      r: 3 + Math.random() * 5,
      alpha: 0.08 + Math.random() * 0.14,
    });
  }
  const coinGfx = new Graphics();
  app.stage.addChildAt(coinGfx, 1);

  app.ticker.add(({ deltaMS }) => {
    const dt = Math.min(deltaMS / 1000, 0.05);
    coinGfx.clear();
    for (const c of coins) {
      c.y += c.vy * dt;
      if (c.y > H + 10) { c.y = -10; c.x = Math.random() * W; }
      coinGfx.circle(c.x, c.y, c.r).fill({ color: 0xffd700, alpha: c.alpha });
    }
  });
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function main() {
  const app = new Application();
  await app.init({ width: W, height: H, backgroundColor: 0x0a0005, antialias: true });
  app.stage.eventMode = 'static';
  document.body.appendChild(app.canvas);

  buildBg(app);
  buildUI(app);
  buildReels(app);
  setSpin(true);

  app.ticker.add(({ deltaMS }) => {
    const dt = Math.min(deltaMS / 1000, 0.05);
    updateReels(dt);
    // keep message centered if it changes
    messageText.x = (W - messageText.width) / 2;
  });

  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); startSpin(); }
  });
}

main();

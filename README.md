# ⬡ Pixi Arcade

A collection of arcade and casino games built with **PixiJS v8**, **TypeScript**, and **Vite**. Every game runs as its own Vite dev server; the **Dashboard** is the central hub that links them all together.

---

## Games

### Arcade
| Game | Port | Controls |
|------|------|----------|
| ☄ Asteroid Shooter | `3000` | `← →` rotate · `↑` thrust · `Space` shoot |
| 🐍 Snake | `3001` | `WASD` / arrow keys |
| 🧱 Breakout | `3002` | Mouse / `← →` paddle · Click to launch |
| 🏓 Pong | `3003` | `W / S` or `↑ / ↓` |

### Casino
| Game | Port | Controls |
|------|------|----------|
| 🎰 Lucky Slots | `3005` | Click Spin / `Space` |
| 🎡 Lucky Wheel | `3006` | Click Spin / `Space` |
| 🃏 Scratch Card | `3007` | Drag mouse to scratch |

---

## Start Dashboard

The dashboard runs on port **`5173`** and opens automatically when you start all servers.

```bash
# 1. Install dependencies for every sub-project
npm run install:all

# 2. Start all dev servers + the dashboard
npm run dev
```

Then open **[http://localhost:5173](http://localhost:5173)** — the animated dashboard lets you click any card to open that game in a new tab.

> Each game can also be opened directly at its own port (e.g. `http://localhost:3000` for Asteroid Shooter).

---

## Project Structure

```
pixi-arcade/
├── dashboard/          # Animated landing page (PixiJS starfield + game cards)
├── asteroid-shooter/   # Arcade game
├── snake/              # Arcade game
├── breakout/           # Arcade game
├── pong/               # Arcade game
├── slot-machine/       # Casino game
├── lucky-wheel/        # Casino game
├── scratch-card/       # Casino game
└── package.json        # Root — concurrently runs all servers
```

Each sub-project is a standalone Vite + TypeScript app with its own `package.json`.

---

## Tech Stack

- [PixiJS v8](https://pixijs.com/) — 2D WebGL renderer
- [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/) — dev server & bundler
- [concurrently](https://github.com/open-cli-tools/concurrently) — run all servers in one terminal


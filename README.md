# Traitor's Gambit

> **Chess with corruption, hidden bribes, sleeper agents, and loyalty audits — breaking chess's core rule of perfect information.**

A real-time multiplayer online chess variant built with a custom server-authoritative hidden-information engine (no `chess.js`), Socket.IO, and React.

---

## The Origin — Raw Notebook Notes

This game started as a weird early-morning thought scribbled across two notebook pages. Kept verbatim below (with only minor spelling fixes) to preserve the raw thinking process:

### Page 1

> I have just thought about a game
> yes, chess (modern chess) is not realistic
> it doesn't apply all aspects of human
> world so it just limits itself to
> a mere game but that's too boring
> to make it interesting and more
> realistic let's add corruption and bribe
> to it. for example let's add betrayal
> by buying pieces of opponent or
> disguising my pieces as opponent's
> pieces to go for betrayal.
>
> so my simple design formula will be
> like this →
> No, let's design them like take Black as
> team (A) and White as team (B). Now
> we will design Both teams as transparent
> pieces and give a button on top of them
> which will give them ability to change color
> let's say pressing one time will make
> every piece as red color and pressing two
> times will give it green color.
>
> **[Now can you see the possibilities]**
>
> But sadly this has a catch it can't be
> made as physical game. because the opponent
> will be able to see the change of color

### Page 2

> so instead we will make it as a online
> game and the transaction between Both
> teams will be kept private to them and
> will only be revealed to opponent or player
> when they want to validate a move which
> should originally be invalid.
>
> Now let's decide on new additional rules
> for these changes.
> But first let's explain how rules should be
> to ourselves to avoid further delay and
> Confusion.
>
> To make the rules -----
>
> (i) Any of teams can't buy/bribe the
> higher pieces of opponent.
> ~~this leaves the~~
> No, let's describe the word "higher pieces"
> hmm - that should be only king and queen
> cause even in reality those are the only
> pieces which are truly immune.
>
> (ii) ...

*Everything below is what grew out of that blank `(ii)`.*

---

## How to Play

### 1. Core Twist & Victory
* Standard 8×8 chess movement, but **no check, checkmate, or check-blocking rules** (check validation would leak hidden spies).
* Win by **actually capturing the enemy King**.
* **Royal Immunity:** Kings and Queens can never be bribed or change sides.

### 2. Phase 0 — Pre-Game Mole
Before Turn 1, both players simultaneously and secretly pick **1 enemy Pawn** as a free undercover sleeper agent (`0` Gold). Play begins once both players lock in their mole.

### 3. Secret Economy (Strictly Private)
Your Gold balance is never shown to your opponent.

| Parameter | Value |
| :--- | :--- |
| **Starting Gold** | `5` Gold |
| **End-of-Turn Income** | `+1` Gold after your turn resolves |
| **Capture Bounties** | Pawn `+1` · Knight/Bishop `+3` · Rook `+5` · Queen `+6` |
| **Bribe Costs** | Pawn `3` · Knight/Bishop `7` · Rook `11` · King/Queen `Immune` |
| **Loyalty Audit** | `4` Gold (`+2` Gold bonus if a traitor is exposed) |
| **Sleeper Cap** | Max `2` active unrevealed spies per player at once |

### 4. Turns & Bundled Secret Actions
On your turn, submit **1 chess move** (either your own piece or activating a ready sleeper) plus **optionally 1 secret action** (`BRIBE` or `AUDIT`). Secret actions resolve immediately *after* your move—so a capture bounty can fund a bribe on the same turn.

* **Bribery (`BRIBE`):** Secretly buy an enemy Pawn, Knight, Bishop, or Rook. The victim sees nothing and can still move (or accidentally sacrifice) the piece until you activate it.
* **Betrayal Reveal (Activation):** On a future turn, move your secretly owned enemy piece instead of your own. It flips color permanently, locks against re-bribery, and broadcasts a public betrayal alert.
* **Loyalty Audit (`AUDIT`):** Interrogate one of your own non-royal pieces for `4` Gold.
  * **Traitor:** Immediately exposed and executed (removed from the board), awarding you `+2` Gold.
  * **Loyal:** Nothing happens; `4` Gold is spent silently and your opponent is never notified.

### 5. Key Rules & Edge Cases
* **1-Turn Fuse:** A newly bribed piece must survive at least one opponent turn before it can betray. (Pre-Game Moles bypass the fuse.)
* **Home-Rank Pawn Lock:** A bribed or mole Pawn standing on its original starting rank (rank 2 for White, rank 7 for Black) stays dormant until its apparent owner moves it off that rank.
* **No Turn-0 Assassination:** On the exact turn a traitor reveals itself, it cannot capture the enemy King (it can move to threaten the King, giving 1 turn to react).
* **Flipped Pawn Direction:** Once revealed, a traitor Pawn reverses direction toward its former King (single forward step and forward diagonal captures; no double-step).
* **Queen Promotion Immunity:** If your opponent promotes a Pawn you secretly bribed into a **Queen**, Royal Immunity triggers and breaks your bribe. Promoting to Rook, Bishop, or Knight keeps your sleeper intact.
* **Castling:** Castling works normally even with a bribed Rook so castling never exposes a spy.
* **50-Move Draw:** Resets on any capture, pawn push, betrayal reveal, or audit execution.

---

## Architecture & Security

Hidden-information web games fail if the server ever sends the raw board state to browsers. **Traitor's Gambit** enforces strict server-side redaction:

* **Zero Secret Leaks:** The master `GameState` never leaves the server. Every socket update passes through `sanitizeStateForPlayer(state, playerColor)` and is emitted individually per seat—never broadcast to a shared room.
* **Custom Engine (`packages/engine`):** Built from scratch in TypeScript without `chess.js` so check-legality never leaks unrevealed traitors.
* **Session Isolation:** Auth tokens (`playerToken`) are stored in `sessionStorage` so you can playtest White and Black side-by-side in two browser tabs and survive page refreshes cleanly.

---

## Project Structure

```text
├── SPEC.md                 # Complete formal specification & invariants
├── packages/
│   └── engine/             # Pure TypeScript game engine + Vitest suite
└── apps/
    ├── server/             # Express + Socket.IO authoritative multiplayer server
    └── web/                # React + Vite + Tailwind custom 8×8 UI & Rules guide
```

---

## Getting Started

### Prerequisites
* Node.js `>= 20`
* npm

### Install & Run Locally

```bash
npm install
npm run dev
```

* Web client: `http://localhost:5173`
* Game server: `http://localhost:3001` (health check at `/health`)

**Quick Two-Tab Playtest:** Open `http://localhost:5173` in two browser tabs, click **Create Room** in Tab 1, and join with the 6-character room code in Tab 2.

### Scripts

```bash
npm test          # Run engine unit tests and server Socket.IO integration tests
npm run typecheck # Type-check all workspaces
npm run build     # Build engine, server, and production web bundle
npm start         # Run the production server (serves web app + Socket.IO on one port)
```

---

## Deployment (Railway / Render)

The monorepo is configured as a **single production service**—Express serves the built `apps/web/dist` static bundle alongside Socket.IO on the same origin (`process.env.PORT`).

1. Push this repository to GitHub.
2. Create a new project on **Railway** (or **Render**) from the GitHub repo.
3. Build command: `npm run build`
4. Start command: `npm start`
5. Health check path: `/health`
6. Generate a public domain and share the link to play!
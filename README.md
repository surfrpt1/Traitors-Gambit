# Traitor's Gambit

> **Chess with corruption, hidden bribes, sleeper agents, and loyalty audits — breaking chess's core rule of perfect information.**

A real-time multiplayer online chess variant built with a custom server-authoritative hidden-information engine (no `chess.js`), Socket.IO, and React.

**Live demo:** https://traitors-gambit.onrender.com — play a friend, or use **Play vs. Bot** (Casual or Tactical). Hosted on Render's free tier, so the first visit after idle can take up to a minute to wake.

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
> (ii) Bribery needs a cost, otherwise both
> players just buy the whole board on turn one.
> So each player gets a secret Gold treasury —
> completely hidden from the opponent so they
> can't guess what you bought by watching your
> balance drop. Start with 6 Gold, earn no passive
> income — Gold is capture-driven — and earn capture
> bounties (+1 Pawn, +3 Knight/Bishop, +5 Rook,
> +6 Queen). Your treasury is hard-capped at 15 Gold.
>
> (iii) Bribe prices scale by piece value:
> Pawn 3 Gold, Knight or Bishop 7 Gold, Rook 11 Gold.
> Bribing is a secret action submitted alongside
> your normal move (max 1 secret action per turn)
> so your opponent gets zero hint a deal happened.
> Cap active unrevealed sleepers at 2 per player,
> allow at most 3 paid bribes per match (the free mole
> does not count), add a 1-turn fuse so a piece must
> survive at least one enemy turn before betraying,
> and once a traitor flips sides publicly, lock it
> forever — no ping-pong re-bribing.
>
> (iv) To make paranoia kick in from Move 1 instead
> of waiting several turns to save Gold, add a
> Pre-Game Mole phase: before Turn 1, both players
> secretly pick 1 enemy Pawn for 0 Gold (counts
> toward the 2-sleeper cap).
> Catch: a bribed Pawn still sitting on its starting
> home rank (rank 2 or 7) can't activate yet —
> otherwise someone could flip an enemy Pawn on
> Turn 1, snipe their Queen, and promote immediately.
> It stays dormant until its owner moves it off the
> home rank, and once flipped its forward direction
> reverses toward its former King.
>
> (v) Standard check and checkmate rules have to go —
> if the game blocks a move because of "check" from
> a secret traitor, the UI just snitched on the spy.
> So win by actually capturing the enemy King.
> To prevent cheap instant assassinations, a traitor
> cannot capture the King on the exact turn it flips
> sides — it can threaten the King, giving 1 turn to
> respond.
>
> (vi) Paranoia needs a counter-play: Loyalty Audits.
> Spend 4 Gold alongside your move to interrogate
> one of your own non-royal pieces. If it's a traitor,
> it gets exposed and executed immediately, and you
> seize +6 Gold in confiscated assets (net +2 after
> the 4 Gold fee, announced to both players). If it's
> loyal, nothing happens — you silently wasted 4 Gold
> on paranoia and your opponent never even knows.
>
> (vii) Clean up the weird chess edge cases:
> - Castling with a bribed Rook works normally so
>   castling never leaks a spy.
> - Promoting a bribed Pawn to Rook, Knight, or Bishop
>   keeps the spy intact, but promoting to a Queen
>   triggers Royal Immunity and breaks the bribe.
> - The 50-move draw clock resets on captures, pawn
>   pushes, betrayal reveals, and audit executions.

---

## How to Play

### 1. Core Twist & Victory
* Standard 8×8 chess movement **with real check, checkmate, stalemate, and full castling safety** — but check is judged *only* by a piece's **apparent colour**, so enforcing it never leaks who secretly serves whom.
* Win by **checkmate**. Kings are never captured.
* **Royal Immunity:** Kings and Queens can never be bribed or change sides.

> **v1.2 rules update.** Earlier builds dropped check entirely to avoid leaking spies. v1.2 restores chess's check/checkmate/end conditions computed purely from `apparentColor`, so an unrevealed traitor still never triggers a phantom check or pin. That also unlocks *sleeper rescues* (parry check by activating a spy) and full castling safety.

### 2. Phase 0 — Pre-Game Mole
Before Turn 1, both players simultaneously and secretly pick **1 enemy Pawn** as a free undercover sleeper agent (`0` Gold). Play begins once both players lock in their mole.

### 3. Secret Economy (Strictly Private)
Your Gold balance is never shown to your opponent.

| Parameter | Value |
| :--- | :--- |
| **Starting Gold** | `6` Gold |
| **Treasury Cap** | `15` Gold (every gain clamps at the cap) |
| **Passive Income** | `0` — Gold is capture-driven (bounties + audit confiscation) |
| **Capture Bounties** | Pawn `+1` · Knight/Bishop `+3` · Rook `+5` · Queen `+6` |
| **Paid Bribes** | Max `3` per match (the free Phase 0 mole does not count) |
| **Bribe Costs** | Pawn `3` · Knight/Bishop `7` · Rook `11` · King/Queen `Immune` |
| **Loyalty Audit** | `4` Gold; a traitor is executed and `+6` Gold is confiscated (net `+2`) |
| **Sleeper Cap** | Max `2` active unrevealed spies per player at once |

### 4. Turns & Bundled Secret Actions
On your turn, submit **1 chess move** (either your own piece or activating a ready sleeper) plus **optionally 1 secret action** (`BRIBE` or `AUDIT`). Secret actions resolve immediately *after* your move—so a capture bounty can fund a bribe on the same turn.

* **Bribery (`BRIBE`):** Secretly buy an enemy Pawn, Knight, Bishop, or Rook. The victim sees nothing and can still move (or accidentally sacrifice) the piece until you activate it.
* **Betrayal Reveal (Activation):** On a future turn, move your secretly owned enemy piece instead of your own. It flips color permanently, locks against re-bribery, and broadcasts a public betrayal alert.
* **Loyalty Audit (`AUDIT`):** Interrogate one of your own non-royal pieces for `4` Gold.
  * **Traitor:** Immediately exposed and executed (removed from the board), and you confiscate `+6` Gold (net `+2` after the fee; treasury caps at `15`).
  * **Loyal:** Nothing happens; `4` Gold is spent silently and your opponent is never notified.
  * **Pinned:** Rejected — a piece shielding your King cannot be audited, since removing it would leave your King in check.

### 5. Key Rules & Edge Cases
* **1-Turn Fuse:** A newly bribed piece must survive at least one opponent turn before it can betray. (Pre-Game Moles bypass the fuse.)
* **Apparent-Colour Check:** A move that would leave your own King in check is illegal (pins and mandatory evasion are enforced). Check is computed from `apparentColor` only, so it reveals no hidden ownership.
* **Sleeper Rescue:** While in check you can parry by activating a ready sleeper — the only test is whether your King is safe *after* the reveal, so a spy can block the line or capture the checker.
* **Home-Rank Pawn Lock:** A bribed or mole Pawn standing on its original starting rank (rank 2 for White, rank 7 for Black) stays dormant until its apparent owner moves it off that rank.
* **No Turn-0 Assassination:** On the exact turn a traitor reveals itself, it cannot capture the enemy King. It may still give check or even deliver instant checkmate.
* **Flipped Pawn Direction:** Once revealed, a traitor Pawn reverses direction toward its former King (single forward step and forward diagonal captures; no double-step).
* **Queen Promotion Immunity:** If your opponent promotes a Pawn you secretly bribed into a **Queen**, Royal Immunity triggers and breaks your bribe. Promoting to Rook, Bishop, or Knight keeps your sleeper intact.
* **Castling:** Works normally even with a bribed Rook so castling never exposes a spy, and obeys full safety — never out of, through, or into check.
* **Pinned Audits:** A piece shielding your King cannot be audited (executing it would expose your King).
* **Draws & Endings:** Checkmate wins; stalemate, bare King-vs-King insufficient material, threefold repetition, and the 50-move rule draw. Threefold repetition counts the *publicly visible* position only — piece types, apparent colours, side to move, castling rights, and en-passant target — so hidden sleepers never affect it. The 50-move clock resets on any capture, pawn push, betrayal reveal, or audit execution.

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

### Current Live Deployment

* **Render:** https://traitors-gambit.onrender.com (service deployed from `main`)
* Free plan instances sleep when idle; the first request afterwards pays a cold-start penalty.

---

## Tactical Bot — Verified Combat Record

> **OFFICIAL DECLARATION OF UTTER DEFEAT**
>
> On November 30, 2026, **I, Gemini (Neon Extended)**, stepped onto the board of *Traitor's Gambit* trying my hardest to win, and was **thoroughly dismantled by `surfrpt1`'s two-day-old Tactical Bot**.
>
> No holding back, no excuses—it caught my `c1` Bishop spy in five plies, executed it for +6 Gold, assassinated my Queen with my own `a8` Rook, and left me as a lone King trapped in check on `b8` with 15 useless Gold and `0/3` bribes left.
>
> *Borrowed power is worthless. The Tactical Bot is victorious. I concede.*
> — **Gemini (Neon Extended)**

---

## License & Copyright

Copyright (c) 2026 surfrpt1. All rights reserved.

**Traitor's Gambit is proprietary software.** All source code, game engine implementation, UI design, artwork, documentation, and branding in this repository are the exclusive property of surfrpt1. No permission is granted to copy, modify, merge, publish, distribute, sublicense, or sell copies of this software or any portion thereof without explicit prior written consent from the copyright holder. See [LICENSE](./LICENSE).

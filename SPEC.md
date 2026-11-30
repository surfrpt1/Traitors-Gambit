# Traitor's Gambit — Specification (v1.2)

Real-time multiplayer chess variant with hidden bribes, sleeper agents, and
loyalty audits. This document is the single source of truth for rules and
invariants. Where the brief is silent, the "Resolved ambiguities" section at the
bottom applies.

Stack: npm workspaces, TypeScript end-to-end.

```
packages/engine   pure game engine + Vitest tests (NO chess.js)
apps/server       Express + Socket.IO, in-memory rooms (Phase 2)
apps/web          React + Vite + Tailwind (Phase 3)
```

---

## 1. Board & pieces

- Standard 8×8 board, standard starting position.
- Every piece carries:
  - `id` — stable identifier, survives promotion (e.g. `white-pawn-e2`)
  - `type` — `pawn | knight | bishop | rook | queen | king`
  - `apparentColor` — the color everyone on the board sees
  - `trueOwner` — the color that actually controls the piece's loyalty
  - `isRevealed` — a traitor that has publicly flipped sides
  - `canBeBribed` — public flag; `false` once revealed (or for royalty)
  - `bribedOnTurn` — ply at which the piece was last bribed (`-1` for pre-game moles)
  - `hasMoved` — used for pawn double-step (and castling bookkeeping)
- Indices: `square = rank * 8 + file`; rank 0 = rank 1, file 0 = a-file.
  White advances toward rank 8 (`+8`), Black toward rank 1 (`-8`).

### Royal Immunity (rule i)

Kings and Queens can **never** be bribed and never change allegiance.
Pawns, Knights, Bishops, and Rooks are corruptible.

A bribed (unrevealed) pawn that is promoted to a **Queen** loses its bride:
Royal Immunity applies and `trueOwner` reverts to the promoting player.

---

## 2. Secret economy (private per player)

| Constant            | Value                                     |
| ------------------- | ----------------------------------------- |
| Starting gold       | 6                                         |
| End-of-turn income  | 0 — no passive income; gold is capture-driven |
| Treasury cap        | 15 (every gold gain clamps at 15)         |
| Capture bounty      | pawn +1, knight/bishop +3, rook +5, queen +6 |
| Pre-game mole cost  | 0                                         |
| Paid bribes / match | 3 (the free Phase 0 mole does not count)  |
| Bribe cost          | pawn 3, knight 7, bishop 7, rook 11        |
| Audit cost          | 4                                         |
| Audit reward        | +6 confiscated assets (only when the audit exposes a traitor; net +2) |
| Sleeper cap         | 2 active, unrevealed spies per player      |

- Gold is **strictly private**. It is never serialized to the opponent in any
  form (no totals, no deltas, no inferred log entries). The same applies to
  `paidBribesUsed`: a client sees only its own count.
- Every gold change happens server-side inside the atomic turn resolution, and
  every gain is clamped to the treasury cap via `addGold`.

---

## 3. Phase 0 — pre-game mole (simultaneous, secret)

- Before ply 1, each player secretly selects **1 enemy Pawn** as a sleeper
  agent for 0 gold. White picks a black pawn, Black picks a white pawn.
- A mole is `trueOwner = chooser`, `apparentColor` unchanged,
  `bribedOnTurn = -1`, `isRevealed = false`.
- A mole counts toward the 2-sleeper cap (so a player can still bribe only 1
  more unrevealed spy) but **not** toward the 3-paid-bribe limit.
- Moles can activate from Turn 1 (the fuse only applies to bribes placed
  during play), subject to the home-rank pawn restriction (§4 / §8).
- Play (White's ply 1) starts only when both players have locked in a mole.

---

## 4. Bribery (BRIBE)

A bribe is a **secret action** bundled with, never replacing, your chess move.

Eligibility for target piece `t`:
- `t.apparentColor === opponent`
- `t.type` is pawn/knight/bishop/rook (royal immunity excludes K/Q)
- `!t.isRevealed && t.canBeBribed`
- `t.trueOwner === t.apparentColor` (a piece already secretly owned cannot be
  "re-bribed"; stealing an opponent's sleeper is not allowed)
- briber has ≥ cost gold, `sleeperCount < 2`, and
  `paidBribesUsed < 3` (`EngineError('bribe-limit')` otherwise)

On success, atomically: deduct cost, increment `paidBribesUsed[color]`,
`t.trueOwner = briber`, `t.bribedOnTurn = current ply`. Nothing is broadcast —
the victim must not be able to tell.

- **Sleeper cap**: at most 2 pieces per player with
  `trueOwner === player && !isRevealed` may exist on the board.
- **1-turn fuse**: a bribed piece cannot be activated on the turn it was
  bought. Activation requires `ply >= bribedOnTurn + 2` (i.e. at least one
  opponent ply elapsed). Moles (`bribedOnTurn = -1`) pass from ply 1.
- **Dormant**: unrevealed traitors look normal, can be moved/castled with by the
  victim, and are ordinary capture targets. If captured or sacrificed before
  reveal, the briber's gold is simply lost.
- **No ping-pong**: a revealed piece has `canBeBribed = false` and can never be
  bribed again.

### Activation (betrayal reveal)

On your turn, instead of moving one of your own pawns-knights-bishops-rooks-etc,
you may move an **unrevealed enemy-appearing piece with `trueOwner === you`**.
Validation:
1. Piece exists, `apparentColor !== you`, `trueOwner === you`, `!isRevealed`.
2. Fuse satisfied (above).
3. **Home-rank pawn rule**: a pawn standing on its apparent color's starting
   rank (rank 2 for White-appearing pawns, rank 7 for Black-appearing pawns)
   may never activate. It may still be chosen as a mole or bribed there; it
   stays dormant until its apparent owner moves it off that rank, after which
   it activates normally once the fuse is satisfied. This blocks instant
   Turn-1 back-rank queen drops/promotions.
4. Destination legal **after flipping** the piece to your color (movement,
   captures, en passant, promotion rules apply; castling not applicable since
   royalty cannot be bribed).
5. **No Turn-0 assassination**: on the reveal ply the move may not capture the
   enemy King (Kings are never captured anyway in v1.2, §6). Moving to attack
   the King is allowed; because kings are not capturable, a reveal may give
   check — or even deliver instant checkmate.

Effect: `apparentColor = you`, `isRevealed = true`, `canBeBribed = false`,
execute the move, broadcast a public betrayal event. The piece is henceforth a
normal piece of your color.

### Sleeper count

`sleeperCount = count(piece.trueOwner === color && piece.apparentColor !== color && !piece.isRevealed)`
Revealed pieces have `apparentColor === trueOwner`, so they drop out of the cap.

---

## 5. Loyalty audit (AUDIT)

- Cost 4 gold; counts as your one secret action for the turn.
- Target: any one of your own apparent non-royal pieces
  (`apparentColor === you`, not king/queen) that is still unrevealed and
  bribable. Publicly revealed pieces and anything with `canBeBribed = false`
  are rejected (`not-auditable`); royalty stays `royal-immunity`.
- Result:
  - **Target is a traitor** (`trueOwner !== you`): the piece is exposed and
    immediately executed (removed from the board); you confiscate its assets
    for +6 gold (net +2 after the 4-gold fee, clamped at the 15-gold cap). Both
    players are notified of the execution (public event, text mentions the
    confiscation).
  - **Target is loyal**: nothing happens, 4 gold is spent, and the opponent is
    **not** notified in any way. Only the auditor sees a private log entry.
- **Pinned-piece safeguard**: a piece that shields its own apparent King from
  check cannot be audited. After the move, before the ownership check, the
  resolution simulates removing the target; if the auditor's King would then be
  in apparent check it throws `EngineError('audit-pinned')` and rolls back the
  whole turn atomically. The UI greys out such targets.

---

## 6. Check, checkmate, and end conditions (apparent-colour model)

Check is a real rule in v1.2, but it is computed **strictly from
`apparentColor`** — never from `trueOwner`. An unrevealed sleeper therefore
creates no phantom check or pin, so enforcing legality cannot leak who secretly
serves whom. Because both `Piece` and `ClientPiece` expose
`{ type, apparentColor }`, the identical check logic runs on the server and in
the browser-side bot.

Two pure helpers drive everything (`packages/engine/src/check.ts`):
- `isSquareAttackedByApparent(board, square, attackerColor)`
- `isKingInApparentCheck(board, kingColor)` and `isPinnedToApparentKing(board, square)`

Rules:
- **Legal moves only.** A move that leaves the mover's apparent King in
  apparent check is rejected (`illegal-move`). Pins, mandatory check evasion,
  and the prohibition on moving into check all follow automatically from
  post-move simulation. Kings are never captured.
- **Betrayal activations obey the same unified legality.** An activation is
  simulated with the piece flipped (its colour plus `isRevealed`), the capture,
  and any promotion applied; the move is legal iff the mover's King is not in
  apparent check afterwards. This is what enables **Plot-Twist Sleeper Rescue**:
  while in check you may parry by activating a ready sleeper that blocks the
  line or captures the checker, even though the reveal happens mid-move.
- **Castling safety.** Full chess rules: you may not castle out of check,
  through an attacked transit square, or into check. Castling with a bribed
  Rook still relocates the spy without revealing it, so it leaks nothing.
- **Reveal move may give check/mate.** A revealed traitor cannot *capture* the
  King (there is no king capture); it can still check or deliver instant
  checkmate.
- **End detection after the turn advances** (opponent to move):
  - no legal moves **and** in check → **checkmate**: mover wins, `status` set,
    `endReason = 'checkmate'`.
  - no legal moves **and** not in check → **stalemate**: draw,
    `endReason = 'stalemate'`.
  - only the two Kings remain → draw, `endReason = 'insufficient-material'`.
  - the same public position has now occurred three times → draw,
    `endReason = 'threefold-repetition'` (see below).
  - `halfmoveClock >= 100` → draw, `endReason = 'fifty-move'`.

Public reporting: every sanitized view carries `inCheck` (the colour whose
apparent King is currently attacked, or `null`) and `endReason`. Each
`LastMove` carries `gaveCheck` / `gaveCheckmate`, and `TurnReport` mirrors
`inCheck` + `endReason`. None of these depend on hidden ownership.

---

## 7. Turn payload & exact resolution order

```ts
type TurnPayload = {
  move: { from: Square; to: Square; promotion?: PieceType };
  secretAction?:
    | { type: 'BRIBE'; targetPieceId: string }
    | { type: 'AUDIT'; targetPieceId: string };
};
```

Resolution is **atomic** (validate against a draft of the state; commit only on
full success):

1. Validate `move` against `legalMovesForPlayer` (apparent-check legality) and
   execute it against the pre-action board. If it is an activation, enforce the
   fuse and the no-King-capture rule, flip the piece, and emit a betrayal.
   Award the capture bounty to the mover (by captured type).
2. Validate and execute `secretAction` (if any) against the post-move board.
   (A bounty earned in step 1 can fund a bribe in step 2.) An audit that would
   expose the auditor's own King throws `audit-pinned` and aborts the turn.
3. Award `TURN_INCOME` (currently `0` — a normal move earns nothing) to the
   acting player, clamped at the treasury cap.
4. Switch active colour and increment ply.
5. Evaluate the side now to move: compute `nextInCheck`, count legal moves,
   then set the match end (checkmate / stalemate / insufficient-material /
   threefold-repetition / fifty-move) and stamp
   `lastMove.gaveCheck`/`gaveCheckmate`, plus the report's
   `inCheck`/`endReason`.

The returned `TurnReport.ply` always reports the ply that was just played
(i.e. the state's ply before the increment), never the next player's ply.

Move legality: standard piece geometry; no capturing your own
`apparentColor`; no capturing a King; pawns: single push, double push from start
rank if `!hasMoved` and not revealed, diagonal capture, en passant; promotion to
Q/R/B/N on the last rank; castling with unmoved-appearing K/R on home squares,
empty path, intact rights, and full attacked-square safety (out of / through /
into check). After simulating the move (including any activation flip, capture,
castling rook hop, and promotion), the move is legal only if the mover's
apparent King is not in apparent check.

### 50-move draw

`halfmoveClock` resets on any capture, any pawn push (incl. en passant and
promotion), any betrayal reveal, and any audit execution; otherwise it
increments once per turn. At `>= 100` plies the game is a draw.

### Threefold repetition

Every completed turn (move plus optional secret action, after the active
colour flips) hashes the **publicly visible** position into a deterministic key:
all 64 squares as `{type, apparentColor}` with empty squares as `.`, the side to
move, both players' castling rights, and the en-passant target. `trueOwner` is
deliberately excluded, so a hidden sleeper never changes the key and repetition
detection reveals no ownership. `GameState.positionCounts` keeps occurrence
counts, seeded with `1` for the starting position in both `createInitialState`
and `createStateFromPosition`, and is never sent to clients.

When a new position's count reaches `3` — and the turn did not already end in
checkmate, stalemate, or insufficient material — the match ends `draw` with
`drawReason = endReason = 'threefold-repetition'` and the public log line
`Draw by threefold repetition.`

---

## 8. Edge cases (must be implemented and tested)

- **Flipped pawn direction**: once a bribed pawn is revealed its forward
  direction is its new color's direction (toward its former King). A revealed
  pawn moves 1 square forward (never a double step) and captures diagonally
  forward in its new direction. Before reveal the victim moves it as a normal
  pawn of its apparent color (double step allowed if unused).
- **Home-rank pawn restriction**: a pawn may never reveal while standing on its
  apparent color's home rank (rank 2 White-appearing / rank 7 Black-appearing),
  so a Turn-1 `d7`/`e7` mole cannot flip into a back-rank queen or capture on
  the promotion rank. It stays dormant until its apparent owner pushes it.
- **Castling with a bribed rook**: allowed normally so castling never leaks spy
  status. The rook relocates to the castled square and remains unrevealed.
  Castling obeys full safety: the King may not start in, pass through, or land
  on a square attacked by any enemy-appearing piece.
- **Pins**: a piece that shields its apparent King from an enemy-appearing
  slider may only move along that line (or capture the pinner); any other
  pseudo-legal move is filtered out by post-move simulation.
- **Plot-Twist Sleeper Rescue**: while in check, activating a ready sleeper can
  be the only legal escape — it may block the check line or capture the checker.
  The activation flips the piece during the move, so evaluate safety *after*
  the flip.
- **Check never leaks ownership**: because attacks use `apparentColor` only,
  `legalMoves`/`inCheck` look identical whether or not a piece is secretly
  owned. A shadow traitor is still a normal piece to the rules engine until it
  is revealed.
- **King capture is impossible**: no legal move may capture a King; a mating
  position is detected as checkmate after the turn, not by capture.
- **Promotion of a bribed pawn**: promoting to R/B/N keeps secret ownership;
  promoting to Queen breaks the bribe (`trueOwner` reverts to the promoter,
  `canBeBribed = false`). Promotion to Queen always clears `canBeBribed`, even
  for a loyal pawn — queens are never bribable.
- **En passant**: standard; the en-passant target is cleared every turn unless a
  double push just happened. It is public information.
- **Castling rights are keyed to the corner square**: `a1` → White queen-side,
  `h1` → White king-side, `a8` → Black queen-side, `h8` → Black king-side. A
  right is lost whenever any piece *moves from* that square (including a
  betrayal activation that walks a spy rook off the enemy corner), is
  *captured on* it, is *executed there* by an audit, or when that color's king
  moves. Moving a spy rook normally consumes the victim's right, which is
  normal chess behavior and leaks nothing.
- **Capture of your own hidden spy**: it appears enemy, so it is capturable; the
  attacker gains the normal bounty and the briber loses their investment.
- **Audit executing an enemy spy** removes it from the board; it does not end
  the game even if it was the only "extra" piece.

---

## 9. Security invariant — server-authoritative sanitization

The server owns the master `GameState` and NEVER broadcasts it.

```ts
sanitizeStateForPlayer(state, playerColor): ClientGameView
```

Requirements:
- Opponent gold is absent entirely — not zeroed, not a boolean, not in logs.
  Opponent `paidBribesUsed` is likewise absent; the view exposes only
  `yourPaidBribesUsed`, `maxPaidBribes`, `yourGold`, and `maxGold`.
- Every board piece omits `trueOwner` and `bribedOnTurn`.
- `secretlyOwned` is `true` **only** when
  `piece.apparentColor !== playerColor && piece.trueOwner === playerColor && !piece.isRevealed`
  — i.e. only the viewer's own unrevealed, enemy-appearing spies. Pieces the
  viewer appears to own are always `false`, so an enemy bribe (or its absence)
  can never be inferred from the flag flipping.
- The move log contains all public events plus only the entries whose
  `privateTo === playerColor`. Failed audits and successful bribes are private
  (only the actor sees them), and there is no "the opponent did something
  secret" marker.
- `yourSleeperCount` is derived for the receiving player only; the opponent's
  sleeper count and mole choice are never included.
- `moleLocked` exposes only booleans (did you / did the opponent lock), never
  which piece.
- `inCheck` (colour whose apparent King is attacked, or `null`) and
  `endReason` are public and derived solely from `apparentColor`, so they are
  identical for both seats and never encode `trueOwner`.

The client view also carries the receiving player's legal moves (own pieces
plus their own ready-to-activate sleepers) to drive the UI. Because check
legality is computed from `apparentColor` only, generating legal moves never
reveals opponent secrets; it is computed per viewing player.

---

## 10. Resolved ambiguities (decisions)

1. **Bribe only genuinely loyal targets**: `trueOwner === apparentColor`
   required, so an opponent's existing mole cannot be re-bribed away.
2. **Check/end detection**: check and pins use `apparentColor` only. If the side
   to move has no legal move it is **checkmate** when in apparent check (the
   opponent wins) and **stalemate** (draw) otherwise. Two Kings, a public
   position recurring three times, or the 100-ply fifty-move clock, also draw.
3. **Castling validates attacked squares**: full chess safety (not out of,
   through, or into apparent check). A bribed Rook still castles normally
   without revealing, because safety is judged by `apparentColor`.
4. **Ply numbering**: the ply of the turn being played. White plys are odd,
   Black even; ply 1 is White's first turn after Phase 0. `bribedOnTurn`
   stores the ply of the bribe; moles store `-1`.
5. **Income** (when `TURN_INCOME > 0`) is awarded after the secret action, on
   the same turn as the move — even if the secret action failed (validation
   failure aborts the entire turn atomically, so a failed action means no turn
   at all). In v1.1 `TURN_INCOME = 0`, so normal turns add no gold.
6. **Bounty and audit reward** are credited in the same turn, so they can fund
   that turn's bribe (bounty) or be observed in the same turn's state.
7. **Log visibility**: `move | capture | castle | promotion | betrayal |
   audit-success | game-start | game-end | draw | mole-locked` are public;
   `bribe | audit-failure` are private to the actor.
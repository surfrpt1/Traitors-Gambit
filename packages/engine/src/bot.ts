import { isKingInApparentCheck } from './check';
import { AUDIT_COST, AUDIT_REWARD, BRIBE_COST, CAPTURE_BOUNTY, MAX_GOLD, SLEEPER_CAP } from './constants';
import type { ClientGameView, ClientPiece, Color, MoveOption, PieceType, Square, TurnPayload } from './types';

/**
 * A bot may only ever see a ClientGameView. Everything here is derived from
 * public board geometry plus the bot's own private view fields, so the same
 * functions run unchanged on a real client.
 */
export type BotDifficulty = 'casual' | 'tactical';

export type RandomSource = () => number;

const PIECE_VALUE: Record<PieceType, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3.2,
  rook: 5,
  queen: 9,
  king: 1000,
};

/** d, e, c, f, b, g, a, h — centre files first. */
const MOLE_FILE_ORDER = [3, 4, 2, 5, 1, 6, 0, 7];

const CENTER_SQUARES = new Set<Square>([27, 28, 35, 36]); // d4, e4, d5, e5

const KNIGHT_DELTAS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
] as const;

const KING_DELTAS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
] as const;

const DIAGONALS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const ORTHOGONALS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

function opponent(color: Color): Color {
  return color === 'white' ? 'black' : 'white';
}

function rankOf(square: Square): number {
  return square >> 3;
}

function fileOf(square: Square): number {
  return square & 7;
}

function forward(color: Color): 1 | -1 {
  return color === 'white' ? 1 : -1;
}

function homeRank(color: Color): number {
  return color === 'white' ? 0 : 7;
}

function promotionRank(color: Color): number {
  return color === 'white' ? 7 : 0;
}

/** Ranks travelled from the piece colour's home rank (0 at home). */
function advancement(color: Color, square: Square): number {
  return color === 'white' ? rankOf(square) : 7 - rankOf(square);
}

function chebyshev(a: Square, b: Square): number {
  return Math.max(Math.abs(rankOf(a) - rankOf(b)), Math.abs(fileOf(a) - fileOf(b)));
}

function addDelta(set: Set<Square>, file: number, rank: number): boolean {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return false;
  set.add(rank * 8 + file);
  return true;
}

function addRays(set: Set<Square>, board: (ClientPiece | null)[], from: Square, deltas: readonly (readonly [number, number])[]): void {
  const startFile = fileOf(from);
  const startRank = rankOf(from);
  for (const [df, dr] of deltas) {
    let file = startFile + df;
    let rank = startRank + dr;
    while (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
      const square = rank * 8 + file;
      set.add(square);
      if (board[square]) break;
      file += df;
      rank += dr;
    }
  }
}

function addAttacks(set: Set<Square>, board: (ClientPiece | null)[], from: Square, piece: ClientPiece): void {
  switch (piece.type) {
    case 'pawn': {
      const rank = rankOf(from) + forward(piece.apparentColor);
      addDelta(set, fileOf(from) - 1, rank);
      addDelta(set, fileOf(from) + 1, rank);
      break;
    }
    case 'knight': {
      const file = fileOf(from);
      const rank = rankOf(from);
      for (const [df, dr] of KNIGHT_DELTAS) addDelta(set, file + df, rank + dr);
      break;
    }
    case 'bishop':
      addRays(set, board, from, DIAGONALS);
      break;
    case 'rook':
      addRays(set, board, from, ORTHOGONALS);
      break;
    case 'queen':
      addRays(set, board, from, DIAGONALS);
      addRays(set, board, from, ORTHOGONALS);
      break;
    case 'king': {
      const file = fileOf(from);
      const rank = rankOf(from);
      for (const [df, dr] of KING_DELTAS) addDelta(set, file + df, rank + dr);
      break;
    }
  }
}

/** Every square that pieces of `color` publicly attack (disguised spies excluded). */
function attacksBy(board: (ClientPiece | null)[], color: Color): Set<Square> {
  const attacked = new Set<Square>();
  board.forEach((piece, square) => {
    if (!piece || piece.secretlyOwned) return;
    if (piece.apparentColor !== color) return;
    addAttacks(attacked, board, square, piece);
  });
  return attacked;
}

function findKing(board: (ClientPiece | null)[], color: Color): Square | null {
  for (let square = 0; square < 64; square += 1) {
    const piece = board[square];
    if (piece && piece.type === 'king' && piece.apparentColor === color && !piece.secretlyOwned) return square;
  }
  return null;
}

function rayReaches(
  board: (ClientPiece | null)[],
  from: Square,
  target: Square,
  deltas: readonly (readonly [number, number])[],
): boolean {
  const startFile = fileOf(from);
  const startRank = rankOf(from);
  for (const [df, dr] of deltas) {
    let file = startFile + df;
    let rank = startRank + dr;
    while (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
      const square = rank * 8 + file;
      if (square === target) return true;
      if (board[square]) break;
      file += df;
      rank += dr;
    }
  }
  return false;
}

function attacksSquare(board: (ClientPiece | null)[], from: Square, piece: ClientPiece, target: Square): boolean {
  if (from === target) return false;
  switch (piece.type) {
    case 'pawn': {
      const rank = rankOf(from) + forward(piece.apparentColor);
      return rankOf(target) === rank && Math.abs(fileOf(target) - fileOf(from)) === 1;
    }
    case 'knight':
      return KNIGHT_DELTAS.some(
        ([df, dr]) => fileOf(from) + df === fileOf(target) && rankOf(from) + dr === rankOf(target),
      );
    case 'king':
      return chebyshev(from, target) === 1;
    case 'bishop':
      return rayReaches(board, from, target, DIAGONALS);
    case 'rook':
      return rayReaches(board, from, target, ORTHOGONALS);
    case 'queen':
      return rayReaches(board, from, target, DIAGONALS) || rayReaches(board, from, target, ORTHOGONALS);
  }
}

/**
 * Public attack detection. Enemy-appearing pieces count as attackers even when
 * the bot secretly owns them: the opponent can legally move them too.
 */
function isSquareAttackedBy(board: (ClientPiece | null)[], square: Square, attackerColor: Color): boolean {
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (!piece || piece.apparentColor !== attackerColor) continue;
    if (attacksSquare(board, from, piece, square)) return true;
  }
  return false;
}

interface SimulatedMove {
  board: (ClientPiece | null)[];
  captured: ClientPiece | null;
  capturedSquare: Square | null;
  wasDisguised: boolean;
}

function simulatePublicBoardAfterMove(view: ClientGameView, move: MoveOption, mover: Color): SimulatedMove {
  const board = view.board.slice();
  const piece = board[move.from];
  if (!piece) throw new Error(`bot move references empty square ${move.from}`);

  let captured: ClientPiece | null = null;
  let capturedSquare: Square | null = null;
  const dir = forward(mover);

  if (
    piece.type === 'pawn' &&
    board[move.to] === null &&
    view.enPassantTarget === move.to &&
    fileOf(move.from) !== fileOf(move.to)
  ) {
    const victimSquare = move.to - dir * 8;
    const victim = board[victimSquare];
    if (victim) {
      captured = victim;
      capturedSquare = victimSquare;
      board[victimSquare] = null;
    }
  } else if (board[move.to]) {
    captured = board[move.to];
    capturedSquare = move.to;
  }

  board[move.from] = null;

  const moved: ClientPiece = { ...piece };
  if (moved.apparentColor !== mover) {
    moved.apparentColor = mover;
    moved.isRevealed = true;
  }
  if (move.promotion) {
    moved.type = move.promotion;
    if (move.promotion === 'queen') moved.canBeBribed = false;
  }
  board[move.to] = moved;

  if (piece.type === 'king' && Math.abs(fileOf(move.to) - fileOf(move.from)) === 2) {
    const rank = rankOf(move.from);
    const kingSide = fileOf(move.to) === 6;
    const rookFrom = rank * 8 + (kingSide ? 7 : 0);
    const rookTo = rank * 8 + (kingSide ? 5 : 3);
    const rook = board[rookFrom];
    if (rook) {
      board[rookFrom] = null;
      board[rookTo] = rook;
    }
  }

  return { board, captured, capturedSquare, wasDisguised: piece.apparentColor !== mover && piece.secretlyOwned };
}

function captureBountyOf(piece: ClientPiece | null): number {
  return piece ? CAPTURE_BOUNTY[piece.type] : 0;
}

/** En-passant target created by a double pawn push, else null. */
function enPassantAfterMove(view: ClientGameView, move: MoveOption): Square | null {
  const piece = view.board[move.from];
  if (piece && piece.type === 'pawn' && Math.abs(rankOf(move.to) - rankOf(move.from)) === 2) {
    return (move.from + move.to) / 2;
  }
  return null;
}

/** Pseudo-legal destination squares for an apparent piece (no king-safety test). */
function pseudoTargets(
  board: (ClientPiece | null)[],
  from: Square,
  piece: ClientPiece,
  epTarget: Square | null,
): Square[] {
  const out: Square[] = [];
  const enemy = opponent(piece.apparentColor);
  const add = (file: number, rank: number): boolean => {
    if (file < 0 || file > 7 || rank < 0 || rank > 7) return false;
    out.push(rank * 8 + file);
    return true;
  };

  switch (piece.type) {
    case 'pawn': {
      const dir = forward(piece.apparentColor);
      const file = fileOf(from);
      const rank = rankOf(from);
      const oneRank = rank + dir;
      if (oneRank < 0 || oneRank > 7) break;
      const one = oneRank * 8 + file;
      if (!board[one]) {
        out.push(one);
        const startRank = piece.apparentColor === 'white' ? 1 : 6;
        const twoRank = rank + dir * 2;
        if (rank === startRank && twoRank >= 0 && twoRank <= 7) {
          const two = twoRank * 8 + file;
          if (!board[two]) out.push(two);
        }
      }
      for (const df of [-1, 1]) {
        const cf = file + df;
        if (cf < 0 || cf > 7) continue;
        const target = oneRank * 8 + cf;
        const occupant = board[target];
        if (occupant && occupant.apparentColor === enemy) out.push(target);
        else if (!occupant && epTarget === target) out.push(target);
      }
      break;
    }
    case 'knight': {
      const file = fileOf(from);
      const rank = rankOf(from);
      for (const [df, dr] of KNIGHT_DELTAS) add(file + df, rank + dr);
      break;
    }
    case 'king': {
      const file = fileOf(from);
      const rank = rankOf(from);
      for (const [df, dr] of KING_DELTAS) add(file + df, rank + dr);
      break;
    }
    case 'bishop':
    case 'rook':
    case 'queen': {
      const deltas = piece.type === 'bishop' ? DIAGONALS : piece.type === 'rook' ? ORTHOGONALS : [...DIAGONALS, ...ORTHOGONALS];
      for (const [df, dr] of deltas) {
        let file = fileOf(from) + df;
        let rank = rankOf(from) + dr;
        while (file >= 0 && file <= 7 && rank >= 0 && rank <= 7) {
          const target = rank * 8 + file;
          const occupant = board[target];
          if (!occupant) out.push(target);
          else {
            if (occupant.apparentColor === enemy) out.push(target);
            break;
          }
          file += df;
          rank += dr;
        }
      }
      break;
    }
  }
  return out;
}

function applyApparentReply(
  board: (ClientPiece | null)[],
  from: Square,
  to: Square,
  piece: ClientPiece,
  epTarget: Square | null,
): (ClientPiece | null)[] {
  const next = board.slice();
  if (piece.type === 'pawn' && !next[to] && epTarget === to && fileOf(from) !== fileOf(to)) {
    const victim = to - forward(piece.apparentColor) * 8;
    if (next[victim]) next[victim] = null;
  }
  next[from] = null;
  next[to] = piece;
  return next;
}

/**
 * Does `replyColor` have any apparent-legal reply after the bot's `firstMove`?
 * Uses only publicly visible pieces, so a hidden enemy sleeper never counts.
 */
function hasApparentLegalReply(view: ClientGameView, firstMove: MoveOption, replyColor: Color): boolean {
  const board = simulatePublicBoardAfterMove(view, firstMove, view.yourColor).board;
  const epTarget = enPassantAfterMove(view, firstMove);
  for (let from = 0; from < 64; from += 1) {
    const piece = board[from];
    if (!piece || piece.apparentColor !== replyColor) continue;
    for (const to of pseudoTargets(board, from, piece, epTarget)) {
      const target = board[to];
      if (target && target.apparentColor === replyColor) continue;
      if (target && target.type === 'king') continue;
      if (!isKingInApparentCheck(applyApparentReply(board, from, to, piece, epTarget), replyColor)) {
        return true;
      }
    }
  }
  return false;
}

function givesCheck(view: ClientGameView, move: MoveOption, targetColor: Color): boolean {
  return isKingInApparentCheck(simulatePublicBoardAfterMove(view, move, view.yourColor).board, targetColor);
}

/** True when the move leaves the opponent with no reply but also no check. */
function isStalematingMove(view: ClientGameView, move: MoveOption, opponentColor: Color): boolean {
  if (givesCheck(view, move, opponentColor)) return false;
  return !hasApparentLegalReply(view, move, opponentColor);
}

function materialAdvantage(view: ClientGameView): number {
  let total = 0;
  for (const piece of view.board) {
    if (!piece || piece.type === 'king') continue;
    total += piece.apparentColor === view.yourColor ? PIECE_VALUE[piece.type] : -PIECE_VALUE[piece.type];
  }
  return total;
}

function scoreMove(view: ClientGameView, move: MoveOption): number {
  const color = view.yourColor;
  const enemy = opponent(color);
  const piece = view.board[move.from];
  if (!piece) return -Infinity;

  const sim = simulatePublicBoardAfterMove(view, move, color);
  const opponentKing = findKing(sim.board, enemy);
  const ownKing = findKing(sim.board, color);

  let score = 0;

  if (sim.captured) {
    score += PIECE_VALUE[sim.captured.type] * 1.1 + 0.5;
  }

  // A safe check keeps the initiative; checkmate itself is handled earlier.
  if (isKingInApparentCheck(sim.board, enemy)) score += 0.7;

  if (move.promotion) score += move.promotion === 'queen' ? 8 : 3;
  if (CENTER_SQUARES.has(move.to) && piece.type !== 'king') score += 0.35;
  if ((piece.type === 'knight' || piece.type === 'bishop') && fileOf(move.to) >= 2 && fileOf(move.to) <= 5) {
    const rank = rankOf(move.to);
    if (rank >= 2 && rank <= 5) score += 0.2;
  }

  if (piece.type === 'pawn') {
    const advance = advancement(color, move.to) - advancement(color, move.from);
    score += advance * 0.12;
    if (rankOf(move.to) === (color === 'white' ? 6 : 1)) score += 0.8;
  }

  const enemyAttacks = attacksBy(sim.board, enemy);
  const ownAttacks = attacksBy(sim.board, color);

  if (ownKing !== null && enemyAttacks.has(ownKing)) score -= 900;

  for (let square = 0; square < 64; square += 1) {
    const current = sim.board[square];
    if (!current || current.secretlyOwned) continue;
    if (current.apparentColor === color && current.type !== 'king') {
      if (enemyAttacks.has(square) && !ownAttacks.has(square)) score -= PIECE_VALUE[current.type] * 0.45;
    } else if (current.apparentColor === enemy && current.type !== 'king') {
      if (ownAttacks.has(square) && !enemyAttacks.has(square)) score += PIECE_VALUE[current.type] * 0.18;
    }
  }

  if (sim.wasDisguised) {
    let impact = 0;
    if (sim.captured) impact += PIECE_VALUE[sim.captured.type] * 0.9;
    if (move.promotion === 'queen') impact += 4;
    if (opponentKing !== null && ownAttacks.has(opponentKing)) impact += 2.5;

    const attackSquares = new Set<Square>();
    addAttacks(attackSquares, sim.board, move.to, sim.board[move.to] as ClientPiece);
    for (const square of attackSquares) {
      const target = sim.board[square];
      if (!target || target.secretlyOwned || target.apparentColor !== enemy) continue;
      if (target.type === 'queen') impact += 1.5;
    }

    const threatenedBefore = attacksBy(view.board, enemy).has(move.from);
    if (!sim.captured && threatenedBefore) impact += PIECE_VALUE[piece.type] * 0.6;

    score += impact - 1.2;
  }

  return score;
}

/** True when the move leaves the bot's own king unattacked on the public board. */
function leavesKingSafe(view: ClientGameView, move: MoveOption): boolean {
  const sim = simulatePublicBoardAfterMove(view, move, view.yourColor);
  const king = findKing(sim.board, view.yourColor);
  if (king === null) return true;
  return !isSquareAttackedBy(sim.board, king, opponent(view.yourColor));
}

function collapsePromotions(moves: MoveOption[]): MoveOption[] {
  const byRoute = new Map<string, MoveOption>();
  for (const move of moves) {
    const key = `${move.from}:${move.to}`;
    const existing = byRoute.get(key);
    if (!existing) {
      byRoute.set(key, move);
    } else if (move.promotion === 'queen') {
      byRoute.set(key, move);
    }
  }
  return [...byRoute.values()];
}

/** Value of flipping `target` (an enemy-uniform piece) into a spy. Negative = not worth it. */
function bribeTargetScore(
  target: ClientPiece,
  square: Square,
  board: (ClientPiece | null)[],
  color: Color,
  difficulty: BotDifficulty,
): number {
  const enemy = opponent(color);

  const ownAttacks = attacksBy(board, color);
  const enemyAttacks = attacksBy(board, enemy);
  if (ownAttacks.has(square) && !enemyAttacks.has(square)) return -10;

  if (target.type === 'pawn') {
    const home = rankOf(square) === homeRank(target.apparentColor);
    if (home) return difficulty === 'tactical' ? -5 : 1;
    const advance = advancement(target.apparentColor, square);
    let value = 2.2 + advance * 0.35;
    if (fileOf(square) >= 2 && fileOf(square) <= 5) value += 0.3;
    return value;
  }

  let value = target.type === 'rook' ? 7.5 : 5;
  const opponentKing = findKing(board, enemy);
  if (opponentKing !== null) {
    const distance = chebyshev(square, opponentKing);
    if (distance <= 2) value += 2;
    else if (distance <= 4) value += 0.8;
  }
  if (fileOf(square) >= 2 && fileOf(square) <= 5) value += 0.5;
  return value;
}

function auditTargetScore(
  target: ClientPiece,
  square: Square,
  kingSquare: Square | null,
  color: Color,
  difficulty: BotDifficulty,
): number {
  let value = target.type === 'rook' ? 2.2 : target.type === 'pawn' ? 0.6 : 1.6;
  if (kingSquare !== null && chebyshev(square, kingSquare) <= 2) value += 1.2;
  if (rankOf(square) === promotionRank(color) || Math.abs(rankOf(square) - homeRank(color)) >= 4) value += 0.6;
  // A successful audit also confiscates AUDIT_REWARD gold, making tactical
  // audits keener on targets that would be damaging if they turned out loyal.
  if (difficulty === 'tactical') value += AUDIT_REWARD * 0.15;
  return value;
}

function chooseSecretAction(
  view: ClientGameView,
  move: MoveOption,
  difficulty: BotDifficulty,
  random: RandomSource,
): TurnPayload['secretAction'] {
  const color = view.yourColor;
  const enemy = opponent(color);
  const sim = simulatePublicBoardAfterMove(view, move, color);
  const gold = Math.min(view.maxGold, view.yourGold + captureBountyOf(sim.captured));
  const sleepersAfter = Math.max(0, view.yourSleeperCount - (sim.wasDisguised ? 1 : 0));
  const paidBribesLeft = view.maxPaidBribes - view.yourPaidBribesUsed;

  if (paidBribesLeft > 0 && sleepersAfter < SLEEPER_CAP) {
    let best: { id: string; value: number } | null = null;
    const runnersUp: Array<{ id: string; value: number }> = [];
    // The last paid bribe is too scarce to waste on marginal targets.
    const threshold = difficulty === 'tactical' ? (paidBribesLeft === 1 ? 4 : 3) : 0.8;

    for (let square = 0; square < 64; square += 1) {
      const target = sim.board[square];
      if (!target) continue;
      if (target.apparentColor !== enemy || target.secretlyOwned || target.isRevealed || !target.canBeBribed) continue;
      const cost = BRIBE_COST[target.type];
      if (cost === null || cost > gold) continue;
      const value = bribeTargetScore(target, square, sim.board, color, difficulty) - cost * 0.05;
      if (value < threshold) continue;
      const entry = { id: target.id, value };
      if (!best || value > best.value) {
        if (best) runnersUp.push(best);
        best = entry;
      } else {
        runnersUp.push(entry);
      }
    }

    if (best) {
      if (difficulty === 'casual' && runnersUp.length > 0 && random() < 0.35) {
        const alternatives = [best, ...runnersUp];
        best = alternatives[Math.floor(random() * alternatives.length)];
      }
      return { type: 'BRIBE', targetPieceId: best.id };
    }
  }

  const auditChance = difficulty === 'tactical' ? 0.22 : 0.12;
  if (gold >= AUDIT_COST && random() < auditChance) {
    const ownKing = findKing(sim.board, color);
    let best: { id: string; value: number } | null = null;
    for (let square = 0; square < 64; square += 1) {
      const target = sim.board[square];
      if (!target) continue;
      if (target.apparentColor !== color || target.secretlyOwned) continue;
      if (target.isRevealed || !target.canBeBribed) continue;
      if (target.type === 'king' || target.type === 'queen') continue;
      // Auditing a pinned piece would leave the King in check and be rejected.
      const without = sim.board.slice();
      without[square] = null;
      if (isKingInApparentCheck(without, color)) continue;
      const value = auditTargetScore(target, square, ownKing, color, difficulty);
      if (!best || value > best.value) best = { id: target.id, value };
    }
    if (best && best.value >= 2) return { type: 'AUDIT', targetPieceId: best.id };
  }

  return undefined;
}

/**
 * Pick the pre-game mole: an enemy pawn the bot can flip. Never touches hidden state.
 */
export function chooseBotMole(view: ClientGameView, difficulty: BotDifficulty = 'tactical', random: RandomSource = Math.random): string {
  if (view.phase !== 'mole-selection') throw new Error('chooseBotMole requires the mole-selection phase');
  const enemy = opponent(view.yourColor);
  const candidates: Array<{ id: string; square: Square }> = [];
  view.board.forEach((piece, square) => {
    if (!piece || piece.secretlyOwned || piece.isRevealed) return;
    if (piece.apparentColor === enemy && piece.type === 'pawn') candidates.push({ id: piece.id, square });
  });
  if (candidates.length === 0) throw new Error('no enemy pawn available for the mole');

  if (difficulty === 'casual') {
    const weights = candidates.map(({ square }) => 1 + (3.5 - Math.abs(fileOf(square) - 3.5)) * 0.35);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let roll = random() * total;
    for (let index = 0; index < candidates.length; index += 1) {
      roll -= weights[index];
      if (roll <= 0) return candidates[index].id;
    }
    return candidates[candidates.length - 1].id;
  }

  for (const file of MOLE_FILE_ORDER) {
    const inFile = candidates.filter(({ square }) => fileOf(square) === file);
    if (inFile.length > 0) return inFile[Math.floor(random() * inFile.length)].id;
  }
  return candidates[0].id;
}

/**
 * Pick this turn's move and optional secret action. Consumes only the bot's own
 * sanitized view, so a client could run this exact code without extra knowledge.
 */
export function chooseBotTurn(view: ClientGameView, difficulty: BotDifficulty = 'tactical', random: RandomSource = Math.random): TurnPayload {
  if (view.phase !== 'playing') throw new Error('chooseBotTurn requires the playing phase');
  if (view.turn !== view.yourColor) throw new Error('chooseBotTurn called on the opponent turn');

  const moves = collapsePromotions(view.legalMoves);
  if (moves.length === 0) throw new Error('bot has no legal moves');

  const enemy = opponent(view.yourColor);

  // Mate in one: a move that checks and leaves the opponent zero apparent
  // replies wins immediately. King capture is now illegal, so this replaces it.
  for (const move of moves) {
    if (givesCheck(view, move, enemy) && !hasApparentLegalReply(view, move, enemy)) {
      return { move: { ...move } };
    }
  }

  // Hard survival filter: never walk into an attacked square while a safe move
  // exists, even for casual randomness. Only when every move loses the king do
  // we fall back to the full pool and pick the least-bad option.
  const kingSafeMoves = moves.filter((move) => leavesKingSafe(view, move));
  const pool = kingSafeMoves.length > 0 ? kingSafeMoves : moves;

  const noise = difficulty === 'casual' ? 1.2 : 0.08;
  const scored = pool.map((move) => ({ move, score: scoreMove(view, move) + (random() - 0.5) * 2 * noise }));
  scored.sort((a, b) => b.score - a.score);

  let chosen = scored[0].move;
  if (difficulty === 'casual') {
    // Stay within ~150 centipawns of the best safe move so a beatable bot never
    // hands over a queen or rook for nothing.
    const bestScore = scored[0].score;
    const contenders = scored.filter((entry) => entry.score >= bestScore - 1.5).slice(0, 3);
    chosen = contenders[Math.floor(random() * contenders.length)].move;
  }

  // Never stalemate a losing opponent when a materially winning move exists.
  if (materialAdvantage(view) > 0 && isStalematingMove(view, chosen, enemy)) {
    const alternative = scored.find((entry) => entry.move !== chosen && !isStalematingMove(view, entry.move, enemy));
    if (alternative) chosen = alternative.move;
  }

  const secretAction = chooseSecretAction(view, chosen, difficulty, random);
  return secretAction ? { move: { ...chosen }, secretAction } : { move: { ...chosen } };
}
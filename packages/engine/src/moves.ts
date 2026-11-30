import { opposite, fileOf, insideBoard, rankOf, squareIndex } from './board';
import { isKingInApparentCheck, isSquareAttackedByApparent } from './check';
import type { Color, GameState, MoveOption, Piece, PieceType, Square } from './types';

const KNIGHT_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

const KING_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

const BISHOP_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ROOK_DELTAS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const PROMOTIONS: readonly PieceType[] = ['queen', 'rook', 'bishop', 'knight'];

const PAWN_HOME_RANK: Record<Color, number> = { white: 1, black: 6 };

/** A pawn still standing on its apparent color's starting rank cannot reveal. */
export function isHomeRankPawn(piece: Piece, square: Square): boolean {
  return piece.type === 'pawn' && rankOf(square) === PAWN_HOME_RANK[piece.apparentColor];
}

function offset(square: Square, df: number, dr: number): Square | null {
  const file = fileOf(square) + df;
  const rank = rankOf(square) + dr;
  return insideBoard(file, rank) ? squareIndex(file, rank) : null;
}

/**
 * Move options for the piece on `from`, controlled by `color` for this turn.
 * For a sleeper activation the caller passes the briber's color while the piece
 * still carries its old apparentColor, so direction/enemy checks must use the
 * `color` argument, never the piece's own color.
 */
export function generateMoves(state: GameState, from: Square, color: Color): MoveOption[] {
  const piece = state.board[from];
  if (!piece) return [];
  const board = state.board;
  const moves: MoveOption[] = [];
  const enemy: Color = opposite(color);

  const push = (to: Square, promotion?: PieceType) => {
    moves.push(promotion ? { from, to, promotion } : { from, to });
  };

  const pushPawnTarget = (to: Square) => {
    const rank = rankOf(to);
    if (rank === 0 || rank === 7) {
      for (const promotion of PROMOTIONS) push(to, promotion);
    } else {
      push(to);
    }
  };

  switch (piece.type) {
    case 'pawn': {
      const dir = color === 'white' ? 1 : -1;
      const file = fileOf(from);
      const rank = rankOf(from);

      const oneRank = rank + dir;
      if (insideBoard(file, oneRank)) {
        const one = squareIndex(file, oneRank);
        if (!board[one]) {
          pushPawnTarget(one);
          const startRank = color === 'white' ? 1 : 6;
          const twoRank = rank + dir * 2;
          if (!piece.isRevealed && !piece.hasMoved && rank === startRank && insideBoard(file, twoRank)) {
            const two = squareIndex(file, twoRank);
            if (!board[two]) push(two);
          }
        }
      }

      for (const df of [-1, 1]) {
        const captureFile = file + df;
        if (!insideBoard(captureFile, oneRank)) continue;
        const target = squareIndex(captureFile, oneRank);
        const occupant = board[target];
        if (occupant && occupant.apparentColor === enemy) {
          pushPawnTarget(target);
        } else if (!occupant && state.enPassantTarget === target) {
          pushPawnTarget(target);
        }
      }
      break;
    }

    case 'knight': {
      for (const [df, dr] of KNIGHT_DELTAS) {
        const to = offset(from, df, dr);
        if (to === null) continue;
        const occupant = board[to];
        if (!occupant || occupant.apparentColor === enemy) push(to);
      }
      break;
    }

    case 'king': {
      for (const [df, dr] of KING_DELTAS) {
        const to = offset(from, df, dr);
        if (to === null) continue;
        const occupant = board[to];
        if (!occupant || occupant.apparentColor === enemy) push(to);
      }
      moves.push(...castlingMoves(state, from, color));
      break;
    }

    case 'bishop':
    case 'rook':
    case 'queen': {
      const deltas =
        piece.type === 'bishop' ? BISHOP_DELTAS : piece.type === 'rook' ? ROOK_DELTAS : [...BISHOP_DELTAS, ...ROOK_DELTAS];
      for (const [df, dr] of deltas) {
        let file = fileOf(from) + df;
        let rank = rankOf(from) + dr;
        while (insideBoard(file, rank)) {
          const to = squareIndex(file, rank);
          const occupant = board[to];
          if (!occupant) {
            push(to);
          } else {
            if (occupant.apparentColor === enemy) push(to);
            break;
          }
          file += df;
          rank += dr;
        }
      }
      break;
    }
  }

  return moves;
}

function castlingMoves(state: GameState, from: Square, color: Color): MoveOption[] {
  if (state.phase !== 'playing') return [];
  const rank = color === 'white' ? 0 : 7;
  if (from !== squareIndex(4, rank)) return [];
  const rights = state.castling[color];
  const board = state.board;
  const out: MoveOption[] = [];
  const enemy = opposite(color);

  // Cannot castle out of check, nor onto a square the king passes through or
  // lands on while apparently attacked. The destination is re-verified by the
  // post-move legality filter; the transit square needs its own probe.
  if (isKingInApparentCheck(board, color)) return out;

  const kingSafeOn = (square: Square): boolean => {
    const test = board.slice();
    const king = test[from];
    test[from] = null;
    test[square] = king;
    return !isSquareAttackedByApparent(test, square, enemy);
  };

  const rookAt = (square: Square) => {
    const piece = board[square];
    return piece && piece.type === 'rook' && piece.apparentColor === color;
  };

  if (rights.kingSide && rookAt(squareIndex(7, rank))) {
    if (!board[squareIndex(5, rank)] && !board[squareIndex(6, rank)]) {
      if (kingSafeOn(squareIndex(5, rank)) && kingSafeOn(squareIndex(6, rank))) {
        out.push({ from, to: squareIndex(6, rank) });
      }
    }
  }
  if (rights.queenSide && rookAt(squareIndex(0, rank))) {
    if (!board[squareIndex(1, rank)] && !board[squareIndex(2, rank)] && !board[squareIndex(3, rank)]) {
      if (kingSafeOn(squareIndex(3, rank)) && kingSafeOn(squareIndex(2, rank))) {
        out.push({ from, to: squareIndex(2, rank) });
      }
    }
  }
  return out;
}

export function isActivationReady(state: GameState, square: Square, color: Color): boolean {
  const piece = state.board[square];
  if (!piece) return false;
  if (piece.apparentColor === color) return false;
  if (piece.trueOwner !== color || piece.isRevealed) return false;
  if (isHomeRankPawn(piece, square)) return false;
  if (piece.bribedOnTurn === null) return false;
  return state.ply >= piece.bribedOnTurn + 2;
}

/**
 * Board after a candidate move, for legality simulation. Mirrors performMove:
 * en-passant capture, sleeper flip/reveal, promotion, and the castling rook hop.
 * Pieces are cloned only when they change, so the caller's board is untouched.
 */
export function simulateBoardAfterMove(
  board: ReadonlyArray<Piece | null>,
  enPassantTarget: Square | null,
  color: Color,
  from: Square,
  to: Square,
  promotion: PieceType | undefined,
): (Piece | null)[] {
  const next = board.slice();
  const piece = next[from];
  if (!piece) return next;
  const dir = color === 'white' ? 1 : -1;

  if (piece.type === 'pawn' && next[to] === null && enPassantTarget === to && fileOf(from) !== fileOf(to)) {
    const victimSquare = to - 8 * dir;
    if (next[victimSquare]?.type === 'pawn') next[victimSquare] = null;
  }

  next[from] = null;

  let moved: Piece = piece;
  if (promotion && piece.type === 'pawn') moved = { ...moved, type: promotion };
  if (moved.apparentColor !== color) {
    moved = { ...moved, apparentColor: color, isRevealed: true, canBeBribed: false };
  }
  next[to] = moved;

  if (moved.type === 'king' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    const rank = rankOf(from);
    const kingSide = fileOf(to) > fileOf(from);
    const rookFrom = squareIndex(kingSide ? 7 : 0, rank);
    const rookTo = squareIndex(kingSide ? 5 : 3, rank);
    const rook = next[rookFrom];
    if (rook) {
      next[rookFrom] = null;
      next[rookTo] = rook;
    }
  }

  return next;
}

/**
 * All moves the player may submit right now (own pieces + ready sleepers), each
 * filtered so the mover's apparent king is not left in check. Kings are never
 * capturable, so a king-capturing candidate is dropped. This is the single
 * source of truth for both move submission and checkmate/stalemate detection.
 */
export function legalMovesForPlayer(state: GameState, color: Color): MoveOption[] {
  if (state.phase !== 'playing' || state.turn !== color) return [];
  const moves: MoveOption[] = [];
  for (let square = 0; square < 64; square++) {
    const piece = state.board[square];
    if (!piece) continue;

    let candidates: MoveOption[];
    if (piece.apparentColor === color) {
      candidates = generateMoves(state, square, color);
    } else if (isActivationReady(state, square, color)) {
      // Mirror resolveTurn: probe with the piece already flipped and revealed
      // so pawn double-steps match the real move.
      const probe: GameState = {
        ...state,
        board: state.board.map((candidate) =>
          candidate === piece ? { ...candidate, apparentColor: color, isRevealed: true, canBeBribed: false } : candidate,
        ),
      };
      candidates = generateMoves(probe, square, color);
    } else {
      continue;
    }

    for (const move of candidates) {
      if (state.board[move.to]?.type === 'king') continue;
      const simulated = simulateBoardAfterMove(state.board, state.enPassantTarget, color, square, move.to, move.promotion);
      if (isKingInApparentCheck(simulated, color)) continue;
      moves.push(move);
    }
  }
  return moves;
}

export function hasAnyLegalMove(state: GameState, color: Color): boolean {
  return legalMovesForPlayer(state, color).length > 0;
}
import { fileOf, insideBoard, opposite, rankOf, squareIndex } from './board';
import type { Color, PieceType, Square } from './types';

/**
 * The only two fields check detection may read. Both the engine's `Piece` and a
 * client's `ClientPiece` satisfy this, so the same logic runs in the bot without
 * ever touching ownership secrets. Attacks are always judged by `apparentColor`:
 * an unrevealed spy never triggers a phantom check or pin.
 */
export interface ApparentPiece {
  type: PieceType;
  apparentColor: Color;
}

type BoardView<P extends ApparentPiece> = ReadonlyArray<P | null>;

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

const DIAGONALS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ORTHOGONALS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function rayReaches<P extends ApparentPiece>(
  board: BoardView<P>,
  from: Square,
  target: Square,
  deltas: ReadonlyArray<readonly [number, number]>,
): boolean {
  const startFile = fileOf(from);
  const startRank = rankOf(from);
  for (const [df, dr] of deltas) {
    let file = startFile + df;
    let rank = startRank + dr;
    while (insideBoard(file, rank)) {
      const square = squareIndex(file, rank);
      if (square === target) return true;
      if (board[square]) break;
      file += df;
      rank += dr;
    }
  }
  return false;
}

function attacksSquare<P extends ApparentPiece>(
  board: BoardView<P>,
  from: Square,
  piece: P,
  target: Square,
): boolean {
  if (from === target) return false;
  switch (piece.type) {
    case 'pawn': {
      const dir = piece.apparentColor === 'white' ? 1 : -1;
      return rankOf(target) === rankOf(from) + dir && Math.abs(fileOf(target) - fileOf(from)) === 1;
    }
    case 'knight':
      return KNIGHT_DELTAS.some(
        ([df, dr]) => fileOf(from) + df === fileOf(target) && rankOf(from) + dr === rankOf(target),
      );
    case 'king':
      return Math.max(Math.abs(fileOf(from) - fileOf(target)), Math.abs(rankOf(from) - rankOf(target))) === 1;
    case 'bishop':
      return rayReaches(board, from, target, DIAGONALS);
    case 'rook':
      return rayReaches(board, from, target, ORTHOGONALS);
    case 'queen':
      return rayReaches(board, from, target, DIAGONALS) || rayReaches(board, from, target, ORTHOGONALS);
  }
}

/** True if any piece that appears to belong to `attackerColor` attacks `square`. */
export function isSquareAttackedByApparent<P extends ApparentPiece>(
  board: BoardView<P>,
  square: Square,
  attackerColor: Color,
): boolean {
  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || piece.apparentColor !== attackerColor) continue;
    if (attacksSquare(board, from, piece, square)) return true;
  }
  return false;
}

/** Square of the king that appears to belong to `color`, or null. */
export function findApparentKing<P extends ApparentPiece>(board: BoardView<P>, color: Color): Square | null {
  for (let square = 0; square < 64; square++) {
    const piece = board[square];
    if (piece && piece.type === 'king' && piece.apparentColor === color) return square;
  }
  return null;
}

/** True if `color`'s apparent king is attacked by any enemy-appearing piece. */
export function isKingInApparentCheck<P extends ApparentPiece>(board: BoardView<P>, kingColor: Color): boolean {
  const king = findApparentKing(board, kingColor);
  if (king === null) return false;
  return isSquareAttackedByApparent(board, king, opposite(kingColor));
}

/**
 * True if removing the piece on `square` would expose its own apparent king to
 * attack — i.e. the piece is pinned. Used to block an Audit that would leave the
 * player's own king in check, and by the UI to grey out such targets.
 */
export function isPinnedToApparentKing<P extends ApparentPiece>(board: BoardView<P>, square: Square): boolean {
  const piece = board[square];
  if (!piece || piece.type === 'king') return false;
  const king = findApparentKing(board, piece.apparentColor);
  if (king === null) return false;
  const without = board.slice();
  without[square] = null;
  return isSquareAttackedByApparent(without, king, opposite(piece.apparentColor));
}

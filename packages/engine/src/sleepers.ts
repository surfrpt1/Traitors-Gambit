import type { Color, GameState, Piece, Square } from './types';

/** Active, unrevealed spies owned by `color` (pre-game mole included). */
export function countSleepers(state: GameState, color: Color): number {
  return state.board.reduce(
    (total, piece) =>
      piece && piece.trueOwner === color && piece.apparentColor !== color && !piece.isRevealed ? total + 1 : total,
    0,
  );
}

export interface FoundPiece {
  piece: Piece;
  square: Square;
}

export function findPieceById(state: GameState, id: string): FoundPiece | null {
  const square = state.board.findIndex((piece) => piece?.id === id);
  if (square === -1) return null;
  const piece = state.board[square];
  return piece ? { piece, square } : null;
}
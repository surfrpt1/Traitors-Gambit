import type { CastlingRights, Color, PieceType, Square } from './types';

export interface PublicPositionView {
  board: ReadonlyArray<{ type: PieceType; apparentColor: Color } | null>;
  turn: Color;
  castling: Record<Color, CastlingRights>;
  enPassantTarget: Square | null;
}

const TYPE_LETTER: Record<PieceType, string> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

function pieceLetter(piece: { type: PieceType; apparentColor: Color }): string {
  const letter = TYPE_LETTER[piece.type];
  return piece.apparentColor === 'white' ? letter.toUpperCase() : letter;
}

/**
 * Deterministic key of the *publicly visible* position: piece types and
 * apparent colours, the side to move, castling rights, and the en-passant
 * target. `trueOwner` is deliberately excluded so a hidden sleeper never
 * changes the key or leaks ownership through repetition detection.
 */
export function publicPositionKey(view: PublicPositionView): string {
  let board = '';
  for (let square = 0; square < 64; square += 1) {
    const piece = view.board[square];
    board += piece ? pieceLetter(piece) : '.';
  }
  const rights = view.castling;
  const castling =
    `${rights.white.kingSide ? 'K' : ''}${rights.white.queenSide ? 'Q' : ''}` +
    `${rights.black.kingSide ? 'k' : ''}${rights.black.queenSide ? 'q' : ''}` || '-';
  const turn = view.turn === 'white' ? 'w' : 'b';
  return `${board}|${turn}|${castling}|${view.enPassantTarget ?? '-'}`;
}

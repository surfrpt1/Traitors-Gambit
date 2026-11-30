import { squareName, type Color, type EndReason, type GameStatus, type PieceType } from '@traitors-gambit/engine';

export const PIECE_NAMES: Record<PieceType, string> = {
  pawn: 'Pawn',
  knight: 'Knight',
  bishop: 'Bishop',
  rook: 'Rook',
  queen: 'Queen',
  king: 'King',
};

export function pieceName(type: PieceType): string {
  return PIECE_NAMES[type];
}

export function squareLabel(square: number): string {
  return squareName(square);
}

export function colorLabel(color: Color): string {
  return color === 'white' ? 'White' : 'Black';
}

export function statusText(status: GameStatus | string | undefined): string {
  switch (status) {
    case 'white-won':
      return 'White wins';
    case 'black-won':
      return 'Black wins';
    case 'draw':
      return 'Draw';
    default:
      return 'Match finished';
  }
}

export function endReasonText(reason: EndReason | null | undefined, winner: Color | null): string {
  switch (reason) {
    case 'checkmate':
      return 'Checkmate';
    case 'stalemate':
      return 'Stalemate — no legal moves';
    case 'insufficient-material':
      return 'Draw — insufficient material';
    case 'fifty-move':
      return 'Draw — fifty-move rule';
    case 'threefold-repetition':
      return 'Threefold repetition';
    case 'resignation':
      return winner ? `${winner === 'white' ? 'Black' : 'White'} resigned` : 'Resignation';
    default:
      return winner === null ? 'Drawn position' : 'Match finished';
  }
}

export function describeRejection(code: string, fallback?: string): string {
  const messages: Record<string, string> = {
    'not-your-turn': 'It is not your turn.',
    'illegal-move': 'That move is not legal.',
    'insufficient-gold': 'Not enough gold in your treasury.',
    'sleeper-cap': 'You already control the maximum number of sleepers.',
    'not-bribable': 'That piece cannot be bribed.',
    'already-compromised': 'That piece already serves someone else.',
    'royal-immunity': 'Royal pieces answer to no one.',
    'not-auditable': 'That piece cannot be audited.',
    'audit-pinned': 'Pieces pinned to your King cannot be audited.',
    'not-playing': 'The match is not in progress.',
    'home-rank-pawn': 'A traitor pawn cannot turn while still on its home rank.',
    'not-in-room': 'Your seat is not connected to this room.',
    'room-full': 'That room already has two players.',
    'room-not-found': 'No room matches that code.',
    'invalid-room-code': 'Room codes are six letters or digits.',
    'invalid-token': 'That session token is not valid.',
    'not-finished': 'The match has not finished yet.',
    'bad-input': 'The server could not read that request.',
    'no-such-piece': 'That piece is no longer on the board.',
    timeout: 'The server did not respond.',
  };
  return messages[code] ?? fallback ?? 'Something went wrong.';
}
import { squareIndex, squareName } from './board';
import { STARTING_GOLD } from './constants';
import { publicPositionKey } from './position';
import type { Color, GameState, Piece, PieceType } from './types';

const BACK_RANK: readonly PieceType[] = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];

export function makePiece(type: PieceType, color: Color, square: number, overrides: Partial<Piece> = {}): Piece {
  return {
    id: overrides.id ?? `${color}-${type}-${squareName(square)}`,
    type,
    apparentColor: color,
    trueOwner: color,
    isRevealed: false,
    canBeBribed: type !== 'king' && type !== 'queen',
    bribedOnTurn: null,
    hasMoved: false,
    ...overrides,
  };
}

export function createInitialState(gameId = 'local'): GameState {
  const board: (Piece | null)[] = Array(64).fill(null);
  for (let file = 0; file < 8; file++) {
    board[squareIndex(file, 0)] = makePiece(BACK_RANK[file], 'white', squareIndex(file, 0));
    board[squareIndex(file, 1)] = makePiece('pawn', 'white', squareIndex(file, 1));
    board[squareIndex(file, 6)] = makePiece('pawn', 'black', squareIndex(file, 6));
    board[squareIndex(file, 7)] = makePiece(BACK_RANK[file], 'black', squareIndex(file, 7));
  }

  const state: GameState = {
    gameId,
    phase: 'mole-selection',
    status: 'mole-selection',
    winner: null,
    drawReason: null,
    endReason: null,
    board,
    turn: 'white',
    ply: 0,
    gold: { white: STARTING_GOLD, black: STARTING_GOLD },
    paidBribesUsed: { white: 0, black: 0 },
    castling: {
      white: { kingSide: true, queenSide: true },
      black: { kingSide: true, queenSide: true },
    },
    enPassantTarget: null,
    halfmoveClock: 0,
    moles: {},
    lastMove: null,
    lastMovesByColor: { white: null, black: null },
    positionCounts: {},
    log: [],
  };
  state.positionCounts[publicPositionKey(state)] = 1;
  return state;
}
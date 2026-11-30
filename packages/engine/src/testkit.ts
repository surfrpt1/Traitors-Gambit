import { parseSquare } from './board';
import { STARTING_GOLD } from './constants';
import { publicPositionKey } from './position';
import { makePiece } from './setup';
import type {
  CastlingRights,
  Color,
  DrawReason,
  EndReason,
  GamePhase,
  GameState,
  GameStatus,
  LastMove,
  LogEntry,
  Piece,
  PieceType,
  Square,
} from './types';

export interface PieceSpec {
  id?: string;
  square: Square | string;
  type: PieceType;
  color: Color;
  trueOwner?: Color;
  isRevealed?: boolean;
  canBeBribed?: boolean;
  hasMoved?: boolean;
  bribedOnTurn?: number | null;
}

export interface PositionSpec {
  pieces: PieceSpec[];
  turn?: Color;
  /** Ply of the turn about to be played. */
  ply?: number;
  gold?: Partial<Record<Color, number>>;
  paidBribesUsed?: Partial<Record<Color, number>>;
  castling?: Partial<Record<Color, Partial<CastlingRights>>>;
  phase?: GamePhase;
  status?: GameStatus;
  winner?: Color | null;
  drawReason?: DrawReason | null;
  endReason?: EndReason | null;
  enPassantTarget?: Square | string | null;
  halfmoveClock?: number;
  moles?: Partial<Record<Color, string>>;
  lastMove?: LastMove | null;
  log?: LogEntry[];
  gameId?: string;
}

function toSquare(square: Square | string): Square {
  return typeof square === 'string' ? parseSquare(square) : square;
}

/** Build an arbitrary position. Trusted: intended for tests and fixtures. */
export function createStateFromPosition(spec: PositionSpec): GameState {
  const board: (Piece | null)[] = Array(64).fill(null);

  spec.pieces.forEach((item, index) => {
    const square = toSquare(item.square);
    const piece = makePiece(item.type, item.color, square, {
      id: item.id ?? `piece-${index}`,
      trueOwner: item.trueOwner ?? item.color,
      isRevealed: item.isRevealed ?? false,
      canBeBribed: item.canBeBribed ?? !(item.type === 'king' || item.type === 'queen'),
      hasMoved: item.hasMoved ?? true,
      bribedOnTurn: item.bribedOnTurn ?? null,
    });
    if (board[square]) throw new Error(`Duplicate piece on square ${item.square}`);
    board[square] = piece;
  });

  const phase = spec.phase ?? 'playing';
  const state: GameState = {
    gameId: spec.gameId ?? 'test',
    phase,
    status: spec.status ?? (phase === 'mole-selection' ? 'mole-selection' : phase === 'finished' ? 'draw' : 'active'),
    winner: spec.winner ?? null,
    drawReason: spec.drawReason ?? null,
    endReason: spec.endReason ?? null,
    board,
    turn: spec.turn ?? 'white',
    ply: spec.ply ?? 1,
    gold: { white: STARTING_GOLD, black: STARTING_GOLD, ...spec.gold },
    paidBribesUsed: { white: 0, black: 0, ...spec.paidBribesUsed },
    castling: {
      white: { kingSide: true, queenSide: true, ...spec.castling?.white },
      black: { kingSide: true, queenSide: true, ...spec.castling?.black },
    },
    enPassantTarget: spec.enPassantTarget == null ? null : toSquare(spec.enPassantTarget),
    halfmoveClock: spec.halfmoveClock ?? 0,
    moles: spec.moles ?? {},
    lastMove: spec.lastMove ?? null,
    lastMovesByColor: { white: spec.lastMove?.actor === 'white' ? spec.lastMove : null, black: spec.lastMove?.actor === 'black' ? spec.lastMove : null },
    positionCounts: {},
    log: spec.log ?? [],
  };
  state.positionCounts[publicPositionKey(state)] = 1;
  return state;
}
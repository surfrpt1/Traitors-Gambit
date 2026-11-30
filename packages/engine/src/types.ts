export type Color = 'white' | 'black';

export type PieceType = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

/** 0..63, rank * 8 + file, rank 0 = rank 1, file 0 = a-file. */
export type Square = number;

export interface Piece {
  id: string;
  type: PieceType;
  apparentColor: Color;
  trueOwner: Color;
  isRevealed: boolean;
  canBeBribed: boolean;
  /** Ply at which the piece was bribed; -1 for pre-game moles; null if never. */
  bribedOnTurn: number | null;
  hasMoved: boolean;
}

export type GamePhase = 'mole-selection' | 'playing' | 'finished';

export type GameStatus = 'mole-selection' | 'active' | 'white-won' | 'black-won' | 'draw';

/** Why a finished match ended level. */
export type DrawReason = 'stalemate' | 'insufficient-material' | 'fifty-move' | 'threefold-repetition';

/** Machine-readable finish reason once a match is over. */
export type EndReason = 'checkmate' | 'resignation' | DrawReason;

export interface CastlingRights {
  kingSide: boolean;
  queenSide: boolean;
}

export type LogKind =
  | 'move'
  | 'capture'
  | 'castle'
  | 'promotion'
  | 'betrayal'
  | 'audit-success'
  | 'audit-failure'
  | 'bribe'
  | 'mole-locked'
  | 'game-start'
  | 'game-end'
  | 'draw';

export interface LogEntry {
  ply: number;
  kind: LogKind;
  actor: Color;
  text: string;
  visibility: 'public' | 'private';
  privateTo?: Color;
}

/** Public summary of the most recently completed move, safe to send to both seats. */
export interface LastMove {
  ply: number;
  actor: Color;
  from: Square;
  to: Square;
  pieceType: PieceType;
  capturedType: PieceType | null;
  promotion: PieceType | null;
  isBetrayal: boolean;
  isCastle: boolean;
  /** Did this move leave the opponent in apparent check? */
  gaveCheck: boolean;
  /** Did this move deliver checkmate? */
  gaveCheckmate: boolean;
}

export interface GameState {
  gameId: string;
  phase: GamePhase;
  status: GameStatus;
  winner: Color | null;
  drawReason: DrawReason | null;
  /** Machine-readable finish reason once the game ends; null while active. */
  endReason: EndReason | null;
  board: (Piece | null)[];
  turn: Color;
  /** Current half-turn number; ply 1 is White's first turn after Phase 0. */
  ply: number;
  gold: Record<Color, number>;
  /** Paid BRIBE actions spent so far; the free Phase 0 mole never counts. */
  paidBribesUsed: Record<Color, number>;
  castling: Record<Color, CastlingRights>;
  /** Square a pawn may capture onto en passant this turn, if any. */
  enPassantTarget: Square | null;
  halfmoveClock: number;
  /** piece id chosen by each player as their pre-game mole. */
  moles: Partial<Record<Color, string>>;
  lastMove: LastMove | null;
  /** Most recent completed move by each colour (public). */
  lastMovesByColor: Record<Color, LastMove | null>;
  /**
   * Public-position occurrence counts, keyed by `publicPositionKey`. Derived
   * only from apparent colours, so it never holds hidden ownership and is
   * never sent to clients.
   */
  positionCounts: Record<string, number>;
  log: LogEntry[];
}

export interface MoveInput {
  from: Square;
  to: Square;
  promotion?: PieceType;
}

export type SecretAction =
  | { type: 'BRIBE'; targetPieceId: string }
  | { type: 'AUDIT'; targetPieceId: string };

export interface TurnPayload {
  move: MoveInput;
  secretAction?: SecretAction;
}

export interface MoveOption {
  from: Square;
  to: Square;
  promotion?: PieceType;
}

export interface TurnReport {
  ply: number;
  status: GameStatus;
  gameOver: boolean;
  betrayedPieceId: string | null;
  capturedPieceId: string | null;
  auditResult: 'traitor-executed' | 'loyal' | null;
  bribeSucceeded: boolean;
  /** Side left in apparent check after this turn, or null. */
  inCheck: Color | null;
  endReason: string | null;
}

/** Board piece as sent to a client; carries no ownership secrets. */
export interface ClientPiece {
  id: string;
  type: PieceType;
  apparentColor: Color;
  isRevealed: boolean;
  canBeBribed: boolean;
  /** True only for the viewing player's own unrevealed spies. */
  secretlyOwned: boolean;
}

export interface ClientLogEntry {
  ply: number;
  kind: LogKind;
  actor: Color;
  text: string;
}

export interface ClientGameView {
  gameId: string;
  yourColor: Color;
  phase: GamePhase;
  status: GameStatus;
  winner: Color | null;
  drawReason: DrawReason | null;
  endReason: EndReason | null;
  turn: Color;
  ply: number;
  board: (ClientPiece | null)[];
  yourGold: number;
  maxGold: number;
  yourSleeperCount: number;
  sleeperCap: number;
  yourPaidBribesUsed: number;
  maxPaidBribes: number;
  castling: Record<Color, CastlingRights>;
  enPassantTarget: Square | null;
  halfmoveClock: number;
  /** Side currently to move that is in apparent check, else null. */
  inCheck: Color | null;
  moleLocked: { you: boolean; opponent: boolean };
  legalMoves: MoveOption[];
  lastMove: LastMove | null;
  /** This viewer's own previous move, public to everyone but surfaced for the bot. */
  yourLastMove: LastMove | null;
  log: ClientLogEntry[];
}
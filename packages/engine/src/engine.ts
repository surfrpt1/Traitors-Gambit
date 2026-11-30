import { colorName, fileOf, isSquare, opposite, rankOf, squareIndex, squareName } from './board';
import { isKingInApparentCheck } from './check';
import {
  AUDIT_COST,
  AUDIT_REWARD,
  BRIBE_COST,
  CAPTURE_BOUNTY,
  FIFTY_MOVE_PLIES,
  MAX_GOLD,
  MAX_PAID_BRIBES,
  SLEEPER_CAP,
  TURN_INCOME,
} from './constants';
import { legalMovesForPlayer, isHomeRankPawn } from './moves';
import { publicPositionKey } from './position';
import { countSleepers, findPieceById } from './sleepers';
import { createInitialState } from './setup';
import type {
  ClientGameView,
  Color,
  DrawReason,
  EndReason,
  GameState,
  LastMove,
  LogEntry,
  LogKind,
  MoveOption,
  Piece,
  PieceType,
  SecretAction,
  Square,
  TurnPayload,
  TurnReport,
} from './types';
import { sanitizeStateForPlayer } from './sanitize';

export class EngineError extends Error {
  readonly code: string;

  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = 'EngineError';
    this.code = code;
  }
}

export { countSleepers, findPieceById } from './sleepers';

function pushLog(
  state: GameState,
  entry: {
    kind: LogKind;
    actor: Color;
    text: string;
    visibility: 'public' | 'private';
    privateTo?: Color;
  },
): void {
  state.log.push({ ply: state.ply, ...entry } satisfies LogEntry);
}

function article(type: PieceType): string {
  return type === 'bishop' ? 'a bishop' : `a ${type}`;
}

function addGold(state: GameState, color: Color, amount: number): void {
  state.gold[color] = Math.min(MAX_GOLD, state.gold[color] + amount);
}

interface MoveOutcome {
  captured: Piece | null;
  wasPawnPush: boolean;
  wasCastle: boolean;
}

/** Castling rights are keyed to the corner square, never to the moving piece. */
function revokeCornerRights(state: GameState, square: Square): void {
  if (square === squareIndex(0, 0)) state.castling.white.queenSide = false;
  if (square === squareIndex(7, 0)) state.castling.white.kingSide = false;
  if (square === squareIndex(0, 7)) state.castling.black.queenSide = false;
  if (square === squareIndex(7, 7)) state.castling.black.kingSide = false;
}

function performMove(
  state: GameState,
  color: Color,
  from: Square,
  to: Square,
  promotion: PieceType | undefined,
  isBetrayal: boolean,
): MoveOutcome {
  const piece = state.board[from];
  if (!piece) throw new EngineError('empty-source');

  const board = state.board;
  const dir = color === 'white' ? 1 : -1;
  const wasPawnPush = piece.type === 'pawn';
  let captured: Piece | null = null;
  let captureSquare: Square | null = null;
  let wasCastle = false;

  if (wasPawnPush && state.enPassantTarget === to && board[to] === null) {
    const victimSquare = to - 8 * dir;
    const victim = board[victimSquare];
    if (victim && victim.type === 'pawn') {
      captured = victim;
      captureSquare = victimSquare;
      board[victimSquare] = null;
    }
  }

  if (!captured && board[to]) {
    captured = board[to];
    captureSquare = to;
  }

  if (piece.type === 'king' && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    wasCastle = true;
    const rank = rankOf(from);
    const kingSide = to > from;
    const rookFrom = squareIndex(kingSide ? 7 : 0, rank);
    const rookTo = squareIndex(kingSide ? 5 : 3, rank);
    const rook = board[rookFrom];
    if (rook) {
      board[rookFrom] = null;
      board[rookTo] = rook;
      rook.hasMoved = true;
    }
  }

  board[from] = null;
  board[to] = piece;
  piece.hasMoved = true;

  if (piece.type === 'king') {
    state.castling[piece.apparentColor].kingSide = false;
    state.castling[piece.apparentColor].queenSide = false;
  }
  // Corner-square revocation also covers a betrayal walking a spy rook off the
  // enemy corner and captures/executions landing on one.
  revokeCornerRights(state, from);
  if (captureSquare !== null) revokeCornerRights(state, captureSquare);

  if (promotion && piece.type === 'pawn') {
    const promoted: Piece = { ...piece, type: promotion, hasMoved: true };
    if (promotion === 'queen') {
      // Royal immunity: any queen is non-bribable, loyal pawns included.
      promoted.canBeBribed = false;
      if (promoted.trueOwner !== promoted.apparentColor) {
        promoted.trueOwner = promoted.apparentColor;
      }
    }
    board[to] = promoted;
  }

  const doubleStep = wasPawnPush && Math.abs(rankOf(to) - rankOf(from)) === 2;
  state.enPassantTarget = doubleStep ? (from + to) / 2 : null;

  state.halfmoveClock = captured || wasPawnPush || isBetrayal ? 0 : state.halfmoveClock + 1;

  return { captured, wasPawnPush, wasCastle };
}

function resolveSecretAction(
  state: GameState,
  color: Color,
  action: SecretAction,
  report: TurnReport,
): void {
  const found = findPieceById(state, action.targetPieceId);
  if (!found) throw new EngineError('no-such-piece');
  const { piece, square } = found;

  if (action.type === 'BRIBE') {
    if (piece.apparentColor !== opposite(color)) throw new EngineError('not-an-enemy-piece');
    if (piece.type === 'king' || piece.type === 'queen') throw new EngineError('royal-immunity');
    if (piece.isRevealed || !piece.canBeBribed) throw new EngineError('not-bribable');
    if (piece.trueOwner !== piece.apparentColor) throw new EngineError('already-compromised');
    if (state.paidBribesUsed[color] >= MAX_PAID_BRIBES) throw new EngineError('bribe-limit');

    const cost = BRIBE_COST[piece.type];
    if (cost === null) throw new EngineError('royal-immunity');
    if (state.gold[color] < cost) throw new EngineError('insufficient-gold');
    if (countSleepers(state, color) >= SLEEPER_CAP) throw new EngineError('sleeper-cap');

    state.gold[color] -= cost;
    state.paidBribesUsed[color] += 1;
    piece.trueOwner = color;
    piece.bribedOnTurn = state.ply;
    report.bribeSucceeded = true;
    pushLog(state, {
      kind: 'bribe',
      actor: color,
      text: `Bribed ${article(piece.type)} on ${squareName(square)} for ${cost} gold`,
      visibility: 'private',
      privateTo: color,
    });
    return;
  }

  if (piece.apparentColor !== color) throw new EngineError('not-your-apparent-piece');
  if (piece.type === 'king' || piece.type === 'queen') throw new EngineError('royal-immunity');
  if (piece.isRevealed || !piece.canBeBribed) throw new EngineError('not-auditable');
  if (state.gold[color] < AUDIT_COST) throw new EngineError('insufficient-gold');

  // Removing the target may not expose your own King on the post-move board.
  // Evaluated before any ownership check so the refusal never leaks a secret.
  const withoutTarget = state.board.slice();
  withoutTarget[square] = null;
  if (isKingInApparentCheck(withoutTarget, color)) {
    throw new EngineError('audit-pinned', 'Cannot audit a piece pinned to your King');
  }

  state.gold[color] -= AUDIT_COST;

  if (piece.trueOwner !== color) {
    addGold(state, color, AUDIT_REWARD);
    state.board[square] = null;
    revokeCornerRights(state, square);
    state.halfmoveClock = 0;
    report.auditResult = 'traitor-executed';
    pushLog(state, {
      kind: 'audit-success',
      actor: color,
      text: `${colorName(color)}'s loyalty audit exposed and executed a traitor on ${squareName(square)} and confiscated ${AUDIT_REWARD} gold`,
      visibility: 'public',
    });
  } else {
    report.auditResult = 'loyal';
    pushLog(state, {
      kind: 'audit-failure',
      actor: color,
      text: `Audit on ${squareName(square)} found no traitor`,
      visibility: 'private',
      privateTo: color,
    });
  }
}

function endDraw(state: GameState, reason: DrawReason, endReason: EndReason): void {
  state.phase = 'finished';
  state.status = 'draw';
  state.winner = null;
  state.drawReason = reason;
  state.endReason = endReason;
  pushLog(state, { kind: 'draw', actor: state.turn, text: `Draw: ${reason}`, visibility: 'public' });
}

function endThreefoldRepetition(state: GameState): void {
  state.phase = 'finished';
  state.status = 'draw';
  state.winner = null;
  state.drawReason = 'threefold-repetition';
  state.endReason = 'threefold-repetition';
  pushLog(state, { kind: 'draw', actor: state.turn, text: 'Draw by threefold repetition.', visibility: 'public' });
}

function finishWin(state: GameState, winner: Color, text: string): void {
  state.phase = 'finished';
  state.status = winner === 'white' ? 'white-won' : 'black-won';
  state.winner = winner;
  state.drawReason = null;
  state.endReason = 'checkmate';
  pushLog(state, { kind: 'game-end', actor: winner, text, visibility: 'public' });
}

function resolveTurn(state: GameState, color: Color, payload: TurnPayload): TurnReport {
  if (state.phase !== 'playing' || state.status !== 'active') throw new EngineError('not-playing');
  if (state.turn !== color) throw new EngineError('not-your-turn');

  const { from, to, promotion } = payload.move;
  if (!isSquare(from) || !isSquare(to) || from === to) throw new EngineError('bad-move-input');

  const mover = state.board[from];
  if (!mover) throw new EngineError('empty-source');

  let activation = false;
  if (mover.apparentColor !== color) {
    if (mover.trueOwner !== color || mover.isRevealed) throw new EngineError('not-your-piece');
    activation = true;
  }

  if (activation) {
    if (isHomeRankPawn(mover, from)) throw new EngineError('home-rank-pawn');
    const bribedOnTurn = mover.bribedOnTurn;
    if (bribedOnTurn === null || state.ply < bribedOnTurn + 2) throw new EngineError('fuse-active');
  }

  if (activation && state.board[to]?.type === 'king') throw new EngineError('no-turn-0-king-capture');

  const option = legalMovesForPlayer(state, color).find(
    (candidate) =>
      candidate.from === from && candidate.to === to && (candidate.promotion ?? null) === (promotion ?? null),
  );
  if (!option) throw new EngineError('illegal-move');

  const report: TurnReport = {
    ply: state.ply,
    status: state.status,
    gameOver: false,
    betrayedPieceId: null,
    capturedPieceId: null,
    auditResult: null,
    bribeSucceeded: false,
    inCheck: null,
    endReason: null,
  };

  if (activation) {
    mover.apparentColor = color;
    mover.isRevealed = true;
    mover.canBeBribed = false;
    report.betrayedPieceId = mover.id;
    pushLog(state, {
      kind: 'betrayal',
      actor: color,
      text: `Betrayal! ${article(mover.type)} on ${squareName(from)} reveals itself and joins ${colorName(color)}`,
      visibility: 'public',
    });
  }

  const { captured, wasCastle } = performMove(state, color, from, to, option.promotion, activation);

  const lastMove: LastMove = {
    ply: report.ply,
    actor: color,
    from,
    to,
    pieceType: mover.type,
    capturedType: captured?.type ?? null,
    promotion: option.promotion ?? null,
    isBetrayal: activation,
    isCastle: wasCastle,
    gaveCheck: false,
    gaveCheckmate: false,
  };
  state.lastMove = lastMove;
  state.lastMovesByColor[color] = lastMove;

  if (captured) {
    report.capturedPieceId = captured.id;
    addGold(state, color, CAPTURE_BOUNTY[captured.type]);
  }

  const moveDescription = wasCastle
    ? `castles ${to > from ? 'kingside' : 'queenside'}`
    : `${capitalize(mover.type)} ${squareName(from)}${captured ? 'x' : '-'}${squareName(to)}`;
  pushLog(state, {
    kind: captured ? 'capture' : wasCastle ? 'castle' : 'move',
    actor: color,
    text: `${colorName(color)} ${moveDescription}`,
    visibility: 'public',
  });
  if (option.promotion) {
    pushLog(state, {
      kind: 'promotion',
      actor: color,
      text: `${colorName(color)} promoted on ${squareName(to)} to ${option.promotion}`,
      visibility: 'public',
    });
  }

  if (payload.secretAction) {
    resolveSecretAction(state, color, payload.secretAction, report);
  }

  if (TURN_INCOME > 0) addGold(state, color, TURN_INCOME);

  state.turn = opposite(color);
  state.ply += 1;

  // Count the public position reached by this completed turn (move + secret
  // action). Driven purely by apparent colours, so hidden spies never shift it.
  const positionKey = publicPositionKey(state);
  state.positionCounts[positionKey] = (state.positionCounts[positionKey] ?? 0) + 1;

  const nextColor = state.turn;
  const nextInCheck = isKingInApparentCheck(state.board, nextColor);
  const nextMoveCount = legalMovesForPlayer(state, nextColor).length;

  if (nextMoveCount === 0) {
    if (nextInCheck) {
      lastMove.gaveCheck = true;
      lastMove.gaveCheckmate = true;
      finishWin(state, color, `${colorName(nextColor)} is checkmated. ${colorName(color)} wins.`);
    } else {
      endDraw(state, 'stalemate', 'stalemate');
    }
  } else {
    lastMove.gaveCheck = nextInCheck;
    const pieceCount = state.board.reduce((count, piece) => (piece ? count + 1 : count), 0);
    if (pieceCount === 2) {
      endDraw(state, 'insufficient-material', 'insufficient-material');
    } else if (state.positionCounts[positionKey] >= 3) {
      endThreefoldRepetition(state);
    } else if (state.halfmoveClock >= FIFTY_MOVE_PLIES) {
      endDraw(state, 'fifty-move', 'fifty-move');
    }
  }

  report.inCheck = nextInCheck ? nextColor : null;
  report.endReason = state.endReason;
  report.status = state.status;
  report.gameOver = state.status !== 'active';
  return report;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export class GameEngine {
  private state: GameState;

  constructor(state?: GameState) {
    this.state = state ?? createInitialState();
  }

  getState(): GameState {
    return this.state;
  }

  /** Phase 0: secretly pick one enemy pawn as a sleeper for 0 gold. */
  submitMole(color: Color, targetPieceId: string): void {
    const state = this.state;
    if (state.phase !== 'mole-selection') throw new EngineError('not-mole-phase');
    if (state.moles[color]) throw new EngineError('mole-already-locked');

    const found = findPieceById(state, targetPieceId);
    if (!found) throw new EngineError('no-such-piece');
    const { piece } = found;
    if (piece.type !== 'pawn' || piece.apparentColor !== opposite(color)) {
      throw new EngineError('invalid-mole-target');
    }

    piece.trueOwner = color;
    piece.bribedOnTurn = -1;
    state.moles[color] = piece.id;
    pushLog(state, {
      kind: 'mole-locked',
      actor: color,
      text: `${colorName(color)} locked in a mole`,
      visibility: 'public',
    });

    if (state.moles.white && state.moles.black) {
      state.phase = 'playing';
      state.status = 'active';
      state.turn = 'white';
      state.ply = 1;
      pushLog(state, {
        kind: 'game-start',
        actor: 'white',
        text: 'Both moles are in place. White to move.',
        visibility: 'public',
      });
    }
  }

  applyTurn(color: Color, payload: TurnPayload): TurnReport {
    const draft = structuredClone(this.state);
    const report = resolveTurn(draft, color, payload);
    this.state = draft;
    return report;
  }

  sanitize(color: Color): ClientGameView {
    return sanitizeStateForPlayer(this.state, color);
  }

  legalMoves(color: Color): MoveOption[] {
    return legalMovesForPlayer(this.state, color);
  }
}
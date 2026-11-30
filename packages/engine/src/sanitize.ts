import { opposite } from './board';
import { isKingInApparentCheck } from './check';
import { MAX_GOLD, MAX_PAID_BRIBES, SLEEPER_CAP } from './constants';
import { legalMovesForPlayer } from './moves';
import { countSleepers } from './sleepers';
import type { ClientGameView, ClientPiece, Color, GameState } from './types';

/**
 * Server-authoritative redaction. The master state never leaves the server;
 * this is the only shape a client may ever receive.
 */
export function sanitizeStateForPlayer(state: GameState, playerColor: Color): ClientGameView {
  const opponent = opposite(playerColor);
  const yourLastMove = state.lastMovesByColor[playerColor];

  const board: (ClientPiece | null)[] = state.board.map((piece) =>
    piece
      ? {
          id: piece.id,
          type: piece.type,
          apparentColor: piece.apparentColor,
          isRevealed: piece.isRevealed,
          canBeBribed: piece.canBeBribed,
          secretlyOwned:
            piece.apparentColor !== playerColor && piece.trueOwner === playerColor && !piece.isRevealed,
        }
      : null,
  );

  return {
    gameId: state.gameId,
    yourColor: playerColor,
    phase: state.phase,
    status: state.status,
    winner: state.winner,
    drawReason: state.drawReason,
    endReason: state.endReason,
    turn: state.turn,
    ply: state.ply,
    board,
    yourGold: state.gold[playerColor],
    maxGold: MAX_GOLD,
    yourSleeperCount: countSleepers(state, playerColor),
    sleeperCap: SLEEPER_CAP,
    yourPaidBribesUsed: state.paidBribesUsed[playerColor],
    maxPaidBribes: MAX_PAID_BRIBES,
    castling: {
      white: { ...state.castling.white },
      black: { ...state.castling.black },
    },
    enPassantTarget: state.enPassantTarget,
    halfmoveClock: state.halfmoveClock,
    inCheck:
      state.phase === 'playing' && isKingInApparentCheck(state.board, state.turn) ? state.turn : null,
    moleLocked: {
      you: Boolean(state.moles[playerColor]),
      opponent: Boolean(state.moles[opponent]),
    },
    legalMoves: legalMovesForPlayer(state, playerColor),
    lastMove: state.lastMove ? { ...state.lastMove } : null,
    yourLastMove: yourLastMove ? { ...yourLastMove } : null,
    log: state.log
      .filter((entry) => entry.visibility === 'public' || entry.privateTo === playerColor)
      .map((entry) => ({ ply: entry.ply, kind: entry.kind, actor: entry.actor, text: entry.text })),
  };
}
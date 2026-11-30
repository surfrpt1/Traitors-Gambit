import { describe, expect, it } from 'vitest';
import { engineFrom, logKinds, pieceAt, sq } from './helpers';

describe('betrayal reveal', () => {
  it('flips ownership, reveals the piece, and logs a public betrayal', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'd5', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'wr', square: 'a1', type: 'rook', color: 'white' },
        { id: 'br', square: 'h8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 4, black: 5 },
    });

    const report = engine.applyTurn('white', { move: { from: sq('d5'), to: sq('d6') } });

    expect(report.betrayedPieceId).toBe('mole');
    const piece = pieceAt(engine, 'd6');
    expect(piece?.apparentColor).toBe('white');
    expect(piece?.trueOwner).toBe('white');
    expect(piece?.isRevealed).toBe(true);
    expect(piece?.canBeBribed).toBe(false);

    expect(logKinds(engine)).toContain('betrayal');
    const whiteView = engine.sanitize('white');
    const blackView = engine.sanitize('black');
    expect(blackView.board[sq('d6')]?.apparentColor).toBe('white');
    expect(blackView.board[sq('d6')]?.isRevealed).toBe(true);
    expect(whiteView.board[sq('d6')]?.secretlyOwned).toBe(false);
    expect(blackView.log.some((entry) => entry.kind === 'betrayal')).toBe(true);
    expect(engine.getState().gold.white).toBe(4); // no passive income
    expect(engine.getState().halfmoveClock).toBe(0); // betrayal resets the clock
  });

  it('forbids a traitor from capturing the King on its reveal turn', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'd6', type: 'knight', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    expect(() => engine.applyTurn('white', { move: { from: sq('d6'), to: sq('e8') } })).toThrow(
      /no-turn-0-king-capture/,
    );
    // The whole turn is rejected atomically.
    expect(pieceAt(engine, 'd6')?.isRevealed).toBe(false);
    expect(pieceAt(engine, 'd6')?.apparentColor).toBe('black');
    expect(engine.getState().status).toBe('active');
    expect(engine.getState().ply).toBe(1);
  });

  it('allows the revealing traitor to move next to the King instead', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'd6', type: 'knight', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    const report = engine.applyTurn('white', { move: { from: sq('d6'), to: sq('f7') } });
    expect(report.gameOver).toBe(false);
    const piece = pieceAt(engine, 'f7');
    expect(piece?.apparentColor).toBe('white');
    expect(piece?.isRevealed).toBe(true);
    expect(engine.getState().status).toBe('active');
  });

  it('lets a revealed traitor deliver instant checkmate', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'traitor', square: 'e1', type: 'rook', color: 'white', isRevealed: true },
        { id: 'bk', square: 'g8', type: 'king', color: 'black' },
        { id: 'bp-f', square: 'f7', type: 'pawn', color: 'black' },
        { id: 'bp-g', square: 'g7', type: 'pawn', color: 'black' },
        { id: 'bp-h', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 0, black: 0 },
    });

    const report = engine.applyTurn('white', { move: { from: sq('e1'), to: sq('e8') } });
    expect(report.gameOver).toBe(true);
    expect(report.endReason).toBe('checkmate');
    expect(engine.getState().status).toBe('white-won');
    expect(engine.getState().winner).toBe('white');
    expect(engine.getState().lastMove?.gaveCheckmate).toBe(true);
    expect(logKinds(engine)).toContain('game-end');
  });

  it('never re-bribes a publicly revealed traitor', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'traitor', square: 'd6', type: 'pawn', color: 'white', isRevealed: true, canBeBribed: false },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'black',
      ply: 4,
      gold: { black: 20 },
    });

    expect(() =>
      engine.applyTurn('black', {
        move: { from: sq('h7'), to: sq('h6') },
        secretAction: { type: 'BRIBE', targetPieceId: 'traitor' },
      }),
    ).toThrow(/not-bribable/);
    expect(pieceAt(engine, 'd6')?.trueOwner).toBe('white');
    expect(pieceAt(engine, 'h7')).not.toBeNull();
  });
});
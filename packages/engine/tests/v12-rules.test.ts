import { describe, expect, it } from 'vitest';
import { createStateFromPosition, isKingInApparentCheck, isPinnedToApparentKing } from '../src';
import { engineFrom, logKinds, pieceAt, sq } from './helpers';

describe('apparent-color check and pins', () => {
  it('judges attacks by apparentColor, never trueOwner or reveal state', () => {
    const whiteAppearing = createStateFromPosition({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        // Appears White, secretly Black, unrevealed — must not check White.
        { id: 'spy', square: 'e8', type: 'rook', color: 'white', trueOwner: 'black' },
      ],
      turn: 'white',
    });
    expect(isKingInApparentCheck(whiteAppearing.board, 'white')).toBe(false);

    const blackAppearing = createStateFromPosition({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        // Appears Black, secretly White — checks White purely by appearance.
        { id: 'spy', square: 'e8', type: 'rook', color: 'black', trueOwner: 'white' },
      ],
      turn: 'white',
    });
    expect(isKingInApparentCheck(blackAppearing.board, 'white')).toBe(true);

    // Revealing the piece changes nothing about apparent check.
    const revealed = createStateFromPosition({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'spy', square: 'e8', type: 'rook', color: 'black', trueOwner: 'white', isRevealed: true },
      ],
      turn: 'white',
    });
    expect(isKingInApparentCheck(revealed.board, 'white')).toBe(true);
  });

  it('flags a piece that shields its King from a slider as pinned', () => {
    const state = createStateFromPosition({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e2', type: 'rook', color: 'white' },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
    });
    expect(isPinnedToApparentKing(state.board, sq('e2'))).toBe(true);
    expect(isPinnedToApparentKing(state.board, sq('e1'))).toBe(false);
  });

  it('filters a pinned piece to line moves while the engine still lets it capture the pinner', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e2', type: 'rook', color: 'white' },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    const fromE2 = engine.legalMoves('white').filter((move) => move.from === sq('e2'));
    expect(fromE2.some((move) => move.to === sq('d2'))).toBe(false); // off the pin line
    expect(fromE2.some((move) => move.to === sq('e3'))).toBe(true);
    expect(fromE2.some((move) => move.to === sq('e8'))).toBe(true); // capture the pinner
  });

  it('forces the side in check to resolve it', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'a2', type: 'rook', color: 'white' },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(() => engine.applyTurn('white', { move: { from: sq('a2'), to: sq('b2') } })).toThrow(/illegal-move/);
    // Blocking on the checking file is legal.
    expect(engine.legalMoves('white').some((move) => move.from === sq('a2') && move.to === sq('e2'))).toBe(true);
  });

  it('never allows a King to be captured', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e1') && move.to === sq('e8'))).toBe(false);
    expect(() => engine.applyTurn('white', { move: { from: sq('e1'), to: sq('e8') } })).toThrow(/illegal-move/);
  });
});

describe('castling safety', () => {
  it('refuses to castle through an apparently attacked transit square', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
        { id: 'br', square: 'f8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e1') && move.to === sq('g1'))).toBe(false);
    expect(() => engine.applyTurn('white', { move: { from: sq('e1'), to: sq('g1') } })).toThrow(/illegal-move/);
  });

  it('refuses to castle out of check', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e1') && move.to === sq('g1'))).toBe(false);
  });

  it('refuses to castle onto an apparently attacked destination', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
        { id: 'br', square: 'g8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e1') && move.to === sq('g1'))).toBe(false);
  });
});

describe('checkmate, stalemate, insufficient material', () => {
  it('declares back-rank checkmate for the mover', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'g8', type: 'king', color: 'white' },
        { id: 'wn', square: 'f7', type: 'knight', color: 'white' },
        { id: 'wp-g', square: 'g7', type: 'pawn', color: 'white' },
        { id: 'wp-h', square: 'h7', type: 'pawn', color: 'white' },
        { id: 'bk', square: 'a1', type: 'king', color: 'black' },
        { id: 'br', square: 'e1', type: 'rook', color: 'black' },
      ],
      turn: 'black',
      ply: 2,
    });

    const report = engine.applyTurn('black', { move: { from: sq('e1'), to: sq('e8') } });
    expect(report.gameOver).toBe(true);
    expect(report.endReason).toBe('checkmate');
    expect(report.inCheck).toBe('white');
    expect(engine.getState().status).toBe('black-won');
    expect(engine.getState().winner).toBe('black');
    expect(engine.getState().lastMove?.gaveCheckmate).toBe(true);
    expect(logKinds(engine)).toContain('game-end');
  });

  it('declares stalemate when the side to move has no check and no moves', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'c6', type: 'king', color: 'white' },
        { id: 'wq', square: 'b6', type: 'queen', color: 'white' },
        { id: 'wp', square: 'h2', type: 'pawn', color: 'white' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 2,
    });

    const report = engine.applyTurn('white', { move: { from: sq('h2'), to: sq('h3') } });
    expect(report.gameOver).toBe(true);
    expect(report.endReason).toBe('stalemate');
    expect(report.inCheck).toBeNull();
    expect(engine.getState().status).toBe('draw');
    expect(engine.getState().winner).toBeNull();
    expect(engine.getState().lastMove?.gaveCheck).toBe(false);
    expect(engine.getState().lastMove?.gaveCheckmate).toBe(false);
  });

  it('declares a draw when only the two kings remain', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 2,
    });

    const report = engine.applyTurn('white', { move: { from: sq('e1'), to: sq('d1') } });
    expect(report.endReason).toBe('insufficient-material');
    expect(engine.getState().status).toBe('draw');
  });
});

describe('plot-twist sleeper rescues', () => {
  it('lets a ready sleeper capture the checking piece', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        {
          id: 'spy',
          square: 'd6',
          type: 'knight',
          color: 'black',
          trueOwner: 'white',
          bribedOnTurn: -1,
        },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('d6') && move.to === sq('e8'))).toBe(true);
    engine.applyTurn('white', { move: { from: sq('d6'), to: sq('e8') } });
    expect(pieceAt(engine, 'e8')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'e8')?.isRevealed).toBe(true);
    expect(isKingInApparentCheck(engine.getState().board, 'white')).toBe(false);
    expect(engine.getState().status).toBe('active');
  });

  it('lets a sleeper that is the checking piece reveal itself off the line', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        {
          id: 'spy-rook',
          square: 'e8',
          type: 'rook',
          color: 'black',
          trueOwner: 'white',
          bribedOnTurn: -1,
        },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e8') && move.to === sq('d8'))).toBe(true);
    engine.applyTurn('white', { move: { from: sq('e8'), to: sq('d8') } });
    expect(pieceAt(engine, 'd8')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'd8')?.isRevealed).toBe(true);
    expect(isKingInApparentCheck(engine.getState().board, 'white')).toBe(false);
  });

  it('delivers instant checkmate when a sleeper reveals with a mating move', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        {
          id: 'spy-rook',
          square: 'a8',
          type: 'rook',
          color: 'black',
          trueOwner: 'white',
          bribedOnTurn: -1,
        },
        { id: 'bk', square: 'g8', type: 'king', color: 'black' },
        { id: 'bp-f', square: 'f7', type: 'pawn', color: 'black' },
        { id: 'bp-g', square: 'g7', type: 'pawn', color: 'black' },
        { id: 'bp-h', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    const report = engine.applyTurn('white', { move: { from: sq('a8'), to: sq('e8') } });
    expect(report.betrayedPieceId).toBe('spy-rook');
    expect(report.endReason).toBe('checkmate');
    expect(report.gameOver).toBe(true);
    expect(engine.getState().status).toBe('white-won');
    expect(engine.getState().lastMove?.gaveCheckmate).toBe(true);
  });
});

describe('pinned audit safeguard', () => {
  it('rejects auditing a piece pinned to your own King and rolls back', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e2', type: 'rook', color: 'white' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'br', square: 'e8', type: 'rook', color: 'black' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 10, black: 5 },
    });

    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'AUDIT', targetPieceId: 'wr' },
      }),
    ).toThrow(/pinned/i);

    expect(pieceAt(engine, 'e2')?.type).toBe('rook');
    expect(pieceAt(engine, 'a2')?.type).toBe('pawn');
    expect(engine.getState().ply).toBe(3);
    expect(engine.getState().gold.white).toBe(10);
  });
});

describe('public check reporting', () => {
  it('marks gaveCheck and exposes inCheck without ending the game', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'h8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    const report = engine.applyTurn('white', { move: { from: sq('e1'), to: sq('e8') } });
    expect(report.gameOver).toBe(false);
    expect(report.inCheck).toBe('black');
    expect(engine.getState().lastMove?.gaveCheck).toBe(true);
    expect(engine.getState().lastMove?.gaveCheckmate).toBe(false);

    const blackView = engine.sanitize('black');
    const whiteView = engine.sanitize('white');
    expect(blackView.inCheck).toBe('black');
    expect(whiteView.inCheck).toBe('black'); // check is public knowledge
    expect(JSON.stringify(whiteView)).not.toMatch(/trueOwner|bribedOnTurn/);
  });
});

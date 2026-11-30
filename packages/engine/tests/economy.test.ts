import { describe, expect, it } from 'vitest';
import { GameEngine, countSleepers, createInitialState } from '../src';
import { engineFrom, idAt, pieceAt, sq } from './helpers';

describe('economy', () => {
  it('sets starting gold to 6 and a mole costs nothing', () => {
    const engine = new GameEngine(createInitialState('economy-start'));
    expect(engine.getState().gold).toEqual({ white: 6, black: 6 });
    expect(engine.getState().paidBribesUsed).toEqual({ white: 0, black: 0 });
    engine.submitMole('white', idAt(engine, 'b7'));
    engine.submitMole('black', idAt(engine, 'g2'));
    expect(engine.getState().gold).toEqual({ white: 6, black: 6 });
    expect(engine.getState().paidBribesUsed).toEqual({ white: 0, black: 0 });
    expect(countSleepers(engine.getState(), 'white')).toBe(1);
    expect(countSleepers(engine.getState(), 'black')).toBe(1);
  });

  it('awards no passive income for a normal move', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 6, black: 6 },
    });
    const report = engine.applyTurn('white', { move: { from: sq('a2'), to: sq('a3') } });
    expect(report.ply).toBe(1); // the ply just played, not the next one
    expect(engine.getState().gold.white).toBe(6);
    expect(engine.getState().gold.black).toBe(6);
  });

  it('pays capture bounties by piece type', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'd4', type: 'pawn', color: 'white' },
        { id: 'bn', square: 'e5', type: 'knight', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 6, black: 6 },
    });
    engine.applyTurn('white', { move: { from: sq('d4'), to: sq('e5') } });
    expect(pieceAt(engine, 'e5')?.apparentColor).toBe('white');
    expect(engine.getState().gold.white).toBe(9); // 6 + 3 bounty, no passive income
  });

  it('clamps capture bounties at the 15-gold treasury cap', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'd4', type: 'pawn', color: 'white' },
        { id: 'bn', square: 'e5', type: 'knight', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 14, black: 6 },
    });
    engine.applyTurn('white', { move: { from: sq('d4'), to: sq('e5') } });
    expect(engine.getState().gold.white).toBe(15); // 14 + 3 capped at 15
  });

  it('charges the bribe cost, records the ply and the paid-bribe slot', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'd5', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 6, black: 6 },
    });
    engine.applyTurn('white', {
      move: { from: sq('a2'), to: sq('a3') },
      secretAction: { type: 'BRIBE', targetPieceId: 'bp' },
    });
    const target = pieceAt(engine, 'd5');
    expect(target?.trueOwner).toBe('white');
    expect(target?.bribedOnTurn).toBe(3);
    expect(target?.isRevealed).toBe(false);
    expect(engine.getState().gold.white).toBe(3); // 6 - 3, no income
    expect(engine.getState().paidBribesUsed.white).toBe(1);
  });

  it('lets a capture bounty fund a bribe in the same turn', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'd4', type: 'pawn', color: 'white' },
        { id: 'bn', square: 'e5', type: 'knight', color: 'black' },
        { id: 'bb', square: 'c8', type: 'bishop', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 4, black: 6 },
    });
    engine.applyTurn('white', {
      move: { from: sq('d4'), to: sq('e5') },
      secretAction: { type: 'BRIBE', targetPieceId: 'bb' },
    });
    expect(pieceAt(engine, 'c8')?.trueOwner).toBe('white');
    expect(engine.getState().gold.white).toBe(0); // 4 + 3 - 7
  });

  it('rejects unaffordable bribes atomically without burning a bribe slot', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'br', square: 'a8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 5, black: 6 },
    });
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'br' },
      }),
    ).toThrow(/insufficient-gold/);
    expect(engine.getState().gold.white).toBe(5);
    expect(engine.getState().paidBribesUsed.white).toBe(0);
    expect(engine.getState().ply).toBe(3);
    expect(pieceAt(engine, 'a2')?.type).toBe('pawn');
    expect(pieceAt(engine, 'a8')?.trueOwner).toBe('black');
  });

  it('enforces the 2-sleeper cap', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'spy1', square: 'd5', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'spy2', square: 'e5', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 20, black: 5 },
    });
    expect(countSleepers(engine.getState(), 'white')).toBe(2);
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'bp' },
      }),
    ).toThrow(/sleeper-cap/);
    expect(engine.getState().gold.white).toBe(20);
    expect(pieceAt(engine, 'h7')?.trueOwner).toBe('black');
  });

  it('allows exactly 3 paid bribes per match', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'd5', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 12, black: 6 },
      paidBribesUsed: { white: 2 },
    });
    engine.applyTurn('white', {
      move: { from: sq('a2'), to: sq('a3') },
      secretAction: { type: 'BRIBE', targetPieceId: 'bp' },
    });
    expect(engine.getState().paidBribesUsed.white).toBe(3);
    expect(pieceAt(engine, 'd5')?.trueOwner).toBe('white');
  });

  it('rejects a 4th paid bribe with bribe-limit even when gold and sleeper room remain', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'd5', type: 'pawn', color: 'black' },
        { id: 'br', square: 'a8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 15, black: 6 },
      paidBribesUsed: { white: 3 },
    });
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'br' },
      }),
    ).toThrow(/bribe-limit/);
    expect(engine.getState().gold.white).toBe(15);
    expect(engine.getState().paidBribesUsed.white).toBe(3);
    expect(engine.getState().ply).toBe(3);
    expect(pieceAt(engine, 'a8')?.trueOwner).toBe('black');
  });

  it('does not count the free Phase 0 mole against the 3 paid bribes', () => {
    const engine = new GameEngine(createInitialState('mole-bribe-slot'));
    engine.submitMole('white', idAt(engine, 'b7'));
    engine.submitMole('black', idAt(engine, 'g2'));
    expect(engine.getState().paidBribesUsed.white).toBe(0);

    engine.applyTurn('white', {
      move: { from: sq('e2'), to: sq('e4') },
      secretAction: { type: 'BRIBE', targetPieceId: idAt(engine, 'a7') },
    });
    expect(engine.getState().paidBribesUsed.white).toBe(1);
    expect(countSleepers(engine.getState(), 'white')).toBe(2);
  });

  it('refuses to bribe royalty', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bq', square: 'd8', type: 'queen', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 50, black: 5 },
    });
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'bq' },
      }),
    ).toThrow(/royal-immunity/);
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'bk' },
      }),
    ).toThrow(/royal-immunity/);
    expect(engine.getState().gold.white).toBe(50);
  });

  it('cannot re-bribe a piece that is already secretly owned', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'own-spy', square: 'd5', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 20, black: 5 },
    });
    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'BRIBE', targetPieceId: 'own-spy' },
      }),
    ).toThrow(/already-compromised/);
  });

  it('declares a draw under the 50-move rule and resets the clock on pawn moves', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'br', square: 'a8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 101,
      gold: { white: 5, black: 5 },
      halfmoveClock: 99,
    });
    engine.applyTurn('white', { move: { from: sq('h1'), to: sq('h2') } });
    const state = engine.getState();
    expect(state.status).toBe('draw');
    expect(state.phase).toBe('finished');
    expect(state.drawReason).toBe('fifty-move');
    expect(state.endReason).toBe('fifty-move');

    const pawnEngine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
      halfmoveClock: 42,
    });
    pawnEngine.applyTurn('white', { move: { from: sq('a2'), to: sq('a3') } });
    expect(pawnEngine.getState().halfmoveClock).toBe(0);
  });

  it('ends the game with checkmate and skips income', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'wr', square: 'e1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'g8', type: 'king', color: 'black' },
        { id: 'bp-f', square: 'f7', type: 'pawn', color: 'black' },
        { id: 'bp-g', square: 'g7', type: 'pawn', color: 'black' },
        { id: 'bp-h', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 7,
      gold: { white: 5, black: 5 },
    });
    const report = engine.applyTurn('white', { move: { from: sq('e1'), to: sq('e8') } });
    expect(report.gameOver).toBe(true);
    expect(report.endReason).toBe('checkmate');
    expect(engine.getState().status).toBe('white-won');
    expect(engine.getState().gold.white).toBe(5); // no income
    expect(() => engine.applyTurn('black', { move: { from: sq('g8'), to: sq('g7') } })).toThrow(/not-playing/);
  });
});
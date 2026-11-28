import { describe, expect, it } from 'vitest';
import { GameEngine, createInitialState } from '../src';
import { engineFrom, idAt, pieceAt, sq } from './helpers';

describe('bribery fuse', () => {
  it('blocks activating a piece on its bribe turn', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bn', square: 'b8', type: 'knight', color: 'black', trueOwner: 'white', bribedOnTurn: 2 },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 0, black: 0 },
    });

    expect(() => engine.applyTurn('white', { move: { from: sq('b8'), to: sq('c6') } })).toThrow(/fuse-active/);
    expect(pieceAt(engine, 'b8')?.apparentColor).toBe('black');
    expect(pieceAt(engine, 'b8')?.isRevealed).toBe(false);
    expect(pieceAt(engine, 'b8')?.trueOwner).toBe('white');
  });

  it('allows activation once a full opponent turn has elapsed', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bn', square: 'b8', type: 'knight', color: 'black', trueOwner: 'white', bribedOnTurn: 3 },
      ],
      turn: 'white',
      ply: 5,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('b8'), to: sq('c6') } });
    expect(pieceAt(engine, 'c6')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'c6')?.isRevealed).toBe(true);
  });
});

describe('phase 0 moles', () => {
  it('lets a pre-game mole activate on turn 1 and keeps it dormant until then', () => {
    const engine = new GameEngine(createInitialState('mole-flow'));

    engine.submitMole('white', idAt(engine, 'b7'));
    expect(engine.getState().phase).toBe('mole-selection');
    engine.submitMole('black', idAt(engine, 'g2'));
    expect(engine.getState().phase).toBe('playing');
    expect(engine.getState().ply).toBe(1);
    expect(engine.getState().gold).toEqual({ white: 5, black: 5 });

    // White turn 1: normal move plus a bribe of Black's a7 pawn.
    engine.applyTurn('white', {
      move: { from: sq('e2'), to: sq('e4') },
      secretAction: { type: 'BRIBE', targetPieceId: idAt(engine, 'a7') },
    });
    expect(pieceAt(engine, 'a7')?.trueOwner).toBe('white');
    expect(pieceAt(engine, 'a7')?.bribedOnTurn).toBe(1);
    expect(engine.getState().gold.white).toBe(3);

    // The victim can move the dormant traitor as if it were its own pawn.
    engine.applyTurn('black', { move: { from: sq('a7'), to: sq('a6') } });
    expect(pieceAt(engine, 'a6')?.apparentColor).toBe('black');
    expect(pieceAt(engine, 'a6')?.trueOwner).toBe('white');
    expect(pieceAt(engine, 'a6')?.isRevealed).toBe(false);

    // Black's view sees nothing: no spy marker, no bribe log.
    const blackView = engine.sanitize('black');
    expect(blackView.board[sq('a6')]?.secretlyOwned).toBe(false);
    expect(blackView.log.some((entry) => entry.kind === 'bribe')).toBe(false);

    // White turn 2 (ply 3): the fuse has expired, and the mole may act on ply 1.
    engine.applyTurn('white', { move: { from: sq('a6'), to: sq('a7') } });
    expect(pieceAt(engine, 'a7')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'a7')?.isRevealed).toBe(true);
    expect(pieceAt(engine, 'a7')?.canBeBribed).toBe(false);
  });

  it('starts White at ply 1 only after both moles lock, and moles are free', () => {
    const engine = new GameEngine(createInitialState('mole-lock'));
    const blackPawn = engine.getState().board[sq('d7')]!;
    const whitePawn = engine.getState().board[sq('d2')]!;

    expect(() => engine.submitMole('white', whitePawn.id)).toThrow(/invalid-mole-target/);
    expect(() => engine.submitMole('white', engine.getState().board[sq('b8')]!.id)).toThrow(/invalid-mole-target/);

    engine.submitMole('white', blackPawn.id);
    expect(() => engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e4') } })).toThrow(/not-playing/);

    engine.submitMole('black', whitePawn.id);
    expect(engine.getState().gold).toEqual({ white: 5, black: 5 });
    expect(engine.getState().status).toBe('active');
    expect(() => engine.submitMole('black', whitePawn.id)).toThrow(/not-mole-phase/);
  });
});

describe('home-rank pawn restriction', () => {
  it('keeps a d7 mole dormant until Black advances it off the home rank', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'd7', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1, hasMoved: false },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    // No activation moves are advertised and a direct attempt is rejected,
    // preventing an instant d8 promotion / back-rank strike.
    expect(engine.legalMoves('white').filter((move) => move.from === sq('d7'))).toEqual([]);
    expect(() =>
      engine.applyTurn('white', { move: { from: sq('d7'), to: sq('d8'), promotion: 'queen' } }),
    ).toThrow(/home-rank-pawn/);
    expect(pieceAt(engine, 'd7')?.isRevealed).toBe(false);
    expect(pieceAt(engine, 'd7')?.apparentColor).toBe('black');

    // White still has a normal turn, then the apparent owner advances the mole.
    engine.applyTurn('white', { move: { from: sq('e1'), to: sq('e2') } });
    engine.applyTurn('black', { move: { from: sq('d7'), to: sq('d6') } });
    expect(pieceAt(engine, 'd6')?.apparentColor).toBe('black');
    expect(pieceAt(engine, 'd6')?.isRevealed).toBe(false);
    expect(pieceAt(engine, 'd6')?.trueOwner).toBe('white');

    // Now the briber may reveal it normally.
    engine.applyTurn('white', { move: { from: sq('d6'), to: sq('d7') } });
    expect(pieceAt(engine, 'd7')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'd7')?.isRevealed).toBe(true);
  });

  it('blocks an e7 mole even after the fuse has long expired', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'e7', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: 1 },
      ],
      turn: 'white',
      ply: 5,
      gold: { white: 0, black: 0 },
    });

    expect(engine.legalMoves('white').filter((move) => move.from === sq('e7'))).toEqual([]);
    expect(() => engine.applyTurn('white', { move: { from: sq('e7'), to: sq('e6') } })).toThrow(/home-rank-pawn/);
  });
});
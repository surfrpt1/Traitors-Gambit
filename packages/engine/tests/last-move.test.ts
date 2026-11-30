import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src';
import { engineFrom, sq } from './helpers';

describe('public lastMove', () => {
  it('starts null in the master state and in every sanitized view', () => {
    const state = createInitialState('lm');
    expect(state.lastMove).toBeNull();

    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
    });
    expect(engine.sanitize('white').lastMove).toBeNull();
    expect(engine.sanitize('black').lastMove).toBeNull();
  });

  it('records a quiet move and publishes it to both seats', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wp', square: 'e2', type: 'pawn', color: 'white', hasMoved: false },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e4') } });

    const expected = {
      ply: 1,
      actor: 'white',
      from: sq('e2'),
      to: sq('e4'),
      pieceType: 'pawn',
      capturedType: null,
      promotion: null,
      isBetrayal: false,
      isCastle: false,
      gaveCheck: false,
      gaveCheckmate: false,
    };
    expect(engine.getState().lastMove).toEqual(expected);
    expect(engine.sanitize('white').lastMove).toEqual(expected);
    expect(engine.sanitize('black').lastMove).toEqual(expected);
  });

  it('reports the captured piece type for a capture', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'a1', type: 'rook', color: 'white' },
        { id: 'bp', square: 'a3', type: 'pawn', color: 'black' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('a1'), to: sq('a3') } });

    const lastMove = engine.sanitize('white').lastMove;
    expect(lastMove?.pieceType).toBe('rook');
    expect(lastMove?.capturedType).toBe('pawn');
    expect(lastMove?.from).toBe(sq('a1'));
    expect(lastMove?.to).toBe(sq('a3'));
  });

  it('flags castling without treating the rook hop as a capture', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('e1'), to: sq('g1') } });

    const lastMove = engine.sanitize('black').lastMove;
    expect(lastMove?.isCastle).toBe(true);
    expect(lastMove?.pieceType).toBe('king');
    expect(lastMove?.capturedType).toBeNull();
    expect(lastMove?.from).toBe(sq('e1'));
    expect(lastMove?.to).toBe(sq('g1'));
  });

  it('records the promoted piece while keeping the pawn as the mover', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wp', square: 'g7', type: 'pawn', color: 'white' },
        { id: 'bk', square: 'a8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('g7'), to: sq('g8'), promotion: 'queen' } });

    const lastMove = engine.sanitize('white').lastMove;
    expect(lastMove?.pieceType).toBe('pawn');
    expect(lastMove?.promotion).toBe('queen');
    expect(lastMove?.isBetrayal).toBe(false);
  });

  it('flags a betrayal and names the side it joined as the actor', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'spy-rook', square: 'h8', type: 'rook', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('h8'), to: sq('g8') } });

    const lastMove = engine.sanitize('black').lastMove;
    expect(lastMove?.isBetrayal).toBe(true);
    expect(lastMove?.actor).toBe('white');
    expect(lastMove?.pieceType).toBe('rook');
    expect(lastMove?.from).toBe(sq('h8'));
    expect(lastMove?.to).toBe(sq('g8'));
  });

  it('persists after the reply until the next move replaces it', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wp', square: 'e2', type: 'pawn', color: 'white', hasMoved: false },
        { id: 'bp', square: 'e7', type: 'pawn', color: 'black', hasMoved: false },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e4') } });
    // Reading state again changes nothing: the highlight survives redraws.
    expect(engine.sanitize('white').lastMove).toMatchObject({ actor: 'white', ply: 1 });

    engine.applyTurn('black', { move: { from: sq('e7'), to: sq('e5') } });
    expect(engine.sanitize('white').lastMove).toMatchObject({
      actor: 'black',
      ply: 2,
      from: sq('e7'),
      to: sq('e5'),
    });
  });
});
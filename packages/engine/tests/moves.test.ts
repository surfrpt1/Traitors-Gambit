import { describe, expect, it } from 'vitest';
import { generateMoves } from '../src';
import { engineFrom, pieceAt, sq } from './helpers';

describe('standard move rules (no check detection)', () => {
  it('executes en passant and resets the half-move clock', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'e5', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'd7', type: 'pawn', color: 'black', hasMoved: false },
      ],
      turn: 'black',
      ply: 2,
      gold: { white: 5, black: 5 },
      halfmoveClock: 30,
    });

    engine.applyTurn('black', { move: { from: sq('d7'), to: sq('d5') } });
    expect(engine.getState().enPassantTarget).toBe(sq('d6'));

    engine.applyTurn('white', { move: { from: sq('e5'), to: sq('d6') } });
    expect(pieceAt(engine, 'd5')).toBeNull();
    expect(pieceAt(engine, 'd6')?.apparentColor).toBe('white');
    expect(engine.getState().halfmoveClock).toBe(0);
    expect(engine.getState().gold.white).toBe(6); // 5 + 1 pawn bounty, no passive income
  });

  it('blocks a double push through an occupied square', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'e2', type: 'pawn', color: 'white', hasMoved: false },
        { id: 'bn', square: 'e3', type: 'knight', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    expect(engine.legalMoves('white').filter((move) => move.from === sq('e2'))).toEqual([]);
    expect(() => engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e4') } })).toThrow(/illegal-move/);
  });

  it('offers all four promotions on the last rank', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a7', type: 'pawn', color: 'white' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    const options = generateMoves(engine.getState(), sq('a7'), 'white');
    expect(options.map((option) => option.promotion).sort()).toEqual(['bishop', 'knight', 'queen', 'rook']);
    expect(() => engine.applyTurn('white', { move: { from: sq('a7'), to: sq('a8') } })).toThrow(/illegal-move/);
    engine.applyTurn('white', { move: { from: sq('a7'), to: sq('a8'), promotion: 'knight' } });
    expect(pieceAt(engine, 'a8')?.type).toBe('knight');
  });

  it('refuses to move an opponent’s normal piece or capture your own', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wr', square: 'a1', type: 'rook', color: 'white' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'br', square: 'a8', type: 'rook', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    expect(() => engine.applyTurn('white', { move: { from: sq('a8'), to: sq('a7') } })).toThrow(/not-your-piece/);
    expect(() => engine.applyTurn('white', { move: { from: sq('a1'), to: sq('a2') } })).toThrow(/illegal-move/);
  });

  it('blocks castling through an occupied path', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'wn', square: 'f1', type: 'knight', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    expect(engine.legalMoves('white').some((move) => move.from === sq('e1') && move.to === sq('g1'))).toBe(false);
    expect(() => engine.applyTurn('white', { move: { from: sq('e1'), to: sq('g1') } })).toThrow(/illegal-move/);
  });

  it('advertises sleeper moves with the flipped, revealed pawn rules', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        // Black-appearing spy on White's start rank that has never moved.
        { id: 'spy', square: 'e2', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1, hasMoved: false },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 0, black: 0 },
    });

    // Revealed pawns never double-step, so only e3 is offered (not the
    // pre-flip black move e1 or a white double-step to e4).
    const moves = engine.legalMoves('white').filter((move) => move.from === sq('e2'));
    expect(moves.map((move) => move.to)).toEqual([sq('e3')]);

    expect(() => engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e4') } })).toThrow(/illegal-move/);
    engine.applyTurn('white', { move: { from: sq('e2'), to: sq('e3') } });
    expect(pieceAt(engine, 'e3')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'e3')?.isRevealed).toBe(true);
  });
});
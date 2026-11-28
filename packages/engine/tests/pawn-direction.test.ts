import { describe, expect, it } from 'vitest';
import { engineFrom, pieceAt, sq } from './helpers';

describe('flipped pawn direction', () => {
  it('moves toward its former King once revealed', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'mole', square: 'd4', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 5 },
    });

    // A black pawn would step to d3; the revealed white pawn must step to d5.
    engine.applyTurn('white', { move: { from: sq('d4'), to: sq('d5') } });
    expect(pieceAt(engine, 'd5')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'd3')).toBeNull();

    engine.applyTurn('black', { move: { from: sq('h7'), to: sq('h6') } });
    engine.applyTurn('white', { move: { from: sq('d5'), to: sq('d6') } });
    expect(pieceAt(engine, 'd6')?.apparentColor).toBe('white');
  });

  it('captures diagonally in its new forward direction', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'traitor', square: 'd5', type: 'pawn', color: 'white', isRevealed: true },
        { id: 'bp', square: 'e6', type: 'pawn', color: 'black' },
        { id: 'bp2', square: 'c6', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 0, black: 5 },
    });

    const moves = engine.legalMoves('white').filter((move) => move.from === sq('d5'));
    const targets = moves.map((move) => move.to);
    expect(targets).toContain(sq('e6'));
    // Cannot capture backwards (toward its old side).
    expect(targets).not.toContain(sq('c4'));

    engine.applyTurn('white', { move: { from: sq('d5'), to: sq('e6') } });
    expect(pieceAt(engine, 'e6')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'e6')?.type).toBe('pawn');
  });

  it('never double-steps after being revealed', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'traitor', square: 'd2', type: 'pawn', color: 'white', isRevealed: true, hasMoved: false },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 0, black: 0 },
    });

    const moves = engine.legalMoves('white').filter((move) => move.from === sq('d2'));
    expect(moves.map((move) => move.to)).toEqual([sq('d3')]);
  });

  it('lets the victim double-step a dormant sleeper as a normal pawn', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'victim-pawn', square: 'e7', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1, hasMoved: false },
      ],
      turn: 'black',
      ply: 2,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('black', { move: { from: sq('e7'), to: sq('e5') } });
    expect(pieceAt(engine, 'e5')?.apparentColor).toBe('black');
    expect(pieceAt(engine, 'e5')?.isRevealed).toBe(false);
    expect(engine.getState().enPassantTarget).toBe(sq('e6'));
  });
});
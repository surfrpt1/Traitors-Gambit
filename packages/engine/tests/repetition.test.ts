import { describe, expect, it } from 'vitest';
import { publicPositionKey } from '../src';
import { engineFrom, sq } from './helpers';

/**
 * A quiet three-piece position (the knight keeps it out of insufficient
 * material). Castling is already gone so a cycle of King steps returns to the
 * exact public position that the testkit seeded with a count of 1.
 */
function quietKingPosition() {
  return engineFrom({
    pieces: [
      { id: 'wk', square: 'a1', type: 'king', color: 'white' },
      { id: 'wn', square: 'h1', type: 'knight', color: 'white' },
      { id: 'bk', square: 'h8', type: 'king', color: 'black' },
    ],
    turn: 'white',
    ply: 1,
    castling: {
      white: { kingSide: false, queenSide: false },
      black: { kingSide: false, queenSide: false },
    },
  });
}

const CYCLE: ReadonlyArray<readonly ['white' | 'black', string, string]> = [
  ['white', 'a1', 'b1'],
  ['black', 'h8', 'h7'],
  ['white', 'b1', 'a1'],
  ['black', 'h7', 'h8'],
];

describe('threefold repetition', () => {
  it('ends in a draw once the same public position occurs a third time', () => {
    const engine = quietKingPosition();
    for (let cycle = 0; cycle < 2; cycle += 1) {
      for (const [color, from, to] of CYCLE) {
        if (engine.getState().phase !== 'playing') break;
        engine.applyTurn(color, { move: { from: sq(from), to: sq(to) } });
      }
    }

    const state = engine.getState();
    expect(state.status).toBe('draw');
    expect(state.winner).toBeNull();
    expect(state.drawReason).toBe('threefold-repetition');
    expect(state.endReason).toBe('threefold-repetition');
    expect(state.log.at(-1)).toMatchObject({
      kind: 'draw',
      visibility: 'public',
      text: 'Draw by threefold repetition.',
    });
  });

  it('keys only apparent colours, so hidden ownership never changes the key', () => {
    const base = quietKingPosition().getState();
    const key = publicPositionKey(base);

    const withSpy = quietKingPosition().getState();
    const knight = withSpy.board.find((piece) => piece?.type === 'knight');
    if (!knight) throw new Error('missing knight');
    knight.trueOwner = 'black';

    expect(publicPositionKey(withSpy)).toBe(key);
  });

  it('never exposes positionCounts on a sanitized view', () => {
    const engine = quietKingPosition();
    expect('positionCounts' in engine.sanitize('white')).toBe(false);
    expect('positionCounts' in engine.sanitize('black')).toBe(false);
  });
});

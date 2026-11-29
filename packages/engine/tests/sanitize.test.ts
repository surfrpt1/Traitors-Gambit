import { describe, expect, it } from 'vitest';
import { engineFrom, sq } from './helpers';

function build() {
  return engineFrom({
    pieces: [
      { id: 'wk', square: 'e1', type: 'king', color: 'white' },
      { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      // A loyal pawn the viewer plainly owns.
      { id: 'w-pawn-a2', square: 'a2', type: 'pawn', color: 'white' },
      // White's sleeper inside Black's camp (pre-game mole), off the home rank.
      { id: 'b-pawn-d5', square: 'd5', type: 'pawn', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
      // Black's sleeper inside White's camp (pre-game mole).
      { id: 'w-pawn-d2', square: 'd2', type: 'pawn', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
      { id: 'b-knight-g8', square: 'g8', type: 'knight', color: 'black' },
    ],
    gold: { white: 9, black: 13 },
    paidBribesUsed: { white: 2, black: 1 },
    moles: { white: 'b-pawn-d5', black: 'w-pawn-d2' },
    log: [
      {
        ply: 0,
        kind: 'game-start',
        actor: 'white',
        text: 'Both moles are in place. White to move.',
        visibility: 'public',
      },
      {
        ply: 1,
        kind: 'audit-failure',
        actor: 'white',
        text: 'Audit on g1 found no traitor',
        visibility: 'private',
        privateTo: 'white',
      },
      {
        ply: 1,
        kind: 'bribe',
        actor: 'white',
        text: 'Bribed a knight on g8 for 7 gold',
        visibility: 'private',
        privateTo: 'white',
      },
    ],
  });
}

describe('sanitizeStateForPlayer', () => {
  it('never exposes opponent gold', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    expect(white.yourGold).toBe(9);
    expect(black.yourGold).toBe(13);
    expect('gold' in white).toBe(false);
    expect('gold' in black).toBe(false);
    expect(JSON.stringify(white)).not.toMatch(/"gold"/);
  });

  it('strips trueOwner and bribedOnTurn from every board piece', () => {
    const engine = build();
    const white = engine.sanitize('white');
    for (const piece of white.board) {
      if (!piece) continue;
      expect(Object.keys(piece).sort()).toEqual([
        'apparentColor',
        'canBeBribed',
        'id',
        'isRevealed',
        'secretlyOwned',
        'type',
      ]);
    }
    expect(JSON.stringify(white)).not.toMatch(/trueOwner|bribedOnTurn/);
  });

  it('marks secretlyOwned only for the viewer’s unrevealed enemy-appearing spies', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    // White's spy sits in Black's camp wearing black.
    expect(white.board[sq('d5')]?.secretlyOwned).toBe(true);
    expect(white.board[sq('d2')]?.secretlyOwned).toBe(false);
    expect(white.board[sq('g8')]?.secretlyOwned).toBe(false);

    expect(black.board[sq('d2')]?.secretlyOwned).toBe(true);
    expect(black.board[sq('d5')]?.secretlyOwned).toBe(false);
  });

  it('never flags the viewer’s own loyal pieces as secretly owned', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    // Own king, own plain pawn, and own loyal knight must all read false.
    expect(white.board[sq('e1')]?.secretlyOwned).toBe(false);
    expect(white.board[sq('a2')]?.secretlyOwned).toBe(false);
    expect(black.board[sq('e8')]?.secretlyOwned).toBe(false);
    expect(black.board[sq('g8')]?.secretlyOwned).toBe(false);

    // The invariant holds for every piece: an apparently-own piece is never a
    // "secret", so an enemy bribe can't be inferred by the flag flipping.
    for (const [view, playerColor] of [
      [white, 'white'],
      [black, 'black'],
    ] as const) {
      for (const piece of view.board) {
        if (!piece) continue;
        if (piece.apparentColor === playerColor) {
          expect(piece.secretlyOwned).toBe(false);
        }
        if (piece.isRevealed) {
          expect(piece.secretlyOwned).toBe(false);
        }
      }
    }
  });

  it('reports the viewer’s sleeper count but never the opponent’s', () => {
    const white = build().sanitize('white');
    expect(white.yourSleeperCount).toBe(1);
    expect(white.sleeperCap).toBe(2);
    expect(JSON.stringify(white)).not.toContain('opponentSleeper');
  });

  it('hides private bribes and failed audits from the opponent log', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    expect(white.log.map((entry) => entry.kind)).toEqual(expect.arrayContaining(['bribe', 'audit-failure']));
    expect(black.log.map((entry) => entry.kind)).toEqual(['game-start']);
    expect(JSON.stringify(black)).not.toMatch(/Bribed a |found no traitor|privateTo/);
  });

  it('exposes only booleans for mole locking, never the chosen piece', () => {
    const black = build().sanitize('black');
    expect(black.moleLocked).toEqual({ you: true, opponent: true });
    expect(JSON.stringify(black)).not.toContain('"moles"');
  });

  it('exposes the viewer’s bribe budget and caps but never the opponent’s', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    expect(white.yourPaidBribesUsed).toBe(2);
    expect(white.maxPaidBribes).toBe(3);
    expect(white.maxGold).toBe(15);
    expect(black.yourPaidBribesUsed).toBe(1);
    expect(black.maxPaidBribes).toBe(3);
    expect(black.maxGold).toBe(15);

    expect(JSON.stringify(white)).not.toContain('"paidBribesUsed"');
    expect(JSON.stringify(black)).not.toContain('"paidBribesUsed"');
    expect('paidBribesUsed' in white).toBe(false);
    expect('gold' in white).toBe(false);
  });

  it('offers activation moves to the briber only for their own ready sleeper', () => {
    const engine = build();
    const white = engine.sanitize('white');
    const black = engine.sanitize('black');

    const whiteFromD5 = white.legalMoves.filter((move) => move.from === sq('d5'));
    expect(whiteFromD5.length).toBeGreaterThan(0);
    // Black must not get moves for White's spy.
    const blackFromD5 = black.legalMoves.filter((move) => move.from === sq('d5'));
    expect(blackFromD5).toEqual([]);
  });
});
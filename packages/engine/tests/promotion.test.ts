import { describe, expect, it } from 'vitest';
import { engineFrom, pieceAt, sq } from './helpers';

function promotionSetup() {
  return engineFrom({
    pieces: [
      { id: 'wk', square: 'a1', type: 'king', color: 'white' },
      { id: 'bk', square: 'e8', type: 'king', color: 'black' },
      // A white-appearing pawn secretly owned by Black.
      { id: 'spy-pawn', square: 'b7', type: 'pawn', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
      { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
    ],
    turn: 'white',
    ply: 5,
    gold: { white: 6, black: 6 },
  });
}

describe('promotion of a bribed pawn', () => {
  it('breaks the bribe when promoted to Queen (royal immunity)', () => {
    const engine = promotionSetup();
    engine.applyTurn('white', { move: { from: sq('b7'), to: sq('b8'), promotion: 'queen' } });

    const queen = pieceAt(engine, 'b8');
    expect(queen?.type).toBe('queen');
    expect(queen?.apparentColor).toBe('white');
    expect(queen?.trueOwner).toBe('white');
    expect(queen?.isRevealed).toBe(false);
    expect(queen?.canBeBribed).toBe(false);

    const blackView = engine.sanitize('black');
    expect(blackView.board[sq('b8')]?.secretlyOwned).toBe(false);
    expect(blackView.yourSleeperCount).toBe(0);
  });

  it('keeps secret ownership when promoted to a Rook', () => {
    const engine = promotionSetup();
    engine.applyTurn('white', { move: { from: sq('b7'), to: sq('b8'), promotion: 'rook' } });

    const rook = pieceAt(engine, 'b8');
    expect(rook?.type).toBe('rook');
    expect(rook?.apparentColor).toBe('white');
    expect(rook?.trueOwner).toBe('black');
    expect(rook?.isRevealed).toBe(false);

    const blackView = engine.sanitize('black');
    expect(blackView.board[sq('b8')]?.secretlyOwned).toBe(true);
    expect(blackView.yourSleeperCount).toBe(1);
    // White (the promoter) must not see it as their spy.
    expect(engine.sanitize('white').board[sq('b8')]?.secretlyOwned).toBe(false);
  });

  it('keeps secret ownership when promoted to a Knight', () => {
    const engine = promotionSetup();
    engine.applyTurn('white', { move: { from: sq('b7'), to: sq('b8'), promotion: 'knight' } });
    expect(pieceAt(engine, 'b8')?.trueOwner).toBe('black');
  });

  it('keeps secret ownership when promoted to a Bishop', () => {
    const engine = promotionSetup();
    engine.applyTurn('white', { move: { from: sq('b7'), to: sq('b8'), promotion: 'bishop' } });
    expect(pieceAt(engine, 'b8')?.trueOwner).toBe('black');
  });
});

describe('royal immunity on promotion', () => {
  function loyalPawnEngine() {
    return engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wp', square: 'a7', type: 'pawn', color: 'white' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });
  }

  it('makes a loyal pawn non-bribable when promoted to Queen', () => {
    const engine = loyalPawnEngine();
    engine.applyTurn('white', { move: { from: sq('a7'), to: sq('a8'), promotion: 'queen' } });

    const queen = pieceAt(engine, 'a8');
    expect(queen?.type).toBe('queen');
    expect(queen?.trueOwner).toBe('white');
    expect(queen?.isRevealed).toBe(false);
    expect(queen?.canBeBribed).toBe(false);
  });

  it('leaves a loyal pawn bribable when promoted to Rook', () => {
    const engine = loyalPawnEngine();
    engine.applyTurn('white', { move: { from: sq('a7'), to: sq('a8'), promotion: 'rook' } });
    expect(pieceAt(engine, 'a8')?.canBeBribed).toBe(true);
  });
});
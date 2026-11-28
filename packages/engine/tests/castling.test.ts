import { describe, expect, it } from 'vitest';
import { engineFrom, logKinds, pieceAt, sq } from './helpers';

describe('castling with a bribed rook', () => {
  it('relocates the sleeper rook without revealing it and without a betrayal log', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'spy-rook', square: 'h1', type: 'rook', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
        { id: 'wr', square: 'a1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'br', square: 'a8', type: 'rook', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('e1'), to: sq('g1') } });

    expect(pieceAt(engine, 'g1')?.type).toBe('king');
    const rook = pieceAt(engine, 'f1');
    expect(rook?.type).toBe('rook');
    expect(rook?.trueOwner).toBe('black');
    expect(rook?.apparentColor).toBe('white');
    expect(rook?.isRevealed).toBe(false);
    expect(rook?.canBeBribed).toBe(true);
    expect(pieceAt(engine, 'h1')).toBeNull();

    expect(engine.getState().castling.white).toEqual({ kingSide: false, queenSide: false });

    const kinds = logKinds(engine);
    expect(kinds).toContain('castle');
    expect(kinds).not.toContain('betrayal');
    expect(engine.getState().log.some((entry) => /Betrayal/i.test(entry.text))).toBe(false);

    const whiteView = engine.sanitize('white');
    const blackView = engine.sanitize('black');
    expect(whiteView.board[sq('f1')]?.secretlyOwned).toBe(false);
    expect(blackView.board[sq('f1')]?.secretlyOwned).toBe(true);
    expect(blackView.board[sq('f1')]?.apparentColor).toBe('white');
    // The castling rook's true owner must not be inferable from the log.
    expect(blackView.log.some((entry) => /betray/i.test(entry.text))).toBe(false);
  });

  it('keeps the spy rook dormant and activatable on the briber’s next turn', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'f1', type: 'king', color: 'white' },
        { id: 'spy-rook', square: 'g1', type: 'rook', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'black',
      ply: 2,
      gold: { white: 0, black: 0 },
    });

    const moves = engine.sanitize('black').legalMoves.filter((move) => move.from === sq('g1'));
    expect(moves.length).toBeGreaterThan(0);
    // White must not be offered moves for Black's spy.
    expect(engine.sanitize('white').legalMoves.filter((move) => move.from === sq('g1'))).toEqual([]);
  });
});

describe('castling rights are keyed to the corner square', () => {
  it('revokes the former owner’s right when a spy rook betrays off its corner', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'spy-rook', square: 'h8', type: 'rook', color: 'black', trueOwner: 'white', bribedOnTurn: -1 },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
      gold: { white: 0, black: 0 },
    });

    engine.applyTurn('white', { move: { from: sq('h8'), to: sq('g8') } });

    expect(pieceAt(engine, 'g8')?.apparentColor).toBe('white');
    expect(pieceAt(engine, 'g8')?.isRevealed).toBe(true);
    // Black's kingside rook has left h8, so Black loses kingside castling.
    expect(engine.getState().castling.black).toEqual({ kingSide: false, queenSide: true });
    // White's own rights are untouched.
    expect(engine.getState().castling.white).toEqual({ kingSide: true, queenSide: true });
  });

  it('revokes the right when a corner rook spy is executed by an audit', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'spy-rook', square: 'h1', type: 'rook', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
        { id: 'wn', square: 'b1', type: 'knight', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 5, black: 5 },
    });

    const report = engine.applyTurn('white', {
      move: { from: sq('b1'), to: sq('c3') },
      secretAction: { type: 'AUDIT', targetPieceId: 'spy-rook' },
    });

    expect(report.auditResult).toBe('traitor-executed');
    expect(pieceAt(engine, 'h1')).toBeNull();
    expect(engine.getState().castling.white).toEqual({ kingSide: false, queenSide: true });
    expect(engine.getState().castling.black).toEqual({ kingSide: true, queenSide: true });
  });
});
import { describe, expect, it } from 'vitest';
import { engineFrom, pieceAt, sq } from './helpers';

describe('loyalty audit', () => {
  it('exposes and executes a traitor, confiscates +6, and announces it publicly', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wn', square: 'g1', type: 'knight', color: 'white' },
        { id: 'spy', square: 'c3', type: 'knight', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 6, black: 5 },
    });

    const report = engine.applyTurn('white', {
      move: { from: sq('g1'), to: sq('f3') },
      secretAction: { type: 'AUDIT', targetPieceId: 'spy' },
    });

    expect(report.auditResult).toBe('traitor-executed');
    expect(pieceAt(engine, 'c3')).toBeNull();
    // 6 - 4 audit cost + 6 confiscated assets, no passive income
    expect(engine.getState().gold.white).toBe(8);
    expect(engine.getState().halfmoveClock).toBe(0);
    expect(engine.getState().log.some((entry) => /confiscat/i.test(entry.text))).toBe(true);

    const whiteView = engine.sanitize('white');
    const blackView = engine.sanitize('black');
    expect(whiteView.log.some((entry) => entry.kind === 'audit-success')).toBe(true);
    expect(blackView.log.some((entry) => entry.kind === 'audit-success')).toBe(true);
    expect(blackView.yourSleeperCount).toBe(0);
  });

  it('clamps the audit confiscation at the 15-gold treasury cap', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wn', square: 'g1', type: 'knight', color: 'white' },
        { id: 'spy', square: 'c3', type: 'knight', color: 'white', trueOwner: 'black', bribedOnTurn: -1 },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 15, black: 5 },
    });

    engine.applyTurn('white', {
      move: { from: sq('g1'), to: sq('f3') },
      secretAction: { type: 'AUDIT', targetPieceId: 'spy' },
    });

    expect(pieceAt(engine, 'c3')).toBeNull();
    expect(engine.getState().gold.white).toBe(15); // 15 - 4 + 6 caps at 15
  });

  it('silently wastes 4 gold on a loyal piece and notifies nobody', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wn', square: 'c3', type: 'knight', color: 'white' },
        { id: 'wr', square: 'a1', type: 'rook', color: 'white' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 6, black: 5 },
    });

    const report = engine.applyTurn('white', {
      move: { from: sq('c3'), to: sq('d5') },
      secretAction: { type: 'AUDIT', targetPieceId: 'wr' },
    });

    expect(report.auditResult).toBe('loyal');
    expect(pieceAt(engine, 'a1')?.type).toBe('rook');
    expect(engine.getState().status).toBe('active');
    // 6 - 4 audit cost, no income
    expect(engine.getState().gold.white).toBe(2);

    const whiteView = engine.sanitize('white');
    const blackView = engine.sanitize('black');
    expect(whiteView.log.some((entry) => entry.kind === 'audit-failure')).toBe(true);
    expect(blackView.log.some((entry) => entry.kind === 'audit-failure')).toBe(false);
    expect(JSON.stringify(blackView)).not.toMatch(/audit|Audit/);
  });

  it('rejects auditing royalty or opponent pieces atomically', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'wq', square: 'd1', type: 'queen', color: 'white' },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 5, black: 5 },
    });

    const move = { move: { from: sq('a2'), to: sq('a3') } };
    expect(() =>
      engine.applyTurn('white', { ...move, secretAction: { type: 'AUDIT', targetPieceId: 'wk' } }),
    ).toThrow(/royal-immunity/);
    expect(() =>
      engine.applyTurn('white', { ...move, secretAction: { type: 'AUDIT', targetPieceId: 'wq' } }),
    ).toThrow(/royal-immunity/);
    expect(() =>
      engine.applyTurn('white', { ...move, secretAction: { type: 'AUDIT', targetPieceId: 'bp' } }),
    ).toThrow(/not-your-apparent-piece/);
    expect(() =>
      engine.applyTurn('white', { ...move, secretAction: { type: 'AUDIT', targetPieceId: 'nope' } }),
    ).toThrow(/no-such-piece/);

    expect(engine.getState().gold.white).toBe(5);
    expect(engine.getState().ply).toBe(3);
    expect(pieceAt(engine, 'a2')?.type).toBe('pawn');
  });

  it('rejects auditing a publicly revealed or non-bribable piece', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'e1', type: 'king', color: 'white' },
        { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        { id: 'revealed', square: 'c3', type: 'knight', color: 'white', isRevealed: true, canBeBribed: false },
        { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        { id: 'bp', square: 'h7', type: 'pawn', color: 'black' },
      ],
      turn: 'white',
      ply: 3,
      gold: { white: 5, black: 5 },
    });

    expect(() =>
      engine.applyTurn('white', {
        move: { from: sq('a2'), to: sq('a3') },
        secretAction: { type: 'AUDIT', targetPieceId: 'revealed' },
      }),
    ).toThrow(/not-auditable/);

    // Atomic: the whole turn rolled back.
    expect(pieceAt(engine, 'c3')?.type).toBe('knight');
    expect(pieceAt(engine, 'a2')?.type).toBe('pawn');
    expect(engine.getState().gold.white).toBe(5);
    expect(engine.getState().ply).toBe(3);
  });
});
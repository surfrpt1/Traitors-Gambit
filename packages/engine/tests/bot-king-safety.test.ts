import { describe, expect, it } from 'vitest';
import { chooseBotTurn, type BotDifficulty, type PositionSpec } from '../src';
import { engineFrom, sq } from './helpers';

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIFFICULTIES: BotDifficulty[] = ['casual', 'tactical'];
const ITERATIONS = 20;

function viewOf(spec: PositionSpec, color: 'white' | 'black') {
  const engine = engineFrom(spec);
  return engine.sanitize(color);
}

describe('bot king survival', () => {
  it('always leaves an attacked rank so a h1 rook cannot take the d1 king', () => {
    const view = viewOf(
      {
        pieces: [
          { id: 'wk', square: 'd1', type: 'king', color: 'white' },
          { id: 'bk', square: 'e8', type: 'king', color: 'black' },
          { id: 'br', square: 'h1', type: 'rook', color: 'black' },
          // An unrelated pawn the bot must not push while its king is hanging.
          { id: 'wp', square: 'a2', type: 'pawn', color: 'white' },
        ],
        turn: 'white',
        ply: 3,
        gold: { white: 0, black: 0 },
      },
      'white',
    );

    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= ITERATIONS; seed += 1) {
        const payload = chooseBotTurn(view, difficulty, mulberry32(seed));
        expect(payload.move.from, `${difficulty} seed ${seed}: king must escape`).toBe(sq('d1'));
        expect(Math.floor(payload.move.to / 8), `${difficulty} seed ${seed}: stay off rank 1`).not.toBe(0);
      }
    }
  });

  it('never steps onto a queen-attacked square when a safe square exists', () => {
    const view = viewOf(
      {
        pieces: [
          { id: 'wk', square: 'f2', type: 'king', color: 'white' },
          { id: 'bq', square: 'g2', type: 'queen', color: 'black' },
          { id: 'bk', square: 'e8', type: 'king', color: 'black' },
        ],
        turn: 'white',
        ply: 3,
        gold: { white: 0, black: 0 },
      },
      'white',
    );

    // g1/g3/f1/f3/e2/f2 are covered by the queen; e1 and e3 are safe, and the
    // queen itself is undefended so capturing it on g2 is also safe.
    const safeTargets = new Set([sq('e1'), sq('e3'), sq('g2')]);

    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= ITERATIONS; seed += 1) {
        const payload = chooseBotTurn(view, difficulty, mulberry32(seed));
        expect(payload.move.to, `${difficulty} seed ${seed}: never g1`).not.toBe(sq('g1'));
        expect(safeTargets.has(payload.move.to), `${difficulty} seed ${seed}: unsafe king square`).toBe(true);
      }
    }
  });

  it('plays mate in one before any safety filter runs', () => {
    const view = viewOf(
      {
        pieces: [
          { id: 'wk', square: 'a1', type: 'king', color: 'white' },
          { id: 'wr', square: 'e1', type: 'rook', color: 'white' },
          { id: 'bk', square: 'g8', type: 'king', color: 'black' },
          { id: 'bp-f', square: 'f7', type: 'pawn', color: 'black' },
          { id: 'bp-g', square: 'g7', type: 'pawn', color: 'black' },
          { id: 'bp-h', square: 'h7', type: 'pawn', color: 'black' },
        ],
        turn: 'white',
        ply: 3,
        gold: { white: 0, black: 0 },
      },
      'white',
    );

    for (const difficulty of DIFFICULTIES) {
      for (let seed = 1; seed <= ITERATIONS; seed += 1) {
        const payload = chooseBotTurn(view, difficulty, mulberry32(seed));
        expect(payload.move).toEqual({ from: sq('e1'), to: sq('e8') });
        expect(payload.secretAction).toBeUndefined();
      }
    }
  });
});
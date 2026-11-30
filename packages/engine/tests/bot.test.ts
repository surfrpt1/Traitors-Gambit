import { describe, expect, it } from 'vitest';
import {
  GameEngine,
  chooseBotMole,
  chooseBotTurn,
  type BotDifficulty,
  type ClientGameView,
  type PositionSpec,
} from '../src';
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

function viewOf(spec: PositionSpec, color: 'white' | 'black', difficulty: BotDifficulty = 'tactical'): {
  engine: GameEngine;
  view: ClientGameView;
} {
  const engine = engineFrom(spec);
  return { engine, view: engine.sanitize(color) };
}

const KINGS: PositionSpec['pieces'] = [
  { id: 'wk', square: 'a1', type: 'king', color: 'white' },
  { id: 'bk', square: 'e8', type: 'king', color: 'black' },
];

describe('chooseBotMole', () => {
  it('picks an enemy pawn and belongs to the legal mole pool', () => {
    const engine = new GameEngine();
    const view = engine.sanitize('white');
    expect(view.phase).toBe('mole-selection');

    const tactical = chooseBotMole(view, 'tactical', () => 0);
    expect(tactical).toBe('black-pawn-d7');

    const casual = chooseBotMole(view, 'casual', () => 0.62);
    expect(casual).toMatch(/^black-pawn-[a-h]7$/);

    expect(() => engine.submitMole('white', casual)).not.toThrow();
  });

  it('strongly prefers central files on tactical', () => {
    const engine = new GameEngine();
    const view = engine.sanitize('black');
    for (const roll of [0, 0.2, 0.45, 0.8]) {
      expect(chooseBotMole(view, 'tactical', () => roll)).toBe('white-pawn-d2');
    }
  });
});

describe('chooseBotTurn: mate in one', () => {
  it('plays back-rank mate in one, even on casual', () => {
    const { view } = viewOf(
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
      },
      'white',
    );

    for (const difficulty of ['casual', 'tactical'] as const) {
      for (const roll of [0, 0.5, 0.99]) {
        const payload = chooseBotTurn(view, difficulty, () => roll);
        expect(payload.move.from).toBe(sq('e1'));
        expect(payload.move.to).toBe(sq('e8'));
        expect(payload.secretAction).toBeUndefined();
      }
    }
  });
});

describe('chooseBotTurn: sleeper activations', () => {
  it('activates a ready sleeper to capture major material', () => {
    const { view } = viewOf(
      {
        pieces: [
          ...KINGS,
          {
            id: 'spy-rook',
            square: 'd5',
            type: 'rook',
            color: 'black',
            trueOwner: 'white',
            isRevealed: false,
            canBeBribed: false,
            bribedOnTurn: 3,
          },
          { id: 'bq', square: 'd8', type: 'queen', color: 'black' },
        ],
        turn: 'white',
        ply: 9,
      },
      'white',
    );

    expect(view.legalMoves.some((move) => move.from === sq('d5'))).toBe(true);
    const payload = chooseBotTurn(view, 'tactical', () => 0.5);
    expect(payload.move.from).toBe(sq('d5'));
    expect(payload.move.to).toBe(sq('d8'));
  });

  it('never activates a sleeper pawn parked on its home rank', () => {
    const { view } = viewOf(
      {
        pieces: [
          ...KINGS,
          {
            id: 'spy-home',
            square: 'b7',
            type: 'pawn',
            color: 'black',
            trueOwner: 'white',
            isRevealed: false,
            canBeBribed: false,
            bribedOnTurn: 0,
          },
        ],
        turn: 'white',
        ply: 9,
      },
      'white',
    );

    expect(view.legalMoves.some((move) => move.from === sq('b7'))).toBe(false);
    const payload = chooseBotTurn(view, 'casual', () => 0.5);
    expect(payload.move.from).not.toBe(sq('b7'));
  });

  it('waits out the activation fuse', () => {
    const { view } = viewOf(
      {
        pieces: [
          ...KINGS,
          {
            id: 'spy-knight',
            square: 'd5',
            type: 'knight',
            color: 'black',
            trueOwner: 'white',
            isRevealed: false,
            canBeBribed: false,
            bribedOnTurn: 3,
          },
        ],
        turn: 'white',
        ply: 4,
      },
      'white',
    );

    expect(view.legalMoves.some((move) => move.from === sq('d5'))).toBe(false);
    const payload = chooseBotTurn(view, 'tactical', () => 0.4);
    expect(payload.move.from).not.toBe(sq('d5'));
  });
});

describe('chooseBotTurn: secret actions', () => {
  it('spends gold on a well-placed enemy knight', () => {
    const { engine, view } = viewOf(
      {
        pieces: [...KINGS, { id: 'bn', square: 'e5', type: 'knight', color: 'black' }],
        turn: 'white',
        ply: 3,
        gold: { white: 8, black: 5 },
      },
      'white',
    );

    const payload = chooseBotTurn(view, 'tactical', () => 0.3);
    expect(payload.secretAction).toEqual({ type: 'BRIBE', targetPieceId: 'bn' });

    const report = engine.applyTurn('white', payload);
    expect(report.bribeSucceeded).toBe(true);
  });

  it('audits a high-risk own rook when the sleeper cap blocks bribes', () => {
    const { engine, view } = viewOf(
      {
        pieces: [
          { id: 'wk', square: 'e1', type: 'king', color: 'white' },
          { id: 'wr', square: 'e2', type: 'rook', color: 'white' },
          { id: 'bk', square: 'h8', type: 'king', color: 'black' },
          {
            id: 'spy-a',
            square: 'b6',
            type: 'knight',
            color: 'black',
            trueOwner: 'white',
            isRevealed: false,
            canBeBribed: false,
            bribedOnTurn: 99,
          },
          {
            id: 'spy-b',
            square: 'g6',
            type: 'knight',
            color: 'black',
            trueOwner: 'white',
            isRevealed: false,
            canBeBribed: false,
            bribedOnTurn: 99,
          },
        ],
        turn: 'white',
        ply: 9,
        gold: { white: 10, black: 5 },
      },
      'white',
    );

    const payload = chooseBotTurn(view, 'tactical', () => 0);
    expect(payload.secretAction).toEqual({ type: 'AUDIT', targetPieceId: 'wr' });
    expect(() => engine.applyTurn('white', payload)).not.toThrow();
  });
});

describe('chooseBotTurn: winning endgames', () => {
  it('mates K+Q vs a lone King within 30 plies instead of shuffling', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'f1', type: 'king', color: 'white' },
        { id: 'wq', square: 'd1', type: 'queen', color: 'white' },
        { id: 'bk', square: 'b8', type: 'king', color: 'black' },
      ],
      turn: 'white',
      ply: 1,
    });

    const random = mulberry32(0x5eed);
    let plies = 0;
    while (engine.getState().phase === 'playing' && plies < 30) {
      const color = engine.getState().turn;
      const difficulty: BotDifficulty = color === 'white' ? 'tactical' : 'casual';
      engine.applyTurn(color, chooseBotTurn(engine.sanitize(color), difficulty, random));
      plies += 1;
    }

    const state = engine.getState();
    expect(plies).toBeLessThanOrEqual(30);
    expect(state.status).toBe('white-won');
    expect(state.endReason).toBe('checkmate');
  });

  it('mates K+R vs a lone King without shuffling into a repetition draw', () => {
    const engine = engineFrom({
      pieces: [
        { id: 'wk', square: 'a1', type: 'king', color: 'white' },
        { id: 'wr', square: 'h1', type: 'rook', color: 'white' },
        { id: 'bk', square: 'd4', type: 'king', color: 'black' },
      ],
      turn: 'white',
      gold: { black: 0 },
      paidBribesUsed: { black: 3 },
    });

    const random = mulberry32(5 * 7919 + 17);
    let plies = 0;
    while (engine.getState().phase === 'playing' && plies < 40) {
      const color = engine.getState().turn;
      const difficulty: BotDifficulty = color === 'white' ? 'tactical' : 'casual';
      engine.applyTurn(color, chooseBotTurn(engine.sanitize(color), difficulty, random));
      plies += 1;
    }

    const state = engine.getState();
    expect(plies).toBeLessThanOrEqual(40);
    expect(state.status).toBe('white-won');
    expect(state.endReason).toBe('checkmate');
  });
});

describe('bot vs bot fuzz', () => {
  it('plays 15 full games without a single engine error', () => {
    for (let seed = 1; seed <= 15; seed += 1) {
      const random = mulberry32(seed);
      const engine = new GameEngine();
      engine.submitMole('white', chooseBotMole(engine.sanitize('white'), 'tactical', random));
      engine.submitMole('black', chooseBotMole(engine.sanitize('black'), 'casual', random));
      expect(engine.getState().phase).toBe('playing');

      const difficulty: BotDifficulty = seed % 2 === 0 ? 'casual' : 'tactical';
      let plies = 0;
      while (engine.getState().phase === 'playing' && plies < 80) {
        const color = engine.getState().turn;
        const payload = chooseBotTurn(engine.sanitize(color), difficulty, random);
        expect(() => engine.applyTurn(color, payload)).not.toThrow();
        plies += 1;
      }

      expect(plies).toBeGreaterThan(0);
      expect(engine.getState().phase === 'finished' || plies === 80).toBe(true);
    }
  });
});
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
  connectClient,
  emitAck,
  sq,
  startTestServer,
  track,
  turn,
  waitForState,
  waitForStatus,
  type BotAck,
  type TestServer,
  type TurnAck,
} from './helpers';

describe('play vs bot', () => {
  let server: TestServer;
  let sockets: Socket[] = [];

  const connect = async (): Promise<Socket> => {
    const socket = await connectClient(server.url);
    sockets.push(socket);
    return socket;
  };

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterEach(() => {
    for (const socket of sockets) socket.disconnect();
    sockets = [];
  });

  afterAll(async () => {
    await server.close();
  });

  it('locks its own mole and answers White as Black without leaking secrets', async () => {
    const human = await connect();
    const tracker = track(human);
    const created = await emitAck<BotAck>(human, 'create_bot_game', { color: 'white', difficulty: 'tactical' });

    expect(created.ok).toBe(true);
    expect(created.color).toBe('white');
    expect(created.isBotGame).toBe(true);
    expect(created.botDifficulty).toBe('tactical');
    expect(created.state.phase).toBe('mole-selection');

    const botLocked = await waitForState(tracker, (view) => view.moleLocked.opponent);
    expect(botLocked.moleLocked.you).toBe(false);

    const status = await waitForStatus(tracker, (candidate) => candidate.isBotGame);
    expect(status).toMatchObject({ opponentJoined: true, opponentConnected: true, botDifficulty: 'tactical' });

    expect((await emitAck(human, 'submit_mole', { targetPieceId: 'black-pawn-b7' })).ok).toBe(true);
    const playing = await waitForState(tracker, (view) => view.phase === 'playing');
    expect(playing.turn).toBe('white');

    const p1 = await emitAck<TurnAck>(human, 'submit_turn', turn({ from: 'e2', to: 'e4' }));
    expect(p1.ok).toBe(true);

    // The bot answers on its own: ply 2 played, turn returns to White.
    const reply = await waitForState(tracker, (view) => view.ply === 3 && view.turn === 'white');
    expect(reply.board[sq('e4')]?.apparentColor).toBe('white');
    expect(reply.legalMoves.length).toBeGreaterThan(0);

    for (const view of tracker.states) {
      const payload = JSON.stringify(view);
      expect(payload).not.toContain('trueOwner');
      expect(payload).not.toContain('"moles"');
      expect(payload).not.toContain('"gold":');
    }
  });

  it('plays the opening itself when the human takes Black', async () => {
    const human = await connect();
    const tracker = track(human);
    const created = await emitAck<BotAck>(human, 'create_bot_game', { color: 'black', difficulty: 'casual' });

    expect(created.ok).toBe(true);
    expect(created.color).toBe('black');
    expect(created.botDifficulty).toBe('casual');

    await waitForState(tracker, (view) => view.moleLocked.opponent);
    expect((await emitAck(human, 'submit_mole', { targetPieceId: 'white-pawn-d2' })).ok).toBe(true);

    const opened = await waitForState(tracker, (view) => view.ply === 2 && view.turn === 'black');
    expect(opened.phase).toBe('playing');
    expect(opened.yourColor).toBe('black');
    expect(opened.moleLocked).toEqual({ you: true, opponent: true });
    expect(opened.board[sq('e2')] === null || opened.board[sq('e2')]?.type === 'pawn').toBe(true);

    const p2 = await emitAck<TurnAck>(human, 'submit_turn', turn({ from: 'e7', to: 'e5' }));
    expect(p2.ok).toBe(true);
    const answered = await waitForState(tracker, (view) => view.ply === 4 && view.turn === 'black');
    expect(answered.ply).toBe(4);
  });

  it('resigns and restarts a fresh game on a single rematch click', async () => {
    const human = await connect();
    const tracker = track(human);
    const created = await emitAck<BotAck>(human, 'create_bot_game', { color: 'white', difficulty: 'tactical' });
    expect(created.ok).toBe(true);

    await waitForState(tracker, (view) => view.moleLocked.opponent);
    expect((await emitAck(human, 'submit_mole', { targetPieceId: 'black-pawn-c7' })).ok).toBe(true);
    await waitForState(tracker, (view) => view.phase === 'playing');

    const resigned = await emitAck<{ ok: true; status: string }>(human, 'resign');
    expect(resigned.ok).toBe(true);
    const finished = await waitForState(tracker, (view) => view.phase === 'finished');
    expect(finished.winner).toBe('black');

    const rematch = await emitAck<{ ok: true; started?: boolean; waiting?: boolean }>(human, 'rematch');
    expect(rematch.ok).toBe(true);
    expect(rematch.started).toBe(true);
    expect(rematch.waiting).toBeUndefined();

    const restarted = await waitForState(
      tracker,
      (view) => view.phase === 'mole-selection' && view.yourColor === 'black',
    );
    expect(restarted.moleLocked).toEqual({ you: false, opponent: false });

    // The bot re-locks its mole in the new game on its own.
    const relocked = await waitForState(
      tracker,
      (view) => view.phase === 'mole-selection' && view.yourColor === 'black' && view.moleLocked.opponent,
    );
    expect(relocked.ply).toBe(0);

    expect((await emitAck(human, 'submit_mole', { targetPieceId: 'white-pawn-g2' })).ok).toBe(true);
    const opened = await waitForState(
      tracker,
      (view) => view.yourColor === 'black' && view.phase === 'playing' && view.ply === 2 && view.turn === 'black',
    );
    expect(opened.legalMoves.length).toBeGreaterThan(0);
  });
});
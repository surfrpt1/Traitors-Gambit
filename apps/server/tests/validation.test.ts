import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
  connectClient,
  emitAck,
  sq,
  startTestServer,
  track,
  turn,
  waitForEvent,
  waitForState,
  waitForStatus,
  type CreateAck,
  type FailAck,
  type JoinAck,
  type TestServer,
  type Tracker,
  type TurnAck,
} from './helpers';

describe('turn validation and room actions', () => {
  let server: TestServer;
  let sockets: Socket[] = [];

  const connect = async (): Promise<Socket> => {
    const socket = await connectClient(server.url);
    sockets.push(socket);
    return socket;
  };

  interface Session {
    white: Socket;
    black: Socket;
    whiteEvents: Tracker;
    blackEvents: Tracker;
  }

  async function startedGame(): Promise<Session> {
    const white = await connect();
    const whiteEvents = track(white);
    const created = await emitAck<CreateAck>(white, 'create_room');
    const black = await connect();
    const blackEvents = track(black);
    await emitAck<JoinAck>(black, 'join_room', { roomCode: created.roomCode });
    await emitAck(white, 'submit_mole', { targetPieceId: 'black-pawn-b7' });
    await emitAck(black, 'submit_mole', { targetPieceId: 'white-pawn-g2' });
    await waitForState(whiteEvents, (view) => view.phase === 'playing');
    await waitForState(blackEvents, (view) => view.phase === 'playing');
    return { white, black, whiteEvents, blackEvents };
  }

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

  it('rejects out-of-turn, illegal, and malformed turns without corrupting the room', async () => {
    const { white, black, blackEvents } = await startedGame();

    const outsider = await connect();
    const notInRoom = await emitAck<FailAck>(outsider, 'submit_turn', turn({ from: 'e2', to: 'e4' }));
    expect(notInRoom).toMatchObject({ ok: false, code: 'not-in-room' });

    const outOfTurn = await emitAck<FailAck>(black, 'submit_turn', turn({ from: 'd7', to: 'd6' }));
    expect(outOfTurn).toMatchObject({ ok: false, code: 'not-your-turn' });

    const illegal = await emitAck<FailAck>(white, 'submit_turn', turn({ from: 'e2', to: 'e5' }));
    expect(illegal).toMatchObject({ ok: false, code: 'illegal-move' });

    const malformed = await emitAck<FailAck>(white, 'submit_turn', { move: { from: sq('e2') } });
    expect(malformed).toMatchObject({ ok: false, code: 'bad-input' });

    const badAction = await emitAck<FailAck>(white, 'submit_turn', {
      move: { from: sq('e2'), to: sq('e4') },
      secretAction: { type: 'BRIBE' },
    });
    expect(badAction).toMatchObject({ ok: false, code: 'bad-input' });

    // The room is untouched: White's legal move still plays from ply 1.
    const good = await emitAck<TurnAck>(white, 'submit_turn', turn({ from: 'e2', to: 'e4' }));
    expect(good.ok).toBe(true);
    expect(good.report.ply).toBe(1);

    const afterMove = await waitForState(blackEvents, (view) => view.ply === 2);
    expect(afterMove.turn).toBe('black');
    expect(afterMove.board[sq('e4')]?.type).toBe('pawn');
  });

  it('resigns cleanly and starts a rematch only when both seats agree', async () => {
    const { white, black, whiteEvents, blackEvents } = await startedGame();

    const tooEarly = await emitAck<FailAck>(white, 'rematch');
    expect(tooEarly).toMatchObject({ ok: false, code: 'not-finished' });

    const resigned = await emitAck<{ ok: true; status: string }>(white, 'resign');
    expect(resigned.ok).toBe(true);
    expect(resigned.status).toBe('black-won');

    const endForBlack = await waitForState(blackEvents, (view) => view.status === 'black-won');
    expect(endForBlack.phase).toBe('finished');
    expect(endForBlack.winner).toBe('black');
    const resignEvent = await waitForEvent(blackEvents, (event) => event.kind === 'game-over');
    expect(resignEvent.reason).toBe('resignation');

    const resignAgain = await emitAck<FailAck>(black, 'resign');
    expect(resignAgain).toMatchObject({ ok: false, code: 'not-playing' });

    // One vote waits; the second swaps colors and reopens Phase 0.
    const firstVote = await emitAck<{ ok: true; waiting?: boolean }>(white, 'rematch');
    expect(firstVote).toMatchObject({ ok: true, waiting: true });
    // A pending rematch is visible to both seats, seat-relative.
    const whitePending = await waitForStatus(whiteEvents, (status) => status.rematchRequestedByYou);
    expect(whitePending.rematchRequestedByOpponent).toBe(false);
    const blackPending = await waitForStatus(blackEvents, (status) => status.rematchRequestedByOpponent);
    expect(blackPending.rematchRequestedByYou).toBe(false);

    const secondVote = await emitAck<{ ok: true; started?: boolean }>(black, 'rematch');
    expect(secondVote).toMatchObject({ ok: true, started: true });
    const cleared = await waitForStatus(
      whiteEvents,
      (status) => !status.rematchRequestedByYou && !status.rematchRequestedByOpponent,
    );
    expect(cleared.roomCode).toBe(whitePending.roomCode);

    const nextForWhiteSeat = await waitForState(
      whiteEvents,
      (view) => view.phase === 'mole-selection' && view.yourColor === 'black',
    );
    const nextForBlackSeat = await waitForState(
      blackEvents,
      (view) => view.phase === 'mole-selection' && view.yourColor === 'white',
    );
    expect(nextForWhiteSeat.ply).toBe(0);
    expect(nextForBlackSeat.ply).toBe(0);

    // Colors were swapped server-side: the old White seat now picks a white pawn.
    const mole = await emitAck<{ ok: boolean }>(white, 'submit_mole', { targetPieceId: 'white-pawn-d2' });
    expect(mole.ok).toBe(true);
    const lockedView = await waitForState(
      blackEvents,
      (view) => view.phase === 'mole-selection' && view.moleLocked.you === false && view.moleLocked.opponent === true,
    );
    expect(lockedView.yourColor).toBe('white');
  });
});
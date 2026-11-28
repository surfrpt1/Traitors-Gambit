import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
  connectClient,
  emitAck,
  startTestServer,
  track,
  waitForState,
  waitForStatus,
  type CreateAck,
  type FailAck,
  type JoinAck,
  type ResumeAck,
  type TestServer,
} from './helpers';

describe('rooms & session security', () => {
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

  it('serves a health check', async () => {
    const response = await fetch(`${server.url}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('creates a room with a safe code, seats the joiner as black, and refuses a third player', async () => {
    const creator = await connect();
    const creatorView = track(creator);
    const created = await emitAck<CreateAck>(creator, 'create_room');

    expect(created.ok).toBe(true);
    expect(created.color).toBe('white');
    expect(created.roomCode).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(created.playerToken).toMatch(/^[0-9a-f-]{36}$/);
    expect(created.state.phase).toBe('mole-selection');
    expect(created.state.yourGold).toBe(5);
    expect('gold' in created.state).toBe(false);

    // The creator is told immediately that the room is still waiting.
    const waitingStatus = await waitForStatus(creatorView, (status) => status.roomCode === created.roomCode);
    expect(waitingStatus).toMatchObject({ opponentJoined: false, opponentConnected: false });

    const joiner = await connect();
    const joinerView = track(joiner);
    // Codes are case-insensitive on join.
    const joined = await emitAck<JoinAck>(joiner, 'join_room', { roomCode: created.roomCode.toLowerCase() });
    expect(joined.ok).toBe(true);
    expect(joined.color).toBe('black');
    expect(joined.state.yourColor).toBe('black');
    expect(joined.playerToken).not.toBe(created.playerToken);

    // Neither side ever sees the other player's token or private gold.
    const whiteView = await waitForState(creatorView, (view) => view.moleLocked.opponent === false);
    const blackView = await waitForState(joinerView, () => true);
    for (const view of [whiteView, blackView]) {
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain(created.playerToken);
      expect(serialized).not.toContain(joined.playerToken);
      expect('gold' in view).toBe(false);
    }
    expect(JSON.stringify(joined)).not.toContain(created.playerToken);

    // Presence reaches both seats once Black joins.
    const creatorStatus = await waitForStatus(
      creatorView,
      (status) => status.opponentJoined && status.opponentConnected,
    );
    expect(creatorStatus.rematchRequestedByYou).toBe(false);
    const joinerStatus = await waitForStatus(
      joinerView,
      (status) => status.opponentJoined && status.opponentConnected,
    );
    expect(joinerStatus.roomCode).toBe(created.roomCode);
    expect(JSON.stringify(joinerStatus)).not.toContain(joined.playerToken);

    const third = await connect();
    const refused = await emitAck<FailAck>(third, 'join_room', { roomCode: created.roomCode });
    expect(refused).toMatchObject({ ok: false, code: 'room-full' });
    expect(JSON.stringify(refused)).not.toContain(joined.playerToken);
  });

  it('rejects invalid room codes and never reuses a code', async () => {
    const first = await connect();
    const a = await emitAck<CreateAck>(first, 'create_room');
    const second = await connect();
    const b = await emitAck<CreateAck>(second, 'create_room');
    expect(b.roomCode).not.toBe(a.roomCode);

    const visitor = await connect();
    expect(await emitAck<FailAck>(visitor, 'join_room', { roomCode: 'ZZZZZZ' })).toMatchObject({
      ok: false,
      code: 'room-not-found',
    });
    expect(await emitAck<FailAck>(visitor, 'join_room', { roomCode: 'nope' })).toMatchObject({
      ok: false,
      code: 'invalid-room-code',
    });
    expect(await emitAck<FailAck>(visitor, 'join_room', {})).toMatchObject({
      ok: false,
      code: 'invalid-room-code',
    });
  });

  it('rebinds a seat with the playerToken and rejects a wrong token', async () => {
    const creator = await connect();
    const created = await emitAck<CreateAck>(creator, 'create_room');
    const joiner = await connect();
    await emitAck<JoinAck>(joiner, 'join_room', { roomCode: created.roomCode });

    // A refreshed tab takes over the White seat.
    const refreshed = await connect();
    const resumed = await emitAck<ResumeAck>(refreshed, 'reconnect_room', {
      roomCode: created.roomCode,
      playerToken: created.playerToken,
    });
    expect(resumed.ok).toBe(true);
    expect(resumed.color).toBe('white');
    expect(resumed.state.phase).toBe('mole-selection');
    expect(resumed.state.yourColor).toBe('white');

    // The previous socket is no longer authenticated for that seat.
    const stale = await emitAck<FailAck>(creator, 'submit_mole', { targetPieceId: 'black-pawn-a7' });
    expect(stale).toMatchObject({ ok: false, code: 'not-in-room' });

    const intruder = await connect();
    const wrongToken = await emitAck<FailAck>(intruder, 'reconnect_room', {
      roomCode: created.roomCode,
      playerToken: 'not-a-real-token',
    });
    expect(wrongToken).toMatchObject({ ok: false, code: 'invalid-token' });
    expect(JSON.stringify(wrongToken)).not.toContain(created.playerToken);

    // After a real disconnect the token still rebinds.
    refreshed.disconnect();
    const afterDisconnect = await connect();
    const rebound = await emitAck<ResumeAck>(afterDisconnect, 'reconnect_room', {
      roomCode: created.roomCode,
      playerToken: created.playerToken,
    });
    expect(rebound.ok).toBe(true);
    expect(rebound.color).toBe('white');

    // The rebound socket is authenticated as White: locking a mole updates Black.
    const blackView = track(joiner);
    const mole = await emitAck<{ ok: boolean }>(afterDisconnect, 'submit_mole', { targetPieceId: 'black-pawn-b7' });
    expect(mole.ok).toBe(true);
    const pushed = await waitForState(blackView, (view) => view.moleLocked.opponent === true);
    expect(pushed.moleLocked.you).toBe(false);
    expect(pushed.phase).toBe('mole-selection');
  });
});
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import { createRoom, type Room } from '../src/rooms';
import { RATE_LIMIT_MAX_EVENTS, sweepIdleRooms } from '../src/server';
import {
  connectClient,
  emitAck,
  startTestServer,
  track,
  type BotAck,
  type FailAck,
  type TestServer,
} from './helpers';

describe('server hardening', () => {
  let server: TestServer;
  let sockets: Socket[] = [];

  const connect = async (): Promise<Socket> => {
    const socket = await connectClient(server.url);
    sockets.push(socket);
    return socket;
  };

  beforeAll(async () => {
    server = await startTestServer({ roomIdleTtlMs: 150, sweepIntervalMs: 50 });
  });

  afterEach(() => {
    for (const socket of sockets) socket.disconnect();
    sockets = [];
  });

  afterAll(async () => {
    await server.close();
  });

  it('rate-limits a single socket after the fixed-window allowance', async () => {
    const socket = await connect();
    for (let index = 0; index < RATE_LIMIT_MAX_EVENTS; index += 1) {
      const allowed = await emitAck<FailAck>(socket, 'resign');
      expect(allowed.code).not.toBe('rate-limited');
    }
    const limited = await emitAck<FailAck>(socket, 'resign');
    expect(limited).toMatchObject({ ok: false, code: 'rate-limited' });
  });

  it('sweeps only stale rooms with no live socket', () => {
    const now = Date.now();
    const rooms = new Map<string, Room>();
    const stale = createRoom('AAAAAA');
    stale.lastActivity = now - 60_000;
    rooms.set(stale.code, stale);
    const fresh = createRoom('BBBBBB');
    rooms.set(fresh.code, fresh);
    const occupied = createRoom('CCCCCC');
    occupied.lastActivity = now - 60_000;
    occupied.seats.white = { color: 'white', token: 'tok', socketId: 'live-socket' };
    rooms.set(occupied.code, occupied);
    const staleBot = createRoom('DDDDDD');
    staleBot.lastActivity = now - 60_000;
    staleBot.bot = { color: 'black', difficulty: 'casual' };
    staleBot.botTimer = setTimeout(() => undefined, 60_000);
    rooms.set(staleBot.code, staleBot);

    const removed = sweepIdleRooms(rooms, now, 30_000);

    expect(removed.sort()).toEqual(['AAAAAA', 'DDDDDD']);
    expect(rooms.has('BBBBBB')).toBe(true);
    expect(rooms.has('CCCCCC')).toBe(true);
    expect(staleBot.botTimer).toBeUndefined();
  });

  it('cancels the pending bot move when a player leaves the bot room', async () => {
    const socket = await connect();
    const tracker = track(socket);
    const created = await emitAck<BotAck>(socket, 'create_bot_game', { color: 'white', difficulty: 'tactical' });
    expect(created.ok).toBe(true);

    const left = await emitAck<{ ok: true }>(socket, 'leave_room');
    expect(left.ok).toBe(true);

    // The bot was due to lock its mole within ~600ms; nothing may arrive now.
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(tracker.states).toHaveLength(0);
  });

  it('removes an abandoned room once the idle TTL elapses', async () => {
    const socket = await connect();
    const created = await emitAck<BotAck>(socket, 'create_bot_game', { color: 'black', difficulty: 'casual' });
    expect(server.rooms.has(created.roomCode)).toBe(true);
    await emitAck(socket, 'leave_room');

    const deadline = Date.now() + 3000;
    while (server.rooms.has(created.roomCode) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(server.rooms.has(created.roomCode)).toBe(false);
  });
});
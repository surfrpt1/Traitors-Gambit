import { io as createClient, type Socket } from 'socket.io-client';
import { parseSquare, type ClientGameView, type MoveInput, type PieceType, type SecretAction } from '@traitors-gambit/engine';
import { createGameServer, type GameServer, type GameServerOptions } from '../src/server';

export interface TestServer extends GameServer {
  url: string;
}

export interface CreateAck {
  ok: true;
  roomCode: string;
  color: 'white';
  playerToken: string;
  state: ClientGameView;
}

export interface JoinAck {
  ok: true;
  roomCode: string;
  color: 'black';
  playerToken: string;
  state: ClientGameView;
}

export interface ResumeAck {
  ok: true;
  roomCode: string;
  color: 'white' | 'black';
  state: ClientGameView;
}

export interface TurnAck {
  ok: true;
  report: {
    ply: number;
    status: string;
    gameOver: boolean;
    betrayedPieceId: string | null;
    capturedPieceId: string | null;
    auditResult: 'traitor-executed' | 'loyal' | null;
    bribeSucceeded: boolean;
    inCheck: 'white' | 'black' | null;
    endReason: string | null;
  };
}

export interface BotAck {
  ok: true;
  roomCode: string;
  color: 'white' | 'black';
  playerToken: string;
  state: ClientGameView;
  isBotGame: true;
  botDifficulty: 'casual' | 'tactical';
}

export interface FailAck {
  ok: false;
  code: string;
  message: string;
}

export interface RoomStatus {
  roomCode: string;
  opponentJoined: boolean;
  opponentConnected: boolean;
  rematchRequestedByYou: boolean;
  rematchRequestedByOpponent: boolean;
  isBotGame: boolean;
  botDifficulty: 'casual' | 'tactical' | null;
}

export interface Tracker {
  states: ClientGameView[];
  events: Array<Record<string, unknown>>;
  statuses: RoomStatus[];
  latest: () => ClientGameView | undefined;
  latestStatus: () => RoomStatus | undefined;
}

export async function startTestServer(options?: GameServerOptions): Promise<TestServer> {
  const server = createGameServer(options);
  await new Promise<void>((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const address = server.httpServer.address();
  if (address === null || typeof address === 'string') throw new Error('server did not bind a port');
  return Object.assign(server, { url: `http://127.0.0.1:${address.port}` });
}

export function connectClient(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createClient(url, { transports: ['websocket'], forceNew: true, reconnection: false });
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => reject(error));
  });
}

export function emitAck<T = Record<string, unknown>>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`ack timeout: ${event}`)), 5000);
    socket.emit(event, payload, (response: T) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

export function track(socket: Socket): Tracker {
  const states: ClientGameView[] = [];
  const events: Array<Record<string, unknown>> = [];
  const statuses: RoomStatus[] = [];
  socket.on('state_update', (view: ClientGameView) => states.push(view));
  socket.on('public_event', (event: Record<string, unknown>) => events.push(event));
  socket.on('room_status', (status: RoomStatus) => statuses.push(status));
  return {
    states,
    events,
    statuses,
    latest: () => states[states.length - 1],
    latestStatus: () => statuses[statuses.length - 1],
  };
}

function waitFor<T>(pick: () => T | undefined, description: string, timeout = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const poll = () => {
      const found = pick();
      if (found !== undefined) return resolve(found);
      if (Date.now() - startedAt > timeout) return reject(new Error(`timeout waiting for ${description}`));
      setTimeout(poll, 15);
    };
    poll();
  });
}

export function waitForState(
  tracker: Tracker,
  predicate: (view: ClientGameView) => boolean,
  timeout = 5000,
): Promise<ClientGameView> {
  return waitFor(() => [...tracker.states].reverse().find(predicate), 'state_update', timeout);
}

export function waitForEvent(
  tracker: Tracker,
  predicate: (event: Record<string, unknown>) => boolean,
  timeout = 5000,
): Promise<Record<string, unknown>> {
  return waitFor(() => [...tracker.events].reverse().find(predicate), 'public_event', timeout);
}

export function waitForStatus(
  tracker: Tracker,
  predicate: (status: RoomStatus) => boolean,
  timeout = 5000,
): Promise<RoomStatus> {
  return waitFor(() => [...tracker.statuses].reverse().find(predicate), 'room_status', timeout);
}

export function sq(name: string): number {
  return parseSquare(name);
}

export function turn(move: { from: string; to: string; promotion?: PieceType }, secretAction?: SecretAction) {
  const payload: { move: MoveInput; secretAction?: SecretAction } = {
    move: { from: sq(move.from), to: sq(move.to), ...(move.promotion ? { promotion: move.promotion } : {}) },
  };
  if (secretAction) payload.secretAction = secretAction;
  return payload;
}
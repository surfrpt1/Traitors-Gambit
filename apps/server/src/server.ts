import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import { Server } from 'socket.io';
import {
  EngineError,
  GameEngine,
  chooseBotMole,
  chooseBotTurn,
  createInitialState,
  opposite,
  type BotDifficulty,
  type Color,
  type GameState,
  type TurnPayload,
  type TurnReport,
} from '@traitors-gambit/engine';
import { createPlayerToken, createRoom, generateRoomCode, touchRoom, type Room, type Seat } from './rooms';

export interface GameServerOptions {
  corsOrigins?: string[];
  /** Idle time after which a room with no connected players is swept. */
  roomIdleTtlMs?: number;
  sweepIntervalMs?: number;
}

export interface GameServer {
  app: Express;
  httpServer: ReturnType<typeof createServer>;
  io: Server;
  rooms: Map<string, Room>;
  close: () => Promise<void>;
}

export type Ack = { ok: true; [key: string]: unknown } | { ok: false; code: string; message: string };

type AckCallback = (response: Ack) => void;

const SEATS: readonly Color[] = ['white', 'black'];
const ROOM_CODE_PATTERN = /^[A-Z0-9]{6}$/;
const RATE_LIMIT_WINDOW_MS = 10_000;
export const RATE_LIMIT_MAX_EVENTS = 30;
export const DEFAULT_ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const DEFAULT_SWEEP_INTERVAL_MS = 60 * 1000;

function accept(extra: Record<string, unknown> = {}): Ack {
  return { ok: true, ...extra };
}

function reject(code: string, message = code): Ack {
  return { ok: false, code, message };
}

function failure(error: unknown): Ack {
  if (error instanceof EngineError) return reject(error.code, error.message);
  console.error('[traitors-gambit] unexpected error:', error);
  return reject('internal', 'Unexpected server error');
}

function resolveCorsOrigin(options: GameServerOptions): string | string[] {
  const origins = [
    'http://localhost:5173',
    ...(options.corsOrigins ?? []),
    ...(process.env.CORS_ORIGIN ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  ];
  const unique = [...new Set(origins)];
  return unique.includes('*') ? '*' : unique;
}

function findSeat(room: Room, socketId: string): Seat | undefined {
  for (const color of SEATS) {
    const seat = room.seats[color];
    if (seat && seat.socketId === socketId) return seat;
  }
  return undefined;
}

function emitToSeats(io: Server, room: Room, event: string, payload: unknown): void {
  for (const color of SEATS) {
    const socketId = room.seats[color]?.socketId;
    if (socketId) io.to(socketId).emit(event, payload);
  }
}

/**
 * The single path by which game state reaches clients. Every seat receives its
 * own sanitized view; the room is never addressed as a whole.
 */
export function broadcastRoomState(io: Server, room: Room): void {
  for (const color of SEATS) {
    const seat = room.seats[color];
    if (!seat?.socketId) continue;
    io.to(seat.socketId).emit('state_update', room.engine.sanitize(seat.color));
  }
}

export interface RoomStatus {
  roomCode: string;
  opponentJoined: boolean;
  opponentConnected: boolean;
  rematchRequestedByYou: boolean;
  rematchRequestedByOpponent: boolean;
  isBotGame: boolean;
  botDifficulty: BotDifficulty | null;
}

/** Presence/rematch metadata is per-seat because the flags are seat-relative. */
export function broadcastRoomStatus(io: Server, room: Room): void {
  for (const color of SEATS) {
    const seat = room.seats[color];
    if (!seat?.socketId) continue;
    const opponentSeat = room.seats[opposite(color)];
    const status: RoomStatus = {
      roomCode: room.code,
      opponentJoined: room.bot !== undefined || opponentSeat !== undefined,
      opponentConnected: room.bot !== undefined || opponentSeat?.socketId != null,
      rematchRequestedByYou: room.rematchVotes.has(color),
      rematchRequestedByOpponent: room.rematchVotes.has(opposite(color)),
      isBotGame: room.bot !== undefined,
      botDifficulty: room.bot?.difficulty ?? null,
    };
    io.to(seat.socketId).emit('room_status', status);
  }
}

/** Only highlights that are already public knowledge reach both players. */
function emitPublicEvents(io: Server, room: Room, report: TurnReport): void {
  if (report.betrayedPieceId) {
    emitToSeats(io, room, 'public_event', {
      kind: 'betrayal',
      ply: report.ply,
      betrayedPieceId: report.betrayedPieceId,
    });
  }
  if (report.auditResult === 'traitor-executed') {
    emitToSeats(io, room, 'public_event', { kind: 'audit-executed', ply: report.ply });
  }
  if (report.gameOver) {
    emitToSeats(io, room, 'public_event', {
      kind: 'game-over',
      ply: report.ply,
      status: report.status,
      reason: report.endReason,
    });
  }
}

function cancelBotTimer(room: Room): void {
  if (room.botTimer !== undefined) {
    clearTimeout(room.botTimer);
    room.botTimer = undefined;
  }
}

/**
 * Drop rooms that have been idle past the TTL with nobody connected. Rooms with
 * a live socket are never swept, however long the players stare at the board.
 */
export function sweepIdleRooms(rooms: Map<string, Room>, now: number, ttlMs: number): string[] {
  const removed: string[] = [];
  for (const [code, room] of rooms) {
    const occupied = SEATS.some((color) => room.seats[color]?.socketId != null);
    if (occupied || now - room.lastActivity <= ttlMs) continue;
    cancelBotTimer(room);
    rooms.delete(code);
    removed.push(code);
  }
  return removed;
}

/**
 * If the virtual seat owes the room an action, schedule exactly one delayed
 * reply. The bot reads only its sanitized view, same as any client would.
 */
export function scheduleBotIfNeeded(io: Server, room: Room): void {
  const bot = room.bot;
  if (!bot) return;
  cancelBotTimer(room);

  const state = room.engine.getState();
  if (state.phase === 'finished') return;
  const botMustAct = state.phase === 'mole-selection' ? !state.moles[bot.color] : state.turn === bot.color;
  if (!botMustAct) return;

  const delay = state.phase === 'mole-selection' ? 350 + Math.random() * 250 : 450 + Math.random() * 350;
  room.botTimer = setTimeout(() => {
    room.botTimer = undefined;
    try {
      const current = room.engine.getState();
      if (room.bot?.color !== bot.color || current.phase === 'finished') return;

      if (current.phase === 'mole-selection') {
        if (current.moles[bot.color]) return;
        const target = chooseBotMole(room.engine.sanitize(bot.color), bot.difficulty);
        room.engine.submitMole(bot.color, target);
        broadcastRoomState(io, room);
        broadcastRoomStatus(io, room);
        scheduleBotIfNeeded(io, room);
        return;
      }

      if (current.turn !== bot.color) return;
      const payload = chooseBotTurn(room.engine.sanitize(bot.color), bot.difficulty);
      const report = room.engine.applyTurn(bot.color, payload);
      broadcastRoomState(io, room);
      emitPublicEvents(io, room, report);
      scheduleBotIfNeeded(io, room);
    } catch (error) {
      // A bot bug must never take the room (or the server) down.
      console.error('[traitors-gambit] bot action failed:', error);
    }
  }, delay);
}

function isTurnPayload(value: unknown): value is TurnPayload {
  if (typeof value !== 'object' || value === null) return false;
  const move = (value as { move?: unknown }).move;
  if (typeof move !== 'object' || move === null) return false;
  const { from, to, promotion } = move as Record<string, unknown>;
  if (typeof from !== 'number' || typeof to !== 'number') return false;
  if (promotion !== undefined && typeof promotion !== 'string') return false;

  const action = (value as { secretAction?: unknown }).secretAction;
  if (action === undefined) return true;
  if (typeof action !== 'object' || action === null) return false;
  const { type, targetPieceId } = action as Record<string, unknown>;
  if (type !== 'BRIBE' && type !== 'AUDIT') return false;
  return typeof targetPieceId === 'string';
}

function finishByResignation(state: GameState, resigning: Color): void {
  const winner = opposite(resigning);
  state.phase = 'finished';
  state.status = winner === 'white' ? 'white-won' : 'black-won';
  state.winner = winner;
  state.drawReason = null;
  state.endReason = 'resignation';
  state.log.push({
    ply: state.ply,
    kind: 'game-end',
    actor: winner,
    text: `${winner === 'white' ? 'White' : 'Black'} wins by resignation`,
    visibility: 'public',
  });
}

export function createGameServer(options: GameServerOptions = {}): GameServer {
  const corsOrigin = resolveCorsOrigin(options);

  const app = express();
  app.use(cors({ origin: corsOrigin }));
  app.get('/health', (_request, response) => {
    response.json({ ok: true });
  });

  // In production the web app is built into apps/web/dist and served from this
  // same origin. In dev the files are absent and Vite serves the app instead.
  const webDist = resolve(dirname(fileURLToPath(import.meta.url)), '../../web/dist');
  const webIndex = resolve(webDist, 'index.html');
  if (existsSync(webIndex)) {
    app.use(express.static(webDist));
    app.get('*', (request, response, next) => {
      if (request.path === '/health' || request.path.startsWith('/socket.io')) return next();
      response.sendFile(webIndex);
    });
  }

  const httpServer = createServer(app);
  const io = new Server(httpServer, { cors: { origin: corsOrigin } });
  const rooms = new Map<string, Room>();
  const roomIdleTtlMs = options.roomIdleTtlMs ?? DEFAULT_ROOM_IDLE_TTL_MS;
  const sweepIntervalMs = options.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
  const sweeper = setInterval(() => sweepIdleRooms(rooms, Date.now(), roomIdleTtlMs), sweepIntervalMs);
  sweeper.unref();

  io.on('connection', (socket) => {
    // Fixed-window limiter: generous for real play, hostile to ack spam.
    const allowAction = (): boolean => {
      const now = Date.now();
      const bucket = socket.data.rate as { count: number; resetAt: number } | undefined;
      if (!bucket || now >= bucket.resetAt) {
        socket.data.rate = { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
        return true;
      }
      bucket.count += 1;
      return bucket.count <= RATE_LIMIT_MAX_EVENTS;
    };

    const roomOfSocket = (): Room | undefined => {
      const code = socket.data.roomCode as string | undefined;
      return code ? rooms.get(code) : undefined;
    };

    // The acting color comes only from the authenticated seat, never the client.
    const authenticated = (): { room: Room; seat: Seat } | undefined => {
      const room = roomOfSocket();
      if (!room) return undefined;
      const seat = findSeat(room, socket.id);
      return seat ? { room, seat } : undefined;
    };

    /** A socket holds at most one seat: any previous binding is released first. */
    const detachSocket = (): void => {
      for (const room of rooms.values()) {
        let changed = false;
        for (const color of SEATS) {
          const seat = room.seats[color];
          if (seat?.socketId === socket.id) {
            seat.socketId = null;
            changed = true;
          }
        }
        if (changed) {
          touchRoom(room);
          if (room.bot) cancelBotTimer(room);
          broadcastRoomStatus(io, room);
        }
      }
    };

    socket.on('create_room', (_payload: unknown, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      try {
        detachSocket();
        const room = createRoom(generateRoomCode((candidate) => rooms.has(candidate)));
        const token = createPlayerToken();
        room.seats.white = { color: 'white', token, socketId: socket.id };
        rooms.set(room.code, room);
        socket.data.roomCode = room.code;
        socket.data.color = 'white';
        broadcastRoomStatus(io, room);
        ack?.(
          accept({
            roomCode: room.code,
            color: 'white',
            playerToken: token,
            state: room.engine.sanitize('white'),
          }),
        );
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('create_bot_game', (payload: { color?: unknown; difficulty?: unknown } | undefined, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      try {
        const requestedColor = payload?.color === 'black' ? 'black' : payload?.color === 'random' ? 'random' : 'white';
        const difficulty: BotDifficulty = payload?.difficulty === 'tactical' ? 'tactical' : 'casual';
        const humanColor: Color = requestedColor === 'random' ? (Math.random() < 0.5 ? 'black' : 'white') : requestedColor;
        const botColor = opposite(humanColor);

        detachSocket();
        const room = createRoom(generateRoomCode((candidate) => rooms.has(candidate)));
        const token = createPlayerToken();
        room.seats[humanColor] = { color: humanColor, token, socketId: socket.id };
        room.seats[botColor] = { color: botColor, token: createPlayerToken(), socketId: null };
        room.bot = { color: botColor, difficulty };
        rooms.set(room.code, room);
        socket.data.roomCode = room.code;
        socket.data.color = humanColor;
        broadcastRoomStatus(io, room);
        ack?.(
          accept({
            roomCode: room.code,
            color: humanColor,
            playerToken: token,
            state: room.engine.sanitize(humanColor),
            isBotGame: true,
            botDifficulty: difficulty,
          }),
        );
        scheduleBotIfNeeded(io, room);
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('join_room', (payload: { roomCode?: unknown } | undefined, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      try {
        const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
        if (!ROOM_CODE_PATTERN.test(code)) return ack?.(reject('invalid-room-code'));
        const room = rooms.get(code);
        if (!room) return ack?.(reject('room-not-found'));
        if (room.seats.black) return ack?.(reject('room-full'));

        detachSocket();
        const token = createPlayerToken();
        room.seats.black = { color: 'black', token, socketId: socket.id };
        socket.data.roomCode = room.code;
        socket.data.color = 'black';
        touchRoom(room);
        broadcastRoomState(io, room);
        broadcastRoomStatus(io, room);
        ack?.(
          accept({
            roomCode: room.code,
            color: 'black',
            playerToken: token,
            state: room.engine.sanitize('black'),
          }),
        );
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on(
      'reconnect_room',
      (payload: { roomCode?: unknown; playerToken?: unknown } | undefined, ack?: AckCallback) => {
        if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
        try {
          const code = typeof payload?.roomCode === 'string' ? payload.roomCode.trim().toUpperCase() : '';
          const token = typeof payload?.playerToken === 'string' ? payload.playerToken : '';
          if (!ROOM_CODE_PATTERN.test(code)) return ack?.(reject('invalid-room-code'));
          const room = rooms.get(code);
          if (!room) return ack?.(reject('room-not-found'));

          const seat = SEATS.map((color) => room.seats[color]).find(
            (candidate): candidate is Seat =>
              candidate !== undefined && token.length > 0 && candidate.token === token,
          );
          if (!seat) return ack?.(reject('invalid-token'));

          detachSocket();
          seat.socketId = socket.id;
          socket.data.roomCode = room.code;
          socket.data.color = seat.color;
          touchRoom(room);
          broadcastRoomStatus(io, room);
          ack?.(
            accept({
              roomCode: room.code,
              color: seat.color,
              state: room.engine.sanitize(seat.color),
            }),
          );
        } catch (error) {
          ack?.(failure(error));
        }
      },
    );

    socket.on('submit_mole', (payload: { targetPieceId?: unknown } | undefined, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      const auth = authenticated();
      if (!auth) return ack?.(reject('not-in-room'));
      if (typeof payload?.targetPieceId !== 'string') return ack?.(reject('bad-input'));
      try {
        auth.room.engine.submitMole(auth.seat.color, payload.targetPieceId);
        touchRoom(auth.room);
        broadcastRoomState(io, auth.room);
        ack?.(accept());
        scheduleBotIfNeeded(io, auth.room);
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('submit_turn', (payload: unknown, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      const auth = authenticated();
      if (!auth) return ack?.(reject('not-in-room'));
      if (!isTurnPayload(payload)) return ack?.(reject('bad-input'));
      try {
        const report = auth.room.engine.applyTurn(auth.seat.color, payload);
        touchRoom(auth.room);
        broadcastRoomState(io, auth.room);
        emitPublicEvents(io, auth.room, report);
        ack?.(accept({ report }));
        scheduleBotIfNeeded(io, auth.room);
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('resign', (_payload: unknown, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      const auth = authenticated();
      if (!auth) return ack?.(reject('not-in-room'));
      try {
        const state = auth.room.engine.getState();
        if (state.phase !== 'playing' || state.status !== 'active') return ack?.(reject('not-playing'));
        cancelBotTimer(auth.room);
        finishByResignation(state, auth.seat.color);
        touchRoom(auth.room);
        broadcastRoomState(io, auth.room);
        emitToSeats(io, auth.room, 'public_event', {
          kind: 'game-over',
          ply: state.ply,
          status: state.status,
          reason: 'resignation',
        });
        ack?.(accept({ status: state.status }));
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('rematch', (_payload: unknown, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      const auth = authenticated();
      if (!auth) return ack?.(reject('not-in-room'));
      try {
        const room = auth.room;
        if (room.engine.getState().phase !== 'finished') return ack?.(reject('not-finished'));
        touchRoom(room);

        // A bot always accepts instantly: swap seats, rebuild, restart Phase 0.
        if (room.bot) {
          const humanSeat = auth.seat;
          const botSeat = room.seats[opposite(humanSeat.color)];
          if (!botSeat) return ack?.(reject('room-not-ready'));
          cancelBotTimer(room);
          const humanColor: Color = opposite(humanSeat.color);
          humanSeat.color = humanColor;
          botSeat.color = opposite(humanColor);
          const seats: Partial<Record<Color, Seat>> = {};
          seats[humanSeat.color] = humanSeat;
          seats[botSeat.color] = botSeat;
          room.seats = seats;
          room.bot = { color: botSeat.color, difficulty: room.bot.difficulty };
          room.rematchVotes.clear();
          room.engine = new GameEngine(createInitialState(room.code));
          socket.data.color = humanColor;
          broadcastRoomState(io, room);
          broadcastRoomStatus(io, room);
          ack?.(accept({ started: true }));
          scheduleBotIfNeeded(io, room);
          return;
        }

        const whiteSeat = room.seats.white;
        const blackSeat = room.seats.black;
        if (!whiteSeat || !blackSeat) return ack?.(reject('room-not-ready'));

        room.rematchVotes.add(auth.seat.color);
        broadcastRoomStatus(io, room);
        if (room.rematchVotes.size < 2) {
          return ack?.(accept({ waiting: true }));
        }

        // Both players agreed: same seats, swapped colors, fresh Phase 0.
        whiteSeat.color = 'black';
        blackSeat.color = 'white';
        room.seats = { white: blackSeat, black: whiteSeat };
        room.rematchVotes.clear();
        room.engine = new GameEngine(createInitialState(room.code));
        for (const color of SEATS) {
          const seat = room.seats[color];
          if (!seat?.socketId) continue;
          const seatSocket = io.sockets.sockets.get(seat.socketId);
          if (seatSocket) seatSocket.data.color = color;
        }
        broadcastRoomState(io, room);
        broadcastRoomStatus(io, room);
        ack?.(accept({ started: true }));
      } catch (error) {
        ack?.(failure(error));
      }
    });

    socket.on('leave_room', (_payload: unknown, ack?: AckCallback) => {
      if (!allowAction()) return ack?.(reject('rate-limited', 'Too many actions — slow down.'));
      const auth = authenticated();
      if (!auth) return ack?.(accept());
      const { room, seat } = auth;
      seat.socketId = null;
      delete socket.data.roomCode;
      delete socket.data.color;
      if (room.bot) cancelBotTimer(room);
      touchRoom(room);
      broadcastRoomStatus(io, room);
      ack?.(accept());
    });

    socket.on('disconnect', () => {
      const room = roomOfSocket();
      if (!room) return;
      const seat = findSeat(room, socket.id);
      if (!seat) return;
      seat.socketId = null;
      if (room.bot) cancelBotTimer(room);
      touchRoom(room);
      broadcastRoomStatus(io, room);
    });
  });

  const close = (): Promise<void> =>
    new Promise((resolve) => {
      clearInterval(sweeper);
      for (const room of rooms.values()) cancelBotTimer(room);
      io.close(() => resolve());
    });

  return { app, httpServer, io, rooms, close };
}
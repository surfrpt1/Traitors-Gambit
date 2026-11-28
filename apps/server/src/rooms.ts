import { randomInt, randomUUID } from 'node:crypto';
import { GameEngine, createInitialState, type BotDifficulty, type Color } from '@traitors-gambit/engine';

export const ROOM_CODE_LENGTH = 6;

// 0/O and 1/I are excluded so a code can be read aloud without ambiguity.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface Seat {
  color: Color;
  token: string;
  socketId: string | null;
}

export interface BotSeat {
  color: Color;
  difficulty: BotDifficulty;
}

export interface Room {
  code: string;
  engine: GameEngine;
  seats: Partial<Record<Color, Seat>>;
  /** Colors that asked for a rematch on the current finished game. */
  rematchVotes: Set<Color>;
  /** Present only for solo games: the virtual seat and its pending timer. */
  bot?: BotSeat;
  botTimer?: ReturnType<typeof setTimeout>;
  /** Last time anyone did something meaningful in this room; drives idle cleanup. */
  lastActivity: number;
}

export function generateRoomCode(taken: (code: string) => boolean): string {
  for (;;) {
    let code = '';
    for (let index = 0; index < ROOM_CODE_LENGTH; index += 1) {
      code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    }
    if (!taken(code)) return code;
  }
}

export function createRoom(code: string): Room {
  return {
    code,
    engine: new GameEngine(createInitialState(code)),
    seats: {},
    rematchVotes: new Set(),
    lastActivity: Date.now(),
  };
}

export function touchRoom(room: Room): void {
  room.lastActivity = Date.now();
}

export function createPlayerToken(): string {
  return randomUUID();
}
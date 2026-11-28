import { GameEngine, createStateFromPosition, parseSquare } from '../src';
import type { Piece, PositionSpec } from '../src';

export function engineFrom(spec: PositionSpec): GameEngine {
  return new GameEngine(createStateFromPosition(spec));
}

export function pieceAt(engine: GameEngine, name: string): Piece | null {
  return engine.getState().board[parseSquare(name)];
}

export function idAt(engine: GameEngine, name: string): string {
  const piece = pieceAt(engine, name);
  if (!piece) throw new Error(`No piece at ${name}`);
  return piece.id;
}

export function sq(name: string): number {
  return parseSquare(name);
}

export function logKinds(engine: GameEngine): string[] {
  return engine.getState().log.map((entry) => entry.kind);
}
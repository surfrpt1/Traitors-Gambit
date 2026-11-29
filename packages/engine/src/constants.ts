import type { PieceType } from './types';

export const STARTING_GOLD = 6;
export const TURN_INCOME = 0;
export const MAX_GOLD = 15;
export const MAX_PAID_BRIBES = 3;
export const MOLE_COST = 0;
export const AUDIT_COST = 4;
export const AUDIT_REWARD = 6;
export const SLEEPER_CAP = 2;
export const FIFTY_MOVE_PLIES = 100;

/** null = royal immunity, cannot be bribed at any price. */
export const BRIBE_COST: Record<PieceType, number | null> = {
  pawn: 3,
  knight: 7,
  bishop: 7,
  rook: 11,
  queen: null,
  king: null,
};

export const CAPTURE_BOUNTY: Record<PieceType, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 6,
  king: 0,
};

export const ROYAL_TYPES: ReadonlySet<PieceType> = new Set<PieceType>(['king', 'queen']);
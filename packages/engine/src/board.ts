import type { Color, Square } from './types';

export const FILES = 'abcdefgh';

export function squareIndex(file: number, rank: number): Square {
  return rank * 8 + file;
}

export function fileOf(square: Square): number {
  return square % 8;
}

export function rankOf(square: Square): number {
  return Math.floor(square / 8);
}

export function squareName(square: Square): string {
  return `${FILES[fileOf(square)]}${rankOf(square) + 1}`;
}

export function parseSquare(name: string): Square {
  const match = /^([a-h])([1-8])$/.exec(name.trim().toLowerCase());
  if (!match) throw new Error(`Invalid square name: ${name}`);
  return squareIndex(FILES.indexOf(match[1]), Number(match[2]) - 1);
}

export function insideBoard(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

export function opposite(color: Color): Color {
  return color === 'white' ? 'black' : 'white';
}

export function colorName(color: Color): string {
  return color === 'white' ? 'White' : 'Black';
}

export function isSquare(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value < 64;
}
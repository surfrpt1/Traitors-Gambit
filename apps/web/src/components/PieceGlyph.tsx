import type { ReactNode } from 'react';
import type { Color, PieceType } from '@traitors-gambit/engine';

const SHAPES: Record<PieceType, ReactNode> = {
  pawn: (
    <>
      <circle cx="22.5" cy="13.5" r="5.4" />
      <path d="M17.6 22.5h9.8c0 5-1.5 7.5-2.4 10.5h-5c-.9-3-2.4-5.5-2.4-10.5z" />
      <rect x="13.5" y="32.5" width="18" height="4.4" rx="2" />
    </>
  ),
  rook: (
    <>
      <path d="M12.5 9.5h5v3.6h4V9.5h2v3.6h4V9.5h5v8.8l-3.3 2.6v8.3l3.3 2.6v4.2h-22v-4.2l3.3-2.6v-8.3l-3.3-2.6z" />
      <rect x="11" y="32.5" width="23" height="4.2" rx="2" />
    </>
  ),
  knight: (
    <>
      <path d="M14.5 33.5c.7-4.6 2.4-7.3 4.9-9.6 1.8-1.6 2.5-3.2 1.6-4.3-2 1.7-3.7 2.5-4.9 1.7-1.2-1.6.1-4.4 3.3-6.6l2.6-4.2 4.6 3.1c4.7 3.1 6.9 7 6.9 11.6v8.3z" />
      <rect x="12.5" y="32.5" width="21" height="4.4" rx="2" />
      <circle cx="20.2" cy="16.4" r="1" opacity="0.55" />
    </>
  ),
  bishop: (
    <>
      <path d="M22.5 5.6a2.1 2.1 0 0 0-1.4 3.7c-2.5 1.6-4.3 4-4.3 6.9 0 1.7.7 3.2 1.8 4.4-1.9 3.3-3.4 6.6-3.9 10.4h15.6c-.5-3.8-2-7.1-3.9-10.4 1.1-1.2 1.8-2.7 1.8-4.4 0-2.9-1.8-5.3-4.3-6.9a2.1 2.1 0 0 0-1.4-3.7z" />
      <rect x="12" y="32.5" width="21" height="4.4" rx="2" />
      <path d="M22.5 12.4v6.4M19.3 15.6h6.4" fill="none" strokeWidth="1.4" opacity="0.6" />
    </>
  ),
  queen: (
    <>
      <path d="M9.8 13.2l4.6 3.5 3.2-6.6 4.9 6.1 4.9-6.1 3.2 6.6 4.6-3.5-2.2 15.1H12z" />
      <circle cx="9.8" cy="12.2" r="1.7" />
      <circle cx="17.6" cy="9.1" r="1.7" />
      <circle cx="22.5" cy="11.0" r="1.7" />
      <circle cx="27.4" cy="9.1" r="1.7" />
      <circle cx="35.2" cy="12.2" r="1.7" />
      <rect x="11" y="30.6" width="23" height="4.2" rx="2" />
      <rect x="13.5" y="35.4" width="18" height="3.4" rx="1.7" />
    </>
  ),
  king: (
    <>
      <path d="M22.5 4.6v7.2M19 7.8h7" fill="none" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M11.6 16.4l3.4 10.9h15l3.4-10.9-5.2 3.2-3.1-5.6-2.6 4.6-2.6-4.6-3.1 5.6z" />
      <rect x="10.5" y="30.9" width="24" height="4.3" rx="2" />
      <rect x="13.5" y="35.7" width="18" height="3.3" rx="1.6" />
    </>
  ),
};

interface PieceGlyphProps {
  type: PieceType;
  color: Color;
  className?: string;
}

export function PieceGlyph({ type, color, className }: PieceGlyphProps) {
  const light = color === 'white';
  const fill = light ? '#f3efe4' : '#161b25';
  const stroke = light ? '#333a49' : '#c8cdd8';
  return (
    <svg
      viewBox="0 0 45 45"
      className={className ?? 'h-full w-full'}
      aria-hidden="true"
      focusable="false"
      style={{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.45))' }}
    >
      <g fill={fill} stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
        {SHAPES[type]}
      </g>
    </svg>
  );
}
import type { Color, PieceType } from '@traitors-gambit/engine';
import { pieceName } from '../format';
import { PieceGlyph } from './PieceGlyph';

const CHOICES: Array<{ type: PieceType; note?: string }> = [
  { type: 'queen', note: 'Royal immunity — cannot be bribed' },
  { type: 'rook' },
  { type: 'bishop' },
  { type: 'knight' },
];

interface PromotionModalProps {
  color: Color;
  onPick: (type: PieceType) => void;
  onCancel: () => void;
}

export function PromotionModal({ color, onPick, onCancel }: PromotionModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-obsidian/75 p-4 backdrop-blur-sm">
      <div className="panel w-full max-w-sm animate-banner-in p-5" role="dialog" aria-modal="true" aria-label="Choose promotion">
        <p className="label">Pawn promotion</p>
        <h2 className="mt-1 font-display text-xl text-parchment">Promote to…</h2>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {CHOICES.map(({ type, note }) => (
            <button
              key={type}
              type="button"
              onClick={() => onPick(type)}
              className="group rounded-lg border border-line bg-raised/70 p-3 text-left transition hover:border-ember/60 hover:bg-ember/10"
            >
              <div className="flex items-center gap-2.5">
                <span className="h-9 w-9 shrink-0">
                  <PieceGlyph type={type} color={color} />
                </span>
                <span className="text-sm font-medium text-parchment">{pieceName(type)}</span>
              </div>
              {note && <p className="mt-1.5 text-[10px] leading-snug text-ember/70">{note}</p>}
            </button>
          ))}
        </div>
        <button type="button" onClick={onCancel} className="btn-ghost mt-4 w-full">
          Cancel move
        </button>
      </div>
    </div>
  );
}
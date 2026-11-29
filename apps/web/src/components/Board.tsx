import { Fragment } from 'react';
import {
  FILES,
  squareIndex,
  squareName,
  type ClientGameView,
  type ClientPiece,
  type LastMove,
} from '@traitors-gambit/engine';
import { SpyBadge, TraitorBadge } from './Badges';
import { PieceGlyph } from './PieceGlyph';

interface BoardProps {
  view: ClientGameView;
  selected: number | null;
  targets: ReadonlySet<number>;
  mode: 'bribe' | 'audit' | null;
  modeTargets: ReadonlySet<number>;
  stagedSquare: number | null;
  moleSquare: number | null;
  lastMove: LastMove | null;
  flashSquare: number | null;
  onSquare: (square: number) => void;
}

const LIGHT = '#cbc2ac';
const DARK = '#3c465c';

function pieceLabel(piece: ClientPiece): string {
  return `${piece.apparentColor} ${piece.type}${piece.isRevealed ? ' (revealed traitor)' : ''}${
    piece.secretlyOwned ? ' (your sleeper)' : ''
  }`;
}

export function Board({
  view,
  selected,
  targets,
  mode,
  modeTargets,
  stagedSquare,
  moleSquare,
  lastMove,
  flashSquare,
  onSquare,
}: BoardProps) {
  const whiteView = view.yourColor === 'white';
  const ranks = whiteView ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = whiteView ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const molePhase = view.phase === 'mole-selection';

  return (
    <div className="w-full max-w-[min(72vh,640px)] select-none">
      <div className="grid grid-cols-[1.5rem_repeat(8,minmax(0,1fr))] overflow-hidden rounded-lg shadow-[0_25px_70px_rgba(0,0,0,0.55)] ring-1 ring-line/90">
        {ranks.map((rank) => (
          <Fragment key={rank}>
            <div className="flex items-center justify-center bg-panel/60 font-mono text-[11px] text-parchment/40">
              {rank + 1}
            </div>
            {files.map((file) => {
              const square = squareIndex(file, rank);
              const piece = view.board[square];
              const dark = (file + rank) % 2 === 0;
              const isTarget = targets.has(square);
              const isCapture = isTarget && piece !== null;
              // A legal capture of the enemy King ends the match instantly.
              const isKingCapture =
                isCapture &&
                piece !== null &&
                piece.type === 'king' &&
                piece.apparentColor !== view.yourColor &&
                !piece.secretlyOwned;
              const isMoleCandidate =
                molePhase && piece !== null && piece.type === 'pawn' && piece.apparentColor !== view.yourColor;
              const isModeTarget = modeTargets.has(square);
              const isLastFrom = lastMove !== null && lastMove.from === square;
              const isLastTo = lastMove !== null && lastMove.to === square;
              const lastMoveCapture = lastMove !== null && lastMove.to === square && lastMove.capturedType !== null;
              const classes = [
                'relative flex aspect-square flex-1 items-center justify-center',
                'transition-[filter] duration-150 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ember',
              ];

              return (
                <button
                  key={square}
                  type="button"
                  onClick={() => onSquare(square)}
                  style={{ backgroundColor: dark ? DARK : LIGHT }}
                  className={classes.join(' ')}
                  aria-label={`${squareName(square)}${piece ? `, ${pieceLabel(piece)}` : ''}`}
                >
                  {isLastFrom && (
                    <span className="pointer-events-none absolute inset-0 border-2 border-dashed border-ember/70 bg-ember/10" />
                  )}
                  {isLastTo && (
                    <span
                      className={`pointer-events-none absolute inset-0 ring-2 ring-inset ${
                        lastMoveCapture ? 'bg-blood/25 ring-blood/80' : 'bg-ember/25 ring-ember'
                      }`}
                    />
                  )}
                  {isMoleCandidate && <span className="absolute inset-0 bg-ember/15" />}
                  {square === stagedSquare && <span className="absolute inset-0 bg-ember/15" />}

                  {square === selected && (
                    <span className="absolute inset-0 ring-2 ring-inset ring-ember" />
                  )}
                  {square === moleSquare && (
                    <span className="absolute inset-0 ring-2 ring-inset ring-ember" />
                  )}
                  {isModeTarget && (
                    <span className="absolute inset-0 border-2 border-dashed border-ember/80" />
                  )}

                  {isTarget && !isCapture && (
                    <span className="pointer-events-none absolute h-[26%] w-[26%] rounded-full bg-obsidian/35" />
                  )}
                  {isCapture && !isKingCapture && (
                    <span className="pointer-events-none absolute inset-[6%] rounded-full border-[3px] border-blood/70" />
                  )}
                  {isKingCapture && (
                    <span
                      className="pointer-events-none absolute inset-[2%] z-20 animate-pulse rounded-full border-4 border-blood"
                      title="Capture the King — wins the match"
                    />
                  )}

                  {piece && (
                    <span className="relative z-10 h-[82%] w-[82%]">
                      <PieceGlyph type={piece.type} color={piece.apparentColor} />
                    </span>
                  )}

                  {piece?.secretlyOwned && (
                    <span
                      className="absolute inset-0 z-20 animate-spy-pulse rounded-sm"
                      title="Your sleeper — it will turn on its owner once active"
                    >
                      <SpyBadge className="absolute right-1 top-1 h-4 w-4" />
                    </span>
                  )}

                  {piece?.isRevealed && (
                    <TraitorBadge
                      className="absolute bottom-1 right-1 z-20 h-4 w-4"
                      title="Revealed traitor — locked and cannot be bribed again"
                    />
                  )}

                  {square === flashSquare && (
                    <span className="pointer-events-none absolute inset-0 z-30 animate-traitor-flash bg-blood" />
                  )}
                </button>
              );
            })}
          </Fragment>
        ))}
        <div className="bg-panel/60" />
        {files.map((file) => (
          <div
            key={file}
            className="flex items-center justify-center bg-panel/60 py-1 font-mono text-[11px] text-parchment/40"
          >
            {FILES[file]}
          </div>
        ))}
      </div>
      {mode !== null && (
        <p className="mt-2 text-center text-xs text-ember/80">
          Target mode active — click a highlighted piece to stage the {mode === 'bribe' ? 'bribe' : 'audit'}.
        </p>
      )}
    </div>
  );
}
import { useState, type ReactNode } from 'react';
import {
  AUDIT_COST,
  AUDIT_REWARD,
  BRIBE_COST,
  CAPTURE_BOUNTY,
  FIFTY_MOVE_PLIES,
  MAX_GOLD,
  MAX_PAID_BRIBES,
  SLEEPER_CAP,
  STARTING_GOLD,
  TURN_INCOME,
  type PieceType,
} from '@traitors-gambit/engine';
import { pieceName } from '../format';
import { SpyBadge, TraitorBadge } from './Badges';
import { PieceGlyph } from './PieceGlyph';

interface RulesContentProps {
  density?: 'page' | 'panel';
  initialOpen?: number[];
  className?: string;
}

const BRIBE_ORDER: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const BOUNTY_ORDER: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

function bribeLabel(type: PieceType): string {
  const cost = BRIBE_COST[type];
  return cost === null ? 'Immune' : `${cost}g`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/40 py-1.5 last:border-0">
      <dt className="text-parchment/60">{label}</dt>
      <dd className="font-mono text-[13px] text-ember">{value}</dd>
    </div>
  );
}

function CostRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/40 py-1.5 last:border-0">
      <span className="text-parchment/60">{label}</span>
      <span className={`font-mono text-[13px] ${value === 'Immune' ? 'italic text-parchment/40' : 'text-ember'}`}>
        {value}
      </span>
    </div>
  );
}

function EdgeCase({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="text-parchment/70">
      <span className="font-medium text-parchment/90">{title}.</span> {children}
    </li>
  );
}

export function RulesContent({ density = 'page', initialOpen = [1], className = '' }: RulesContentProps) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(initialOpen));
  const compact = density === 'panel';

  const toggle = (id: number) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const section = (id: number, title: string, body: ReactNode) => (
    <section key={id} className="overflow-hidden rounded-lg border border-line/80 bg-obsidian/40">
      <button
        type="button"
        onClick={() => toggle(id)}
        aria-expanded={open.has(id)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition hover:bg-raised/40"
      >
        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ember/40 text-[10px] font-semibold text-ember">
          {id}
        </span>
        <span className="flex-1 text-sm font-medium text-parchment">{title}</span>
        <svg
          viewBox="0 0 16 16"
          className={`h-3.5 w-3.5 shrink-0 text-parchment/40 transition-transform ${open.has(id) ? 'rotate-180' : ''}`}
          fill="none"
          aria-hidden="true"
        >
          <path d="M3.5 6l4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      {open.has(id) && (
        <div
          className={`border-t border-line/60 px-3 ${compact ? 'space-y-2.5 py-2.5 text-xs leading-relaxed' : 'space-y-3 py-3.5 text-sm leading-relaxed'} text-parchment/70`}
        >
          {body}
        </div>
      )}
    </section>
  );

  const miniSquare = (children: ReactNode, extra = '') => (
    <span
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[#3c465c] ring-1 ring-line ${extra}`}
    >
      {children}
    </span>
  );

  return (
    <div className={`space-y-2 ${className}`}>
      {section(
        1,
        'The core twist & winning',
        <>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>Pieces move exactly as in standard chess, and check, checkmate, and castling safety all apply.</li>
            <li>
              Check is judged only by a piece&rsquo;s{' '}
              <span className="font-medium text-parchment/90">apparent colour</span>. An unrevealed sleeper never
              creates a phantom check or pin, so the rule reveals nothing about who secretly serves whom.
            </li>
            <li>
              You win by <span className="font-medium text-parchment/90">checkmate</span>. A match can also end by
              stalemate, insufficient material, threefold repetition, the 50-move rule, or resignation.
            </li>
            <li>
              Castling obeys full safety: you may not castle out of check, through an attacked square, or into
              check.
            </li>
          </ul>
          <p className="rounded border border-line/60 bg-panel/50 px-2.5 py-2 text-[11px] text-parchment/50">
            The hidden information is the whole game: any piece on the board may secretly answer to the other
            player.
          </p>
        </>,
      )}

      {section(
        2,
        'Board legend',
        <>
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              {miniSquare(
                <>
                  <span className="h-[72%] w-[72%]">
                    <PieceGlyph type="pawn" color="black" />
                  </span>
                  <span className="absolute inset-0 animate-spy-pulse rounded" />
                  <SpyBadge className="absolute right-0.5 top-0.5 h-3.5 w-3.5" />
                </>,
              )}
              <p>
                <span className="font-medium text-ember">Amber ring + eye badge</span> — one of your secret
                sleepers. This marker is visible only to you.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {miniSquare(
                <>
                  <span className="h-[72%] w-[72%]">
                    <PieceGlyph type="pawn" color="white" />
                  </span>
                  <span className="absolute inset-0 rounded ring-1 ring-inset ring-blood/70" />
                  <TraitorBadge className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5" />
                </>,
              )}
              <p>
                <span className="font-medium text-blood">Crimson emblem</span> — a revealed traitor. It has
                permanently switched sides, is visible to both players, and can never be bribed again.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                {miniSquare(
                  <span className="h-[78%] w-[78%]">
                    <PieceGlyph type="king" color="white" />
                  </span>,
                )}
                {miniSquare(
                  <span className="h-[78%] w-[78%]">
                    <PieceGlyph type="queen" color="white" />
                  </span>,
                )}
              </span>
              <p>
                <span className="font-medium text-parchment/90">Royal pieces (King / Queen)</span> — immune to
                bribes and audits at any price.
              </p>
            </div>
          </div>
        </>,
      )}

      {section(
        3,
        'Match flow: Phase 0 → turn order',
        <>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ember/70">
            Phase 0 — pre-game mole
          </p>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>Both players simultaneously pick 1 enemy Pawn for 0 gold, before Turn 1 begins.</li>
            <li>
              Your mole counts toward your cap of {SLEEPER_CAP} unrevealed sleepers.
            </li>
          </ul>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ember/70">Every turn</p>
          <ul className="list-disc space-y-1.5 pl-4">
            <li>Make 1 chess move — either your own piece or a ready sleeper.</li>
            <li>
              Optionally bundle exactly 1 Secret Action with that move: a <span className="text-ember">Bribe</span>{' '}
              or an <span className="text-ember">Audit</span>.
            </li>
            <li>
              Secret actions execute <span className="font-medium text-parchment/90">after</span> your move, so a
              capture bounty can pay for a bribe on that very turn.
            </li>
            <li>
              <span className="font-mono text-ember">
                {TURN_INCOME > 0 ? `+${TURN_INCOME}g` : 'No passive income'}
              </span>{' '}
              — gold is capture-driven: bounties for captures and confiscated assets from a successful audit.
            </li>
            <li>
              A move that would leave your own King in apparent check is illegal — escape, block, or capture the
              attacker. Kings themselves are never captured; checkmate ends the game.
            </li>
            <li>
              Each player may fund at most{' '}
              <span className="font-mono text-ember">{MAX_PAID_BRIBES}</span> paid bribes per match; the free
              Phase 0 mole does not count against that limit.
            </li>
          </ul>
        </>,
      )}

      {section(
        4,
        'Economy & costs',
        <>
          <div className={`grid gap-2.5 ${compact ? '' : 'sm:grid-cols-2'}`}>
            <div className="rounded-lg border border-line/70 bg-panel/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-parchment/40">Treasury</p>
              <dl className="mt-1.5 text-xs">
                <Stat label="Starting gold" value={`${STARTING_GOLD}g`} />
                <Stat label="Treasury cap" value={`${MAX_GOLD}g`} />
                <Stat
                  label="Passive income"
                  value={TURN_INCOME > 0 ? `+${TURN_INCOME}g / turn` : 'None — capture-driven'}
                />
                <Stat label="Paid bribes / match" value={`${MAX_PAID_BRIBES} + 1 free mole`} />
                <Stat label="Sleeper cap" value={`${SLEEPER_CAP} unrevealed`} />
              </dl>
            </div>
            <div className="rounded-lg border border-line/70 bg-panel/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-parchment/40">Bribe costs</p>
              <div className="mt-1.5 text-xs">
                {BRIBE_ORDER.map((type) => (
                  <CostRow key={type} label={pieceName(type)} value={bribeLabel(type)} />
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-panel/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-parchment/40">
                Capture bounties
              </p>
              <div className="mt-1.5 text-xs">
                {BOUNTY_ORDER.map((type) => (
                  <CostRow
                    key={type}
                    label={pieceName(type)}
                    value={`+${CAPTURE_BOUNTY[type]}g`}
                  />
                ))}
                <CostRow label="King" value="Never captured — checkmate ends it" />
              </div>
            </div>
            <div className="rounded-lg border border-line/70 bg-panel/60 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-parchment/40">
                Loyalty audit
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-parchment/60">
                Costs <span className="font-mono text-ember">{AUDIT_COST}g</span> on one of your own non-royal
                pieces.
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-parchment/60">
                <span className="font-medium text-parchment/85">Traitor found:</span> the piece is executed
                immediately, its assets are confiscated for{' '}
                <span className="font-mono text-ember">+{AUDIT_REWARD}g</span>, and the execution is publicly
                announced. Net gain:{' '}
                <span className="font-mono text-ember">+{AUDIT_REWARD - AUDIT_COST}g</span> after the audit fee
                (treasury capped at {MAX_GOLD}g).
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-parchment/60">
                <span className="font-medium text-parchment/85">Loyal:</span> the {AUDIT_COST}g is spent
                silently. Your opponent is <span className="font-medium">not</span> notified.
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-parchment/60">
                <span className="font-medium text-parchment/85">Pinned:</span> a piece shielding your King from
                check cannot be audited — executing it would leave your King exposed.
              </p>
            </div>
          </div>
        </>,
      )}

      {section(
        5,
        'Betrayal rules & edge cases',
        <ul className="list-disc space-y-2 pl-4">
          <EdgeCase title="1-turn fuse">
            A piece you bribe must survive at least 1 opponent turn before it can activate.
          </EdgeCase>
          <EdgeCase title="Home-rank pawn lock">
            A bribed or mole Pawn on its apparent starting rank (rank 2 for White pawns, rank 7 for Black
            pawns) stays dormant until its apparent owner moves it off that rank.
          </EdgeCase>
          <EdgeCase title="No turn-0 assassination">
            On the exact turn a traitor flips sides it cannot capture the enemy King. It may still give check
            or even deliver instant checkmate, because the King is never captured — mate ends the game.
          </EdgeCase>
          <EdgeCase title="Flipped pawn direction">
            Once revealed, a traitor Pawn reverses direction and marches toward its former King: 1 square
            forward, diagonal captures, no double-step.
          </EdgeCase>
          <EdgeCase title="Queen promotion immunity">
            If your opponent promotes a Pawn you secretly bribed into a Queen, Royal Immunity breaks your
            bribe. Promoting to Rook, Bishop or Knight keeps your spy intact.
          </EdgeCase>
          <EdgeCase title="Sleeper rescue">
            While in check you may still parry by activating a ready sleeper — the reveal happens as part of the
            move. The only test is whether your King is safe afterwards, so a traitor can block the check line or
            capture the checker.
          </EdgeCase>
          <EdgeCase title="Castling">
            Castling works normally even with a bribed Rook — the spy stays hidden — but obeys full safety: never
            out of, through, or into check.
          </EdgeCase>
          <EdgeCase title="Draws">
            A 50-move clock ({FIFTY_MOVE_PLIES} plies) ends in a draw; it resets on a capture, a pawn push, a
            betrayal reveal, or an audit execution. Stalemate (no legal move, not in check), bare King-vs-King
            insufficient material, and threefold repetition (the same publicly visible position occurring three
            times) also draw.
          </EdgeCase>
        </ul>,
      )}

      {!compact && (
        <p className="pt-1 text-[11px] text-parchment/35">
          Every price and limit above is generated from the engine constants, so this guide always matches the
          live game.
        </p>
      )}
    </div>
  );
}
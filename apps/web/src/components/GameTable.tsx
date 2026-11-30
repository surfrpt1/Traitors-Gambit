import { useEffect, useRef, useState } from 'react';
import {
  AUDIT_COST,
  BRIBE_COST,
  isPinnedToApparentKing,
  opposite,
  squareName,
  type ClientGameView,
  type ClientPiece,
  type PieceType,
  type SecretAction,
} from '@traitors-gambit/engine';
import { colorLabel, endReasonText, pieceName, statusText } from '../format';
import type { RoomStatus } from '../useGame';
import { Board } from './Board';
import { MatchLog } from './MatchLog';
import { PromotionModal } from './PromotionModal';
import { RulesContent } from './RulesContent';
import { SegmentedTabs } from './SegmentedTabs';

interface GameTableProps {
  view: ClientGameView;
  status: RoomStatus | null;
  connected: boolean;
  flashSquare: number | null;
  submitMole: (pieceId: string) => Promise<boolean>;
  submitTurn: (
    move: { from: number; to: number; promotion?: PieceType },
    secretAction?: SecretAction,
  ) => Promise<boolean>;
  resign: () => Promise<void>;
  rematch: () => Promise<void>;
  leaveRoom: () => void;
  notify: (tone: 'error' | 'event' | 'info', title: string, detail?: string) => void;
}

export function GameTable({
  view,
  status,
  connected,
  flashSquare,
  submitMole,
  submitTurn,
  resign,
  rematch,
  leaveRoom,
  notify,
}: GameTableProps) {
  const [selected, setSelected] = useState<number | null>(null);
  const [stageMode, setStageMode] = useState<'bribe' | 'audit' | null>(null);
  const [staged, setStaged] = useState<SecretAction | null>(null);
  const [promotion, setPromotion] = useState<{ from: number; to: number } | null>(null);
  const [moleChoice, setMoleChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resignArmed, setResignArmed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'log' | 'rules'>('log');
  const [rulesDrawer, setRulesDrawer] = useState(false);
  const [summaryDismissed, setSummaryDismissed] = useState(false);

  const sleeperHintPly = useRef<number>(-1);

  const yourColor = view.yourColor;
  const myTurn = view.phase === 'playing' && view.turn === yourColor;
  const yourKingInCheck = view.phase === 'playing' && view.inCheck === yourColor;
  const finished = view.phase === 'finished';
  const botGame = status?.isBotGame ?? false;
  const botLabel = status?.botDifficulty === 'casual' ? 'Casual' : 'Tactical';
  const botThinking = botGame && view.phase === 'playing' && !myTurn;

  useEffect(() => {
    setSelected(null);
    setPromotion(null);
  }, [view.ply, view.phase, yourColor]);

  useEffect(() => {
    if (view.moleLocked.you) setMoleChoice(null);
  }, [view.moleLocked.you]);

  useEffect(() => {
    if (view.phase !== 'playing') {
      setStageMode(null);
      setStaged(null);
    }
  }, [view.phase]);

  useEffect(() => {
    if (view.phase !== 'finished') setSummaryDismissed(false);
  }, [view.phase]);

  useEffect(() => {
    if (myTurn) setResignArmed(false);
  }, [myTurn]);

  const canBribePiece = (piece: ClientPiece): boolean =>
    piece.apparentColor === opposite(yourColor) &&
    piece.canBeBribed &&
    !piece.isRevealed &&
    !piece.secretlyOwned;

  const canAuditPiece = (piece: ClientPiece, square: number): boolean =>
    piece.apparentColor === yourColor &&
    piece.canBeBribed &&
    !piece.isRevealed &&
    !isPinnedToApparentKing(view.board, square);

  // Does an audit candidate exist only because its owners are pinned? Drives the hint.
  const hasPinnedAuditCandidate = view.board.some(
    (piece, square) =>
      piece !== null &&
      piece.apparentColor === yourColor &&
      piece.canBeBribed &&
      !piece.isRevealed &&
      isPinnedToApparentKing(view.board, square),
  );

  const targets = new Set<number>(
    selected === null
      ? []
      : view.legalMoves.filter((move) => move.from === selected).map((move) => move.to),
  );

  const modeTargets = new Set<number>(
    stageMode === null
      ? []
      : view.board.flatMap((piece, square) => {
          if (!piece) return [];
          const eligible = stageMode === 'bribe' ? canBribePiece(piece) : canAuditPiece(piece, square);
          return eligible ? [square] : [];
        }),
  );

  const moleSquare =
    moleChoice === null ? -1 : view.board.findIndex((piece) => piece?.id === moleChoice);
  const molePiece = moleSquare >= 0 ? view.board[moleSquare] : null;

  const stagedSquare =
    staged === null ? -1 : view.board.findIndex((piece) => piece?.id === staged.targetPieceId);
  const stagedPiece = stagedSquare >= 0 ? view.board[stagedSquare] : null;
  const stagedCost =
    staged && stagedPiece
      ? staged.type === 'BRIBE'
        ? BRIBE_COST[stagedPiece.type]
        : AUDIT_COST
      : null;

  const playMove = async (from: number, to: number, picked?: PieceType) => {
    if (busy) return;
    setBusy(true);
    const ok = await submitTurn({ from, to, ...(picked ? { promotion: picked } : {}) }, staged ?? undefined);
    setBusy(false);
    setPromotion(null);
    if (ok) {
      setStaged(null);
      setSelected(null);
      setStageMode(null);
    }
  };

  const handleSquare = (square: number) => {
    if (finished || busy) return;

    if (view.phase === 'mole-selection') {
      const piece = view.board[square];
      if (piece && piece.type === 'pawn' && piece.apparentColor === opposite(yourColor)) {
        setMoleChoice(piece.id);
      }
      return;
    }
    if (view.phase !== 'playing') return;

    const piece = view.board[square];

    if (stageMode !== null) {
      if (!piece) return;
      if (stageMode === 'bribe' && canBribePiece(piece)) {
        setStaged({ type: 'BRIBE', targetPieceId: piece.id });
        setStageMode(null);
      } else if (stageMode === 'audit' && canAuditPiece(piece, square)) {
        setStaged({ type: 'AUDIT', targetPieceId: piece.id });
        setStageMode(null);
      }
      return;
    }

    const movesFrom = view.legalMoves.filter((move) => move.from === square);
    if (movesFrom.length === 0 && piece?.secretlyOwned && myTurn) {
      if (sleeperHintPly.current !== view.ply) {
        sleeperHintPly.current = view.ply;
        notify(
          'info',
          'Sleeper is dormant',
          'It cannot activate yet — waiting on its 1-turn fuse, still on its home rank, or blocked.',
        );
      }
      setSelected(null);
      return;
    }
    if (movesFrom.length > 0) {
      setSelected(square);
      return;
    }
    if (selected === null) return;

    const options = view.legalMoves.filter((move) => move.from === selected && move.to === square);
    if (options.length === 0) {
      setSelected(null);
      return;
    }
    if (options.some((option) => option.promotion !== undefined)) {
      setPromotion({ from: selected, to: square });
    } else {
      void playMove(selected, square);
    }
  };

  const confirmMole = async () => {
    if (!moleChoice || busy) return;
    setBusy(true);
    await submitMole(moleChoice);
    setBusy(false);
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(view.gameId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const toggleStage = (mode: 'bribe' | 'audit') => {
    setStageMode((current) => (current === mode ? null : mode));
    setSelected(null);
  };

  // Wide screens have the sidebar in view; narrow ones get a slide-over drawer.
  const showRules = () => {
    if (window.matchMedia('(min-width: 1024px)').matches) {
      setSidebarTab('rules');
    } else {
      setRulesDrawer(true);
    }
  };

  const bribesLeft = view.maxPaidBribes - view.yourPaidBribesUsed;
  const canStageBribe = myTurn && !staged && view.yourGold >= 3 && bribesLeft > 0;
  const canStageAudit = myTurn && !staged && view.yourGold >= AUDIT_COST;

  const turnText = finished
    ? statusText(view.status)
    : view.phase === 'mole-selection'
      ? 'Phase 0 — mole selection'
      : view.turn === yourColor
        ? 'Your move'
        : botGame
          ? 'Bot is plotting…'
          : 'Opponent is moving';

  const winnerText = finished
    ? view.winner === null
      ? 'Draw'
      : view.winner === yourColor
        ? 'Victory'
        : 'Defeat'
    : '';

  const opponentWord = opposite(yourColor);

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1140px] flex-col gap-4 px-4 py-5 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-display text-lg uppercase tracking-[0.3em] text-parchment/90">Traitor&rsquo;s Gambit</p>
          {botGame ? (
            <p className="mt-1">
              <span className="chip border-ember/40 text-ember">VS BOT ({botLabel})</span>
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-parchment/40">
              Room <span className="font-mono tracking-widest text-ember">{view.gameId}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip">
            <span
              className={`h-2 w-2 rounded-full ${yourColor === 'white' ? 'bg-parchment' : 'bg-obsidian ring-1 ring-parchment/60'}`}
            />
            You are {colorLabel(yourColor)}
          </span>
          {finished ? (
            <button
              type="button"
              onClick={() => setSummaryDismissed(false)}
              title="Show the result summary"
              className="chip hover:border-ember/40 hover:text-ember"
            >
              {statusText(view.status)}
            </button>
          ) : (
            <span className={`chip ${myTurn ? 'border-ember/50 text-ember' : ''} ${botThinking ? 'animate-pulse' : ''}`}>
              {turnText}
            </span>
          )}
          {yourKingInCheck && (
            <span className="chip animate-pulse border-blood/60 font-semibold text-blood">CHECK</span>
          )}
          <span className="chip" title={connected ? 'Server connection live' : 'Reconnecting to the server'}>
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-blood'}`} />
            {connected ? 'Online' : 'Reconnecting'}
          </span>
          <button type="button" onClick={showRules} className="btn-ghost px-2.5 py-1 text-xs">
            Rules
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,620px)_360px] lg:items-start lg:justify-center lg:gap-8">
        <main className="flex min-w-0 flex-col items-center gap-3">
          {status !== null && !status.opponentJoined && (
            <div className="flex w-full max-w-[min(72vh,640px)] items-center justify-between gap-3 rounded-lg border border-ember/40 bg-ember/10 px-3.5 py-2.5">
              <p className="text-sm text-ember">
                Waiting for Black to join — share code{' '}
                <span className="font-mono text-base tracking-[0.3em]">{view.gameId}</span>
              </p>
              <button type="button" onClick={copyCode} className="btn-ember px-3 py-1 text-xs">
                {copied ? 'Copied' : 'Copy code'}
              </button>
            </div>
          )}

          {view.phase === 'mole-selection' && (
            <div className="w-full max-w-[min(72vh,640px)] animate-banner-in rounded-lg border border-ember/40 bg-ember/10 px-3.5 py-2.5">
              {!view.moleLocked.you ? (
                <>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-ember/80">
                    Phase 0 — choose your mole
                  </p>
                  <p className="mt-1 text-sm leading-snug text-parchment/75">
                    Click one enemy pawn to recruit it in secret. It stays dormant on its home rank, then
                    betrays its owner once activated.
                  </p>
                  <p className="mt-1.5 text-[11px] leading-snug text-parchment/45">
                    Pick any enemy Pawn (free). Remember: it stays dormant until your opponent moves it off its
                    starting rank.
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={confirmMole}
                      disabled={!moleChoice || busy}
                      className="btn-ember"
                    >
                      {busy ? 'Locking…' : 'Confirm mole'}
                    </button>
                    <span className="text-xs text-parchment/50">
                      {molePiece && moleSquare >= 0
                        ? `Selected ${squareName(moleSquare)} pawn`
                        : 'No pawn selected'}
                    </span>
                    <span className="ml-auto text-[11px] text-parchment/40">
                      {botGame ? 'Bot mole' : 'Opponent mole'}:{' '}
                      {view.moleLocked.opponent ? 'locked' : 'choosing…'}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-ember">
                    Mole locked — waiting for {botGame ? 'the bot' : 'opponent'}…
                  </p>
                  <span className="text-[11px] text-parchment/40">
                    {view.moleLocked.opponent ? (botGame ? 'Bot locked' : 'Opponent locked') : botGame ? 'Bot still choosing' : 'Opponent still choosing'}
                  </span>
                </div>
              )}
            </div>
          )}

          {stageMode !== null && (
            <div className="flex w-full max-w-[min(72vh,640px)] animate-banner-in items-center justify-between gap-3 rounded-lg border border-ember/40 bg-ember/10 px-3.5 py-2.5">
              <div>
                <p className="text-sm text-ember">
                  Choose a {stageMode === 'bribe' ? 'bribable enemy piece' : 'piece to audit'} — highlighted
                  on the board.
                </p>
                {stageMode === 'audit' && hasPinnedAuditCandidate && (
                  <p className="mt-0.5 text-[11px] text-parchment/45">
                    Pieces pinned to your King cannot be audited.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setStageMode(null)}
                className="shrink-0 rounded border border-ember/40 px-2 py-1 text-xs text-ember/90 hover:bg-ember/10"
              >
                Cancel
              </button>
            </div>
          )}

          {staged && stagedPiece && (
            <div className="flex w-full max-w-[min(72vh,640px)] animate-banner-in items-center justify-between gap-3 rounded-lg border border-ember/50 bg-ember/15 px-3.5 py-2.5">
              <p className="text-sm text-ember">
                Staged: {staged.type === 'BRIBE' ? 'Bribe' : 'Audit'}{' '}
                <span className="font-medium">{pieceName(stagedPiece.type)}</span> on{' '}
                <span className="font-mono">{squareName(stagedSquare)}</span>
                {stagedCost !== null && <> ({stagedCost}g)</>} — make your move to execute.
              </p>
              <button
                type="button"
                onClick={() => setStaged(null)}
                className="shrink-0 rounded border border-ember/40 px-2 py-1 text-xs text-ember/90 hover:bg-ember/10"
              >
                Cancel
              </button>
            </div>
          )}

          <div className="relative w-full">
            <Board
              view={view}
              selected={selected}
              targets={targets}
              mode={stageMode}
              modeTargets={modeTargets}
              stagedSquare={stagedSquare >= 0 ? stagedSquare : null}
              moleSquare={moleSquare >= 0 ? moleSquare : null}
              lastMove={view.lastMove}
              flashSquare={flashSquare}
              onSquare={handleSquare}
            />

            {finished && !summaryDismissed && (
              <div
                onClick={() => setSummaryDismissed(true)}
                role="dialog"
                aria-modal="true"
                aria-label="Match result"
                className="absolute inset-0 z-40 flex items-center justify-center bg-obsidian/80 p-4 backdrop-blur-sm"
              >
                <div
                  className="panel relative w-full max-w-sm p-6 text-center"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => setSummaryDismissed(true)}
                    aria-label="Dismiss summary and view the board"
                    className="absolute right-3 top-3 rounded px-1.5 text-lg leading-none text-parchment/50 transition hover:text-parchment"
                  >
                    ×
                  </button>
                  <p className="label text-ember/70">{statusText(view.status)}</p>
                  <h2 className="mt-1 font-display text-3xl text-parchment">{winnerText}</h2>
                  <p className="mt-1 text-sm text-parchment/60">{endReasonText(view.endReason, view.winner)}</p>
                  <p className="mt-2 text-xs text-parchment/50">
                    {view.winner === null
                      ? 'The board is settled.'
                      : `${colorLabel(view.winner)} claims the crown.`}
                  </p>

                  <button
                    type="button"
                    onClick={() => void rematch()}
                    disabled={!botGame && (status?.rematchRequestedByYou ?? false)}
                    className="btn-ember mt-5 w-full"
                  >
                    {!botGame && status?.rematchRequestedByYou ? 'Rematch requested…' : botGame ? 'Rematch' : 'Request Rematch'}
                  </button>
                  {!botGame && status?.rematchRequestedByOpponent && !status.rematchRequestedByYou && (
                    <p className="mt-2 text-xs text-ember">Opponent wants a rematch!</p>
                  )}
                  <button type="button" onClick={leaveRoom} className="btn-ghost mt-2 w-full">
                    Leave table
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryDismissed(true)}
                    className="mt-3 text-xs text-parchment/55 underline-offset-2 transition hover:text-parchment hover:underline"
                  >
                    View board
                  </button>
                </div>
              </div>
            )}
          </div>

          {view.lastMove && (
            <p className="text-[11px] text-parchment/55">
              Last move:{' '}
              <span className={view.lastMove.isBetrayal ? 'font-medium text-blood' : 'font-medium text-ember'}>
                {colorLabel(view.lastMove.actor)} {pieceName(view.lastMove.pieceType)}{' '}
                {squareName(view.lastMove.from)}
                {view.lastMove.capturedType ? '×' : '–'}
                {squareName(view.lastMove.to)}
                {view.lastMove.promotion ? ` = ${pieceName(view.lastMove.promotion)}` : ''}
              </span>
              {view.lastMove.gaveCheckmate ? (
                <span className="font-semibold text-blood"> #</span>
              ) : view.lastMove.gaveCheck ? (
                <span className="font-semibold text-ember"> +</span>
              ) : null}
              {view.lastMove.isCastle && <span className="text-parchment/35"> · castling</span>}
              {view.lastMove.isBetrayal && <span className="text-blood/80"> · betrayal</span>}
            </p>
          )}

          <p className="text-[11px] text-parchment/35">
            {view.phase === 'playing'
              ? myTurn
                ? 'Select a piece, then a highlighted square. Stage a secret action first if you wish.'
                : botGame
                  ? 'Bot is plotting…'
                  : `Waiting for ${colorLabel(view.turn)} to move.`
              : finished
                ? 'Match finished.'
                : 'Lock a mole to begin.'}
          </p>
        </main>

        <aside className="panel flex w-full flex-col gap-4 p-4">
          <section>
            {botGame ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="label">Match</p>
                    <p className="mt-1">
                      <span className="chip border-ember/40 text-ember">VS BOT ({botLabel})</span>
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="chip">
                    <span
                      className={`h-2 w-2 rounded-full ${status?.opponentConnected ? 'bg-emerald-400' : 'bg-blood'}`}
                    />
                    {status?.opponentConnected ? 'Bot seated' : 'Bot away'}
                  </span>
                  {botThinking && <span className="chip animate-pulse text-ember">Bot is plotting…</span>}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="label">Room</p>
                    <p className="mt-0.5 font-mono text-lg tracking-[0.28em] text-parchment">{view.gameId}</p>
                  </div>
                  <button type="button" onClick={copyCode} className="btn-ghost px-2.5 py-1.5 text-xs">
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <span className="chip">
                    <span
                      className={`h-2 w-2 rounded-full ${status?.opponentConnected ? 'bg-emerald-400' : 'bg-blood'}`}
                    />
                    {status === null
                      ? 'Opponent status unknown'
                      : status.opponentJoined
                        ? status.opponentConnected
                          ? `${colorLabel(opponentWord)} connected`
                          : `${colorLabel(opponentWord)} disconnected`
                        : 'Waiting for opponent'}
                  </span>
                  {status?.rematchRequestedByOpponent && <span className="chip text-ember">Rematch offered</span>}
                </div>
              </>
            )}
          </section>

          <section className="rounded-lg border border-line/80 bg-obsidian/40 p-3">
            <p className="label">Private treasury</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-parchment/40">Gold</p>
                <p className="mt-1 font-display text-xl leading-none text-parchment">
                  {view.yourGold}
                  <span className="ml-0.5 font-sans text-[11px] text-parchment/40">/ {view.maxGold}</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-parchment/40">Sleepers</p>
                <p className="mt-1 font-display text-xl leading-none text-parchment">
                  {view.yourSleeperCount}
                  <span className="ml-0.5 font-sans text-[11px] text-parchment/40">/ {view.sleeperCap}</span>
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-[0.18em] text-parchment/40">Bribes left</p>
                <p className="mt-1 font-display text-xl leading-none text-parchment">
                  {view.maxPaidBribes - view.yourPaidBribesUsed}
                  <span className="ml-0.5 font-sans text-[11px] text-parchment/40">/ {view.maxPaidBribes}</span>
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <p className="label">Secret action — optional</p>
            <button
              type="button"
              onClick={() => toggleStage('bribe')}
              disabled={!canStageBribe}
              className={`w-full rounded-lg border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                stageMode === 'bribe'
                  ? 'border-ember bg-ember/15'
                  : 'border-line bg-raised/60 hover:border-ember/40'
              }`}
            >
              <span className="flex items-center justify-between">
                <span className="text-sm font-medium text-parchment">Stage Bribe</span>
                <span className="text-[11px] text-ember/80">
                  {staged ? '1 staged' : bribesLeft > 0 ? `${bribesLeft} left` : 'No bribes left'}
                </span>
              </span>
              <span className="mt-0.5 block text-[10px] text-parchment/40">
                {bribesLeft > 0
                  ? `Pawn 3g · Knight/Bishop 7g · Rook 11g — max ${view.maxPaidBribes} paid bribes (mole is free)`
                  : `All ${view.maxPaidBribes} paid bribes have been used this match`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => toggleStage('audit')}
              disabled={!canStageAudit}
              className={`w-full rounded-lg border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                stageMode === 'audit'
                  ? 'border-ember bg-ember/15'
                  : 'border-line bg-raised/60 hover:border-ember/40'
              }`}
            >
              <span className="flex items-center justify-between">
                <span className="text-sm font-medium text-parchment">Stage Audit</span>
                <span className="text-[11px] text-ember/80">{AUDIT_COST}g</span>
              </span>
              <span className="mt-0.5 block text-[10px] text-parchment/40">
                Inspect one of your pieces — traitors are executed (+6g confiscated); loyal wastes 4g
              </span>
            </button>
            <p className="text-[10px] leading-snug text-parchment/35">
              Staged actions fire automatically when you submit your next move.
              {myTurn ? '' : ' You can only stage on your turn.'}
            </p>
          </section>

          {view.phase === 'playing' && (
            <section>
              {resignArmed ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => void resign()} className="btn-blood flex-1 py-1.5 text-xs">
                    Confirm resignation
                  </button>
                  <button type="button" onClick={() => setResignArmed(false)} className="btn-ghost px-3 py-1.5 text-xs">
                    Keep playing
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setResignArmed(true)}
                  className="btn-ghost w-full py-1.5 text-xs"
                >
                  Resign
                </button>
              )}
            </section>
          )}

          <section className="flex min-h-[200px] flex-1 flex-col rounded-lg border border-line/80 bg-obsidian/40 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <SegmentedTabs
                options={[
                  { value: 'log', label: 'Action Log' },
                  { value: 'rules', label: 'Rules' },
                ]}
                value={sidebarTab}
                onChange={setSidebarTab}
              />
              <span className="text-[10px] uppercase tracking-[0.16em] text-parchment/30">
                {sidebarTab === 'log' ? 'Dispatches' : 'Reference'}
              </span>
            </div>
            {sidebarTab === 'log' ? (
              <MatchLog log={view.log} />
            ) : (
              <div className="log-scroll max-h-[420px] min-h-0 flex-1 overflow-y-auto pr-1">
                <RulesContent density="panel" initialOpen={[1]} />
              </div>
            )}
          </section>
        </aside>
      </div>

      {rulesDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-obsidian/70 backdrop-blur-sm"
          onClick={() => setRulesDrawer(false)}
        >
          <div
            className="flex h-full w-[min(92vw,440px)] flex-col border-l border-line bg-panel p-4 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Rules"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-display text-sm uppercase tracking-[0.28em] text-parchment/85">How to Play</p>
              <button
                type="button"
                onClick={() => setRulesDrawer(false)}
                className="btn-ghost px-2.5 py-1 text-xs"
              >
                Close
              </button>
            </div>
            <div className="log-scroll mt-3 min-h-0 flex-1 overflow-y-auto pr-1">
              <RulesContent density="panel" initialOpen={[1]} />
            </div>
          </div>
        </div>
      )}

      {promotion && (
        <PromotionModal
          color={view.board[promotion.from]?.apparentColor ?? yourColor}
          onPick={(type) => void playMove(promotion.from, promotion.to, type)}
          onCancel={() => setPromotion(null)}
        />
      )}

      <footer className="mt-auto pt-2 text-center text-[10px] tracking-wide text-parchment/30">
        &copy; 2026 surfrpt1 &middot; Traitor&rsquo;s Gambit &middot; All Rights Reserved
      </footer>
    </div>
  );
}
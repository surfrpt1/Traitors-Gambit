import { useLayoutEffect, useRef } from 'react';
import type { ClientLogEntry, LogKind } from '@traitors-gambit/engine';

const PRIVATE_KINDS: ReadonlySet<LogKind> = new Set<LogKind>(['bribe', 'audit-failure']);

const STICK_TO_BOTTOM_PX = 48;

function tone(kind: LogKind): string {
  switch (kind) {
    case 'betrayal':
      return 'text-blood';
    case 'audit-success':
      return 'text-ember';
    case 'audit-failure':
      return 'text-ember/80';
    case 'bribe':
      return 'text-ember/80';
    case 'game-end':
    case 'game-start':
    case 'draw':
      return 'text-parchment font-semibold';
    default:
      return 'text-parchment/70';
  }
}

export function MatchLog({ log }: { log: ClientLogEntry[] }) {
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);

  const pinToBottom = () => {
    const el = logContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // Pin on mount (fresh match, or returning to the Action Log tab, which remounts
  // this component) and whenever a dispatch is appended while the reader is at the
  // bottom. Only the container scrolls — never scrollIntoView, which would drag the
  // page viewport and pull the board off-screen on stacked layouts.
  useLayoutEffect(() => {
    if (!shouldAutoScrollRef.current) return;
    const frame = requestAnimationFrame(pinToBottom);
    return () => cancelAnimationFrame(frame);
  }, [log.length]);

  // A breakpoint switch or panel resize reflows the box without appending an entry;
  // re-pin so the newest dispatch stays in view.
  useLayoutEffect(() => {
    const el = logContainerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (shouldAutoScrollRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleScroll = () => {
    const el = logContainerRef.current;
    if (!el) return;
    shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_TO_BOTTOM_PX;
  };

  return (
    <div
      ref={logContainerRef}
      onScroll={handleScroll}
      className="log-scroll max-h-72 min-h-0 space-y-1.5 overflow-y-auto overscroll-contain pr-1 text-xs leading-snug lg:max-h-80 lg:flex-1"
    >
      {log.length === 0 && <p className="text-parchment/35">No dispatches yet.</p>}
      {log.map((entry, index) => {
        const isPrivate = PRIVATE_KINDS.has(entry.kind);
        return (
          <div key={`${entry.ply}-${index}`} className="flex items-start gap-2">
            <span className="mt-0.5 w-8 shrink-0 font-mono text-[10px] text-parchment/30">
              {entry.ply > 0 ? `p${entry.ply}` : '—'}
            </span>
            <p className={`flex-1 ${tone(entry.kind)}`}>
              {isPrivate && (
                <span className="mr-1.5 rounded border border-ember/40 px-1 py-px text-[9px] font-semibold uppercase tracking-wider text-ember/80">
                  Private
                </span>
              )}
              {entry.text}
            </p>
          </div>
        );
      })}
    </div>
  );
}

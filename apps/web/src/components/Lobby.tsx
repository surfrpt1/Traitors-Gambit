import { useState, type FormEvent } from 'react';
import { RulesContent } from './RulesContent';
import { SegmentedTabs } from './SegmentedTabs';

interface LobbyProps {
  onCreate: () => Promise<boolean>;
  onCreateBot: (color: 'white' | 'black' | 'random', difficulty: 'casual' | 'tactical') => Promise<boolean>;
  onJoin: (code: string) => Promise<boolean>;
}

type LobbyTab = 'play' | 'rules';
type BotColorChoice = 'white' | 'black' | 'random';
type BotDifficulty = 'casual' | 'tactical';

const RULES = [
  'The board plays like chess — but some pieces secretly belong to your rival.',
  'Spend gold to bribe enemy pieces or audit your own, bundled with a chess move.',
  'A sleeper turns on its owner once it has sat two plies off its home rank.',
];

export function Lobby({ onCreate, onCreateBot, onJoin }: LobbyProps) {
  const [tab, setTab] = useState<LobbyTab>('play');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'join' | 'bot' | null>(null);
  const [botColor, setBotColor] = useState<BotColorChoice>('white');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('tactical');

  const create = async () => {
    setBusy('create');
    await onCreate();
    setBusy(null);
  };

  const startBotGame = async () => {
    setBusy('bot');
    await onCreateBot(botColor, botDifficulty);
    setBusy(null);
  };

  const join = async (event: FormEvent) => {
    event.preventDefault();
    if (code.length !== 6) return;
    setBusy('join');
    await onJoin(code);
    setBusy(null);
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col px-5 py-6">
      <header className="flex items-center justify-between gap-4">
        <p className="font-display text-xs uppercase tracking-[0.34em] text-ember/90">Traitor&rsquo;s Gambit</p>
        <SegmentedTabs
          options={[
            { value: 'play', label: 'Play' },
            { value: 'rules', label: 'Rules' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </header>

      {tab === 'play' ? (
        <div className="flex flex-1 items-center">
          <div className="grid w-full items-center gap-10 py-10 lg:grid-cols-[1.15fr_1fr]">
            <section>
              <p className="label text-ember/80">A game of false loyalty</p>
              <h1 className="mt-3 font-display text-4xl leading-tight text-parchment sm:text-5xl">
                Traitor&rsquo;s
                <span className="block text-ember">Gambit</span>
              </h1>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-parchment/60">
                Real-time chess with secret bribery, sleeper agents and loyalty audits. Two players, one
                board, and no way to know who truly commands what.
              </p>

              <ol className="mt-8 space-y-3">
                {RULES.map((rule, index) => (
                  <li key={rule} className="flex items-start gap-3 text-sm text-parchment/75">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ember/40 text-[10px] font-semibold text-ember">
                      {index + 1}
                    </span>
                    {rule}
                  </li>
                ))}
              </ol>

              <button
                type="button"
                onClick={() => setTab('rules')}
                className="mt-7 inline-flex items-center gap-2 rounded-lg border border-line bg-raised/50 px-3.5 py-2 text-xs text-parchment/70 transition hover:border-ember/40 hover:text-parchment"
              >
                <span className="text-base leading-none text-ember">?</span>
                New to Traitor&rsquo;s Gambit? Read the Rules
                <span className="text-ember">→</span>
              </button>
            </section>

            <section className="panel space-y-6 p-6">
              <div>
                <button type="button" onClick={create} disabled={busy !== null} className="btn-ember w-full py-3">
                  {busy === 'create' ? 'Forging room…' : 'Create Room'}
                </button>
                <p className="mt-2 text-center text-[11px] text-parchment/40">
                  You will command White and choose your mole first.
                </p>
              </div>

              <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.24em] text-parchment/30">
                <span className="h-px flex-1 bg-line" />
                or join a table
                <span className="h-px flex-1 bg-line" />
              </div>

              <form onSubmit={join} className="space-y-3">
                <label className="label block" htmlFor="room-code">
                  Six-character room code
                </label>
                <input
                  id="room-code"
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                  }
                  placeholder="ABC234"
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full rounded-lg border border-line bg-obsidian/70 px-3 py-2.5 text-center font-mono text-lg tracking-[0.5em] text-parchment placeholder:text-parchment/20 focus:border-ember/60 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={code.length !== 6 || busy !== null}
                  className="btn-ghost w-full py-2.5"
                >
                  {busy === 'join' ? 'Joining…' : 'Join Room'}
                </button>
              </form>

              <p className="border-t border-line/70 pt-4 text-[11px] leading-relaxed text-parchment/40">
                Playtesting tip: open this page in a second tab to play both sides. Each tab keeps its own
                session, and both survive a refresh.
              </p>

              <div className="space-y-3 border-t border-line/70 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="label">Play vs. Bot</p>
                  <span className="text-[10px] uppercase tracking-[0.2em] text-parchment/30">Solo</span>
                </div>
                <p className="text-[11px] leading-relaxed text-parchment/40">
                  A fair opponent: it only sees the same board you do, and it never cheats with hidden
                  information.
                </p>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-parchment/50">Your color</span>
                  <SegmentedTabs
                    options={[
                      { value: 'white', label: 'White' },
                      { value: 'black', label: 'Black' },
                      { value: 'random', label: 'Random' },
                    ]}
                    value={botColor}
                    onChange={setBotColor}
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-parchment/50">Difficulty</span>
                  <SegmentedTabs
                    options={[
                      { value: 'casual', label: 'Casual' },
                      { value: 'tactical', label: 'Tactical' },
                    ]}
                    value={botDifficulty}
                    onChange={setBotDifficulty}
                  />
                </div>

                <button type="button" onClick={startBotGame} disabled={busy !== null} className="btn-ghost w-full py-2.5">
                  {busy === 'bot' ? 'Seating your opponent…' : 'Play vs. Bot'}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="mx-auto w-full max-w-3xl py-8">
          <header>
            <p className="label text-ember/80">Field manual</p>
            <h1 className="mt-1 font-display text-3xl text-parchment">How to Play</h1>
            <p className="mt-2 text-sm leading-relaxed text-parchment/55">
              Everything you need to know before your first betrayal — core rules, the board legend, the
              economy, and the edge cases that decide matches.
            </p>
          </header>

          <RulesContent density="page" initialOpen={[1]} className="mt-5" />

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setTab('play')} className="btn-ghost">
              ← Back to Play
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('play');
                void create();
              }}
              className="btn-ember"
            >
              Ready — create a room
            </button>
          </div>
        </div>
      )}

      <footer className="mt-auto pt-4 text-center text-[10px] tracking-wide text-parchment/30">
        &copy; 2026 Surendra Saran &middot; Traitor&rsquo;s Gambit &middot; All Rights Reserved
      </footer>
    </div>
  );
}
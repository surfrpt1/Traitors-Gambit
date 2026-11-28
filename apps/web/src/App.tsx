import { GameTable } from './components/GameTable';
import { Lobby } from './components/Lobby';
import { Toasts } from './components/Toasts';
import { useGame } from './useGame';

export default function App() {
  const game = useGame();

  if (!game.ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <p className="font-display text-2xl uppercase tracking-[0.3em] text-parchment/80">
            Traitor&rsquo;s Gambit
          </p>
          <p className="mt-2 text-xs text-parchment/40">Establishing secure channel…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {game.view ? (
        <GameTable
          view={game.view}
          status={game.status}
          connected={game.connected}
          lastMove={game.lastMove}
          flashSquare={game.flashSquare}
          submitMole={game.submitMole}
          submitTurn={game.submitTurn}
          resign={game.resign}
          rematch={game.rematch}
          leaveRoom={game.leaveRoom}
          notify={game.notify}
        />
      ) : (
        <Lobby onCreate={game.createRoom} onCreateBot={game.createBotGame} onJoin={game.joinRoom} />
      )}
      <Toasts toasts={game.toasts} dismiss={game.dismissToast} />
    </>
  );
}
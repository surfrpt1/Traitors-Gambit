import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientGameView,
  Color,
  GameStatus,
  PieceType,
  SecretAction,
  TurnReport,
} from '@traitors-gambit/engine';
import { describeRejection } from './format';
import { clearSession, loadSession, saveSession } from './session';
import { emitAck, socket } from './socket';

export interface RoomStatus {
  roomCode: string;
  opponentJoined: boolean;
  opponentConnected: boolean;
  rematchRequestedByYou: boolean;
  rematchRequestedByOpponent: boolean;
  isBotGame: boolean;
  botDifficulty: 'casual' | 'tactical' | null;
}

export interface PublicEvent {
  kind: 'betrayal' | 'audit-executed' | 'game-over';
  ply: number;
  status?: GameStatus;
  reason?: string;
  betrayedPieceId?: string;
}

export interface Toast {
  id: number;
  tone: 'error' | 'event' | 'info';
  title: string;
  detail?: string;
}

export interface MoveHighlight {
  from: number;
  to: number;
}

interface CreateAck {
  ok: true;
  roomCode: string;
  color: Color;
  playerToken: string;
  state: ClientGameView;
}

interface JoinAck {
  ok: true;
  roomCode: string;
  color: Color;
  playerToken: string;
  state: ClientGameView;
}

interface ReconnectAck {
  ok: true;
  roomCode: string;
  color: Color;
  state: ClientGameView;
}

interface TurnAck {
  ok: true;
  report: TurnReport;
}

type Failed = { ok: false; code: string; message: string };

/**
 * Board diffing keeps "last move" highlights working for both seats without
 * the server having to send move coordinates (which could leak intent).
 */
function detectLastMove(prev: ClientGameView | null, next: ClientGameView): MoveHighlight[] {
  if (!prev || (prev.ply === next.ply && prev.phase === next.phase)) return [];
  const highlights: MoveHighlight[] = [];
  next.board.forEach((piece, to) => {
    if (!piece) return;
    const from = prev.board.findIndex((candidate) => candidate?.id === piece.id);
    if (from >= 0 && from !== to) highlights.push({ from, to });
  });
  return highlights;
}

export function useGame() {
  const [view, setView] = useState<ClientGameView | null>(null);
  const [status, setStatus] = useState<RoomStatus | null>(null);
  const [connected, setConnected] = useState(socket.connected);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastMove, setLastMove] = useState<MoveHighlight[]>([]);
  const [flashSquare, setFlashSquare] = useState<number | null>(null);

  const viewRef = useRef<ClientGameView | null>(null);
  const toastSeq = useRef(0);
  const flashTimer = useRef<number | null>(null);

  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const pushToast = useCallback((tone: Toast['tone'], title: string, detail?: string) => {
    const id = ++toastSeq.current;
    setToasts((current) => [...current, { id, tone, title, detail }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 9000);
  }, []);

  const applyView = useCallback((next: ClientGameView) => {
    const prev = viewRef.current;
    viewRef.current = next;
    setLastMove(detectLastMove(prev, next));
    setView(next);
  }, []);

  useEffect(() => {
    const onState = (next: ClientGameView) => applyView(next);
    const onStatus = (next: RoomStatus) => setStatus(next);
    const onEvent = (event: PublicEvent) => {
      if (event.kind === 'betrayal') {
        const index =
          event.betrayedPieceId === undefined
            ? -1
            : (viewRef.current?.board.findIndex((piece) => piece?.id === event.betrayedPieceId) ?? -1);
        if (index >= 0) {
          setFlashSquare(index);
          if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
          flashTimer.current = window.setTimeout(() => setFlashSquare(null), 2600);
        }
        pushToast('event', 'Betrayal!', 'A sleeper revealed itself — that piece is now locked.');
      } else if (event.kind === 'audit-executed') {
        pushToast('event', 'Traitor executed', 'A loyalty audit exposed a traitor and removed it.');
      } else if (event.kind === 'game-over') {
        pushToast('event', 'Match over', describeStatus(event.status, event.reason));
      }
    };
    const onConnect = () => {
      setConnected(true);
      const session = loadSession();
      if (!session) return;
      void emitAck<ReconnectAck>('reconnect_room', session).then((ack) => {
        if (ack.ok) applyView(ack.state);
      });
    };
    const onDisconnect = () => setConnected(false);

    socket.on('state_update', onState);
    socket.on('room_status', onStatus);
    socket.on('public_event', onEvent);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    return () => {
      socket.off('state_update', onState);
      socket.off('room_status', onStatus);
      socket.off('public_event', onEvent);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    };
  }, [applyView, pushToast]);

  useEffect(() => {
    const session = loadSession();
    if (!session) {
      setReady(true);
      return;
    }
    let cancelled = false;
    void emitAck<ReconnectAck>('reconnect_room', session).then((ack) => {
      if (cancelled) return;
      if (ack.ok) {
        applyView(ack.state);
      } else {
        clearSession();
        pushToast('info', 'Previous session ended', 'Create or join a room to play.');
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [applyView, pushToast]);

  const createRoom = useCallback(async (): Promise<boolean> => {
    const ack = await emitAck<CreateAck>('create_room');
    if (!ack.ok) {
      pushToast('error', 'Could not create a room', describeRejection(ack.code, ack.message));
      return false;
    }
    saveSession({ roomCode: ack.roomCode, playerToken: ack.playerToken });
    setStatus(null);
    setLastMove([]);
    applyView(ack.state);
    return true;
  }, [applyView, pushToast]);

  const createBotGame = useCallback(
    async (color: 'white' | 'black' | 'random', difficulty: 'casual' | 'tactical'): Promise<boolean> => {
      const ack = await emitAck<CreateAck & { isBotGame?: boolean }>('create_bot_game', { color, difficulty });
      if (!ack.ok) {
        pushToast('error', 'Could not start a bot game', describeRejection(ack.code, ack.message));
        return false;
      }
      saveSession({ roomCode: ack.roomCode, playerToken: ack.playerToken });
      setStatus(null);
      setLastMove([]);
      applyView(ack.state);
      return true;
    },
    [applyView, pushToast],
  );

  const joinRoom = useCallback(
    async (roomCode: string): Promise<boolean> => {
      const code = roomCode.trim().toUpperCase();
      const ack = await emitAck<JoinAck>('join_room', { roomCode: code });
      if (!ack.ok) {
        pushToast('error', 'Could not join the room', describeRejection(ack.code, ack.message));
        return false;
      }
      saveSession({ roomCode: ack.roomCode, playerToken: ack.playerToken });
      setStatus(null);
      setLastMove([]);
      applyView(ack.state);
      return true;
    },
    [applyView, pushToast],
  );

  const leaveRoom = useCallback(() => {
    void emitAck('leave_room');
    clearSession();
    viewRef.current = null;
    setView(null);
    setStatus(null);
    setLastMove([]);
    setFlashSquare(null);
  }, []);

  const submitMole = useCallback(
    async (targetPieceId: string): Promise<boolean> => {
      const ack = await emitAck<{ ok: true }>('submit_mole', { targetPieceId });
      if (!ack.ok) {
        pushToast('error', 'Mole rejected', describeRejection(ack.code, ack.message));
        return false;
      }
      return true;
    },
    [pushToast],
  );

  const submitTurn = useCallback(
    async (
      move: { from: number; to: number; promotion?: PieceType },
      secretAction?: SecretAction,
    ): Promise<boolean> => {
      const ack = await emitAck<TurnAck>('submit_turn', {
        move,
        ...(secretAction ? { secretAction } : {}),
      });
      if (!ack.ok) {
        pushToast('error', 'Turn rejected', describeRejection(ack.code, ack.message));
        return false;
      }
      return true;
    },
    [pushToast],
  );

  const resign = useCallback(async (): Promise<void> => {
    const ack = await emitAck<{ ok: true }>('resign');
    if (!ack.ok) pushToast('error', 'Could not resign', describeRejection(ack.code, ack.message));
  }, [pushToast]);

  const rematch = useCallback(async (): Promise<void> => {
    const ack = await emitAck<{ ok: true; waiting?: boolean; started?: boolean }>('rematch');
    if (!ack.ok) {
      pushToast('error', 'Could not request a rematch', describeRejection(ack.code, ack.message));
      return;
    }
    if (ack.waiting) pushToast('info', 'Rematch offered', 'Waiting for your opponent to agree.');
    if (ack.started) pushToast('info', 'Rematch!', 'Colors swapped — choosing new moles.');
  }, [pushToast]);

  return {
    ready,
    view,
    status,
    connected,
    toasts,
    lastMove,
    flashSquare,
    dismissToast,
    createRoom,
    createBotGame,
    joinRoom,
    leaveRoom,
    submitMole,
    submitTurn,
    resign,
    rematch,
    notify: pushToast,
  };
}

function describeStatus(status: GameStatus | undefined, reason?: string): string {
  if (reason === 'resignation') {
    return status === 'white-won' ? 'Black resigned — White wins.' : 'White resigned — Black wins.';
  }
  if (status === 'white-won') return 'White wins the match.';
  if (status === 'black-won') return 'Black wins the match.';
  if (status === 'draw') return 'The match ended in a draw.';
  return 'The match has finished.';
}
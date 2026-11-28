import { io, type Socket } from 'socket.io-client';

/**
 * Production builds default to the page's own origin because Express serves
 * the built app. Vite dev keeps talking to the standalone dev server.
 */
function resolveServerUrl(): string | undefined {
  const configured = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (configured) return configured;
  return import.meta.env.DEV ? 'http://localhost:3001' : undefined;
}

export const SERVER_URL = resolveServerUrl();

export const socket: Socket = SERVER_URL
  ? io(SERVER_URL, { autoConnect: true, reconnection: true })
  : io({ autoConnect: true, reconnection: true });

const ACK_TIMEOUT_MS = 8000;

export type FailedAck = { ok: false; code: string; message: string };

function timeoutAck(): FailedAck {
  return { ok: false, code: 'timeout', message: 'The server did not respond.' };
}

/** Emits with an ack, waiting for the transport to come up if necessary. */
export function emitAck<T>(event: string, payload: unknown = {}): Promise<T | FailedAck> {
  return new Promise((resolve) => {
    const send = () => {
      socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (error: Error | null, response: T) => {
        resolve(error ? timeoutAck() : response);
      });
    };

    if (socket.connected) {
      send();
      return;
    }

    const onConnect = () => {
      window.clearTimeout(timer);
      send();
    };
    const timer = window.setTimeout(() => {
      socket.off('connect', onConnect);
      resolve({ ok: false, code: 'timeout', message: 'The server is unreachable.' });
    }, ACK_TIMEOUT_MS);
    socket.once('connect', onConnect);
  });
}
export interface Session {
  roomCode: string;
  playerToken: string;
}

// sessionStorage keeps two localhost tabs on separate White/Black sessions and
// still survives a refresh, which localStorage could not do per-tab.
const KEY = 'traitors-gambit.session';

export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.roomCode !== 'string' || typeof parsed.playerToken !== 'string') return null;
    return { roomCode: parsed.roomCode, playerToken: parsed.playerToken };
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable in private browsing; the game still works in-memory.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
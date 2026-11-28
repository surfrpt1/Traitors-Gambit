import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './server';

export { createGameServer, broadcastRoomState, broadcastRoomStatus } from './server';
export type { Ack, GameServer, GameServerOptions, RoomStatus } from './server';
export type { Room, Seat } from './rooms';

function launchedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const self = resolve(fileURLToPath(import.meta.url));
  const invoked = resolve(entry);
  // Windows drive letters and paths are case-insensitive, and tsx may hand us
  // a differently-cased argv path than import.meta.url resolves to.
  return process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
}

if (launchedDirectly()) {
  const port = Number(process.env.PORT ?? 3001);
  const server = createGameServer();
  server.httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Traitor's Gambit server listening on http://0.0.0.0:${port}`);
  });
}
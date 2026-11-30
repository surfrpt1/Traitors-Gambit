import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Socket } from 'socket.io-client';
import {
  connectClient,
  emitAck,
  sq,
  startTestServer,
  track,
  turn,
  waitForEvent,
  waitForState,
  type CreateAck,
  type FailAck,
  type JoinAck,
  type TestServer,
  type TurnAck,
} from './helpers';

describe('full match over sockets', () => {
  let server: TestServer;
  let sockets: Socket[] = [];

  const connect = async (): Promise<Socket> => {
    const socket = await connectClient(server.url);
    sockets.push(socket);
    return socket;
  };

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterEach(() => {
    for (const socket of sockets) socket.disconnect();
    sockets = [];
  });

  afterAll(async () => {
    await server.close();
  });

  it('plays moles, a bribe, a betrayal, and private audits without leaking secrets', async () => {
    const white = await connect();
    const whiteEvents = track(white);
    const created = await emitAck<CreateAck>(white, 'create_room');

    const black = await connect();
    const blackEvents = track(black);
    await emitAck<JoinAck>(black, 'join_room', { roomCode: created.roomCode });

    // ---- Phase 0: both moles lock, nobody learns the other's pick. ----
    expect((await emitAck(white, 'submit_mole', { targetPieceId: 'black-pawn-b7' })).ok).toBe(true);
    expect((await emitAck(black, 'submit_mole', { targetPieceId: 'white-pawn-g2' })).ok).toBe(true);

    const whiteStart = await waitForState(whiteEvents, (view) => view.phase === 'playing');
    const blackStart = await waitForState(blackEvents, (view) => view.phase === 'playing');
    expect(whiteStart.ply).toBe(1);
    expect(whiteStart.turn).toBe('white');
    expect(whiteStart.moleLocked).toEqual({ you: true, opponent: true });
    expect(JSON.stringify(whiteStart)).not.toContain('"moles"');
    expect(JSON.stringify(blackStart)).not.toContain('"moles"');
    // Each side sees only its own spy marker.
    expect(whiteStart.board[sq('b7')]?.secretlyOwned).toBe(true);
    expect(whiteStart.board[sq('g2')]?.secretlyOwned).toBe(false);
    expect(blackStart.board[sq('g2')]?.secretlyOwned).toBe(true);
    expect(blackStart.board[sq('b7')]?.secretlyOwned).toBe(false);

    // ---- Ply 1: White moves and secretly bribes a home-rank pawn. ----
    const p1 = await emitAck<TurnAck>(
      white,
      'submit_turn',
      turn({ from: 'b1', to: 'c3' }, { type: 'BRIBE', targetPieceId: 'black-pawn-h7' }),
    );
    expect(p1.ok).toBe(true);
    expect(p1.report.bribeSucceeded).toBe(true);

    const blackAfterBribe = await waitForState(blackEvents, (view) => view.ply === 2);
    // Black's payload carries no bribe, no opponent gold, no spy marker.
    expect(blackAfterBribe.yourGold).toBe(6);
    expect('gold' in blackAfterBribe).toBe(false);
    expect(blackAfterBribe.log.some((entry) => entry.kind === 'bribe')).toBe(false);
    expect(JSON.stringify(blackAfterBribe.log)).not.toContain('Bribed');
    expect(blackAfterBribe.board[sq('h7')]?.secretlyOwned).toBe(false);
    // A bribe must not fire a public event for either side.
    expect(blackEvents.events).toHaveLength(0);
    expect(whiteEvents.events).toHaveLength(0);
    // The briber sees their own spy.
    const whiteAfterBribe = await waitForState(whiteEvents, (view) => view.ply === 2);
    expect(whiteAfterBribe.board[sq('h7')]?.secretlyOwned).toBe(true);
    expect(whiteAfterBribe.log.some((entry) => entry.kind === 'bribe')).toBe(true);

    // ---- Ply 2: Black (unknowingly) walks the dormant spy off its home rank. ----
    expect((await emitAck(black, 'submit_turn', turn({ from: 'h7', to: 'h6' }))).ok).toBe(true);
    const whiteAfterP2 = await waitForState(whiteEvents, (view) => view.ply === 3);
    expect(whiteAfterP2.board[sq('h6')]).toMatchObject({
      apparentColor: 'black',
      isRevealed: false,
      secretlyOwned: true,
    });
    expect(blackEvents.events).toHaveLength(0);

    // ---- Ply 3: White reveals the spy. Public betrayal to both seats. ----
    const p3 = await emitAck<TurnAck>(white, 'submit_turn', turn({ from: 'h6', to: 'h7' }));
    expect(p3.ok).toBe(true);
    expect(p3.report.betrayedPieceId).not.toBeNull();

    const blackAfterReveal = await waitForState(blackEvents, (view) => view.ply === 4);
    expect(blackAfterReveal.board[sq('h7')]).toMatchObject({
      apparentColor: 'white',
      isRevealed: true,
      canBeBribed: false,
    });
    await waitForEvent(blackEvents, (event) => event.kind === 'betrayal');
    await waitForEvent(whiteEvents, (event) => event.kind === 'betrayal');
    const betrayalEvent = await waitForEvent(blackEvents, (event) => event.kind === 'betrayal');
    expect(betrayalEvent.betrayedPieceId).toBe(p3.report.betrayedPieceId);
    expect(blackEvents.events.map((event) => event.kind)).toEqual(['betrayal']);

    // ---- Ply 4: Black plays a pawn move (clears the way for White's queen). ----
    expect((await emitAck(black, 'submit_turn', turn({ from: 'd7', to: 'd5' }))).ok).toBe(true);
    await waitForState(whiteEvents, (view) => view.ply === 5);

    // ---- Ply 5: capture-promote to Queen and audit Black's mole. ----
    const p5 = await emitAck<TurnAck>(
      white,
      'submit_turn',
      turn({ from: 'h7', to: 'g8', promotion: 'queen' }, { type: 'AUDIT', targetPieceId: 'white-pawn-g2' }),
    );
    expect(p5.ok).toBe(true);
    expect(p5.report.auditResult).toBe('traitor-executed');

    const blackAfterAudit = await waitForState(blackEvents, (view) => view.ply === 6);
    expect(blackAfterAudit.board[sq('g2')]).toBeNull();
    expect(blackAfterAudit.board[sq('g8')]).toMatchObject({ type: 'queen', apparentColor: 'white' });
    expect(blackAfterAudit.yourSleeperCount).toBe(0);
    expect(blackAfterAudit.log.some((entry) => entry.kind === 'audit-success')).toBe(true);
    await waitForEvent(blackEvents, (event) => event.kind === 'audit-executed');
    expect(blackEvents.events.map((event) => event.kind)).toEqual(['betrayal', 'audit-executed']);

    // ---- Ply 6: Black plays on. ----
    expect((await emitAck(black, 'submit_turn', turn({ from: 'a7', to: 'a6' }))).ok).toBe(true);
    await waitForState(whiteEvents, (view) => view.ply === 7);

    // ---- Ply 7: quiet queen move; a failed audit stays private. ----
    const publicEventsBefore = blackEvents.events.length;
    const blackLogBefore = (await waitForState(blackEvents, (view) => view.ply === 7)).log.length;
    const p7 = await emitAck<TurnAck>(
      white,
      'submit_turn',
      turn({ from: 'g8', to: 'h7' }, { type: 'AUDIT', targetPieceId: 'white-rook-a1' }),
    );
    expect(p7.ok).toBe(true);
    expect(p7.report.auditResult).toBe('loyal');

    const blackAfterFailedAudit = await waitForState(blackEvents, (view) => view.ply === 8);
    expect(blackAfterFailedAudit.board[sq('a1')]?.type).toBe('rook');
    expect(blackAfterFailedAudit.log.some((entry) => entry.kind === 'audit-failure')).toBe(false);
    expect(JSON.stringify(blackAfterFailedAudit)).not.toContain('found no traitor');
    expect(blackAfterFailedAudit.log.length).toBeGreaterThan(blackLogBefore);
    // A failed audit must emit nothing at all to the opponent.
    expect(blackEvents.events).toHaveLength(publicEventsBefore);
    // Only the auditor sees the private failure log.
    const whiteAfterFailedAudit = await waitForState(whiteEvents, (view) => view.ply === 8);
    expect(whiteAfterFailedAudit.log.some((entry) => entry.kind === 'audit-failure')).toBe(true);

    // ---- White resigns rather than exposing further state. ----
    expect((await emitAck(white, 'resign')).ok).toBe(true);
    const blackEnd = await waitForState(blackEvents, (view) => view.status === 'black-won');
    expect(blackEnd.phase).toBe('finished');
    expect(blackEnd.winner).toBe('black');
    expect(blackEnd.endReason).toBe('resignation');
    const gameOver = await waitForEvent(blackEvents, (event) => event.kind === 'game-over');
    expect(gameOver).toMatchObject({ status: 'black-won', reason: 'resignation' });
    expect(blackEvents.events.map((event) => event.kind)).toEqual(['betrayal', 'audit-executed', 'game-over']);

    // No further turns are accepted.
    const afterGame = await emitAck<FailAck>(black, 'submit_turn', turn({ from: 'b7', to: 'b6' }));
    expect(afterGame).toMatchObject({ ok: false, code: 'not-playing' });

    // Every payload Black ever received is a strictly sanitized view.
    for (const view of blackEvents.states) {
      const serialized = JSON.stringify(view);
      expect('gold' in view).toBe(false);
      expect(serialized).not.toContain('trueOwner');
      expect(serialized).not.toContain('bribedOnTurn');
      expect(serialized).not.toContain('"moles"');
      expect(serialized).not.toContain(created.playerToken);
    }
  });

  it("ends the match with checkmate and reports the end reason", async () => {
    const white = await connect();
    const whiteEvents = track(white);
    const created = await emitAck<CreateAck>(white, 'create_room');

    const black = await connect();
    const blackEvents = track(black);
    await emitAck<JoinAck>(black, 'join_room', { roomCode: created.roomCode });

    expect((await emitAck(white, 'submit_mole', { targetPieceId: 'black-pawn-b7' })).ok).toBe(true);
    expect((await emitAck(black, 'submit_mole', { targetPieceId: 'white-pawn-b2' })).ok).toBe(true);
    await waitForState(whiteEvents, (view) => view.phase === 'playing');
    await waitForState(blackEvents, (view) => view.phase === 'playing');

    // Fool's Mate: 1. f3 e5 2. g4 Qh4#. No king is ever captured.
    expect((await emitAck(white, 'submit_turn', turn({ from: 'f2', to: 'f3' }))).ok).toBe(true);
    expect((await emitAck(black, 'submit_turn', turn({ from: 'e7', to: 'e5' }))).ok).toBe(true);
    expect((await emitAck(white, 'submit_turn', turn({ from: 'g2', to: 'g4' }))).ok).toBe(true);

    const mate = await emitAck<TurnAck>(black, 'submit_turn', turn({ from: 'd8', to: 'h4' }));
    expect(mate.ok).toBe(true);
    expect(mate.report.gameOver).toBe(true);
    expect(mate.report.status).toBe('black-won');
    expect(mate.report.inCheck).toBe('white');
    expect(mate.report.endReason).toBe('checkmate');

    const whiteEnd = await waitForState(whiteEvents, (view) => view.status === 'black-won');
    expect(whiteEnd.phase).toBe('finished');
    expect(whiteEnd.winner).toBe('black');
    expect(whiteEnd.endReason).toBe('checkmate');

    const gameOver = await waitForEvent(whiteEvents, (event) => event.kind === 'game-over');
    expect(gameOver).toMatchObject({ status: 'black-won', reason: 'checkmate' });
    expect(whiteEvents.events.map((event) => event.kind)).toEqual(['game-over']);

    const afterGame = await emitAck<FailAck>(white, 'submit_turn', turn({ from: 'a2', to: 'a3' }));
    expect(afterGame).toMatchObject({ ok: false, code: 'not-playing' });
  });
});

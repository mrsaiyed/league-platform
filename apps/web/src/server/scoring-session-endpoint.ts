// POST /api/v1/leagues/{leagueId}/games/{game}/session (T6 §5, T-116; record 039):
// open, renew, take over or release this device's scoring session. One address for the
// four, as the contract's SessionRequest is one shape; each request runs exactly one
// command (T-25), with who and which league from the context (T-23) and the game from
// the address. Answers, in the contract's SessionReply shape:
//
// - 200: held by you, held by someone else (shown by name, never by account), or ended.
// - 401 signed-out; 400 invalid-input (not a session request).
// - 403 refused not-allowed: may not score this game.
// - 404 refused unknown-game: no such game in this league (one of another league asked
//   for through this one's address included).
// - 409 refused game-not-live: decided, cancelled or postponed; it cannot be scored now.
// - 409 refused season-archived: its season is archived and no correction by someone who
//   may correct games is open on it (O-12, T-389); said first, before game-not-live
//   (T-390).
//
// 401 and 400 carry the contract's `TrackerRefusal`, the rest a `SessionReply`: the
// tracker takes nothing else as the server's word.
import {
  SessionRequest,
  trackerRefusalStatus,
  type SessionReply,
  type TrackerRefusal,
} from '@srleagues/contracts';
import {
  openScoringSession,
  releaseScoringSession,
  renewScoringSession,
  takeOverScoring,
  type CommandContext,
  type ScoringSessionReply,
} from '@srleagues/core';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import { isGameIdFormat, type ApiAnswer } from './league-api.ts';
import type { TrackerPorts } from './tracker-ports.ts';

type SessionPorts = Pick<TrackerPorts, 'deps' | 'displayNameOf' | 'clock'>;

type Refusal = Extract<SessionReply, { status: 'refused' }>['code'];

const refusedStatus: Readonly<Record<Refusal, number>> = {
  'not-allowed': 403,
  'unknown-game': 404,
  'game-not-live': 409,
  'season-archived': 409,
};

const refused = (code: Refusal, sentAt: number): ApiAnswer => ({
  status: refusedStatus[code],
  body: { status: 'refused', code, sentAt } satisfies SessionReply,
});

/** Signed out, or not a session request: the contract's refusal at its own status. */
const turnedAway = (body: TrackerRefusal): ApiAnswer => ({
  status: trackerRefusalStatus[body.error],
  body,
});

/** Every error the four commands may answer, from their own types. */
type SessionCommandError = Extract<Awaited<ReturnType<typeof run>>, { ok: false }>['error'];

/**
 * The commands' error codes as the tracker is told them, every one named: a code a
 * command gains later fails the type check here rather than turning into a refusal
 * it does not mean.
 */
const refusalOf = (code: Exclude<SessionCommandError['code'], 'invalid-input'>): Refusal => {
  switch (code) {
    case 'not-allowed':
      return 'not-allowed';
    case 'game-not-found':
      return 'unknown-game';
    case 'game-closed':
    case 'game-postponed':
    // A sport with no tracker is never scored live (step 2.291).
    case 'final-score-only':
    // Live stats switched off before this game began (step 2.174, S-331).
    case 'live-stats-off':
      return 'game-not-live';
    // Its season is archived and no correction open to this person (O-12, T-389, T-390).
    case 'season-archived':
      return 'season-archived';
  }
};

/** Runs the one command the request asks for. */
function run(
  context: CommandContext,
  gameId: string,
  request: SessionRequest,
  ports: SessionPorts,
) {
  switch (request.type) {
    case 'open':
      return openScoringSession(context, { gameId, deviceId: request.deviceId }, ports.deps);
    case 'renew':
      return renewScoringSession(context, { gameId, sessionId: request.sessionId }, ports.deps);
    case 'take-over':
      return takeOverScoring(
        context,
        {
          gameId,
          deviceId: request.deviceId,
          confirmed: request.confirmed,
          expectedHolderSince: request.expectedHolderSince,
        },
        ports.deps,
      );
    case 'release':
      return releaseScoringSession(context, { gameId, sessionId: request.sessionId }, ports.deps);
  }
}

export async function scoringSessionRequest(
  context: LeagueRequestContext,
  game: string,
  /** The body as JSON, or undefined when it was not JSON. */
  body: unknown,
  ports: SessionPorts,
): Promise<ApiAnswer> {
  if (context.account === null) return turnedAway({ error: 'signed-out' });
  if (!isGameIdFormat(game)) return refused('unknown-game', ports.clock.now());
  const request = SessionRequest.safeParse(body);
  if (!request.success) {
    const issues = request.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      problem: issue.code,
    }));
    return turnedAway({ error: 'invalid-input', issues });
  }
  const result = await run(commandContextOf(context), game, request.data, ports);
  if (!result.ok) {
    if (result.error.code === 'invalid-input') {
      return turnedAway({ error: 'invalid-input', issues: [...result.error.issues] });
    }
    return refused(refusalOf(result.error.code), ports.clock.now());
  }
  return { status: 200, body: await replyOf(context.league.id, result.value, ports) };
}

export async function replyOf(
  leagueId: string,
  reply: ScoringSessionReply,
  ports: SessionPorts,
): Promise<SessionReply> {
  if (reply.status !== 'held-by-other') return reply;
  const name = await ports.displayNameOf(leagueId, reply.holder.accountId);
  return {
    status: 'held-by-other',
    // The takeover question's facts (S-42): when the device was last heard from, and the
    // server's own mark for the same account on another device, never a comparison of names.
    holder: {
      displayName: name.slice(0, 120),
      since: reply.holder.since,
      lastHeardAt: reply.holder.lastHeardAt,
      ...(reply.holder.sameAccount ? { sameAccount: true } : {}),
    },
    sentAt: reply.sentAt,
  };
}

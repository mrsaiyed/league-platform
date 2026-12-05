// POST /api/v1/leagues/{leagueId}/games/{game}/commands (T6 §3, T-111, T-229): the
// tracker's taps, a few at a time. A thin handler (T-25, T-26): who is asking and which
// league come from the context (T-23), the game from the address, and the one command
// (applyTrackerCommands, step 2.29) does the rest. Its answers become HTTP as the
// tracker's queue reads them (features/tracker/fetch-command-transport.ts, record 024):
//
// - 200 with the reply: every command answered accepted, duplicate or refused, as the
//   protocol says, a session that no longer holds the game included (T-113, T-116).
// - 400 with the version refusal: a protocol version the server does not take (T-127).
// - 400 invalid-input: the body is not a batch. The queue then sends one tap at a time
//   to find the bad one.
// - 401 signed-out, 403 not-allowed, 404 not-found: the request is turned away whole
//   (no session; may not score this game; no such league or game, a game of another
//   league asked for through this one's address included). The queue halts.
//
// Every refusal carries the contract's `TrackerRefusal` body at its own status: the
// tracker takes nothing else as the server's word (a gym Wi-Fi page answering 404 is no
// answer), so these bodies must not change shape.
//
// Once the batch is saved, its play is published for the people watching (T-117): the
// route does that after answering, so the tracker never waits on the live service.
import {
  buildVersionRefusal,
  trackerRefusalStatus,
  type TrackerRefusal,
} from '@srleagues/contracts';
import { applyTrackerCommands } from '@srleagues/core';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import { isGameIdFormat, type ApiAnswer } from './league-api.ts';
import type { TrackerPorts } from './tracker-ports.ts';
import { wordedTrackerReply } from './worded-tracker-reply.ts';

/** What the route does once it has answered: publish the game's new state, or nothing. */
export type CommandsOutcome = {
  readonly answer: ApiAnswer;
  readonly afterwards: (() => Promise<void>) | null;
};

export type PublishPlays = (leagueId: string, gameId: string) => Promise<void>;

const answer = (status: number, body: unknown): CommandsOutcome => ({
  answer: { status, body },
  afterwards: null,
});

/** A refusal in the contract's shape, at its own status. */
const refuse = (body: TrackerRefusal): CommandsOutcome =>
  answer(trackerRefusalStatus[body.error], body);

export async function sendTrackerCommands(
  context: LeagueRequestContext,
  game: string,
  /** The body as JSON, or undefined when it was not JSON. */
  body: unknown,
  ports: Pick<TrackerPorts, 'deps'>,
  publish: PublishPlays,
  /**
   * The copy upload endpoint's alone (step 2.244, T-990): its batches' events are marked
   * as come in through a copy upload. Never read from the body, which may not name it.
   */
  through: { readonly copyUpload: true } | null = null,
): Promise<CommandsOutcome> {
  if (context.account === null) return refuse({ error: 'signed-out' });
  if (!isGameIdFormat(game)) return refuse({ error: 'unknown-game' });
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return refuse({ error: 'invalid-input', issues: [] });
  }
  // Not a tracker's to say: only the transfer plays a game without those rules (record 062)
  // or brings a side in as a team (T-770), and only the server marks a copy upload's
  // plays, from the address they came in by (T-990): a body naming any is turned away.
  if (
    Object.hasOwn(body, 'withoutMercyOrLastMinutes') ||
    Object.hasOwn(body, 'sideAsTeam') ||
    Object.hasOwn(body, 'throughCopyUpload')
  ) {
    return refuse({ error: 'invalid-input', issues: [] });
  }
  // The address names the game: anything the body says about it is put aside.
  const result = await applyTrackerCommands(
    commandContextOf(context),
    { ...body, gameId: game, ...(through === null ? {} : { throughCopyUpload: true as const }) },
    ports.deps,
  );
  if (!result.ok) {
    const error = result.error;
    switch (error.code) {
      case 'not-allowed':
        return refuse({ error: 'not-allowed' });
      case 'unsupported-protocol-version':
        return answer(400, { ...buildVersionRefusal(), accepted: [...error.accepted] });
      case 'invalid-input':
        return refuse({ error: 'invalid-input', issues: [...error.issues] });
      // The transfer's alone (T-770): this endpoint refuses `sideAsTeam` before the door,
      // so it never meets this; answered as the same input refused.
      case 'side-as-team-fixed':
        return refuse({
          error: 'invalid-input',
          issues: [{ path: 'sideAsTeam', problem: error.message }],
        });
      // The game's season is archived and the game has no correction (O-12, step 2.130).
      case 'season-archived':
        return answer(409, { error: 'season-archived' });
    }
  }
  // The refusals the games module gives as plain data, worded (T-187, step 2.241).
  const reply = wordedTrackerReply(result.value);
  // No such game in this league: the whole batch is turned away, as for any address
  // that names nothing.
  const noGame = reply.results.every(
    (r) => r.status === 'refused' && r.reason.code === 'unknown-game',
  );
  if (noGame) return refuse({ error: 'unknown-game' });
  const saved = reply.results.some((r) => r.status === 'accepted');
  const leagueId = context.league.id;
  return {
    answer: { status: 200, body: reply },
    afterwards: saved ? () => publish(leagueId, game) : null,
  };
}

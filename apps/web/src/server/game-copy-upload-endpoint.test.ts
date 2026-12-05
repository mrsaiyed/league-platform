import {
  BatchCommand,
  CommandReply,
  GameCopyUploadReply,
  maxGameCopyLength,
  writeGameCopy,
} from '@srleagues/contracts';
import { readTrackerState, type CommandLogLine, type NewGameEvent } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { commandContextOf } from './context.ts';
import { uploadGameCopy } from './game-copy-upload-endpoint.ts';
import { scoringSessionRequest } from './scoring-session-endpoint.ts';
import { standInPeople } from './stand-in-cast.ts';
import { sendTrackerCommands } from './tracker-commands-endpoint.ts';
import {
  bears,
  games,
  hawks,
  liveLeagueId,
  tap,
  trackerWorld,
  type Person,
} from './tracker-endpoints.test-helper.ts';

type World = ReturnType<typeof trackerWorld>;

/** The tablet opens the game and holds it. */
async function tabletOpens(world: World, game: string = games.hawksBears) {
  const context = await world.contextAs('scorekeeper', 'live', ['games', game, 'session']);
  const answer = await scoringSessionRequest(
    context,
    game,
    { type: 'open', deviceId: 'tablet-1' },
    world.tracker,
  );
  const body = answer.body as { status: string; sessionId?: string };
  if (body.sessionId === undefined) throw new Error(`not opened: ${body.status}`);
  return body.sessionId;
}

/** The tablet sends its queue, late or not, under its own session. */
async function tabletSends(world: World, sessionId: string, commands: readonly unknown[]) {
  const game = games.hawksBears;
  const context = await world.contextAs('scorekeeper', 'live', ['games', game, 'commands']);
  const outcome = await sendTrackerCommands(
    context,
    game,
    { protocolVersion: 2, sessionId, commands },
    world.tracker,
    world.publishPlays,
  );
  return CommandReply.parse(outcome.answer.body);
}

async function upload(
  world: World,
  body: unknown,
  { as = 'scorekeeper', game = games.hawksBears }: { as?: Person; game?: string } = {},
) {
  const context = await world.contextAs(as, 'live', ['games', game, 'copy']);
  const outcome = await uploadGameCopy(context, game, body, world.tracker, world.publishPlays);
  return { status: outcome.answer.status, reply: outcome.answer.body, outcome };
}

/** Uploads the copy, answering the takeover question with yes when it is asked. */
async function uploadTakingOver(world: World, copy: string) {
  const first = await upload(world, { copy });
  const reply = GameCopyUploadReply.parse(first.reply);
  if (reply.status !== 'held-by-other') return first;
  return upload(world, { copy, takeOver: { expectedHolderSince: reply.holder.since } });
}

async function sequenceOf(world: World, game: string = games.hawksBears) {
  const context = await world.contextAs('scorekeeper', 'live', ['games', game, 'state']);
  const read = await readTrackerState(
    commandContextOf(context),
    { gameId: game },
    world.tracker.deps,
  );
  if (!read.ok) throw new Error(read.error.code);
  return read.value.sequence;
}

const theGame = () => [
  tap({ type: 'lineup', side: 'home', playerIds: hawks }),
  tap({ type: 'lineup', side: 'away', playerIds: bears }),
  tap({ type: 'start' }),
  tap({ type: 'score', side: 'home', playerId: hawks[0], points: 2 }),
];

const copyOf = (commands: readonly ReturnType<typeof tap>[], game: string = games.hawksBears) =>
  writeGameCopy({
    leagueId: liveLeagueId,
    gameId: game,
    savedAt: Date.now(),
    commands: commands.map((command) => ({
      protocolVersion: 2,
      command: BatchCommand.parse(command),
    })),
  });

/** A world whose recorded events are kept as the store was given them, to read their marks. */
function worldKeepingEvents() {
  const recorded: NewGameEvent[] = [];
  const world = trackerWorld({
    deps: (deps) => ({
      ...deps,
      transaction: (context, work) =>
        deps.transaction(context, (tx) =>
          work({
            ...tx,
            liveGames: {
              ...tx.liveGames,
              addEvents: async (events) => {
                await tx.liveGames.addEvents(events);
                recorded.push(...events);
              },
            },
          }),
        ),
    }),
  });
  return { world, recorded };
}

/** The tablet sends its list of plays not saved (S-43, T-335), whoever holds the game now. */
async function tabletSendsItsList(
  world: World,
  sessionId: string,
  notSavedSince: number,
  commands: readonly unknown[],
) {
  const game = games.hawksBears;
  const context = await world.contextAs('scorekeeper', 'live', ['games', game, 'commands']);
  const outcome = await sendTrackerCommands(
    context,
    game,
    { protocolVersion: 2, sessionId, notSavedSince, commands },
    world.tracker,
    world.publishPlays,
  );
  return CommandReply.parse(outcome.answer.body).results.map((r) =>
    r.status === 'refused' ? r.reason.code : r.status,
  );
}

describe('a play that came in through a copy upload is marked by the server (step 2.244, T-990)', () => {
  it("the owner uploads the scorekeeper's copy: its plays are marked, and the tablet's late plays are taken once", async () => {
    const { world, recorded } = worldKeepingEvents();
    const session = await tabletOpens(world);
    const opening = theGame().slice(0, 3);
    const sentLive = await tabletSends(world, session, opening);
    expect(sentLive.results.map((r) => r.status)).toEqual(['accepted', 'accepted', 'accepted']);
    const since = await sequenceOf(world);
    // Offline: four baskets, then the copy is saved, then one more basket.
    const baskets = [0, 1, 2, 3, 4].map((i) =>
      tap({ type: 'score', side: 'home', playerId: hawks[i % 5], points: 2 }),
    );
    const copied = [...opening, ...baskets.slice(0, 4)];
    const sent = await upload(world, { copy: copyOf(copied) }, { as: 'owner' });
    const told = GameCopyUploadReply.parse(sent.reply);
    if (told.status !== 'held-by-other') throw new Error(`not asked: ${told.status}`);
    const taken = await upload(
      world,
      { copy: copyOf(copied), takeOver: { expectedHolderSince: told.holder.since } },
      { as: 'owner' },
    );
    expect(taken.reply).toEqual({ status: 'uploaded', added: 4, alreadyThere: 3, notTaken: 0 });
    // The tablet's own sends carry no mark; the upload's four are the owner's, marked.
    expect(recorded.map((e) => e.recordedThrough ?? null)).toEqual([
      null,
      null,
      null,
      'copy-upload',
      'copy-upload',
      'copy-upload',
      'copy-upload',
    ]);
    expect(recorded.map((e) => e.accountId)).toEqual([
      ...opening.map(() => standInPeople.scorekeeper.accountId),
      ...baskets.slice(0, 4).map(() => standInPeople.owner.accountId),
    ]);
    // The tablet lost the game: its five baskets go as "Send these plays".
    expect(await tabletSendsItsList(world, session, since, baskets)).toEqual([
      'duplicate',
      'duplicate',
      'duplicate',
      'duplicate',
      'accepted',
    ]);
    expect(await sequenceOf(world)).toBe(since + 5);
    expect(await tabletSendsItsList(world, session, since, baskets)).toEqual(
      baskets.map(() => 'duplicate'),
    );
    expect(await sequenceOf(world)).toBe(since + 5);
    expect(recorded.at(-1)?.recordedThrough).toBeUndefined();
  });

  it("the same plays recorded by the owner's own scoring screen are not the tablet's: its late play is refused game-moved", async () => {
    const { world, recorded } = worldKeepingEvents();
    const session = await tabletOpens(world);
    const opening = theGame().slice(0, 3);
    await tabletSends(world, session, opening);
    const since = await sequenceOf(world);
    const baskets = [0, 1, 2].map((i) =>
      tap({ type: 'score', side: 'home', playerId: hawks[i], points: 2 }),
    );
    // The owner takes the game on their own device and records, under the tablet's IDs,
    // two plays: not through a copy upload, so not marked.
    const ownerContext = await world.contextAs('owner', 'live', [
      'games',
      games.hawksBears,
      'session',
    ]);
    const opened = await scoringSessionRequest(
      ownerContext,
      games.hawksBears,
      { type: 'open', deviceId: 'owner-phone' },
      world.tracker,
    );
    const asked = opened.body as { status: string; holder?: { since: number } };
    const took = await scoringSessionRequest(
      ownerContext,
      games.hawksBears,
      {
        type: 'take-over',
        deviceId: 'owner-phone',
        confirmed: true,
        expectedHolderSince: asked.holder?.since ?? 0,
      },
      world.tracker,
    );
    const ownerSession = (took.body as { sessionId?: string }).sessionId ?? '';
    const commandsContext = await world.contextAs('owner', 'live', [
      'games',
      games.hawksBears,
      'commands',
    ]);
    const direct = await sendTrackerCommands(
      commandsContext,
      games.hawksBears,
      { protocolVersion: 2, sessionId: ownerSession, commands: baskets.slice(0, 2) },
      world.tracker,
      world.publishPlays,
    );
    expect(CommandReply.parse(direct.answer.body).results.map((r) => r.status)).toEqual([
      'accepted',
      'accepted',
    ]);
    const before = recorded.length;
    expect(await tabletSendsItsList(world, session, since, baskets)).toEqual([
      'duplicate',
      'duplicate',
      'game-moved',
    ]);
    expect(recorded).toHaveLength(before);
    expect(await sequenceOf(world)).toBe(since + 2);
  });
});

describe('POST …/games/{game}/copy: a copy uploaded from another device (step 2.70)', () => {
  it('the copy first, the tablet late: one result, the late taps answered duplicate', async () => {
    const world = trackerWorld();
    const session = await tabletOpens(world);
    const plays = theGame();
    const sent = await uploadTakingOver(world, copyOf(plays));
    expect(sent.reply).toEqual({ status: 'uploaded', added: 4, alreadyThere: 0, notTaken: 0 });
    expect(await sequenceOf(world)).toBe(4);
    const late = await tabletSends(world, session, plays);
    expect(late.results.map((r) => r.status)).toEqual([
      'duplicate',
      'duplicate',
      'duplicate',
      'duplicate',
    ]);
    expect(await sequenceOf(world)).toBe(4);
  });

  it('a copy holding plays the season does not keep is uploaded, those counted apart by statistic (S-93, T-395)', async () => {
    // The stand-in season keeps the standard set, which has no turnovers.
    const world = trackerWorld();
    await tabletOpens(world);
    const plays = [
      ...theGame(),
      tap({ type: 'turnover', side: 'away', playerId: bears[0] }),
      tap({ type: 'score', side: 'away', playerId: bears[0], points: 3 }),
      tap({ type: 'team-turnover', side: 'home' }),
      // Refused by the game's rules, not by "Statistics kept": counted in notTaken.
      tap({ type: 'unturnover', side: 'home', playerId: bears[0] }),
    ];
    const sent = await uploadTakingOver(world, copyOf(plays));
    expect(sent.reply).toEqual({
      status: 'uploaded',
      added: 5,
      alreadyThere: 0,
      notTaken: 1,
      notKept: [{ statistic: 'turnovers', count: 2 }],
    });
    expect(await sequenceOf(world)).toBe(5);
  });

  it('a release that fails after the plays were saved still answers the counts and tells the watchers (T-371)', async () => {
    const world = trackerWorld();
    const tablet = await tabletOpens(world);
    const real = world.tracker.deps.transaction;
    // Ending any session but the tablet's (the takeover ends that one) fails: the release.
    const transaction: typeof real = (context, work) =>
      real(context, (tx) =>
        work({
          ...tx,
          scoringSessions: {
            ...tx.scoringSessions,
            end: async (game, session) => {
              if (session !== tablet) throw new Error('the release failed');
              return tx.scoringSessions.end(game, session);
            },
          },
        }),
      );
    const lines: CommandLogLine[] = [];
    const log = (line: CommandLogLine) => void lines.push(line);
    const tracker = { ...world.tracker, deps: { ...world.tracker.deps, transaction, log } };
    const copy = copyOf(theGame());
    const ask = async (body: unknown) => {
      const context = await world.contextAs('scorekeeper', 'live', [
        'games',
        games.hawksBears,
        'copy',
      ]);
      return uploadGameCopy(context, games.hawksBears, body, tracker, world.publishPlays);
    };
    const first = GameCopyUploadReply.parse((await ask({ copy })).answer.body);
    if (first.status !== 'held-by-other') throw new Error(first.status);
    const outcome = await ask({ copy, takeOver: { expectedHolderSince: first.holder.since } });
    expect(outcome.answer).toEqual({
      status: 200,
      body: { status: 'uploaded', added: 4, alreadyThere: 0, notTaken: 0 },
    });
    expect(outcome.afterwards).not.toBeNull();
    expect(await sequenceOf(world)).toBe(4);
    expect(lines).toContainEqual(expect.objectContaining({ errorCode: 'release-failed' }));
  });

  it('the tablet first, the copy late: nothing added, and the tablet keeps the game', async () => {
    const world = trackerWorld();
    const session = await tabletOpens(world);
    const plays = theGame();
    await tabletSends(world, session, plays);
    const sent = await upload(world, { copy: copyOf(plays) });
    expect(sent.reply).toEqual({ status: 'uploaded', added: 0, alreadyThere: 4, notTaken: 0 });
    expect(await sequenceOf(world)).toBe(4);
    const next = await tabletSends(world, session, [
      tap({ type: 'score', side: 'away', playerId: bears[0], points: 3 }),
    ]);
    expect(next.results.map((r) => r.status)).toEqual(['accepted']);
    expect(await sequenceOf(world)).toBe(5);
  });

  it('half sent by the tablet, the copy, then the rest late: each play counted once', async () => {
    const world = trackerWorld();
    const session = await tabletOpens(world);
    const plays = theGame();
    await tabletSends(world, session, plays.slice(0, 2));
    const sent = await uploadTakingOver(world, copyOf(plays));
    expect(sent.reply).toEqual({ status: 'uploaded', added: 2, alreadyThere: 2, notTaken: 0 });
    const late = await tabletSends(world, session, plays.slice(2));
    expect(late.results.map((r) => r.status)).toEqual(['duplicate', 'duplicate']);
    expect(await sequenceOf(world)).toBe(4);
  });

  it('asks the takeover question before it takes a game another device holds', async () => {
    const world = trackerWorld();
    await tabletOpens(world);
    const asked = await upload(world, { copy: copyOf(theGame()) });
    expect(asked.status).toBe(200);
    expect(GameCopyUploadReply.parse(asked.reply).status).toBe('held-by-other');
    expect(await sequenceOf(world)).toBe(0);
  });

  it('changes nothing the second time the same copy is uploaded', async () => {
    const world = trackerWorld();
    const copy = copyOf(theGame());
    const first = await upload(world, { copy });
    expect(first.reply).toEqual({ status: 'uploaded', added: 4, alreadyThere: 0, notTaken: 0 });
    expect(first.outcome.afterwards).not.toBeNull();
    const again = await upload(world, { copy });
    expect(again.reply).toEqual({ status: 'uploaded', added: 0, alreadyThere: 4, notTaken: 0 });
    expect(again.outcome.afterwards).toBeNull();
    expect(await sequenceOf(world)).toBe(4);
    // The upload let the game go: the tablet opens it without a takeover.
    await tabletOpens(world);
  });

  it('refuses a person who may not score the game, and a visitor', async () => {
    const world = trackerWorld();
    const copy = copyOf(theGame());
    for (const as of ['coach', 'stranger'] as const) {
      const sent = await upload(world, { copy }, { as });
      expect(sent.status).toBe(403);
      expect(sent.reply).toEqual({ status: 'refused', code: 'not-allowed' });
    }
    expect((await upload(world, { copy }, { as: 'visitor' })).status).toBe(401);
    expect(await sequenceOf(world)).toBe(0);
  });

  it('refuses a final game: reopen it first', async () => {
    const world = trackerWorld();
    const sent = await upload(
      world,
      { copy: copyOf(theGame(), games.decided) },
      { game: games.decided },
    );
    expect(sent.status).toBe(409);
    expect(sent.reply).toEqual({ status: 'refused', code: 'reopen-first' });
  });

  it("refuses a scorekeeper's copy in an archived season as season-archived, never damaged; the owner's open correction takes it (T-389, T-390)", async () => {
    const world = trackerWorld();
    await world.tabletEndsHawksBears();
    await world.archiveSeasonOf(games.hawksBears);
    const copy = copyOf(theGame());
    const archived = { status: 'refused', code: 'season-archived' };
    const scorekeeper = await upload(world, { copy });
    expect(scorekeeper.status).toBe(409);
    expect(scorekeeper.reply).toEqual(archived);

    await world.reopenByCorrection(games.hawksBears);
    const stillRefused = await upload(world, { copy });
    expect(stillRefused.status).toBe(409);
    expect(stillRefused.reply).toEqual(archived);
    const owner = await upload(world, { copy }, { as: 'owner' });
    expect(owner.status).toBe(200);
    expect(GameCopyUploadReply.parse(owner.reply).status).not.toBe('refused');
  });

  it('refuses a copy of another game, a damaged file, and a body that is no upload', async () => {
    const world = trackerWorld();
    const huge = await upload(world, { copy: 'x'.repeat(maxGameCopyLength + 1) });
    expect([huge.status, huge.reply]).toEqual([413, { error: 'too-large' }]);
    const other = await upload(world, { copy: copyOf(theGame(), games.lionsTigers) });
    expect(other.status).toBe(422);
    expect(other.reply).toEqual({ status: 'refused', code: 'other-game' });
    const cut = copyOf(theGame()).slice(0, 80);
    expect((await upload(world, { copy: cut })).reply).toEqual({
      status: 'refused',
      code: 'damaged',
    });
    expect((await upload(world, { copy: 42, sessionId: 'x' })).status).toBe(400);
    expect(await sequenceOf(world)).toBe(0);
  });
});

import { randomUUID } from 'node:crypto';
import {
  applyTrackerCommands,
  getBoxScoreSheet,
  openScoringSession,
  readTrackedBoxScore,
  defaultNamePolicy,
  publicViewer,
  readGamePage,
  type AccessReader,
  type TrackedGridRow,
} from '@srleagues/core';
import { en } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { namesShownOf, startingNamePolicy } from '../../server/name-policy-of.ts';
import { standInGameId, standInGames } from '../../server/stand-in-games.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import type { FormState } from './form-state.ts';
import { trackedGridProblemKey } from './problem-keys.ts';
import { runBoxScoreAction } from './run-box-score-action.ts';
import { runEndAgainAction, runTrackedGridAction } from './run-tracked-grid-action.ts';
import {
  playMark,
  playSentences,
  trackedGridColumns,
  trackedGridField,
  winnerChangeOf,
  winnerChangeToken,
} from './tracked-grid.ts';
import { TrackedGridForm } from './tracked-grid-form.tsx';
import { buildPlays, gameWords } from '../live-game/build-game.ts';

// The form's answer, as the test sets it: a static render cannot post, so the answer a
// post would give is handed to the form here.
const answer = vi.hoisted(() => ({ state: { kind: 'untouched' } as FormState }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  return { ...react, useActionState: () => [answer.state, () => undefined, false] };
});

const leagueId = '01900000-0000-7000-8000-000000000001';
const owner = '01900000-0000-7000-8000-0000000000a1';
const access: AccessReader = {
  ownerAccountId: async () => owner,
  leagueStatus: async () => 'live',
  activeGrantsOf: async () => [],
};
/** Lions v Tigers, still to play today: scored here with the tracker. */
const trackedId = standInGameId(1);
const ctx = { leagueId, accountId: owner, requestId: 'r1' };

/** The made-up world. */
const world = () =>
  standInGames(
    testWorld(() => access),
    {
      people: {},
      namesShownOf: namesShownOf(startingNamePolicy, () => 'adult'),
    },
  );

let tapNumber = 0;
/** A tap with a fresh id. */
const tap = (input: unknown) => {
  tapNumber += 1;
  return { commandId: randomUUID(), at: Date.now() - 60_000 + tapNumber, input };
};

/**
 * Lions v Tigers scored with the tracker: tipped off, a basket of 2 and a foul for the
 * home team's first player, and (unless `live`) ended and reopened with a reason.
 */
async function trackedGame(live = false, later: (away: readonly string[]) => unknown[] = () => []) {
  const ports = world();
  const sheet = await getBoxScoreSheet(ctx, { gameId: trackedId }, ports.deps);
  if (!sheet.ok) throw new Error(sheet.error.code);
  const { game, players } = sheet.value;
  const of = (teamId: string) => players.filter((p) => p.teamId === teamId).map((p) => p.personId);
  const home = of(game.homeTeamId);
  const opened = await openScoringSession(
    ctx,
    { gameId: trackedId, deviceId: 'tablet' },
    ports.deps,
  );
  if (!opened.ok || opened.value.status !== 'held-by-you') throw new Error('not opened');
  const sent = await applyTrackerCommands(
    ctx,
    {
      gameId: trackedId,
      protocolVersion: 1,
      sessionId: opened.value.sessionId,
      commands: [
        tap({ type: 'lineup', side: 'home', playerIds: home.slice(0, 5) }),
        tap({ type: 'lineup', side: 'away', playerIds: of(game.awayTeamId).slice(0, 5) }),
        tap({ type: 'start' }),
        tap({ type: 'score', side: 'home', playerId: home[0], points: 2 }),
        tap({ type: 'foul', side: 'home', playerId: home[0] }),
        ...later(of(game.awayTeamId)).map(tap),
        ...(live ? [] : [tap({ type: 'end' })]),
      ],
    },
    ports.deps,
  );
  expect(sent.ok).toBe(true);
  if (!live) {
    const reopened = await runBoxScoreAction(
      'reopen',
      {
        gameId: trackedId,
        door: 'tracked',
        requestId: randomUUID(),
        reason: 'A foul given to the wrong player',
      },
      ctx,
      ports.deps,
    );
    expect(reopened).toEqual({ ok: true });
  }
  const read = async () => {
    const now = await readTrackedBoxScore(ctx, { gameId: trackedId }, ports.deps);
    if (!now.ok) throw new Error(now.error.code);
    return now.value;
  };
  const drawn = await getBoxScoreSheet(ctx, { gameId: trackedId }, ports.deps);
  return { ports, read, statKeys: drawn.ok ? drawn.value.statKeys : [], home };
}

/** Every box of the grid as the read gives it, as the form posts it, with some changed. */
function posted(
  read: { readonly sequence: number; readonly lines: readonly TrackedGridRow[] },
  statKeys: readonly string[],
  change: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const fields: Record<string, string> = { gameId: trackedId, sequence: String(read.sequence) };
  for (const row of read.lines) {
    for (const stat of trackedGridColumns(statKeys)) {
      fields[trackedGridField(row.personId, stat)] = String(row[stat]);
    }
  }
  return { ...fields, ...change };
}

describe('the grid of a tracked game (step 2.65)', () => {
  it('moves a foul to the right player as plays, and the plays give the new lines', async () => {
    const { ports, read, statKeys } = await trackedGame();
    const before = await read();
    expect(before.correctable).toBe(true);
    const [first, second] = before.lines;
    if (first === undefined || second === undefined) throw new Error('no players');
    // A foul given to the first player that was the second's.
    const given = await runTrackedGridAction(
      posted(before, statKeys, {
        [trackedGridField(first.personId, 'fouls')]: String(first.fouls + 1),
      }),
      ctx,
      ports.deps,
    );
    expect(given.ok && given.plays.map(playMark)).toEqual([`foul:${first.personId}`]);
    const wrong = await read();
    const moved = await runTrackedGridAction(
      posted(wrong, statKeys, {
        [trackedGridField(first.personId, 'fouls')]: String(first.fouls),
        [trackedGridField(second.personId, 'fouls')]: String(second.fouls + 1),
      }),
      ctx,
      ports.deps,
    );
    expect(moved.ok && moved.plays.map(playMark)).toEqual([
      `unfoul:${first.personId}`,
      `foul:${second.personId}`,
    ]);
    // Said after the save as plain sentences, one per play.
    expect(moved.ok && playSentences(moved.plays.map(playMark))).toEqual([
      { key: 'admin.boxScore.tracked.removed.foul', personId: first.personId },
      { key: 'admin.boxScore.tracked.added.foul', personId: second.personId },
    ]);
    const after = await read();
    const lineOf = (personId: string) => after.lines.find((l) => l.personId === personId);
    expect(lineOf(first.personId)?.fouls).toBe(first.fouls);
    expect(lineOf(second.personId)?.fouls).toBe(second.fouls + 1);
    expect(after.sequence).toBeGreaterThan(wrong.sequence);
  });

  it('refuses a grid read before someone else changed the game and a box that is no count; takes back a lowered basket', async () => {
    const { ports, read, statKeys } = await trackedGame();
    const before = await read();
    const [first] = before.lines;
    if (first === undefined) throw new Error('no players');
    const fouls = trackedGridField(first.personId, 'fouls');
    const stale = posted(before, statKeys, { [fouls]: String(first.fouls + 1) });
    expect((await runTrackedGridAction(stale, ctx, ports.deps)).ok).toBe(true);
    // The same grid sent again, as drawn before that save: refused, nothing saved.
    expect(await runTrackedGridAction(stale, ctx, ports.deps)).toEqual({
      ok: false,
      code: 'changed-since-read',
    });
    expect((await read()).lines.find((l) => l.personId === first.personId)?.fouls).toBe(
      first.fouls + 1,
    );
    const now = await read();
    expect(
      await runTrackedGridAction(posted(now, statKeys, { [fouls]: 'two' }), ctx, ports.deps),
    ).toEqual({ ok: false, code: 'cell', wrong: [fouls] });
    // A lowered basket is the take-back of that player's newest one (step 2.247, T-436).
    const scored = now.lines.find((l) => l.fg2 > 0);
    if (scored === undefined) throw new Error('the seeded game has no 2-point basket');
    const box = trackedGridField(scored.personId, 'fg2');
    expect(
      await runTrackedGridAction(
        // The only basket taken back leaves a tie: answered "Save it anyway" (S-354).
        { ...posted(now, statKeys, { [box]: String(scored.fg2 - 1) }), winnerChange: '2-0-0-0' },
        ctx,
        ports.deps,
      ),
    ).toEqual({
      ok: true,
      plays: [
        {
          type: 'unscore',
          side: expect.stringMatching(/^(home|away)$/),
          playerId: scored.personId.toLowerCase(),
          points: 2,
          playId: expect.any(String),
          // The period the basket was made in, for the saved sentence (L3).
          basketPeriod: expect.any(Number),
        },
      ],
    });
    const lowered = (await read()).lines.find((l) => l.personId === scored.personId);
    expect([lowered?.fg2, lowered?.points]).toEqual([scored.fg2 - 1, scored.points - 2]);
  });

  it('refuses a save of too many plays at the top, and ends the game again (T-407)', async () => {
    const { ports, read, statKeys } = await trackedGame();
    const before = await read();
    const [first] = before.lines;
    if (first === undefined) throw new Error('no players');
    const free = trackedGridField(first.personId, 'fg1');
    const typo = posted(before, statKeys, { [free]: String(first.fg1 + 201) });
    expect(await runTrackedGridAction(typo, ctx, ports.deps)).toEqual({
      ok: false,
      code: 'too-many-plays',
    });
    const end = { gameId: trackedId, sequence: String(before.sequence) };
    expect(await runEndAgainAction({ ...end, sequence: '0' }, ctx, ports.deps)).toEqual({
      ok: false,
      code: 'changed-since-read',
    });
    expect(await runEndAgainAction(end, ctx, ports.deps)).toEqual({ ok: true });
    expect((await read()).notCorrectable).toBe('game-final');
    expect(await runEndAgainAction(end, ctx, ports.deps)).toEqual({ ok: false, code: 'gone' });
  });

  it('is closed to a game not reopened with a reason', async () => {
    const { ports } = await trackedGame(true);
    const read = await readTrackedBoxScore(ctx, { gameId: trackedId }, ports.deps);
    expect(read.ok && read.value.notCorrectable).toBe('reason-needed');
    const sequence = read.ok ? String(read.value.sequence) : '0';
    expect(await runTrackedGridAction({ gameId: trackedId, sequence }, ctx, ports.deps)).toEqual({
      ok: false,
      code: 'gone',
    });
  });
});

describe('a play the grid puts in an earlier period (step 2.341 fix, T-1067)', () => {
  it('stands in that period’s one table on the game page, with the running score at that point', async () => {
    // Two halves. Half 1: home's basket of 2 and foul; half 2: away's free throw. Ended, reopened.
    const { ports, read, statKeys, home } = await trackedGame(false, (away) => [
      { type: 'period', period: 2 },
      { type: 'score', side: 'away', playerId: away[0], points: 1 },
    ]);
    const before = await read();
    const scorer = before.lines.find((l) => l.personId === home[0]);
    if (scorer === undefined) throw new Error('no scorer');
    const saved = await runTrackedGridAction(
      {
        ...posted(before, statKeys, {
          [trackedGridField(scorer.personId, 'fg2')]: String(scorer.fg2 + 1),
        }),
        period: '1',
      },
      ctx,
      ports.deps,
    );
    expect(saved).toMatchObject({ ok: true });
    const viewing = {
      leagueId,
      viewer: publicViewer(leagueId),
      audience: 'adult' as const,
      policy: defaultNamePolicy,
    };
    const page = await readGamePage(
      ports.tracker.snapshotStoreOf(leagueId),
      { gameId: trackedId },
      viewing,
    );
    if (!page.ok) throw new Error('no page');
    const tables = buildPlays(page.value, gameWords());
    // Newest first, one table a period: half 2 on top, the one half 1 below it.
    expect(tables.map((table) => table.title)).toEqual(['Half 2', 'Half 1']);
    const scores = (title: string) =>
      tables
        .find((table) => table.title === title)
        ?.rows.flatMap((row) => (row.score === undefined ? [] : [[row.clock, row.score.text]]));
    // Away first: the added basket stands at half 1's end with 0–4, half 2's free throw after it.
    expect(scores('Half 1')).toEqual([
      ['0:00', '0–4'],
      [expect.any(String), '0–2'],
    ]);
    expect(scores('Half 2')).toEqual([[expect.any(String), '1–4']]);
  });
});

describe('the grid form', () => {
  const box = (personId: string, stat: string, saved: string) => ({
    field: `grid-${personId}-${stat}`,
    label: `${stat} for #4 Ada`,
    saved,
  });
  const props = {
    action: async (state: FormState) => state,
    permalink: '/l/admin/games/g/edit',
    hidden: { gameId: 'g', sequence: '7' },
    teams: [
      {
        teamId: 't',
        name: 'Hawks',
        rows: [
          {
            personId: 'a',
            heading: '#4 Ada',
            minutes: '12',
            points: '6',
            boxes: [box('a', 'fg2', '3'), box('a', 'fouls', '1')],
          },
        ],
      },
    ],
    texts: {
      player: 'Player',
      minutes: { short: 'MIN', full: 'Minutes' },
      points: { short: 'PTS', full: 'Points' },
      columns: [
        { short: '2PM', full: '2-point baskets' },
        { short: 'PF', full: 'Fouls' },
      ],
      noPlayers: 'none',
      save: 'Save',
      reload: 'Load it again',
      saveAnyway: 'Save it anyway',
      period: {
        label: 'Period of the new plays',
        help: 'Moved plays keep theirs.',
        own: 'Each play’s own period',
        options: [1, 2, 3, 4].map((n) => ({ value: String(n), label: `Q${n}` })),
      },
    },
  };
  const draw = (state: FormState) => {
    answer.state = state;
    return renderToStaticMarkup(createElement(TrackedGridForm, props));
  };

  it('shows the plays’ numbers, and after a refusal every box as typed, the sentence beside the box', () => {
    const fresh = draw({ kind: 'untouched' });
    expect(fresh).toContain('name="grid-a-fg2" value="3"');
    expect(fresh).toContain('name="sequence" value="7"');
    expect(fresh).not.toContain('data-grid-problem');
    const lowered = draw({
      kind: 'refused',
      code: 'basket-not-in-plays',
      typed: { 'grid-a-fg2': '2', 'grid-a-fouls': '4' },
      wrong: ['grid-a-fg2'],
      said: '{cell}: too few baskets to take back.',
    });
    const described =
      /aria-label="fg2 for #4 Ada" aria-invalid="true" aria-describedby="([^"]+)" name="grid-a-fg2" value="2"\/><span id="([^"]+)"/.exec(
        lowered,
      );
    expect(described?.[1]).toBe(described?.[2]);
    expect(lowered).toContain('name="grid-a-fouls" value="4"');
    expect(lowered).toMatch(
      /aria-invalid="true"[^>]*\/><span[^>]*data-grid-problem="basket-not-in-plays">fg2 for #4 Ada: too few baskets to take back\.</,
    );
  });

  it('offers the period of the new plays, each play’s own first, and keeps the one posted after a refusal (step 2.341)', () => {
    const fresh = draw({ kind: 'untouched' });
    expect(fresh).toMatch(
      /<select name="period" data-grid-period=""><option value="" selected="">Each play’s own period<\/option><option value="1">Q1<\/option>/,
    );
    expect(fresh).toContain('<option value="4">Q4</option></select>');
    const refused = draw({
      kind: 'refused',
      code: 'period-not-played',
      typed: { 'grid-a-fouls': '4', period: '3' },
      wrong: [],
      said: 'The game never reached that period.',
    });
    expect(refused).toContain('data-grid-problem="period-not-played"><p>The game never reached');
    expect(refused).toContain('<option value="3" selected="">Q3</option>');
    expect(refused).toMatch(/<select name="period" data-grid-period="" aria-invalid="true">/);
    expect(refused).toContain('name="grid-a-fouls" value="4"');
  });

  it('asks before a save that changes who won, with a "Save it anyway" that sends that change (step 2.327)', () => {
    const asked = draw({
      kind: 'refused',
      code: 'winner-changes',
      typed: { 'grid-a-fg2': '9', winnerChange: '2-0-2-3' },
      wrong: [],
      said: 'This save changes who won.',
    });
    expect(asked).toContain('data-grid-problem="winner-changes"><p>This save changes who won.</p>');
    expect(asked).toContain(
      'value="2-0-2-3" data-winner-anyway="" name="winnerChange">Save it anyway</button>',
    );
    expect(asked).toContain('name="grid-a-fg2" value="9"');
    expect(draw({ kind: 'untouched' })).not.toContain('data-winner-anyway');
  });

  it('shows a read-only league’s grid locked, with no save (step 2.327, T-519)', () => {
    answer.state = { kind: 'untouched' };
    const locked = renderToStaticMarkup(
      createElement(TrackedGridForm, { ...props, readOnly: true }),
    );
    expect(locked).toMatch(/disabled="" aria-label="fg2 for #4 Ada" name="grid-a-fg2" value="3"/);
    expect(locked).not.toContain('data-kind="main"');
    expect(draw({ kind: 'untouched' })).toContain('data-kind="main"');
    expect(draw({ kind: 'untouched' })).not.toContain('disabled=""');
  });

  it('says a stale grid at the top, with the way to load it again, keeping what was typed', () => {
    const stale = draw({
      kind: 'refused',
      code: 'changed-since-read',
      typed: { 'grid-a-fg2': '5', 'grid-a-fouls': '0' },
      wrong: [],
      said: 'Someone else changed this game.',
    });
    expect(stale).toContain(
      'data-grid-problem="changed-since-read"><p>Someone else changed this game.</p>',
    );
    expect(stale).toContain('href="/l/admin/games/g/edit">Load it again</a>');
    expect(stale).toContain('name="grid-a-fg2" value="5"');
    expect(stale).toContain('name="grid-a-fouls" value="0"');
  });
});

describe('the grid’s words', () => {
  it('words every refusal and every play from the message files', () => {
    for (const code of [
      'basket-not-in-plays',
      'cell',
      'changed-since-read',
      'engine',
      'gone',
      'player-not-on-team',
      'statistic-not-kept',
    ]) {
      expect(trackedGridProblemKey(code)).toBe(`admin.boxScore.tracked.refused.${code}`);
      expect(en[trackedGridProblemKey(code)]).toBeTruthy();
    }
    const marks = [
      'foul:a',
      'unfoul:a',
      'turnover:a',
      'unturnover:a',
      'score1:a',
      'score2:a',
      'score3:a',
      'unscore1:a',
      'unscore2:a',
      'unscore3:a',
      'odd:a',
    ];
    const said = playSentences(marks);
    expect(said).toHaveLength(10);
    for (const { key } of said) expect(en[key]).toBeTruthy();
    // A basket taken back is said with its player, value and period (step 2.247, L3).
    const back = { type: 'unscore', side: 'home', playerId: 'a', points: 3, playId: 'p' } as const;
    expect(playMark({ ...back, basketPeriod: 2 })).toBe('unscore3:a:2');
    const [sentence] = playSentences([playMark({ ...back, basketPeriod: 2 }), 'unscore2:a:x']);
    expect(sentence).toEqual({
      key: 'admin.boxScore.tracked.removed.score3',
      personId: 'a',
      period: '2',
    });
    expect(en['admin.boxScore.tracked.removed.score3']).toMatch(/\{name\}.*\{period\}/);
    expect(playSentences(['unscore2:a:x'])[0]?.period).toBeUndefined();
  });

  it('says a basket moved to a teammate with both players and its period (step 2.250)', () => {
    const moved = {
      type: 'move-score',
      side: 'home',
      playerId: 'to',
      fromId: 'from',
      points: 2,
      playId: 'p',
    } as const;
    expect(playMark({ ...moved, basketPeriod: 1 })).toBe('move-score2:to:1:from');
    expect(playMark(moved)).toBe('move-score2:to::from');
    expect(playSentences([playMark({ ...moved, basketPeriod: 1 })])).toEqual([
      {
        key: 'admin.boxScore.tracked.moved.score2',
        personId: 'to',
        period: '1',
        fromPersonId: 'from',
      },
    ]);
    for (const value of [1, 2, 3] as const) {
      expect(en[`admin.boxScore.tracked.moved.score${value}`]).toMatch(
        /\{from\}.*\{period\}.*\{name\}/,
      );
    }
  });
});

describe('a grid save that changes who won (step 2.327, S-354)', () => {
  it('asks first, naming the result now and after; saves only on that very change', async () => {
    const { ports, read, statKeys } = await trackedGame();
    const now = await read();
    const sheet = await getBoxScoreSheet(ctx, { gameId: trackedId }, ports.deps);
    if (!sheet.ok) throw new Error(sheet.error.code);
    const { game } = sheet.value;
    expect([game.homeScore, game.awayScore]).toEqual([2, 0]);
    const away = now.lines.find((l) => l.teamId === game.awayTeamId);
    if (away === undefined) throw new Error('no away player');
    const three = trackedGridField(away.personId, 'fg3');
    const flip = posted(now, statKeys, { [three]: String(away.fg3 + 1) });
    const change = {
      before: { home: 2, away: 0 },
      after: { home: 2, away: 3 },
      homeTeamId: game.homeTeamId,
      awayTeamId: game.awayTeamId,
    };
    expect(await runTrackedGridAction(flip, ctx, ports.deps)).toEqual({
      ok: false,
      code: 'winner-changes',
      change,
    });
    // Nothing was saved by the question.
    expect((await read()).sequence).toBe(now.sequence);
    // An answer to another change (a stale page's) asks again.
    expect(
      (await runTrackedGridAction({ ...flip, winnerChange: '2-0-2-4' }, ctx, ports.deps)).ok,
    ).toBe(false);
    expect(winnerChangeToken(change)).toBe('2-0-2-3');
    const saved = await runTrackedGridAction({ ...flip, winnerChange: '2-0-2-3' }, ctx, ports.deps);
    expect(saved.ok).toBe(true);
    expect((await read()).lines.find((l) => l.personId === away.personId)?.fg3).toBe(away.fg3 + 1);
  });

  it('does not ask when the winner stays, nor for a tie broken the same way', () => {
    const row = { jerseyNumber: null, secondsPlayed: 0, fouls: 0, turnovers: 0, fg1: 0, fg3: 0 };
    const lines: readonly TrackedGridRow[] = [
      { ...row, teamId: 'h', personId: 'p', points: 2, fg2: 1 },
      { ...row, teamId: 'a', personId: 'q', points: 0, fg2: 0 },
    ];
    const game = { homeTeamId: 'h', homeScore: 2, awayScore: 0 };
    expect(winnerChangeOf(game, { lines }, [{ teamId: 'a', personId: 'q', fg1: 1 }])).toBe(
      undefined,
    );
    // To a tie is a change of result too.
    expect(winnerChangeOf(game, { lines }, [{ teamId: 'a', personId: 'q', fg2: 1 }])).toEqual({
      before: { home: 2, away: 0 },
      after: { home: 2, away: 2 },
    });
    // Taking the home basket away and adding one for the away side.
    expect(
      winnerChangeOf(game, { lines }, [
        { teamId: 'h', personId: 'p', fg2: 0 },
        { teamId: 'a', personId: 'q', fg1: 1 },
      ]),
    ).toEqual({ before: { home: 2, away: 0 }, after: { home: 0, away: 1 } });
  });
});

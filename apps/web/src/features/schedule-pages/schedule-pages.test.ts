// The home and schedule pages' content (step 2.42), on the made-up stand-in schedules:
// the two leagues differ, past rounds are closed and the current one open, the team and
// round choices narrow the list, and a live message moves a game without a refresh.
import { readStandings } from '@srleagues/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { standInPublicSchedule } from '../../server/stand-in-public-schedule.ts';
import { standInPublicStats } from '../../server/stand-in-public-stats.ts';
import { startingNamePolicy } from '../../server/name-policy-of.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { buildStandingsViews } from '../stats-pages/index.ts';
import {
  buildHomeGames,
  buildScheduleView,
  comingOrder,
  gameView,
  overtimeWords,
  parseRound,
  roundSummary,
  seasonClock,
} from './build-schedule.ts';
import { gameLinkText } from './game-link-text.ts';
import { compactStandings } from './home-page.tsx';
import { LatestResultsSection, latestResultsCount } from './latest-results.tsx';
import { applyUpdate } from './live-game-list.tsx';
import { RoundSections, gameLinkWords } from './schedule-views.tsx';

const adult = '01900000-0000-7000-8000-000000000001';
const youth = '01900000-0000-7000-8000-000000000002';
const now = () => new Date('2026-11-13T15:00:00Z');
const world = testWorld(undefined, now);
const schedules = standInPublicSchedule(world);
const stats = standInPublicStats(world, startingNamePolicy);
const addressee = { id: adult, slug: 'north', customDomain: null } as never;

async function load(leagueId: string, index = 0) {
  const seasons = await stats.seasonsOf(leagueId);
  const season = seasons[index];
  if (season === undefined) throw new Error('no season');
  const clock = await schedules.clockOf(leagueId);
  const schedule = await schedules.scheduleOf(leagueId, season.id, clock.today);
  if (schedule === undefined) throw new Error('no schedule');
  return { clock, schedule };
}

describe('schedule', () => {
  it('closes past rounds and opens the current and coming ones', async () => {
    const { clock, schedule } = await load(adult);
    const view = buildScheduleView(schedule, clock, addressee, {});
    const phases = view.rounds.map((r) => [r.phase, r.open]);
    expect(phases).toContainEqual(['past', false]);
    expect(phases).toContainEqual(['current', true]);
    expect(phases).toContainEqual(['upcoming', true]);
    expect(view.seasonIsEmpty).toBe(false);
  });

  it('a finished round that still holds a postponed game says so, and is not folded shut', async () => {
    const { clock, schedule } = await load(adult);
    const view = buildScheduleView(schedule, clock, addressee, {});
    const held = view.rounds.filter((r) => r.games.some((g) => g.status === 'postponed'));
    // The made-up season has one: round 2, two weeks ago, with one of its four games off.
    expect(held.map((r) => [r.number, r.phase, r.note, r.open])).toEqual([
      [2, 'past', '1 game postponed', true],
    ]);
    // Every other finished round is folded shut and has nothing more to say.
    const others = view.rounds.filter((r) => r.phase === 'past' && r.number !== 2);
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((r) => !r.open && r.note === undefined)).toBe(true);
    // All four of them: the words count.
    const both = {
      ...schedule,
      rounds: schedule.rounds.map((r) =>
        r.number === 2 ? { ...r, games: r.games.map((g) => ({ ...g, status: 'postponed' })) } : r,
      ),
    };
    expect(
      buildScheduleView(both, clock, addressee, {}).rounds.find((r) => r.number === 2)?.note,
    ).toBe('4 games postponed');
    // A round that is not finished says nothing beside its mark: its cards are in view.
    const coming = {
      ...schedule,
      rounds: schedule.rounds.map((r) =>
        r.phase === 'upcoming'
          ? { ...r, games: r.games.map((g) => ({ ...g, status: 'postponed' })) }
          : r,
      ),
    };
    const upcoming = buildScheduleView(coming, clock, addressee, {}).rounds.filter(
      (r) => r.phase === 'upcoming',
    );
    expect(upcoming.every((r) => r.note === undefined && r.open)).toBe(true);
    // A team's own list counts only the games it shows.
    const falcons = buildScheduleView(schedule, clock, addressee, { team: 'falcons' });
    expect(falcons.rounds.every((r) => r.note === undefined)).toBe(true);
    const herons = buildScheduleView(schedule, clock, addressee, { team: 'herons' });
    expect(herons.rounds.find((r) => r.number === 2)?.note).toBe('1 game postponed');
    // Drawn beside the round's mark, in the open round.
    const html = renderToStaticMarkup(
      createElement(RoundSections, { leagueId: adult, rounds: view.rounds }),
    );
    expect(html).toMatch(
      /<details class="ui-group" open="" data-phase="past"><summary><h2 dir="auto">Round 2<\/h2><span class="ui-group-mark">Finished<\/span> <span class="ui-group-mark" data-kind="note">1 game postponed<\/span>/,
    );
    expect(html.match(/data-kind="note"/g)).toHaveLength(1);
  });

  it('the two leagues look different', async () => {
    const a = await load(adult);
    const y = await load(youth);
    const av = buildScheduleView(a.schedule, a.clock, addressee, {});
    const yv = buildScheduleView(y.schedule, y.clock, addressee, {});
    expect(yv.rounds.some((r) => r.title === 'Opening day')).toBe(true);
    expect(yv.rounds.some((r) => r.number === null)).toBe(true);
    expect(av.rounds.length).not.toBe(yv.rounds.length);
  });

  it('narrows to one team or one round, ignoring names it does not know', async () => {
    const { clock, schedule } = await load(adult);
    const team = buildScheduleView(schedule, clock, addressee, { team: 'falcons' });
    expect(team.rounds.flatMap((r) => r.games).every((g) => g.teamSlugs.includes('falcons'))).toBe(
      true,
    );
    const round = buildScheduleView(schedule, clock, addressee, { round: 2 });
    expect(round.rounds).toHaveLength(1);
    expect(round.rounds[0]?.open).toBe(true);
    const unknown = buildScheduleView(schedule, clock, addressee, { round: 99 });
    expect(unknown.rounds.length).toBeGreaterThan(1);
    expect(parseRound('3')).toBe(3);
    expect(parseRound('0')).toBeUndefined();
    expect(parseRound('x')).toBeUndefined();
  });

  // The rule changed with the game page (step 2.45): before it, only a decided game had a
  // page to go to, and this test said a live game had no link. Every game has a page now,
  // finished for every state, so every card is one link to it (DESIGN.md, section 4, line 11).
  it('every game links to its own page, in every state; a live one is marked live', async () => {
    const { clock, schedule } = await load(adult);
    const games = buildScheduleView(schedule, clock, addressee, {}).rounds.flatMap((r) => r.games);
    // The made-up season has a game in each of these states.
    for (const status of ['final', 'forfeit', 'live', 'scheduled', 'postponed'] as const) {
      const game = games.find((g) => g.status === status);
      expect(game, status).toBeDefined();
      expect(game?.detailsHref, status).toMatch(new RegExp(`/games/${game?.id}\\b`));
    }
    expect(games.every((g) => g.detailsHref.includes(`/games/${g.id}`))).toBe(true);
    const html = renderToStaticMarkup(
      createElement(RoundSections, {
        leagueId: adult,
        rounds: buildScheduleView(schedule, clock, addressee, {}).rounds,
      }),
    );
    expect(html).toContain('Live');
    // One link a card, and as many cards as games.
    expect(html.match(/<a class="ui-game-link"/g)).toHaveLength(games.length);
    expect(html.match(/<article class="ui-game-card"/g)).toHaveLength(games.length);
  });

  it('says in the link, for a screen reader, what the game is and how it stands', async () => {
    const { clock, schedule } = await load(adult);
    const views = buildScheduleView(schedule, clock, addressee, {}).rounds.flatMap((r) => r.games);
    const words = gameLinkWords();
    // A scheduled game is still to come, or (awaiting) its start has passed with no result.
    const said = (status: string, awaiting = false) => {
      const game = views.find((g) => g.status === status && (g.awaiting === true) === awaiting);
      if (game === undefined) throw new Error(`no ${status} game`);
      return gameLinkText(game, words);
    };
    // The tracked game under way has no score yet: no play of it is kept in the world.
    expect(said('live')).toBe('Bears against Hawks, live');
    expect(said('final')).toBe('Herons against Falcons, final, 47 to 52');
    expect(said('forfeit')).toBe('Otters against Badgers, forfeit, 0 to 20');
    expect(said('postponed')).toBe('Herons against Otters, postponed');
    expect(said('scheduled')).toMatch(/^Herons against Falcons, [A-Z][a-z]{2}, [A-Z][a-z]{2} \d/);
    // The made-up game nobody scored, three days before the world's today (step 2.156).
    expect(said('scheduled', true)).toBe(
      'Badgers against Herons, Tue, Nov 10, 7:00 PM, awaiting the score',
    );
    // A live one with a score, a game with no day yet, a cancelled one, and a live one
    // whose score is not kept.
    const live = views.find((g) => g.status === 'live');
    if (live === undefined) throw new Error('no live game');
    const scored = {
      ...live,
      home: { ...live.home, score: 41 },
      away: { ...live.away, score: 38 },
    };
    expect(gameLinkText(scored, words)).toBe('Bears against Hawks, live, 38 to 41');
    expect(gameLinkText({ ...live, status: 'cancelled' }, words)).toBe(
      'Bears against Hawks, cancelled',
    );
    expect(gameLinkText({ ...scored, home: { ...scored.home, score: null } }, words)).toBe(
      'Bears against Hawks, live',
    );
    expect(
      gameLinkText({ ...live, status: 'scheduled', whenText: 'Date to be announced' }, words),
    ).toBe('Bears against Hawks, Date to be announced');
    // The words are on the card's link, and move with the score on the device.
    const html = renderToStaticMarkup(
      createElement(RoundSections, {
        leagueId: adult,
        rounds: buildScheduleView(schedule, clock, addressee, {}).rounds,
      }),
    );
    expect(html).toContain('<span dir="auto">Bears against Hawks, live</span></a>');
    const moved = applyUpdate(live, { sequence: 5, status: 'live', home: 45, away: 40 });
    expect(gameLinkText(moved, words)).toBe('Bears against Hawks, live, 40 to 45');
  });

  it('says when on one line and where on the next, and no place for a game without one', async () => {
    const { clock, schedule } = await load(adult);
    const games = buildScheduleView(schedule, clock, addressee, {}).rounds.flatMap((r) => r.games);
    const placed = games.find((g) => g.placeText !== undefined);
    expect(placed?.placeText).toMatch(/^Central Gym, Court \d$/);
    // When is only when: the place is never run into it.
    for (const game of games) expect(game.whenText).not.toContain('Central Gym');
    const first = schedule.rounds.flatMap((r) => r.games)[0];
    if (first === undefined) throw new Error('no game');
    const nowhere = { ...first, id: 'x2', venue: null, courtName: null };
    const changed = { ...schedule, unplacedGames: [nowhere] };
    const views = buildScheduleView(changed, clock, addressee, {}).rounds.flatMap((r) => r.games);
    expect(views.find((g) => g.id === 'x2')).toBeDefined();
    expect(views.find((g) => g.id === 'x2')?.placeText).toBeUndefined();
    const html = renderToStaticMarkup(
      createElement(RoundSections, {
        leagueId: adult,
        rounds: buildScheduleView(schedule, clock, addressee, {}).rounds,
      }),
    );
    expect(html).toMatch(/<span class="ui-game-place" dir="auto">Central Gym, Court \d<\/span>/);
  });
});

describe('home', () => {
  it('lists the newest finished games and the games still to play, live first', async () => {
    const { clock, schedule } = await load(adult);
    const home = buildHomeGames(schedule, clock, addressee);
    expect(home.recent.every((g) => g.status === 'final' || g.status === 'forfeit')).toBe(true);
    expect(home.upcoming[0]?.status).toBe('live');
    expect(home.recent.length).toBeLessThanOrEqual(5);
  });
});

describe('the latest results under the standings', () => {
  it('are the newest decided games as boards, under a kicker and a title, with the way to the schedule', async () => {
    const { clock, schedule } = await load(adult);
    const games = buildHomeGames(schedule, clock, addressee).recent.slice(0, latestResultsCount);
    expect(games).toHaveLength(3);
    const html = renderToStaticMarkup(
      createElement(LatestResultsSection, { leagueId: adult, games, scheduleHref: '/x/schedule' }),
    );
    expect(html).toContain('<p class="ui-kicker">How they got here</p><h2>Latest results</h2>');
    expect(html).toContain('<a class="ui-more" href="/x/schedule">See the full schedule</a>');
    // Three boards at the page's width: one row of three on a laptop.
    expect(html).toContain('data-layout="board" data-across="two"');
    expect(html.match(/<article class="ui-game-card"/g)).toHaveLength(3);
    expect(html).not.toContain('data-status="scheduled"');
  });

  it('are not drawn while no game is decided', () => {
    expect(
      renderToStaticMarkup(
        createElement(LatestResultsSection, { leagueId: adult, games: [], scheduleHref: '/x' }),
      ),
    ).toBe('');
  });
});

describe('upcoming games', () => {
  const upcomingOf = async () => {
    const { clock, schedule } = await load(adult);
    const everyGame = schedule.rounds.flatMap((r) => r.games);
    return { clock, schedule, everyGame, home: buildHomeGames(schedule, clock, addressee) };
  };

  it('never puts a postponed game, dated in the past, first as if it were the next game', async () => {
    const { clock, everyGame, home } = await upcomingOf();
    // The made-up league has one: postponed two rounds ago, with no new date.
    const postponed = everyGame.find((g) => g.status === 'postponed');
    expect(postponed?.localDate !== null && (postponed?.localDate ?? '') < clock.today).toBe(true);
    const statuses = home.upcoming.map((g) => g.status);
    expect(statuses).toContain('postponed');
    // Every postponed game comes after every game still to play.
    expect(statuses.lastIndexOf('scheduled')).toBeLessThan(statuses.indexOf('postponed'));
    expect(statuses.indexOf('live')).toBe(0);
    // The games still to play are in the order they are played, from today on.
    const coming = home.upcoming.filter((g) => g.status === 'scheduled').map((g) => g.id);
    const byStart = everyGame
      .filter((g) => g.status === 'scheduled' && (g.localDate ?? '') >= clock.today)
      .sort((a, b) => Date.parse(a.startsAt ?? '') - Date.parse(b.startsAt ?? ''))
      .map((g) => g.id);
    expect(coming).toEqual(byStart.slice(0, coming.length));
  });

  it('says a postponed game was postponed from its old day, never the bare day', async () => {
    const { home } = await upcomingOf();
    const card = home.upcoming.find((g) => g.status === 'postponed');
    // Short enough for a card's first line: the month and the day, no weekday.
    expect(card?.whenText).toMatch(/^Postponed from [A-Z][a-z]{2} \d{1,2}$/);
    // Beside a pill that already says "Postponed" (a scoreboard card) the word is not said
    // twice; the day is still never bare.
    expect(card?.whenBesidePill).toMatch(/^From [A-Z][a-z]{2} \d{1,2}$/);
    expect(card?.whenText.endsWith((card.whenBesidePill ?? '').slice('From '.length))).toBe(true);
    // A game that is not postponed has no second wording.
    for (const game of home.upcoming.filter((g) => g.status !== 'postponed')) {
      expect(game.whenBesidePill).toBeUndefined();
    }
    // The same card on the schedule page, in the round it was to be played in.
    const { clock, schedule } = await load(adult);
    const listed = buildScheduleView(schedule, clock, addressee, {})
      .rounds.flatMap((r) => r.games)
      .find((g) => g.status === 'postponed');
    expect(listed?.whenText).toBe(card?.whenText);
    // One with no day at all says a new one is to come.
    const undated = schedule.rounds
      .flatMap((r) => r.games)
      .filter((g) => g.status === 'postponed')
      .map((g) => ({ ...g, startsAt: null, localDate: null }));
    const changed = { ...schedule, rounds: [], unplacedGames: undated };
    expect(buildHomeGames(changed, clock, addressee).upcoming[0]?.whenText).toBe(
      'New date to be announced',
    );
  });

  // The order between the last three was settled by the second code look (L2): a game whose
  // start has passed with no result now comes before one with no day (it was the other
  // way round), since its result is the nearer news.
  it('puts a game whose day has passed with no result, then one with no day, after the coming ones', async () => {
    const { clock, schedule, everyGame } = await upcomingOf();
    const next = everyGame.find(
      (g) => g.status === 'scheduled' && (g.localDate ?? '') > clock.today,
    );
    if (next === undefined) throw new Error('no coming game');
    const undated = { ...next, id: 'no-day', startsAt: null, localDate: null };
    const overdue = { ...next, id: 'overdue', startsAt: null, localDate: '2026-01-01' };
    const postponed = { ...next, id: 'off', status: 'postponed' };
    const changed = {
      ...schedule,
      rounds: [],
      unplacedGames: [postponed, overdue, undated, next],
    };
    const home = buildHomeGames(changed, clock, addressee);
    // A game whose day has passed with no score is not a coming game: it waits apart.
    expect(home.upcoming.map((g) => g.id)).toEqual([next.id, 'no-day', 'off']);
    expect(home.awaiting.map((g) => g.id)).toEqual(['overdue']);
  });

  it("a past season's dates, and another year's, show their year (step 2.172)", async () => {
    const { everyGame } = await upcomingOf();
    const base = everyGame.find((g) => g.status === 'scheduled');
    if (base === undefined) throw new Error('no game');
    const clock = { today: '2026-11-30', now: '2026-11-30T18:00:00.000Z', timeZone: 'UTC' };
    const sunday = { ...base, id: 'sunday', startsAt: '2026-11-29T19:00:00.000Z', localDate: null };
    const lastYear = { ...sunday, id: 'last-year', startsAt: '2025-11-29T19:00:00.000Z' };
    // The current season: this year's days as before, another year's with the year.
    expect(seasonClock(clock, { isCurrent: true })).toBe(clock);
    expect(roundSummary([sunday], null, clock)).toBe('1 game on Sun, Nov 29');
    expect(roundSummary([lastYear], null, clock)).toBe('1 game on Sat, Nov 29, 2025');
    // A past season: every day with its year, in headings and on each game.
    const past = seasonClock(clock, { isCurrent: false });
    expect(roundSummary([sunday], null, past)).toBe('1 game on Sun, Nov 29, 2026');
    const view = gameView(sunday, past, addressee, 'spring-2026');
    expect(view.whenText).toBe('Sun, Nov 29, 2026, 7:00 PM');
    expect(gameView(sunday, clock, addressee, 'spring-2026').whenText).toBe('Sun, Nov 29, 7:00 PM');
  });

  it("a week's heading counts and names its games' own days (step 2.261, F2)", async () => {
    const { everyGame, schedule } = await upcomingOf();
    const base = everyGame.find((g) => g.status === 'scheduled');
    const firstRound = schedule.rounds[0];
    if (base === undefined || firstRound === undefined) throw new Error('no game');
    const clock = {
      today: '2026-11-30',
      now: '2026-11-30T18:00:00.000Z',
      timeZone: 'America/Chicago',
    };
    const game = (id: string, startsAt: string | null, localDate: string | null) => ({
      ...base,
      id,
      startsAt,
      localDate,
    });
    // 7 pm on Sunday, November 29 and 7 pm on Monday, November 30 in Chicago.
    const sunday = game('sunday', '2026-11-30T01:00:00.000Z', null);
    const monday = game('monday', '2026-12-01T01:00:00.000Z', null);
    // 11:30 pm on Sunday in Chicago: by UTC's date already Monday. Sunday's, in the league's zone.
    const lateSunday = game('late-sunday', '2026-11-30T05:30:00.000Z', null);
    const wednesday = game('wednesday', null, '2026-12-02');
    const noDay = game('no-day', null, null);
    // The round's own date is Monday: no longer the one day said for all.
    expect(roundSummary([sunday, monday], '2026-11-30', clock)).toBe(
      '2 games on Sun, Nov 29 and Mon, Nov 30',
    );
    expect(roundSummary([sunday, lateSunday], '2026-11-30', clock)).toBe('2 games on Sun, Nov 29');
    expect(roundSummary([monday, lateSunday, monday], '2026-11-30', clock)).toBe(
      '3 games on Sun, Nov 29 and Mon, Nov 30',
    );
    expect(roundSummary([wednesday, sunday, monday, noDay], null, clock)).toBe(
      '4 games from Sun, Nov 29 to Wed, Dec 2',
    );
    // With no game on a day, the round's own date; with neither, no day.
    expect(roundSummary([noDay], '2026-11-30', clock)).toBe('1 game on Mon, Nov 30');
    expect(roundSummary([noDay], null, clock)).toBe('1 game');
    // The page's own heading says it the same.
    const view = buildScheduleView(
      {
        ...schedule,
        rounds: [{ ...firstRound, date: '2026-11-30', games: [sunday, monday] }],
        unplacedGames: [],
      },
      clock,
      addressee,
      {},
    );
    expect(view.rounds[0]?.summary).toBe('2 games on Sun, Nov 29 and Mon, Nov 30');

    // Step 2.275 (list A, item 1): a week whose games' day was not recorded (S-216) never
    // states its worked-out day as fact in the heading, nor the round's own date.
    const guessed = (g: typeof sunday) => ({ ...g, dayNotRecorded: true as const });
    const undatedWeek = buildScheduleView(
      {
        ...schedule,
        rounds: [
          {
            ...firstRound,
            date: '2026-11-30',
            games: [guessed(sunday), guessed(lateSunday), guessed(sunday)],
          },
        ],
        unplacedGames: [],
      },
      clock,
      addressee,
      {},
    );
    expect(undatedWeek.rounds[0]?.summary).toBe('3 games on Sun, Nov 29 (day not recorded)');
    expect(roundSummary([guessed(sunday), guessed(wednesday)], '2026-11-30', clock)).toBe(
      '2 games from Sun, Nov 29 to Wed, Dec 2 (days not recorded)',
    );
    expect(roundSummary([guessed(noDay)], '2026-11-30', clock)).toBe('1 game, day not recorded');
    expect(roundSummary([guessed(noDay), guessed(noDay)], null, clock)).toBe(
      '2 games, days not recorded',
    );
    // Beside dated games: only the dated ones counted on their days (fix 1, M3), the
    // undated ones counted apart.
    expect(roundSummary([monday, guessed(sunday)], '2026-11-30', clock)).toBe(
      '1 game on Mon, Nov 30, plus 1 with its day not recorded',
    );
    expect(roundSummary([monday, monday, guessed(sunday), guessed(noDay)], null, clock)).toBe(
      '2 games on Mon, Nov 30, plus 2 with their day not recorded',
    );
  });

  it("lists tonight's game ahead of one earlier today that has no result yet, by the league's own clock", async () => {
    const { schedule, everyGame } = await upcomingOf();
    const base = everyGame.find((g) => g.status === 'scheduled');
    if (base === undefined) throw new Error('no game');
    // 9:30 in the evening of November 13 in the league's zone (Chicago); by UTC it is
    // already 3:30 in the morning of the 14th. "Today" is the league's 13th.
    const clock = {
      today: '2026-11-13',
      now: '2026-11-14T03:30:00.000Z',
      timeZone: 'America/Chicago',
    };
    const game = (id: string, startsAt: string | null, localDate: string | null) => ({
      ...base,
      id,
      startsAt,
      localDate,
    });
    const games = [
      game('postponed', '2026-11-06T00:00:00.000Z', '2026-11-05'),
      game('no-day', null, null),
      // Yesterday in the league's zone, with a day and no time: passed.
      game('yesterday', null, '2026-11-12'),
      // 7 pm today in Chicago: started two and a half hours ago, no result yet.
      game('earlier-today', '2026-11-14T01:00:00.000Z', '2026-11-13'),
      // Today in the league's zone, time to be announced: by UTC's date it would be "yesterday".
      game('today-no-time', null, '2026-11-13'),
      // 10 pm tonight in Chicago: half an hour from now. The real next game.
      game('tonight', '2026-11-14T04:00:00.000Z', '2026-11-13'),
      game('tomorrow', '2026-11-15T00:00:00.000Z', '2026-11-14'),
    ].map((g) => (g.id === 'postponed' ? { ...g, status: 'postponed' } : g));
    const changed = { ...schedule, rounds: [], unplacedGames: games };
    // Seven games, and the home page lists five coming ones and then the postponed.
    const sorted = [...games].sort(comingOrder(clock)).map((g) => g.id);
    expect(sorted).toEqual([
      'tonight',
      'today-no-time',
      'tomorrow',
      'earlier-today',
      'yesterday',
      'no-day',
      'postponed',
    ]);
    const built = buildHomeGames(changed, clock, addressee);
    const home = built.upcoming.map((g) => g.id);
    expect(home).toEqual(['tonight', 'today-no-time', 'tomorrow', 'no-day', 'postponed']);
    // The two whose start has passed with no score wait apart, the latest first.
    expect(built.awaiting.map((g) => g.id)).toEqual(['earlier-today', 'yesterday']);
    // An hour later tonight's game has started with no result: tomorrow's is the next one.
    const later = { ...clock, now: '2026-11-14T04:30:00.000Z' };
    expect([...games].sort(comingOrder(later)).map((g) => g.id)).toEqual([
      'today-no-time',
      'tomorrow',
      'tonight',
      'earlier-today',
      'yesterday',
      'no-day',
      'postponed',
    ]);
  });

  it('keeps postponed games from taking a coming game its place in the list', async () => {
    const { clock, schedule, everyGame } = await upcomingOf();
    const next = everyGame.find(
      (g) => g.status === 'scheduled' && (g.localDate ?? '') > clock.today,
    );
    if (next === undefined) throw new Error('no coming game');
    const many = Array.from({ length: 8 }, (_, i) => ({ ...next, id: `g${i}` }));
    const off = Array.from({ length: 8 }, (_, i) => ({
      ...next,
      id: `p${i}`,
      status: 'postponed',
    }));
    const changed = { ...schedule, rounds: [], unplacedGames: [...off, ...many] };
    const statuses = buildHomeGames(changed, clock, addressee).upcoming.map((g) => g.status);
    expect(statuses.filter((s) => s === 'scheduled')).toHaveLength(5);
    expect(statuses.filter((s) => s === 'postponed')).toHaveLength(5);
    expect(statuses.indexOf('postponed')).toBe(5);
  });
});

describe('live updates', () => {
  it('moves a game to the newest score without a refresh', async () => {
    const { clock, schedule } = await load(adult);
    const game = buildHomeGames(schedule, clock, addressee).upcoming.find(
      (g) => g.status === 'live',
    );
    if (game === undefined) throw new Error('no live game');
    const moved = applyUpdate(game, { sequence: 5, status: 'live', home: 45, away: 40 });
    expect(moved.home.score).toBe(45);
    expect(applyUpdate(game, undefined)).toBe(game);
    expect(applyUpdate(game, { sequence: 6, status: 'final', home: 50, away: 40 }).status).toBe(
      'final',
    );
  });
});

describe('a card’s overtime mark and the live channel (step 2.200)', () => {
  it('keeps the mark while the game is the result it was drawn with, and drops it once reopened', async () => {
    const { clock, schedule } = await load(adult);
    const final = schedule.rounds.flatMap((r) => r.games).find((g) => g.status === 'final');
    if (final === undefined || final.homeScore === null || final.awayScore === null) {
      throw new Error('no final game');
    }
    const drawn = gameView({ ...final, overtimePeriods: 1 }, clock, addressee, 'fall-2026');
    expect(drawn).toMatchObject({
      finalPill: { text: 'Final, OT', said: 'Final after overtime' },
      finalSaid: 'final after overtime',
    });
    const result = { home: final.homeScore, away: final.awayScore };
    // A message about the same result (one sent as it ended, arriving late) keeps it.
    expect(applyUpdate(drawn, { sequence: 9, status: 'final', ...result })).toMatchObject({
      finalPill: { text: 'Final, OT', said: 'Final after overtime' },
    });
    // Reopened: live, no mark; ended again, still none, whatever the score: the channel
    // does not say a result's overtime, and the page is drawn again with the new one.
    const live = applyUpdate(drawn, { sequence: 10, status: 'live', ...result, leftFinal: true });
    expect(live.finalPill).toBeUndefined();
    const again = applyUpdate(drawn, { sequence: 11, status: 'final', ...result, leftFinal: true });
    expect(again).toMatchObject({ status: 'final' });
    expect(again.finalPill).toBeUndefined();
    expect(again.finalSaid).toBeUndefined();
    expect(gameLinkText(again, gameLinkWords())).not.toContain('overtime');
    // A game ended in regulation, or whose overtime is not known, has no mark at all.
    for (const overtimePeriods of [0, null]) {
      const plain = gameView({ ...final, overtimePeriods }, clock, addressee, 'fall-2026');
      expect(plain.finalPill).toBeUndefined();
      expect(gameLinkText(plain, gameLinkWords())).toContain(', final, ');
    }
  });

  it('a card drawn live says "Final, OT" when the game ends in overtime, and "Final" in regulation', async () => {
    const { clock, schedule } = await load(adult);
    const live = schedule.rounds.flatMap((r) => r.games).find((g) => g.status === 'live');
    if (live === undefined) throw new Error('no live game');
    const words = overtimeWords();
    expect([words.pill[0], words.pill[1]?.text, words.pill[2]?.text]).toEqual([
      null,
      'Final, OT',
      'Final, 2OT',
    ]);
    expect(words.pill[2]?.said).toBe('Final after 2 overtimes');
    // A game of halves, drawn while it was played.
    const drawn = gameView({ ...live, periods: 2 }, clock, addressee, 'fall-2026');
    expect(drawn).toMatchObject({ status: 'live', periods: 2 });
    expect(drawn.finalPill).toBeUndefined();
    const end = (sequence: number, period: number, leftFinal?: boolean) =>
      applyUpdate(
        drawn,
        {
          sequence,
          status: 'final',
          home: 52,
          away: 50,
          period,
          ...(leftFinal === undefined ? {} : { leftFinal }),
        },
        words,
      );
    // Ended in period 3 of a game of halves: the first overtime.
    const overtime = end(20, 3, true);
    expect(overtime).toMatchObject({
      status: 'final',
      finalPill: { text: 'Final, OT', said: 'Final after overtime' },
      finalSaid: 'final after overtime',
    });
    expect(gameLinkText(overtime, gameLinkWords())).toContain('final after overtime, 50 to 52');
    expect(end(21, 4, true).finalPill?.text).toBe('Final, 2OT');
    // Reopened (live, no mark) and ended again in regulation: "Final" alone.
    const reopened = applyUpdate(
      overtime,
      { sequence: 22, status: 'live', home: 52, away: 50, period: 3, leftFinal: true },
      words,
    );
    expect(reopened.finalPill).toBeUndefined();
    const regulation = end(23, 2, true);
    expect(regulation.status).toBe('final');
    expect(regulation.finalPill).toBeUndefined();
    expect(regulation.finalSaid).toBeUndefined();
    expect(gameLinkText(regulation, gameLinkWords())).toContain(', final, 50 to 52');
    // A game of quarters ends its regulation in period 4: no mark; period 5 is one overtime.
    const quarters = gameView({ ...live, periods: 4 }, clock, addressee, 'fall-2026');
    const update = { sequence: 30, status: 'final' as const, home: 52, away: 50 };
    expect(applyUpdate(quarters, { ...update, period: 4 }, words).finalPill).toBeUndefined();
    expect(applyUpdate(quarters, { ...update, period: 5 }, words).finalPill?.text).toBe(
      'Final, OT',
    );
  });
});

describe('recent results order', () => {
  it('puts a finished game with no time last, not first', async () => {
    const { clock, schedule } = await load(adult);
    const first = schedule.rounds.flatMap((r) => r.games).find((g) => g.status === 'final');
    if (first === undefined) throw new Error('no game');
    const undated = { ...first, id: 'x1', startsAt: null, localDate: null };
    const changed = { ...schedule, unplacedGames: [...schedule.unplacedGames, undated] };
    const recent = buildHomeGames(changed, clock, addressee).recent;
    expect(recent[0]?.id).not.toBe('x1');
  });

  // Changed with the rule above: a live game's card already leads to its page (it used to
  // get its link only when it finished), and it still does once the game is decided.
  it('a live game leads to its page, and still does when it finishes while the page is open', async () => {
    const { clock, schedule } = await load(adult);
    const game = buildHomeGames(schedule, clock, addressee).upcoming.find(
      (g) => g.status === 'live',
    );
    if (game === undefined) throw new Error('no live game');
    expect(game.detailsHref).toContain(`/games/${game.id}`);
    const done = applyUpdate(game, { sequence: 9, status: 'final', home: 50, away: 40 });
    expect(done.detailsHref).toBe(game.detailsHref);
    // Every game the home page lists is a link, the ones still to play and the postponed too.
    const home = buildHomeGames(schedule, clock, addressee);
    for (const listed of [...home.recent, ...home.upcoming]) {
      expect(listed.detailsHref, listed.status).toContain(`/games/${listed.id}`);
    }
  });
});

// The lead's review of step 2.195, item 3: one number, one way. The home page's small
// table writes a win percentage as the full table and the notes do: .667, never 0.667.
describe('the home page’s small standings', () => {
  it('writes PCT as the notes do, and keeps each level note’s first sentence, with its number', async () => {
    const [season] = await stats.seasonsOf(adult);
    const result = await readStandings(stats.readStoreOf(adult), { seasonId: season?.id ?? '' });
    if (!result.ok) throw new Error('expected standings');
    const [full] = buildStandingsViews(result.value, 'UTC');
    const [east] = buildStandingsViews(result.value, 'UTC').map(compactStandings);
    expect(east?.columns.map((c) => c.key)).toEqual(['played', 'wins', 'losses', 'winPercentage']);
    expect(east?.rows.map((row) => row.cells['winPercentage'])).toEqual(['.667', '.667', '.000']);
    // Step 2.198, the lead's answer (a): who is level and on what; the reasons are on the
    // standings page, which keeps the whole note.
    expect(east?.footnotes.map((f) => f.text)).toEqual([
      'Owls and Falcons are level on win percentage (.667).',
    ]);
    expect(full?.footnotes.map((f) => f.text)).toEqual([
      'Owls and Falcons are level on win percentage (.667). The game between them puts Owls ahead.',
    ]);
  });
});

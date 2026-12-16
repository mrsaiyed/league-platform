// Step 2.74 part 2: "Generate a schedule" as drawn from the draft's request. A league with no
// venue is told what to add first and where; a request left waiting (its job lost) still
// offers "Generate again"; a done one shows its fairness report and the games that found no
// place; a failed one says why in plain words; games kept before are ticked again.
import type { ScheduleGeneration, VenueWithCourts } from '@srleagues/core';
import type { GenerateTyped } from './run-schedule-action.ts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions.ts', () => ({ generateScheduleAction: () => undefined }));
vi.mock('./refresh-while-generating.tsx', () => ({
  RefreshWhileGenerating: () => createElement('i', { 'data-refreshing': '' }),
}));
const { GeneratePanel } = await import('./generate-panel.tsx');

const id = (n: number) => `01900000-0000-7000-8000-0000000e${String(n).padStart(4, '0')}`;
const teams = [
  { id: id(1), name: 'Badgers' },
  { id: id(2), name: 'Otters' },
];
const venue: VenueWithCourts = {
  id: id(10),
  name: 'Hall',
  address: null,
  mapLink: null,
  postalCode: null,
  binned: false,
  version: 1,
  courts: [{ id: id(11), venueId: id(10), name: 'Court 1', sort: 1, binned: false, version: 1 }],
};
const inputs: ScheduleGeneration['inputs'] = {
  teams: teams.map((t) => ({ id: t.id, divisionId: null })),
  howMuch: { kind: 'games-per-team', games: 6 },
  rules: {
    noTeamTwiceInOneDay: true,
    spreadEarlyAndLateSlots: false,
    balanceHomeAndAway: true,
    avoidSameMatchupTwoWeeksRunning: true,
    keepGamesWithinDivision: false,
  },
  firstDate: '2027-01-03',
  lastDate: '2027-03-28',
  playingDays: [0],
  times: ['18:00', '19:00'],
  courts: [{ venueId: id(10), court: 'Court 1' }],
  skipDates: ['2027-02-14'],
  unavailableDates: [{ teamId: id(2), date: '2027-01-10' }],
  arrangement: 4,
  lockedGameIds: [id(21)],
};
const generation = (fields: Partial<ScheduleGeneration>): ScheduleGeneration => ({
  id: id(30),
  status: 'waiting',
  requestedBy: id(31),
  inputs,
  ...fields,
});

let drawnTeams: readonly { id: string; name: string }[] = teams;
let drawnTeamsHref: string | undefined = '/l/admin/teams';
const draw = (
  given: ScheduleGeneration | null,
  venues: readonly VenueWithCourts[] = [venue],
  typed?: GenerateTyped,
  games = [
    { id: id(21), round: 'Week 1', text: 'Otters at Badgers, Sun, Jan 3' },
    { id: id(22), round: 'Week 2', text: 'Badgers at Otters, Sun, Jan 10' },
  ],
) =>
  renderToStaticMarkup(
    createElement(GeneratePanel, {
      generation: given,
      teams: drawnTeams,
      venues,
      games,
      basisFields: createElement('input', { type: 'hidden', name: 'seasonId', value: id(40) }),
      venuesHref: '/l/admin/schedule/venues',
      teamsHref: drawnTeamsHref,
      checkAgain: '/l/admin/schedule?season=winter',
      open: false,
      typed,
    }),
  );

describe('Generate a schedule (step 2.74 part 2)', () => {
  it('tells a league with no venue to add one first, with its link, and offers no form', () => {
    const html = draw(null, []);
    expect(html).toContain('data-generate-no-place=""');
    expect(html).toContain('first add a venue and its courts.');
    expect(html).toContain('href="/l/admin/schedule/venues"');
    expect(html).not.toContain('data-generate-submit');
  });

  it('offers "Generate" first, every court ticked and the division switch off', () => {
    const html = draw(null);
    expect(html).toContain('>Generate</button>');
    expect(html).toContain('name="arrangement" value="0"');
    expect(html).toMatch(/name="court" checked="" value="[^"]+\|Court 1"/);
    expect(html).toMatch(/name="rule" value="keepGamesWithinDivision"\/>/);
    expect(html).not.toContain('data-generation=');
  });

  it('keeps offering "Generate again" while a request waits, with a way to look again', () => {
    const html = draw(generation({ status: 'waiting' }));
    expect(html).toContain('data-generation="waiting"');
    expect(html).toContain('href="/l/admin/schedule?season=winter"');
    expect(html).toContain('data-refreshing=""');
    expect(html).toContain('>Generate again</button>');
    // Another arrangement of the same inputs; the earlier inputs are filled in again.
    expect(html).toContain('name="arrangement" value="5"');
    expect(html).toContain('value="18:00, 19:00"');
    expect(html).toContain('2027-02-14</textarea>');
    expect(html).toContain(`name="unavailable-${id(2)}" value="2027-01-10"`);
    expect(html).toContain(`data-lock="${id(21)}" name="lock" checked="" value="${id(21)}"`);
    expect(html).not.toContain(`data-lock="${id(22)}" name="lock" checked=""`);
  });

  it('shows the fairness report and the games that found no place when done', () => {
    const html = draw(
      generation({
        status: 'done',
        report: {
          teams: [
            {
              teamId: id(1),
              games: 6,
              home: 3,
              away: 3,
              early: 2,
              late: 1,
              byes: 0,
              backToBack: 0,
            },
          ],
          issues: [{ rule: 'balance-home-and-away', teamId: id(2), home: 4, away: 2 }],
        },
        unplaced: [{ homeTeamId: id(1), awayTeamId: id(2) }],
      }),
    );
    expect(html).toContain('data-generation="done"');
    expect(html).toContain('1 game found no place.');
    expect(html).toContain('Otters at Badgers');
    expect(html).toContain(`data-report-team="${id(1)}"><th scope="row">Badgers</th><td>6</td>`);
    expect(html).toContain('Otters has 4 home and 2 away games.');
    expect(html).not.toContain('data-refreshing');
  });

  it('says in plain words why a generation failed', () => {
    const html = draw(generation({ status: 'failed', failure: { code: 'no-times' } }));
    expect(html).toContain('data-generation="failed"');
    expect(html).toContain('The schedule could not be generated.');
    expect(html).not.toContain('no-times');
  });

  it('folds the games to keep round by round, opening only a round with a game kept', () => {
    const html = draw(generation({ status: 'done' }));
    expect(html.match(/data-locks-round=""/g)).toHaveLength(2);
    expect(html).toContain('<details data-locks-round="" open=""><summary>Week 1 (1)</summary>');
    expect(html).toContain('<details data-locks-round=""><summary>Week 2 (1)</summary>');
  });

  it('fills the form again with what was typed when the server refused it (step 2.74 part 3)', () => {
    const html = draw(
      generation({ status: 'done' }),
      [venue],
      [
        ['firstDate', '2027-05-02'],
        ['lastDate', '2027-04-01'],
        ['playingDay', '6'],
        ['times', '9:00, 10:00'],
        ['howMuch', 'times-each-pair'],
        ['timesEachPair', '3'],
        ['skipDates', '2027-05-09'],
        ['rule', 'keepGamesWithinDivision'],
        [`unavailable-${id(1)}`, '2027-05-16'],
        ['lock', id(22)],
      ],
    );
    expect(html).toContain('<details open="" data-generate-form="">');
    expect(html).toContain('value="2027-05-02"');
    expect(html).toContain('value="2027-04-01"');
    expect(html).not.toContain('value="2027-01-03"');
    expect(html).toContain('name="playingDay" checked="" value="6"');
    expect(html).not.toContain('name="playingDay" checked="" value="0"');
    expect(html).toContain('value="9:00, 10:00"');
    expect(html).toContain('name="timesEachPair" value="3"');
    expect(html).toContain('2027-05-09</textarea>');
    expect(html).toContain('name="rule" checked="" value="keepGamesWithinDivision"');
    expect(html).not.toContain('name="rule" checked="" value="noTeamTwiceInOneDay"');
    expect(html).toContain(`value="2027-05-16"`);
    expect(html).not.toContain('value="2027-01-10"');
    // No court was ticked when it was sent: none is ticked again.
    expect(html).not.toContain('name="court" checked=""');
    expect(html).toContain(`data-lock="${id(22)}" name="lock" checked=""`);
    expect(html).not.toContain(`data-lock="${id(21)}" name="lock" checked=""`);
  });

  it("warns on the first press too that the draft's games are replaced (S-247, step 2.74 fix 1)", () => {
    const first = draw(null);
    expect(first).toContain('>Generate</button>');
    expect(first).toContain('data-generate-replaces=""');
    expect(first).toContain('published games included');
    expect(first).toContain('Discarding the draft brings the published schedule back.');
    expect(draw(generation({ status: 'done' }))).toContain('data-generate-replaces=""');
    // An empty season has nothing to replace: no warning.
    expect(draw(null, [venue], undefined, [])).not.toContain('data-generate-replaces');
  });

  // Step 2.63 fix A (S-264).
  it('tells a season with fewer than two teams to add teams first, with its link, and offers no form', () => {
    for (const [few, href] of [
      [[], '/l/admin/teams'],
      [teams.slice(0, 1), undefined],
    ] as const) {
      drawnTeams = few;
      drawnTeamsHref = href;
      const html = draw(null);
      drawnTeams = teams;
      drawnTeamsHref = '/l/admin/teams';
      expect(html).toContain('data-generate-no-teams');
      expect(html).toContain('first add at least two teams');
      expect(html.includes('href="/l/admin/teams"')).toBe(href !== undefined);
      expect(html).not.toContain('data-generate-form');
    }
    expect(draw(null)).not.toContain('data-generate-no-teams');
  });

  it('names a start time it could not read, beside its box, and the one a job refused', () => {
    const html = draw(null, [venue], [['times', '18:00, 7:00, 20:00']]);
    expect(html).toContain('data-generate-wrong-time');
    expect(html).toContain('“7:00” could be morning or evening: write it as 6:00 PM or 18:00.');
    expect(draw(null, [venue], [['times', '6:00 PM, 19:30']])).not.toContain(
      'data-generate-wrong-time',
    );
    const failed = draw(
      generation({ status: 'failed', failure: { code: 'invalid-time', value: '25:00' } }),
    );
    expect(failed).toContain('“25:00” is not a start time we can read');
  });
});

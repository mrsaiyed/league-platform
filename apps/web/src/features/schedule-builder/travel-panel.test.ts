// Step 2.360: the generator's travel as drawn. The Travel card shows the two switches and the
// league's school nights with their link; "Offer a gym in between" only with two placed venues
// or more; the result gives each team's miles with a rough time, the line saying where the long
// trips fell, and each gym in between as a card whose "Play it there" moves that game only.
import type { ScheduleGeneration, SeasonTravel, VenueWithCourts } from '@srleagues/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { GenerateTravel } from './generate-panel.tsx';
import { generationTravelOf, travelOffered } from './travel-request.ts';

vi.mock('./actions.ts', () => ({
  generateScheduleAction: () => undefined,
  saveGameAction: () => undefined,
}));
vi.mock('./refresh-while-generating.tsx', () => ({
  RefreshWhileGenerating: () => createElement('i'),
}));
const { GeneratePanel } = await import('./generate-panel.tsx');
const { longTripsLine, nightsText } = await import('./travel-panel.tsx');

const id = (n: number) => `01900000-0000-7000-8000-0000000e${String(n).padStart(4, '0')}`;
const at = (lat: number, lon: number) => ({ lat, lon });
const teams = [
  { id: id(1), name: 'Pebblewick Charter' },
  { id: id(2), name: 'Rushfennel STEM' },
];
const hall = (n: number, name: string): VenueWithCourts => ({
  id: id(n),
  name,
  address: null,
  mapLink: null,
  postalCode: null,
  binned: false,
  version: 1,
  courts: [
    { id: id(n + 100), venueId: id(n), name: 'Court 1', sort: 1, binned: false, version: 1 },
  ],
});
const venues = [hall(10, 'Pebblewick Charter Gym'), hall(11, 'Umberfell Prep Gym')];

const read = (venuePoints: number): SeasonTravel => ({
  longTripMiles: 30,
  schoolNights: [1, 2, 3, 4],
  teams: [
    { teamId: id(1), point: at(31.0855, -96.7676), homeVenueId: id(10) },
    { teamId: id(2), point: at(31.071, -97.3757), homeVenueId: null },
  ],
  venues: [
    { venueId: id(10), point: at(31.0855, -96.7676) },
    { venueId: id(11), point: venuePoints >= 2 ? at(31.0275, -96.9703) : null },
  ],
});

const game = {
  id: id(50),
  homeTeamId: id(1),
  awayTeamId: id(2),
  roundId: id(60),
  date: '2027-01-15',
  time: '18:00',
  place: `${id(10)}|Court 1`,
  editable: true,
  when: 'Fri, Jan 15, 6:00 PM',
};

const travelOf = (given: SeasonTravel, kept: string[] = []): GenerateTravel => ({
  read: given,
  offered: travelOffered(given),
  settingsHref: '/l/admin/season?section=season#school-nights',
  groups: [{ id: id(70), name: 'District 3', teamIds: [id(1), id(2)] }],
  games: [game],
  venues: venues.map((v) => ({ id: v.id, name: v.name, court: 'Court 1' })),
  kept,
  keepHref: (gameId) => `/l/admin/schedule?kept=${gameId}`,
});

const done: ScheduleGeneration = {
  id: id(30),
  status: 'done',
  requestedBy: id(31),
  inputs: {
    teams: teams.map((t) => ({ id: t.id, divisionId: id(70) })),
    howMuch: { kind: 'times-each-pair', times: 1 },
    rules: {
      noTeamTwiceInOneDay: true,
      spreadEarlyAndLateSlots: true,
      balanceHomeAndAway: true,
      avoidSameMatchupTwoWeeksRunning: true,
      keepGamesWithinDivision: true,
    },
    firstDate: '2027-01-05',
    lastDate: '2027-02-26',
    playingDays: [2, 5],
    times: ['18:00'],
    courts: [{ venueId: id(10), court: 'Court 1' }],
    skipDates: [],
    unavailableDates: [],
    arrangement: 0,
    lockedGameIds: [],
  },
  report: {
    teams: teams.map((t, i) => ({
      teamId: t.id,
      games: 1,
      home: 1 - i,
      away: i,
      early: 0,
      late: 0,
    })),
    issues: [],
    travel: {
      longTripMiles: 30,
      teams: [
        { teamId: id(1), placed: true, longTripsAway: 0, longPairings: 1, seasonMiles: 0 },
        { teamId: id(2), placed: true, longTripsAway: 1, longPairings: 1, seasonMiles: 72.4 },
      ],
      longTrips: 1,
      longTripsOnSchoolNights: 0,
      longGameIds: [id(50)],
      issues: [],
      offers: [
        {
          gameId: id(50),
          venueId: id(11),
          homeTeamMiles: 12.6,
          awayTeamMiles: 24.3,
          longerMiles: 36.2,
          longerTeamId: id(2),
        },
      ],
    },
  } as unknown as NonNullable<ScheduleGeneration['report']>,
  unplaced: [],
};

const draw = (generation: ScheduleGeneration | null, travel: GenerateTravel | undefined) =>
  renderToStaticMarkup(
    createElement(GeneratePanel, {
      generation,
      teams,
      venues,
      games: [],
      basisFields: createElement('input', { type: 'hidden', name: 'seasonId', value: id(40) }),
      venuesHref: '/l/admin/schedule/venues',
      teamsHref: undefined,
      checkAgain: '/l/admin/schedule?season=winter',
      open: true,
      travel,
    }),
  );

describe("the generator's travel (step 2.360)", () => {
  it('draws the Travel card: both switches on, the school nights and their link', () => {
    const html = draw(null, travelOf(read(2)));
    expect(html).toContain('data-travel-card');
    expect(html).toMatch(/data-travel-switch="share" name="travel" checked=""/);
    expect(html).toMatch(/data-travel-switch="gym" name="travel" checked=""/);
    expect(html).toContain('href="/l/admin/season?section=season#school-nights"');
    expect(html).toContain('Mon–Thu ›');
  });

  it('leaves out "Offer a gym in between" with fewer than two placed venues', () => {
    const html = draw(null, travelOf(read(1)));
    expect(html).toContain('data-travel-switch="share"');
    expect(html).not.toContain('data-travel-switch="gym"');
    expect(html).not.toContain('Offer a gym in between');
    expect(travelOffered(read(1))).toEqual({ shown: true, gymSwitch: false });
  });

  it('draws no Travel card when it is not read, or fewer than two teams have a place', () => {
    expect(draw(null, undefined)).not.toContain('data-travel-card');
    const lone = { ...read(2), teams: read(2).teams.slice(0, 1) };
    expect(draw(null, travelOf(lone))).not.toContain('data-travel-card');
  });

  it("gives each team's miles with a rough time, the long-trips line and the gym in between", () => {
    const html = draw(done, travelOf(read(2)));
    expect(html).toContain('data-travel-group="' + id(70) + '"');
    expect(html).toContain('District 3');
    expect(html).toMatch(/data-travel-miles="72">72<span[^>]*>about 2 h</);
    expect(html).toContain('The one long trip is on Fridays.');
    expect(html).toContain(`data-gym-offer="${id(50)}"`);
    expect(html).toContain(
      'Umberfell Prep Gym is about 25 miles from Rushfennel STEM and about 15 miles from Pebblewick Charter.',
    );
    expect(html).toContain('Fri, Jan 15, 6:00 PM · about 35 miles for Rushfennel STEM');
    // The split (S-445, round 2): the long trip's team, from and to, and the other's drive.
    expect(html).toContain(
      'Rushfennel STEM&#x27;s drive goes from about 35 to about 25 miles; Pebblewick Charter drives about 15 miles.',
    );
    expect(html).not.toContain('data-gym-offers-more');
    // One card list (step 2.363): every group's rows in one table.
    expect(html.match(/class="travel-table"/g)).toHaveLength(1);
    // Play it there moves that one game to the gym's court, from where it is now.
    expect(html).toContain(`name="place" value="${id(11)}|Court 1"`);
    expect(html).toContain(`name="wasSlot" value="${id(60)}~2027-01-15~18:00~${id(10)}|Court 1"`);
    expect(html).toContain(`name="gameId" value="${id(50)}"`);
  });

  it('names the team whose trip is long as placed, even when the home team is farther from the gym offered', () => {
    const offer = done.report?.travel?.offers[0];
    if (offer === undefined) throw new Error('fixture has an offer');
    const flipped = {
      ...done,
      report: {
        ...done.report,
        travel: {
          ...done.report?.travel,
          offers: [{ ...offer, homeTeamMiles: 24.3, awayTeamMiles: 12.6 }],
        },
      },
    } as unknown as ScheduleGeneration;
    const html = draw(flipped, travelOf(read(2)));
    expect(html).toContain('Fri, Jan 15, 6:00 PM · about 35 miles for Rushfennel STEM');
    expect(html).toContain(
      'Umberfell Prep Gym is about 25 miles from Pebblewick Charter and about 15 miles from Rushfennel STEM.',
    );
  });

  it('shows five offers, the rest under "Show N more" that opens with no script (S-445)', () => {
    const offer = done.report?.travel?.offers[0];
    if (offer === undefined) throw new Error('fixture has an offer');
    const n = [50, 51, 52, 53, 54, 55, 56];
    const seven = {
      ...done,
      report: {
        ...done.report,
        travel: { ...done.report?.travel, offers: n.map((k) => ({ ...offer, gameId: id(k) })) },
      },
    } as unknown as ScheduleGeneration;
    const html = draw(seven, {
      ...travelOf(read(2)),
      games: n.map((k) => ({ ...game, id: id(k) })),
    });
    expect(html.match(/data-gym-offer="/g)).toHaveLength(7);
    expect(html).toContain('<details class="travel-offers-more" data-gym-offers-more="2">');
    expect(html).toContain('<summary>Show 2 more</summary>');
    // The first five are drawn before "Show 2 more", in core's order (the biggest drop first).
    const open = html.slice(0, html.indexOf('data-gym-offers-more'));
    expect(open.match(/data-gym-offer="/g)).toHaveLength(5);
    expect(open).toContain(`data-gym-offer="${id(54)}"`);
    expect(open).not.toContain(`data-gym-offer="${id(55)}"`);
  });

  it('offers nothing for a game kept, or already moved there', () => {
    expect(draw(done, travelOf(read(2), [id(50)]))).not.toContain('data-gym-offer');
    const moved = { ...travelOf(read(2)), games: [{ ...game, place: `${id(11)}|Court 1` }] };
    expect(draw(done, moved)).not.toContain('data-gym-offer');
  });

  it('says where the long trips fell, and the nights as a range', () => {
    const friday = { ...game, date: '2027-01-15' };
    const tuesday = { ...game, date: '2027-01-12' };
    expect(longTripsLine([friday, friday, friday], [1, 2, 3, 4])).toBe(
      'All 3 long trips are on Fridays.',
    );
    expect(longTripsLine([friday, tuesday], [1, 2, 3, 4])).toBe(
      '1 long trip is on a school night: no other night was free.',
    );
    expect(longTripsLine([], [])).toBe('No long trips.');
    expect(nightsText([4, 1, 3, 2])).toBe('Mon–Thu');
    expect(nightsText([])).toBe('Off');
  });

  it('sends the switches with the places the server read, never more', () => {
    const form = new FormData();
    form.append('travel', 'offerGymInBetween');
    const sent = generationTravelOf(form, read(1));
    expect(sent?.shareLongTripsFairly).toBe(false);
    // No gym switch drawn, none sent.
    expect(sent?.offerGymInBetween).toBe(false);
    expect(sent?.teams).toEqual(read(1).teams);
    expect(generationTravelOf(form, undefined)).toBeUndefined();
  });
});

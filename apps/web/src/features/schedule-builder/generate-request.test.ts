// Step 2.74 part 2: the generator's form read as the command takes it. The teams are the
// server's, never the form's, and no division rides in the request at all.
import { generationRequest } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import {
  generationRequestOf,
  runGenerateSchedule,
  startTimesOf,
  unavailableField,
  wrongStartTime,
} from './generate-request.ts';

const id = (n: number) => `01900000-0000-7000-8000-0000000f${String(n).padStart(4, '0')}`;

const form = (entries: readonly [string, string][]) => {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
};

describe("the generator's form (step 2.74 part 2)", () => {
  it('reads every input, the teams from the server only', () => {
    const asked = generationRequestOf(
      form([
        ['teamIds', id(9)],
        ['teams', id(9)],
        ['firstDate', '2027-01-03'],
        ['lastDate', '2027-06-27'],
        ['playingDay', '0'],
        ['playingDay', '3'],
        ['times', '18:00, 19:00\n20:00'],
        ['court', `${id(10)}|Court 1`],
        ['howMuch', 'games-per-team'],
        ['gamesPerTeam', '14'],
        ['timesEachPair', '2'],
        ['skipDates', '2027-04-04,2027-04-11'],
        ['rule', 'noTeamTwiceInOneDay'],
        ['rule', 'keepGamesWithinDivision'],
        [unavailableField(id(2)), '2027-01-10'],
        [unavailableField(id(9)), '2027-01-17'],
        ['arrangement', '3'],
        ['lock', id(21)],
        ['lock', id(22)],
      ]),
      [id(1), id(2)],
    );
    expect(asked).toEqual({
      teamIds: [id(1), id(2)],
      howMuch: { kind: 'games-per-team', games: 14 },
      rules: {
        noTeamTwiceInOneDay: true,
        spreadEarlyAndLateSlots: false,
        balanceHomeAndAway: false,
        avoidSameMatchupTwoWeeksRunning: false,
        keepGamesWithinDivision: true,
      },
      firstDate: '2027-01-03',
      lastDate: '2027-06-27',
      playingDays: [0, 3],
      times: ['18:00', '19:00', '20:00'],
      courts: [{ venueId: id(10), court: 'Court 1' }],
      skipDates: ['2027-04-04', '2027-04-11'],
      unavailableDates: [{ teamId: id(2), date: '2027-01-10' }],
      arrangement: 3,
      lockedGameIds: [id(21), id(22)],
    });
    expect(generationRequest.safeParse(asked).success).toBe(true);
  });

  it('reads "times each pair" by default, and a number that is not whole is refused', () => {
    const asked = generationRequestOf(
      form([
        ['timesEachPair', '1.5'],
        ['arrangement', ''],
      ]),
      [id(1)],
    );
    expect(asked.howMuch).toEqual({ kind: 'times-each-pair', times: Number.NaN });
    expect(generationRequest.safeParse(asked).success).toBe(false);
  });
});

// Step 2.63 fix A (S-264): start times typed the everyday way, and what is refused before
// any job starts.
describe('start times as people type them (S-264)', () => {
  it('reads 24-hour and 12-hour times into 24-hour ones', () => {
    expect(
      startTimesOf('18:00, 09:30\n6:00 PM, 7:30pm; 8 pm 6:00 p.m. 12:00 AM 12:15 PM 0:45'),
    ).toEqual(
      ['18:00', '09:30', '18:00', '19:30', '20:00', '18:00', '00:00', '12:15', '00:45'].map(
        (time) => ({ ok: true, time }),
      ),
    );
    const asked = generationRequestOf(form([['times', '6:00 PM, 7:00 PM, 8:00 PM']]), [id(1)]);
    expect(asked.times).toEqual(['18:00', '19:00', '20:00']);
  });

  it('names a bare 1:00 to 11:59 and anything else it cannot read, as typed', () => {
    expect(wrongStartTime('18:00, 6:00, 20:00')).toEqual({
      ok: false,
      typed: '6:00',
      why: 'no-am-pm',
    });
    expect(wrongStartTime('11:59')).toMatchObject({ typed: '11:59', why: 'no-am-pm' });
    expect(wrongStartTime('1:00')).toMatchObject({ typed: '1:00', why: 'no-am-pm' });
    expect(wrongStartTime('18:00 noon')).toMatchObject({ typed: 'noon', why: 'not-a-time' });
    expect(wrongStartTime('24:00')).toMatchObject({ typed: '24:00', why: 'not-a-time' });
    expect(wrongStartTime('13:00 PM')).toMatchObject({ typed: '13:00 PM', why: 'not-a-time' });
    expect(wrongStartTime('12:00, 23:59, 00:00')).toBeUndefined();
  });

  it('refuses before the command runs: too few teams, then an unclear time', async () => {
    const never = new Proxy(
      {},
      {
        get() {
          throw new Error('the command was run');
        },
      },
    );
    const context = never as Parameters<typeof runGenerateSchedule>[2];
    const deps = never as Parameters<typeof runGenerateSchedule>[3];
    const typed = form([['times', '18:00, 7:00']]);
    expect(await runGenerateSchedule(typed, [id(1)], context, deps)).toMatchObject({
      kind: 'refused',
      code: 'too-few-teams',
      at: { form: 'generate', typed: [['times', '18:00, 7:00']] },
    });
    expect(await runGenerateSchedule(typed, [id(1), id(2)], context, deps)).toMatchObject({
      kind: 'refused',
      code: 'invalid-time',
      at: { form: 'generate', typed: [['times', '18:00, 7:00']] },
    });
  });
});

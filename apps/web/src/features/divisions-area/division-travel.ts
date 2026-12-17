// What Season → Divisions says under each division of its trips (step 2.357; design
// divisions-by-place §5, S-405, S-408, S-414, S-418): the longest trip and the usual trip,
// each with its rough time by car beside the miles, and the warning when the longest is past
// the league's long-trip figure, naming the two teams and how many trips are past it. A
// division with fewer than two placed teams says nothing of miles; teams with no place are
// named. Every mile and time figure is said by travel-words (T-1091, T-1108); the division
// is named by the league's own word (S-418), which `t` fills.
import { aboutMiles, roughTimeByCar } from '@srleagues/contracts';
import type { DivisionCheck } from '@srleagues/core';
import type { Translate } from '@srleagues/site';

/** The lines one division's trips are said in, each with its mark for the tests. */
export type TravelLine = {
  readonly kind: 'warning' | 'longest' | 'usual' | 'no-place';
  readonly text: string;
};

export function divisionTravelLines(
  t: Translate,
  name: string,
  check: DivisionCheck | undefined,
  longTripMiles: number,
): readonly TravelLine[] {
  if (check === undefined) return [];
  const lines: TravelLine[] = [];
  const { longest, usualMiles } = check;
  if (longest !== null && usualMiles !== null) {
    const trip = {
      name,
      miles: aboutMiles(longest.miles),
      from: longest.fromName,
      to: longest.toName,
      time: roughTimeByCar(longest.miles),
    };
    // The exact figure is compared, never the rounded one (design §3).
    lines.push(
      longest.miles > longTripMiles
        ? {
            kind: 'warning',
            text: t.plural('adminDivisions.travel.warning', check.longTrips, {
              ...trip,
              figure: String(longTripMiles),
            }),
          }
        : { kind: 'longest', text: t('adminDivisions.travel.longest', trip) },
    );
    lines.push({
      kind: 'usual',
      text: t('adminDivisions.travel.usual', {
        miles: aboutMiles(usualMiles),
        time: roughTimeByCar(usualMiles),
      }),
    });
  }
  const unplaced = check.teams.filter((team) => team.point === null).map((team) => team.name);
  if (unplaced.length > 0) {
    lines.push({
      kind: 'no-place',
      text: t('adminDivisions.travel.noPlace', { names: unplaced.join(', ') }),
    });
  }
  return lines;
}

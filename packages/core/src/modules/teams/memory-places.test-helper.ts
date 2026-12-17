// The place commands' stores on plain objects (step 2.353), laid over `memoryTeams` for
// core's command tests: a made-up place finder, the league's schools and venues, and the
// writes the commands made, in order. The same commands run against the real database in
// packages/database.
import type { CommandDeps } from '../../command/index.ts';
import type { PlaceFound } from '../scheduling/index.ts';
import type { TeamsTx } from './ports.ts';
import type { ClubRecord, PlacesTx, TeamPlacesStore } from './team-place.ts';

export const clubUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`;
export const venueUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000f${String(n).padStart(4, '0')}`;

export function club(n: number, fields: Partial<ClubRecord> = {}): ClubRecord {
  return {
    id: clubUuid(n),
    name: `School ${n}`,
    place: null,
    binned: false,
    version: 1,
    ...fields,
  };
}

/** Made-up places: one ZIP code, one town of one state, and a town two states have. */
export function madeUpFind(text: string): PlaceFound {
  if (text === '00501') {
    return { kind: 'found', place: { name: '00501', state: null, point: { lat: 1, lon: 2 } } };
  }
  if (text === 'Testville, ZZ') {
    return { kind: 'found', place: { name: 'Testville', state: 'ZZ', point: { lat: 3, lon: 4 } } };
  }
  if (text === 'Twinton') {
    return {
      kind: 'choices',
      choices: [
        { name: 'Twinton', state: 'AA', point: { lat: 5, lon: 6 } },
        { name: 'Twinton', state: 'BB', point: { lat: 7, lon: 8 } },
      ],
    };
  }
  return { kind: 'not-found' };
}

export type MemoryPlaces = {
  clubs: ClubRecord[];
  venues: { id: string; binned: boolean }[];
  /** Short names already in use among the league's schools. */
  takenSlugs: string[];
  /** Each write the commands made, as the store was called. */
  writes: unknown[];
};

/** `deps` whose transactions carry the places stores above, beside the teams stores. */
export function withPlaces<T extends TeamsTx & PlacesTx, D extends CommandDeps<T>>(
  deps: D & CommandDeps<T>,
  given: Partial<MemoryPlaces> = {},
): { deps: D; places: MemoryPlaces } {
  const places: MemoryPlaces = { clubs: [], venues: [], takenSlugs: [], writes: [], ...given };
  const findClub = async (id: string) => places.clubs.find((c) => c.id === id);
  const teamPlaces: TeamPlacesStore = {
    list: async () => [],
    setTeamPlace: async (teamId, change, version) => {
      places.writes.push({ setTeamPlace: { teamId, change, version } });
      return version + 1;
    },
    lockVenueShared: async (id) => places.venues.find((v) => v.id === id),
    findClub,
    lockClubShared: findClub,
    setClubPlace: async (clubId, place, version) => {
      places.writes.push({ setClubPlace: { clubId, place, version } });
      return version + 1;
    },
    createClub: async ({ name, slug }) => {
      if (places.takenSlugs.includes(slug)) return 'slug-taken';
      places.writes.push({ createClub: { name, slug } });
      return clubUuid(99);
    },
    setTeamClub: async (teamId, clubId, version) => {
      places.writes.push({ setTeamClub: { teamId, clubId, version } });
      return version + 1;
    },
  };
  const transaction: D['transaction'] = (context, work) =>
    deps.transaction(context, (tx) => work({ ...tx, places: { find: madeUpFind }, teamPlaces }));
  return { deps: { ...deps, transaction }, places };
}

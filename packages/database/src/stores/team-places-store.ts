// Where teams and clubs are (core's TeamPlacesStore, step 2.353), bound to one league scope.
import type { PlaceFinder, TeamPlacesStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  findClub,
  findVenue,
  insertClub,
  listTeamPlaces,
  lockRowsShared,
  setClubPlace,
  setTeamClub,
  setTeamPlace,
} from '../queries/index.ts';

export function teamPlacesStore(scope: LeagueScope): TeamPlacesStore {
  return {
    list: (where) => listTeamPlaces(scope, where),
    setTeamPlace: (teamId, change, version) => setTeamPlace(scope, teamId, change, version),
    // Held shared (T-780): a bin of the venue waits for this save, or is waited for.
    lockVenueShared: async (venueId) => {
      await lockRowsShared(scope, 'venues', [venueId]);
      const venue = await findVenue(scope, venueId);
      return venue === undefined ? undefined : { binned: venue.binned };
    },
    findClub: (clubId) => findClub(scope, clubId),
    // Held shared (fix 2 of 2.353): a later bin of the school waits for this team's save.
    lockClubShared: (clubId) => findClub(scope, clubId, 'share'),
    setClubPlace: (clubId, place, version) => setClubPlace(scope, clubId, place, version),
    createClub: (club) => insertClub(scope, club),
    setTeamClub: (teamId, clubId, version) => setTeamClub(scope, teamId, clubId, version),
  };
}

/**
 * A finder that finds nothing, for the seeds and simulations, which give no ZIP code: the
 * real one (packages/providers) is the apps' to wire, and the database never imports it.
 */
export const noPlaceFinder: PlaceFinder = { find: () => ({ kind: 'not-found' }) };

// The two-league harness's cases for where teams and schools are (step 2.353 and its fix 1,
// T-65): every query behind core's TeamPlacesStore and the four commands. Asked with the
// target's ids from the other league, each finds nothing, changes nothing and says nothing
// of the target's team, school or place. Imported by isolation-cases.test-helper.ts.
import {
  createClub,
  setClubPlace as setClubPlaceCommand,
  setTeamClub,
  setTeamPlace as setTeamPlaceCommand,
} from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import {
  findClub,
  insertClub,
  listTeamPlaces,
  setClubPlace,
  setTeamClub as setTeamClubQuery,
  setTeamPlace,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

/** A short name no school has yet, so making one is never refused for its name. */
const freshSlug = () => `school-${randomUUID().slice(0, 8)}`;

registerIsolationCase({
  subject: listTeamPlaces,
  name: "read where the target's season's teams are, with their home venues and schools",
  run: (scope, target) => listTeamPlaces(scope, { seasonId: target.seasonId }),
});

registerIsolationCase({
  subject: listTeamPlaces,
  name: "read where the target's team is, by its id",
  run: (scope, target) => listTeamPlaces(scope, { teamId: target.teamId }),
});

registerIsolationCase({
  subject: setTeamPlace,
  name: "give the target's team a home venue and a ZIP code",
  run: (scope, target) =>
    setTeamPlace(
      scope,
      target.teamId,
      {
        homeVenueId: target.venueId,
        own: { text: '76502', point: { lat: 31.1145, lon: -96.7338 } },
        noPlace: false,
      },
      1,
    ),
});

registerIsolationCase({
  subject: findClub,
  name: "find the target's school and its place",
  run: (scope, target) => findClub(scope, target.clubId),
});

registerIsolationCase({
  subject: findClub,
  name: "hold the target's school shared (fix 2)",
  run: (scope, target) => findClub(scope, target.clubId, 'share'),
});

registerIsolationCase({
  subject: setClubPlace,
  name: "move the target's school",
  run: (scope, target) =>
    setClubPlace(
      scope,
      target.clubId,
      { text: '76503', point: { lat: 31.2159, lon: -96.0919 } },
      1,
    ),
});

registerIsolationCase({
  subject: setClubPlace,
  name: "take away the target's school's place",
  run: (scope, target) => setClubPlace(scope, target.clubId, null, 1),
});

registerIsolationCase({
  subject: insertClub,
  name: "make a school with the target's school's name",
  run: (scope, target) => insertClub(scope, { name: `School ${target.marker}`, slug: freshSlug() }),
});

registerIsolationCase({
  subject: setTeamClubQuery,
  name: "take the target's team out of its school",
  run: (scope, target) => setTeamClubQuery(scope, target.teamId, null, 1),
});

registerIsolationCase({
  subject: setTeamClubQuery,
  name: "put the target's team in the target's school again",
  run: (scope, target) => setTeamClubQuery(scope, target.teamId, target.clubId, 1),
});

registerCommandCase(setTeamPlaceCommand, harnessTx, {
  name: "say where the target's team is: its home venue and a ZIP code",
  input: (target) => ({
    teamId: target.teamId,
    version: 1,
    homeVenueId: target.venueId,
    placeText: '76502',
  }),
});

registerCommandCase(setClubPlaceCommand, harnessTx, {
  name: "say where the target's school is",
  input: (target) => ({ clubId: target.clubId, version: 1, placeText: '76503' }),
});

registerCommandCase(createClub, harnessTx, {
  name: "make a school named as the target's",
  input: (target) => ({ name: `School ${target.marker}`, shortName: freshSlug() }),
});

registerCommandCase(setTeamClub, harnessTx, {
  name: "take the target's team out of its school",
  input: (target) => ({ teamId: target.teamId, version: 1, clubId: null }),
});

registerCommandCase(setTeamClub, harnessTx, {
  name: "put the target's team in the target's school",
  input: (target) => ({ teamId: target.teamId, version: 1, clubId: target.clubId }),
});

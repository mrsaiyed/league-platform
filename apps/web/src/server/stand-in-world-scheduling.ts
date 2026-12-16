// THE SCHEDULE, VENUES AND IMPORTS OF THE ONE MADE-UP WORLD. FOR LOCAL WORK AND TESTS ONLY.
//
// The scheduling and imports modules' stores over one league's world
// (stand-in-world-state.ts), as packages/database's scheduling and imports stores read
// and write the same tables. A published game is a game of the season, the one the
// games area scores and the public pages show (insert-published-games.ts): its time is
// read in the league's own time zone and its court found by name at its venue. A
// fixture import writes into the same draft Admin → Schedule publishes.
import type {
  PeopleImportStore,
  CourtRecord,
  GameFacts,
  ImportsStore,
  ScheduleGame,
  SchedulingStore,
  VenueRecord,
} from '@srleagues/core';
import { maxRounds, pastImportLimit, peoplePreviewHours, recordingOf } from '@srleagues/core';
import { newId } from './stand-in-world-ids.ts';
import { dayIn, momentIn, timeIn } from './stand-in-world-clock.ts';
import { replacedAt } from './stand-in-world-rows.ts';
import type { LeagueWorld, WorldGame } from './stand-in-world-state.ts';

const statuses = ['scheduled', 'live', 'final', 'postponed', 'cancelled', 'forfeit'] as const;
const scheduleStatusOf = (status: string): ScheduleGame['status'] =>
  statuses.find((s) => s === status) ?? 'scheduled';

const started = (status: string) => ['live', 'final', 'forfeit'].includes(status);

const byPlace = (a: CourtRecord, b: CourtRecord) => a.sort - b.sort || a.name.localeCompare(b.name);

export function worldSchedulingStore(s: LeagueWorld): SchedulingStore {
  const season = (seasonId: string) => s.seasons.find((x) => x.id === seasonId);
  const courtNamed = (venueId: string | null, name: string | null) =>
    venueId === null || name === null
      ? undefined
      : s.courts.find((c) => c.venueId === venueId && c.name === name && !c.binned);
  const hasEvents = (gameId: string) =>
    s.playsBefore.includes(gameId) || s.events.some((e) => e.gameId === gameId);
  const venueNameTaken = (name: string, except?: string) =>
    s.venues.some(
      (v) =>
        v.id !== except && !v.binned && v.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
  const courtNameTaken = (venueId: string, name: string, except?: string) =>
    s.courts.some(
      (c) =>
        c.id !== except &&
        c.venueId === venueId &&
        !c.binned &&
        c.name.trim().toLowerCase() === name.trim().toLowerCase(),
    );
  return {
    listBracket: async (seasonId) => structuredClone([...(s.brackets?.[seasonId] ?? [])]),
    replaceBracket: async (seasonId, slots) => {
      s.brackets = { ...s.brackets, [seasonId]: structuredClone([...slots]) };
    },
    bracketGames: async (seasonId, gameIds) =>
      s.games
        .filter((g) => g.seasonId === seasonId && gameIds.includes(g.id) && !g.binned)
        .map((g) => ({
          id: g.id,
          status: g.status,
          homeTeamId: g.homeTeamId,
          awayTeamId: g.awayTeamId,
          homeScore: g.homeScore,
          awayScore: g.awayScore,
        })),
    bracketSeeds: async (seasonId) =>
      [...(s.standingsRows[seasonId] ?? [])]
        .sort((a, b) => a.seed - b.seed || a.rank - b.rank || a.teamId.localeCompare(b.teamId))
        .map((r) => r.teamId),
    findSeason: async (seasonId) => {
      const found = season(seasonId);
      return found === undefined ? undefined : { programId: found.programId };
    },
    seasonArchived: async (seasonId) =>
      s.seasons.some((x) => x.id === seasonId && x.status === 'completed'),
    latestRevision: async (seasonId) => {
      const numbers = s.revisions.filter((r) => r.seasonId === seasonId).map((r) => r.number);
      return numbers.length === 0 ? null : Math.max(...numbers);
    },
    findDraft: async (seasonId) => s.drafts.find((d) => d.seasonId === seasonId),
    insertDraft: async (seasonId, changes, basedOnRevision) => {
      if (season(seasonId) === undefined) return 'no-season';
      if (s.drafts.some((d) => d.seasonId === seasonId)) return 'exists';
      const id = newId();
      s.drafts = [...s.drafts, { id, seasonId, changes, basedOnRevision, version: 1 }];
      return { id, version: 1 };
    },
    updateDraft: async (seasonId, draftId, changes, version) => {
      const at = s.drafts.findIndex(
        (d) => d.seasonId === seasonId && d.id === draftId && d.version === version,
      );
      const found = s.drafts[at];
      if (found === undefined) return undefined;
      s.drafts = replacedAt(s.drafts, at, { ...found, changes, version: version + 1 });
      return version + 1;
    },
    deleteDraft: async (seasonId, draftId, version) => {
      const before = s.drafts.length;
      s.drafts = s.drafts.filter(
        (d) => !(d.seasonId === seasonId && d.id === draftId && d.version === version),
      );
      return s.drafts.length < before;
    },
    loadSchedule: async (seasonId) => ({
      rounds: s.rounds
        .filter((r) => r.seasonId === seasonId)
        .sort((a, b) => a.number - b.number)
        .map((r) => ({
          id: r.id,
          number: r.number,
          label: r.label,
          date: r.date,
        })),
      games: s.games
        .filter((g) => g.seasonId === seasonId && !g.binned && g.startsAt !== null)
        .sort(
          (a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? '') || a.id.localeCompare(b.id),
        )
        .map((g) => {
          const at = new Date(g.startsAt ?? '');
          return {
            id: g.id,
            roundId: g.roundId,
            date: dayIn(at, s.timeZone),
            time: timeIn(at, s.timeZone),
            venueId: g.venueId,
            court: s.courts.find((c) => c.id === g.courtId)?.name ?? null,
            homeTeamId: g.homeTeamId,
            awayTeamId: g.awayTeamId,
            status: scheduleStatusOf(g.status),
            recording: recordingOf(g.captureMode) ?? null,
          };
        }),
    }),
    seasonRules: async (seasonId) => season(seasonId)?.rules,
    gamesById: async (seasonId, ids): Promise<readonly GameFacts[]> =>
      s.games
        .filter((g) => g.seasonId === seasonId && ids.includes(g.id))
        .map((g) => ({ id: g.id, status: g.status, binned: g.binned, hasEvents: hasEvents(g.id) })),
    countPeopleOnTeams: async (_seasonId, teamIds) =>
      new Set(
        s.roster
          .filter((r) => teamIds.includes(r.teamId) && r.leftOn === null)
          .map((r) => r.personId),
      ).size,
    insertPublishedGames: async (seasonId, games) => {
      const added: WorldGame[] = [];
      // The season's next game number, in the order given, as on the database (step 2.53).
      let top = Math.max(
        0,
        ...s.games.filter((x) => x.seasonId === seasonId).map((x) => x.number ?? 0),
      );
      for (const g of games) {
        // A game id a game of this league's world has already is not made a second time.
        // This world holds one league only, so it cannot meet the database's case of an id
        // another league's game has (schedule-publish-commands.test.ts covers that).
        if (s.games.some((x) => x.id === g.id)) continue;
        const home = s.teams.find((t) => t.id === g.homeTeamId && t.seasonId === seasonId);
        const away = s.teams.find((t) => t.id === g.awayTeamId && t.seasonId === seasonId);
        if (home === undefined || away === undefined) {
          throw new Error('The database refuses a game for a team that is not of the season.');
        }
        added.push({
          id: g.id,
          seasonId,
          divisionId: home.divisionId === away.divisionId ? home.divisionId : null,
          homeTeamId: g.homeTeamId,
          awayTeamId: g.awayTeamId,
          startsAt: momentIn(g.date, g.time, s.timeZone),
          status: 'scheduled',
          captureMode: g.captureMode,
          homeScore: null,
          awayScore: null,
          overtimePeriods: null,
          format: null,
          finalizedAt: null,
          binned: false,
          version: 1,
          roundId: g.roundId,
          number: (top += 1),
          localDate: g.date,
          localTime: g.time,
          venueId: g.venueId,
          courtId: courtNamed(g.venueId, g.court)?.id ?? null,
        });
      }
      s.games = [...s.games, ...added];
      return added.length;
    },
    updatePublishedGame: async (seasonId, gameId, change) => {
      const at = s.games.findIndex((g) => g.id === gameId && g.seasonId === seasonId);
      const game = s.games[at];
      if (game === undefined || game.binned || started(game.status)) return false;
      const slot = change.slot;
      s.games = replacedAt(s.games, at, {
        ...game,
        ...(slot === undefined
          ? {}
          : {
              roundId: slot.roundId,
              localDate: slot.date,
              localTime: slot.time,
              startsAt: momentIn(slot.date, slot.time, s.timeZone),
              venueId: slot.venueId,
              courtId: courtNamed(slot.venueId, slot.court)?.id ?? null,
            }),
        ...(change.captureMode === undefined ? {} : { captureMode: change.captureMode }),
        // A postponed game given a new slot is scheduled again (T-326), as the database does.
        ...(change.status !== undefined && game.status === 'postponed'
          ? { status: change.status }
          : {}),
        version: game.version + 1,
      });
      return true;
    },
    binPublishedGames: async (seasonId, ids) => {
      let gone = 0;
      s.games = s.games.map((g) => {
        if (g.seasonId !== seasonId || !ids.includes(g.id) || g.binned) return g;
        if (hasEvents(g.id) || g.status === 'final' || g.status === 'forfeit') return g;
        gone += 1;
        return { ...g, binned: true };
      });
      return gone;
    },
    updateRound: async (seasonId, roundId, change) => {
      const at = s.rounds.findIndex((r) => r.id === roundId && r.seasonId === seasonId);
      const round = s.rounds[at];
      if (round === undefined) return false;
      s.rounds = replacedAt(s.rounds, at, {
        ...round,
        ...(change.label === undefined ? {} : { label: change.label }),
        ...(change.date === undefined ? {} : { date: change.date }),
      });
      return true;
    },
    insertRounds: async (seasonId, rounds) => {
      // As insert-rounds.ts: with the draft's number; a taken id or number is left out.
      let added = 0;
      for (const round of rounds) {
        const { number } = round;
        if (!Number.isInteger(number) || number < 1 || number > maxRounds) continue;
        if (s.rounds.some((r) => r.id === round.id)) continue;
        if (s.rounds.some((r) => r.seasonId === seasonId && r.number === number)) continue;
        s.rounds = [
          ...s.rounds,
          { id: round.id, seasonId, number, label: round.label, date: round.date },
        ];
        added += 1;
      }
      return added;
    },
    deleteRounds: async (seasonId, roundIds) => {
      // As delete-rounds.ts: a round a game outside the bin is in stays; the games in the
      // bin in a round that goes lose their round and keep everything else (S-60).
      const gone = s.rounds.filter(
        (r) =>
          r.seasonId === seasonId &&
          roundIds.includes(r.id) &&
          !s.games.some((g) => g.roundId === r.id && !g.binned),
      );
      const goneIds = new Set(gone.map((r) => r.id));
      const cleared: string[] = [];
      s.games = s.games.map((g) => {
        if (!g.binned || g.roundId === null || !goneIds.has(g.roundId)) return g;
        cleared.push(g.id);
        return { ...g, roundId: null };
      });
      s.rounds = s.rounds.filter((r) => !goneIds.has(r.id));
      return { roundIds: [...goneIds].sort(), gameIds: cleared.sort() };
    },
    // As list-games-in-rounds.ts: the games not in the bin, dated or not.
    gamesInRounds: async (seasonId, roundIds) =>
      s.games
        .filter(
          (g) =>
            g.seasonId === seasonId &&
            !g.binned &&
            g.roundId !== null &&
            roundIds.includes(g.roundId),
        )
        .map((g) => ({ id: g.id, roundId: g.roundId ?? '' })),
    insertRevision: async (seasonId, revision) => {
      if (s.revisions.some((r) => r.seasonId === seasonId && r.number === revision.number)) {
        return false;
      }
      s.revisions = [...s.revisions, { seasonId, number: revision.number }];
      return true;
    },
    teamsOfSeason: async (seasonId, teamIds) =>
      teamIds.filter((id) =>
        s.teams.some((t) => t.id === id && t.seasonId === seasonId && !t.binned),
      ),
    teamDivisionsOfSeason: async (seasonId, teamIds) =>
      teamIds.flatMap((id) => {
        const team = s.teams.find((t) => t.id === id && t.seasonId === seasonId && !t.binned);
        return team === undefined ? [] : [{ id, divisionId: team.divisionId }];
      }),
    leftTeamsOfSeason: async (seasonId, teamIds) =>
      teamIds.filter((id) => s.teams.some((t) => t.id === id && t.seasonId === seasonId && t.left)),
    findVenue: async (venueId) => s.venues.find((v) => v.id === venueId),
    listVenues: async () =>
      s.venues
        .filter((v) => !v.binned)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((v) => ({
          ...v,
          courts: s.courts.filter((c) => c.venueId === v.id && !c.binned).sort(byPlace),
        })),
    createVenue: async (venue) => {
      if (venueNameTaken(venue.name)) return 'name-taken';
      const id = newId();
      const { place, ...rest } = venue;
      s.venues = [
        ...s.venues,
        { id, ...rest, postalCode: place?.postalCode ?? null, binned: false, version: 1 },
      ];
      return id;
    },
    updateVenue: async (venueId, change, version) => {
      const at = s.venues.findIndex((v) => v.id === venueId);
      const found = s.venues[at];
      if (found === undefined || found.binned || found.version !== version) return undefined;
      if (change.name !== undefined && venueNameTaken(change.name, venueId)) return 'name-taken';
      const { place, ...rest } = change;
      const next: VenueRecord = {
        ...found,
        ...rest,
        ...(place === undefined ? {} : { postalCode: place?.postalCode ?? null }),
        version: found.version + 1,
      };
      s.venues = replacedAt(s.venues, at, next);
      return next.version;
    },
    setVenueBinned: async (venueId, binned) => {
      const at = s.venues.findIndex((v) => v.id === venueId);
      const found = s.venues[at];
      if (found === undefined) return false;
      if (!binned && venueNameTaken(found.name, venueId)) return 'name-taken';
      s.venues = replacedAt(s.venues, at, { ...found, binned, version: found.version + 1 });
      return true;
    },
    hasLiveCourts: async (venueId) => s.courts.some((c) => c.venueId === venueId && !c.binned),
    listCourts: async (venueId) =>
      s.courts.filter((c) => c.venueId === venueId && !c.binned).sort(byPlace),
    findCourt: async (courtId) => s.courts.find((c) => c.id === courtId),
    createCourt: async (court) => {
      if (courtNameTaken(court.venueId, court.name)) return 'name-taken';
      const id = newId();
      s.courts = [...s.courts, { id, ...court, binned: false, version: 1 }];
      return id;
    },
    updateCourt: async (courtId, change, version) => {
      const at = s.courts.findIndex((c) => c.id === courtId);
      const found = s.courts[at];
      if (found === undefined || found.binned) return undefined;
      if (version !== undefined && found.version !== version) return undefined;
      if (change.name !== undefined && courtNameTaken(found.venueId, change.name, courtId)) {
        return 'name-taken';
      }
      const next: CourtRecord = { ...found, ...change, version: found.version + 1 };
      s.courts = replacedAt(s.courts, at, next);
      return next.version;
    },
    // One save at a time here: the T-780 locks have nothing to wait for.
    lockCourtToBin: async () => undefined,
    lockVenueToBin: async () => undefined,
    lockVenueShared: async () => undefined,
    lockPlacesShared: async () => undefined,
    setCourtBinned: async (courtId, binned) => {
      const at = s.courts.findIndex((c) => c.id === courtId);
      const found = s.courts[at];
      if (found === undefined) return false;
      if (!binned && courtNameTaken(found.venueId, found.name, courtId)) return 'name-taken';
      s.courts = replacedAt(s.courts, at, { ...found, binned, version: found.version + 1 });
      return true;
    },
    // As find-place-games.ts: games not in the bin by venue and court, and every draft.
    placeGames: async () => {
      const counts = new Map<
        string,
        { venueId: string; courtId: string | null; played: number; toCome: number }
      >();
      for (const g of s.games) {
        if (g.binned || g.venueId === null) continue;
        const played = ['final', 'forfeit'].includes(g.status);
        const toCome = ['scheduled', 'postponed', 'live'].includes(g.status);
        if (!played && !toCome) continue;
        const key = `${g.venueId}|${g.courtId ?? ''}`;
        const row = counts.get(key) ?? {
          venueId: g.venueId,
          courtId: g.courtId,
          played: 0,
          toCome: 0,
        };
        counts.set(key, {
          ...row,
          played: row.played + (played ? 1 : 0),
          toCome: row.toCome + (toCome ? 1 : 0),
        });
      }
      return {
        published: [...counts.values()],
        drafts: s.drafts.map((d) => ({ seasonId: d.seasonId, changes: d.changes })),
      };
    },
  };
}

export function worldImportsStore(s: LeagueWorld, now: () => Date): ImportsStore {
  const season = (seasonId: string) => s.seasons.find((x) => x.id === seasonId);
  return {
    // The source transfer runs on a database only (step 2.288), never in the stand-in world.
    insertSourceTransferRecord: async () => {
      throw new Error('The stand-in world keeps no source transfer record.');
    },
    seasonArchived: async (seasonId) =>
      s.seasons.some((x) => x.id === seasonId && x.status === 'completed'),
    findSeason: async (seasonId) => {
      const found = season(seasonId);
      return found === undefined ? undefined : { programId: found.programId };
    },
    seasonNames: async (seasonId) => ({
      teams: s.teams
        .filter((t) => t.seasonId === seasonId && !t.binned)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        .map((t) => ({ id: t.id, name: t.name })),
      venues: s.venues
        .filter((v) => !v.binned)
        .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
        .map((v) => ({
          id: v.id,
          name: v.name,
          courts: s.courts
            .filter((c) => c.venueId === v.id && !c.binned)
            .sort(byPlace)
            .map((c) => c.name),
        })),
    }),
    insert: async (value) => {
      if (season(value.seasonId) === undefined) return 'no-season';
      const id = newId();
      importStartedAt.set(id, Date.now());
      s.imports = [
        ...s.imports,
        {
          id,
          seasonId: value.seasonId,
          kind: value.kind ?? 'fixtures',
          status: 'reading',
          accountId: value.accountId,
          fileName: value.fileName,
          report: value.report,
          created: { version: 1 },
          appliedAt: null,
          undoneAt: null,
          version: 1,
        },
      ];
      return { id, version: 1 };
    },
    find: async (importId) => s.imports.find((x) => x.id === importId),
    // As list-past-fixture-imports.ts: applied ones, undone or not, newest applied first.
    listPastFixtureImports: async (seasonId) =>
      s.imports
        .filter(
          (x) =>
            x.seasonId === seasonId &&
            x.kind === 'fixtures' &&
            (x.status === 'applied' || x.status === 'undone'),
        )
        .sort((a, b) => (b.appliedAt ?? '').localeCompare(a.appliedAt ?? ''))
        .slice(0, pastImportLimit),
    save: async (importId, change, version) => {
      const at = s.imports.findIndex((x) => x.id === importId);
      const found = s.imports[at];
      if (found === undefined || found.version !== version) return undefined;
      const stamp = now().toISOString();
      s.imports = replacedAt(s.imports, at, {
        ...found,
        status: change.status,
        report: change.report ?? found.report,
        created: change.created ?? found.created,
        appliedAt: change.status === 'applied' ? (found.appliedAt ?? stamp) : found.appliedAt,
        undoneAt: change.status === 'undone' ? stamp : found.undoneAt,
        version: version + 1,
      });
      return version + 1;
    },
  };
}

/** When each made-up import was started, by id: a people preview's lifetime runs from it. */
const importStartedAt = new Map<string, number>();

/**
 * Undoing a people-and-teams import (step 2.75) on the made-up world: removes exactly the
 * rows it made while each is as made: version 1, not in the bin, no one else on its rosters,
 * no game or draft naming the team. As the database's own (people-import-store.ts).
 */
export function worldPeopleImportStore(s: LeagueWorld): PeopleImportStore {
  return {
    // As erase-people-previews.ts: a preview older than its lifetime loses its rows.
    eraseOldPreviews: async () => {
      const cut = Date.now() - peoplePreviewHours * 60 * 60 * 1000;
      const old = s.imports.filter(
        (x) =>
          x.kind === 'people' &&
          x.status === 'ready' &&
          (importStartedAt.get(x.id) ?? Number.POSITIVE_INFINITY) < cut,
      );
      s.imports = s.imports.map((x) =>
        old.includes(x)
          ? {
              ...x,
              status: 'failed',
              version: x.version + 1,
              report: { ...(x.report as { version: 1 }), rows: [], warnings: [], expired: true },
            }
          : x,
      );
      return old.length;
    },
    removeImported: async (created) => {
      const entries = new Set(created.entryIds);
      const people = new Set(created.personIds);
      const teams = new Set(created.teamIds);
      const asMade =
        created.entryIds.every((id) =>
          s.roster.some((e) => e.id === id && e.version === 1 && e.leftOn === null),
        ) &&
        created.personIds.every((id) =>
          s.people.some((p) => p.id === id && p.version === 1 && !p.binned),
        ) &&
        created.teamIds.every((id) =>
          s.teams.some((t) => t.id === id && t.version === 1 && !t.binned),
        ) &&
        !s.roster.some(
          (e) => !entries.has(e.id) && (people.has(e.personId) || teams.has(e.teamId)),
        ) &&
        !s.games.some((g) => teams.has(g.homeTeamId) || teams.has(g.awayTeamId)) &&
        !created.teamIds.some((id) => JSON.stringify(s.drafts).includes(id));
      if (!asMade) return 'changed';
      s.roster = s.roster.filter((e) => !entries.has(e.id));
      s.people = s.people.filter((p) => !people.has(p.id));
      s.teams = s.teams.filter((t) => !teams.has(t.id));
      return 'removed';
    },
  };
}

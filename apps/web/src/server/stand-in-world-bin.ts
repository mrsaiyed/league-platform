// The made-up world's bin, as far as a screen uses it (step 2.50, step 2.77): what is in
// the bin (every kind, with what tells two of one name apart), finding teams, people and
// games and bringing them back, with the same refusals as the database's store
// (packages/database, bin-store.ts). Divisions, venues and courts are brought back by
// their own commands on the schedule's and settings' stores, standings adjustments on the
// standings' store (stand-in-world-standings.ts); the nightly purge is not on
// the stand-in and says so if asked.
// A row was only marked, never changed, so whatever comes back comes back as it was.
//
// The stand-in keeps no moment of removal, so a thing's moment is the first time the bin
// is read with it there: enough for "newest first" and the 30 days, never shown as a fact.
import {
  worldLineageRosterVisibility,
  worldSetLineageRosterVisibility,
} from './stand-in-world-roster-visibility.ts';
import type { BinnedItem, BinStore } from '@srleagues/core';
import { replacedAt } from './stand-in-world-rows.ts';
import type { LeagueWorld } from './stand-in-world-state.ts';
import { worldPeopleStore } from './stand-in-world-teams.ts';

const notYet = (name: string) => async (): Promise<never> => {
  throw new Error(`Not on the stand-in yet: ${name}.`);
};

const played = ['final', 'forfeit'];
const toCome = ['scheduled', 'postponed', 'live'];
const neverPlayed = ['scheduled', 'postponed', 'cancelled'];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function worldBinStore(s: LeagueWorld, now: () => Date = () => new Date()): BinStore {
  const seenAt = new Map<string, string>();
  const binnedAt = (id: string) => {
    const at = seenAt.get(id) ?? new Date().toISOString();
    seenAt.set(id, at);
    return at;
  };
  const teamName = (id: string) => s.teams.find((t) => t.id === id)?.name ?? '';
  const seasonOf = (id: string) => {
    const name = s.seasons.find((x) => x.id === id)?.name;
    return name === undefined ? {} : { seasonName: name };
  };
  const gamePartInBin = (game: LeagueWorld['games'][number]) =>
    s.teams.some((t) => t.binned && (t.id === game.homeTeamId || t.id === game.awayTeamId)) ||
    s.divisions.some((d) => d.binned && d.id === game.divisionId) ||
    s.venues.some((v) => v.binned && v.id === game.venueId) ||
    s.courts.some((c) => c.binned && c.id === game.courtId);
  return {
    list: async () => {
      const teams: BinnedItem[] = s.teams
        .filter((t) => t.binned)
        .map((t) => {
          const games = s.games.filter(
            (g) => !g.binned && (g.homeTeamId === t.id || g.awayTeamId === t.id),
          );
          const offTheList = new Set(s.people.filter((p) => p.binned).map((p) => p.id));
          return {
            kind: 'team',
            id: t.id,
            name: t.name,
            secondName: null,
            seasonId: t.seasonId,
            binnedAt: binnedAt(t.id),
            kept: games.length > 0,
            details: {
              gamesPlayed: games.filter((g) => played.includes(g.status)).length,
              gamesToCome: games.filter((g) => toCome.includes(g.status)).length,
              rosterInBin: s.roster
                .filter((r) => r.teamId === t.id && r.leftOn === null && offTheList.has(r.personId))
                .map((r) => r.personId),
              ...seasonOf(t.seasonId),
              divisionName: s.divisions.find((d) => d.id === t.divisionId)?.name ?? null,
            },
          };
        });
      const people: BinnedItem[] = s.people
        .filter((p) => p.binned)
        .map((p) => ({
          kind: 'person',
          id: p.id,
          name: `${p.firstName} ${p.lastName}`.trim(),
          secondName: null,
          seasonId: null,
          binnedAt: binnedAt(p.id),
          kept: s.roster.some((r) => r.personId === p.id),
          // As list-binned.ts: what they asked for on public pages, only when they asked.
          ...(p.visibility === 'none' ? {} : { details: { nameRequest: p.visibility } }),
        }));
      const games: BinnedItem[] = s.games
        .filter((g) => g.binned && neverPlayed.includes(g.status))
        .map((g) => ({
          kind: 'game',
          id: g.id,
          name: teamName(g.homeTeamId),
          secondName: teamName(g.awayTeamId),
          seasonId: g.seasonId,
          binnedAt: binnedAt(g.id),
          kept: true,
          details: {
            startsAt: g.startsAt,
            withoutRound: g.roundId === null,
            ...seasonOf(g.seasonId),
            teamsInBin: s.teams
              .filter((t) => t.binned && (t.id === g.homeTeamId || t.id === g.awayTeamId))
              .map((t) => ({ id: t.id, name: t.name })),
          },
        }));
      const divisions: BinnedItem[] = s.divisions
        .filter((d) => d.binned)
        .map((d) => ({
          kind: 'division',
          id: d.id,
          name: d.name,
          secondName: null,
          seasonId: d.seasonId,
          binnedAt: binnedAt(d.id),
          kept: s.games.some((g) => g.divisionId === d.id),
          details: seasonOf(d.seasonId),
        }));
      const venues: BinnedItem[] = s.venues
        .filter((v) => v.binned)
        .map((v) => ({
          kind: 'venue',
          id: v.id,
          name: v.name,
          secondName: null,
          seasonId: null,
          binnedAt: binnedAt(v.id),
          kept: s.games.some((g) => g.venueId === v.id),
        }));
      const courts: BinnedItem[] = s.courts
        .filter((c) => c.binned)
        .map((c) => ({
          kind: 'court',
          id: c.id,
          name: c.name,
          secondName: null,
          seasonId: null,
          binnedAt: binnedAt(c.id),
          kept: s.games.some((g) => g.courtId === c.id),
          details: { venueName: s.venues.find((v) => v.id === c.venueId)?.name ?? '' },
        }));
      // A pair once, under its first half (T-307); the second team its second name.
      const adjustments: BinnedItem[] = s.adjustments
        .filter(
          (a) =>
            a.binned && !s.adjustments.some((f) => f.binned && f.id === (a.pairedWith ?? null)),
        )
        .map((a) => {
          const second = s.adjustments.find((h) => h.binned && h.pairedWith === a.id);
          return {
            kind: 'adjustment',
            id: a.id,
            name: teamName(a.teamId),
            secondName: second === undefined ? null : teamName(second.teamId),
            seasonId: a.seasonId,
            binnedAt: binnedAt(a.id),
            kept: s.adjustments.some(
              (o) => !o.binned && (o.id === a.pairedWith || o.pairedWith === a.id),
            ),
            details: {
              ...seasonOf(a.seasonId),
              change: { wins: a.wins, losses: a.losses, ties: a.ties, points: a.points },
              reason: a.reason,
            },
          };
        });
      return [
        ...teams,
        ...divisions,
        ...venues,
        ...courts,
        ...people,
        ...games,
        ...adjustments,
      ].sort((a, b) => b.binnedAt.localeCompare(a.binnedAt) || a.id.localeCompare(b.id));
    },
    seasonProgramId: async (seasonId) => s.seasons.find((x) => x.id === seasonId)?.programId,
    seasonArchived: async (seasonId) =>
      s.seasons.some((x) => x.id === seasonId && x.status === 'completed'),
    findTeam: async (teamId) => {
      const team = s.teams.find((t) => t.id === teamId);
      if (team === undefined) return undefined;
      return {
        seasonId: team.seasonId,
        binned: team.binned,
        divisionInBin: s.divisions.some((d) => d.binned && d.id === team.divisionId),
      };
    },
    findPerson: async (personId) => {
      const found = s.people.find((p) => p.id === personId);
      return found === undefined ? undefined : { binned: found.binned };
    },
    findGame: async (gameId) => {
      const game = s.games.find((g) => g.id === gameId);
      if (game === undefined) return undefined;
      return {
        seasonId: game.seasonId,
        binned: game.binned,
        status: game.status,
        partInBin: gamePartInBin(game),
      };
    },
    // T-780's holds: one save at a time in the stand-in world, so they hold nothing.
    lockTeamDivisionShared: async () => undefined,
    lockGamePartsShared: async () => undefined,
    restoreTeam: async (teamId) => {
      const at = s.teams.findIndex((t) => t.id === teamId);
      const team = s.teams[at];
      if (team === undefined) return false;
      if (!team.binned) return true;
      const others = s.teams.filter((t) => !t.binned && t.seasonId === team.seasonId);
      if (others.some((t) => same(t.slug, team.slug))) return 'short-name-taken';
      if (others.some((t) => same(t.name, team.name))) return 'name-taken';
      if (others.some((t) => t.lineageId === team.lineageId)) return 'lineage-taken';
      s.teams = replacedAt(s.teams, at, { ...team, binned: false, version: team.version + 1 });
      // S-259 (fix 5 of step 2.219): a team back from the bin agrees with its lineage.
      if (worldLineageRosterVisibility(s, team.lineageId) === 'staff') {
        s.teams = worldSetLineageRosterVisibility(s.teams, team.lineageId, 'staff').teams;
      }
      return true;
    },
    // S-109: read and cleared as the people store does (one writer, record 065).
    firstChild: worldPeopleStore(s, now),
    restorePerson: async (personId) => {
      const at = s.people.findIndex((p) => p.id === personId);
      const found = s.people[at];
      if (found === undefined) return false;
      if (found.binned) {
        s.people = replacedAt(s.people, at, {
          ...found,
          binned: false,
          version: found.version + 1,
        });
      }
      return true;
    },
    restoreGame: async (gameId) => {
      const at = s.games.findIndex((g) => g.id === gameId);
      const game = s.games[at];
      if (game === undefined || !game.binned || !neverPlayed.includes(game.status)) return false;
      const taken = s.games.some(
        (g) =>
          !g.binned &&
          g.seasonId === game.seasonId &&
          g.number !== null &&
          g.number === game.number,
      );
      if (taken) return 'game-number-taken';
      s.games = replacedAt(s.games, at, { ...game, binned: false });
      return true;
    },
    purge: notYet('bin.purge'),
    purgeDeletedLeague: notYet('bin.purge_deleted_league'),
  };
}

// Divisions suggested by distance (P7 §2.1, S-407, S-417; T-1095; design
// `docs/design/divisions-by-place.md` §6; step 2.355). Pure: it is given one level's teams
// (the season's top divisions, or the children of one division), each with its place, and
// the estimator's miles, and answers groups of near teams. Nothing is saved here: the screen
// shows the answer and `Use these divisions` saves it (T-1096).
//
// "Better" is compared in this order (T-1095): (1) the longest trip in any group, smaller is
// better, because one far trip is the complaint; (2) how many trips are past the long-trip
// figure; (3) the miles of every pair in every group added up.
//
// How: from each team in turn as the first seed, the other seeds are the teams farthest from
// those chosen; every other team goes to the group whose farthest member is nearest, the most
// decided team first (the widest gap between its best group and its next), within the sizes;
// then teams are swapped between groups (and, with sizes free, one moved) while that makes
// the answer better. The starting divisions themselves are one more start, so the answer is
// never worse than today's when today's fit the sizes asked. Every distinct answer is ranked;
// arrangement 0 is the best, 1 the next ("Suggest again"), and so on, going round.
//
// What stays where it is: a team with games in the season (S-326), and a team the admin moved
// by hand or pinned (S-417); a team with no place is left out and named. Teams the admin keeps
// apart (a size class, S-417) are suggested among themselves only, never mixed by distance;
// teams in no such group are suggested with each other (S-423).
import {
  divisionTrips,
  type DivisionTrips,
  type MilesBetween,
  type PlacePoint,
} from './division-trips.ts';

export type SuggestionTeam = {
  readonly id: string;
  /** The division of this level it is in today, or null for none. */
  readonly divisionId: string | null;
  /** Where it is (S-404), or null for "no place yet". */
  readonly point: PlacePoint | null;
  /** It has games in the season, played or to play: it stays in its division (S-326). */
  readonly hasGames: boolean;
  /** The group the admin moved it to by hand or pinned it in (S-417), by its key. */
  readonly pinnedTo: string | null;
  /** The group the admin keeps apart that it belongs to (a size class), or null. */
  readonly keptApart: string | null;
};

export type DivisionSuggestionInput = {
  readonly teams: readonly SuggestionTeam[];
  /** The level's divisions today, in their order. */
  readonly divisionIds: readonly string[];
  /** How many divisions the admin asks for. */
  readonly count: number;
  /** Sizes differ by one at most; when off, each division has at least two teams. */
  readonly evenSizes: boolean;
  /** The league's "A long trip is over" figure, in miles (S-408). */
  readonly longTripMiles: number;
  /** 0 for the best answer, 1 for the next ("Suggest again"), and so on, going round. */
  readonly arrangement: number;
  readonly miles: MilesBetween;
};

export type SuggestedGroup = {
  /** An existing division's ID, or a new group's key (newGroupKey); a pin names this. */
  readonly key: string;
  /** The existing division whose name, color and order it takes, or null for a new one. */
  readonly divisionId: string | null;
  /** Its teams, in the order given. */
  readonly teamIds: readonly string[];
  readonly trips: DivisionTrips;
};

export type LeftOutTeam = {
  readonly teamId: string;
  /** noPlace: it has no place yet; hasGames: it has games and no division of this level. */
  readonly reason: 'noPlace' | 'hasGames';
};

export type DivisionSuggestion = {
  /** Existing divisions' groups in their order, then new groups. */
  readonly groups: readonly SuggestedGroup[];
  /** Teams whose division changes, in the order given. */
  readonly moved: readonly string[];
  /** Teams not in the suggestion: they stay where they are. */
  readonly leftOut: readonly LeftOutTeam[];
  /** Existing divisions that would hold no team ("District 5 will be empty"). */
  readonly emptied: readonly string[];
  /** How many different arrangements there are to go round (at least 1). */
  readonly arrangements: number;
};

export type DivisionSuggestionProblem =
  /** Fewer divisions than one each for the groups kept apart and the groups pinned. */
  | 'tooFewDivisions'
  /** More divisions than placed teams to put in them. */
  | 'moreDivisionsThanTeams'
  /** The teams that stay where they are cannot fit the sizes asked. */
  | 'staysDoNotFit'
  /** Teams kept apart from each other are pinned to, or have games in, the same group. */
  | 'staysAcrossKeptApart';

export type DivisionSuggestionResult =
  | { readonly ok: true; readonly suggestion: DivisionSuggestion }
  | { readonly ok: false; readonly problem: DivisionSuggestionProblem };

/** The key of the n-th new group of a suggestion (n from 1). */
export function newGroupKey(n: number): string {
  return `new:${n}`;
}

/** A group of teams suggested together: the kept-apart class, or the rest. */
type Part = {
  /** Indexes into the input's teams. */
  readonly teams: number[];
  /** The keys of groups its teams must stay in, in the order first met. */
  readonly stayKeys: string[];
  /** For each of its teams (by position in `teams`), its stay key's slot, or -1. */
  readonly staySlot: number[];
};

type Score = { readonly longest: number; readonly past: number; readonly total: number };

type Candidate = { readonly slots: Int32Array; readonly score: Score };

/** Floating sums are compared with this much room, so drift never counts as better. */
const room = 1e-9;

function better(a: Score, b: Score): boolean {
  if (a.longest < b.longest - room) return true;
  if (a.longest > b.longest + room) return false;
  if (a.past !== b.past) return a.past < b.past;
  return a.total < b.total - room;
}

/**
 * How many first seeds to try: every team up to 60, then fewer, spread evenly, so 200 teams
 * answer well under a second (T-1109). Always at least 8.
 */
function startsFor(n: number): number {
  return n <= 60 ? n : Math.max(8, Math.floor(216000 / (n * n)));
}

/** The size each slot is filled to: stays first, the rest spread to the smallest. */
function slotSizes(n: number, slots: number, stays: readonly number[]): number[] {
  const sizes = Array.from({ length: slots }, (_, slot) => stays[slot] ?? 0);
  let rest = n - sizes.reduce((sum, size) => sum + size, 0);
  while (rest > 0) {
    let smallest = 0;
    for (let slot = 1; slot < slots; slot += 1) {
      if (sizes[slot]! < sizes[smallest]!) smallest = slot;
    }
    sizes[smallest] = sizes[smallest]! + 1;
    rest -= 1;
  }
  return sizes;
}

/** The suggestion for one part: its distinct answers, best first. */
function suggestPart(
  n: number,
  slots: number,
  distance: Float64Array,
  staySlot: readonly number[],
  stayKeys: number,
  sizes: readonly number[],
  smallest: number,
  evenSizes: boolean,
  longTrip: number,
  today: Int32Array | null,
): Candidate[] {
  const d = (a: number, b: number): number => distance[a * n + b]!;
  const free = (team: number): boolean => staySlot[team]! < 0;

  const build = (first: number): Int32Array => {
    const slotOf = new Int32Array(n).fill(-1);
    const count = new Int32Array(slots);
    // nearestPlaced[t]: miles to the nearest team already in a group (for the next seed).
    const nearestPlaced = new Float64Array(n).fill(Infinity);
    // farthestIn[t * slots + s]: miles to the farthest member of slot s.
    const farthestIn = new Float64Array(n * slots);
    const put = (team: number, slot: number): void => {
      slotOf[team] = slot;
      count[slot] = count[slot]! + 1;
      for (let other = 0; other < n; other += 1) {
        const miles = d(team, other);
        if (miles < nearestPlaced[other]!) nearestPlaced[other] = miles;
        if (miles > farthestIn[other * slots + slot]!) farthestIn[other * slots + slot] = miles;
      }
    };
    for (let team = 0; team < n; team += 1) if (!free(team)) put(team, staySlot[team]!);
    for (let slot = stayKeys; slot < slots; slot += 1) {
      let seed = slot === stayKeys && first >= 0 && slotOf[first] === -1 ? first : -1;
      if (seed < 0) {
        for (let team = 0; team < n; team += 1) {
          if (slotOf[team] !== -1) continue;
          if (seed < 0 || nearestPlaced[team]! > nearestPlaced[seed]!) seed = team;
        }
      }
      put(seed, slot);
    }
    for (;;) {
      let chosen = -1;
      let chosenSlot = -1;
      let chosenGap = -1;
      for (let team = 0; team < n; team += 1) {
        if (slotOf[team] !== -1) continue;
        let best = -1;
        let next = Infinity;
        for (let slot = 0; slot < slots; slot += 1) {
          if (count[slot]! >= sizes[slot]!) continue;
          const miles = farthestIn[team * slots + slot]!;
          if (best < 0 || miles < farthestIn[team * slots + best]!) {
            if (best >= 0) next = farthestIn[team * slots + best]!;
            best = slot;
          } else if (miles < next) next = miles;
        }
        const gap = next - farthestIn[team * slots + best]!;
        if (chosen < 0 || gap > chosenGap) {
          chosen = team;
          chosenSlot = best;
          chosenGap = gap;
        }
      }
      if (chosen < 0) return slotOf;
      put(chosen, chosenSlot);
    }
  };

  const improve = (slotOf: Int32Array): Score => {
    const members: number[][] = Array.from({ length: slots }, () => []);
    for (let team = 0; team < n; team += 1) members[slotOf[team]!]!.push(team);
    const at = (team: number, slot: number): number => team * slots + slot;
    const sumTo = new Float64Array(n * slots);
    const pastTo = new Int32Array(n * slots);
    const top1 = new Float64Array(n * slots);
    const top1Of = new Int32Array(n * slots);
    const top2 = new Float64Array(n * slots);
    const longest = new Float64Array(slots);
    const endA = new Int32Array(slots);
    const endB = new Int32Array(slots);
    const withoutA = new Float64Array(slots);
    const withoutB = new Float64Array(slots);
    const farthestBut = (team: number, slot: number, but: number): number =>
      top1Of[at(team, slot)] === but ? top2[at(team, slot)]! : top1[at(team, slot)]!;
    const longestWithout = (slot: number, team: number): number =>
      team === endA[slot]
        ? withoutA[slot]!
        : team === endB[slot]
          ? withoutB[slot]!
          : longest[slot]!;
    const rebuild = (slot: number): void => {
      const inSlot = members[slot]!;
      for (let team = 0; team < n; team += 1) {
        let sum = 0;
        let past = 0;
        let first = 0;
        let firstOf = -1;
        let second = 0;
        for (const other of inSlot) {
          if (other === team) continue;
          const miles = d(team, other);
          sum += miles;
          if (miles > longTrip) past += 1;
          if (firstOf < 0 || miles > first) {
            second = first;
            first = miles;
            firstOf = other;
          } else if (miles > second) second = miles;
        }
        sumTo[at(team, slot)] = sum;
        pastTo[at(team, slot)] = past;
        top1[at(team, slot)] = first;
        top1Of[at(team, slot)] = firstOf;
        top2[at(team, slot)] = second;
      }
      let a = inSlot[0]!;
      for (const team of inSlot) if (top1[at(team, slot)]! > top1[at(a, slot)]!) a = team;
      endA[slot] = a;
      endB[slot] = top1Of[at(a, slot)]!;
      longest[slot] = top1[at(a, slot)]!;
      const without = (but: number): number => {
        let most = 0;
        for (const team of inSlot)
          if (team !== but) most = Math.max(most, farthestBut(team, slot, but));
        return most;
      };
      withoutA[slot] = without(endA[slot]!);
      withoutB[slot] = without(endB[slot]!);
    };
    const scoreNow = (): Score => {
      let most = 0;
      let past = 0;
      let total = 0;
      for (let slot = 0; slot < slots; slot += 1) most = Math.max(most, longest[slot]!);
      for (let team = 0; team < n; team += 1) {
        past += pastTo[at(team, slotOf[team]!)]!;
        total += sumTo[at(team, slotOf[team]!)]!;
      }
      return { longest: most, past: past / 2, total: total / 2 };
    };
    const longestOthers = (x: number, y: number): number => {
      let most = 0;
      for (let slot = 0; slot < slots; slot += 1) {
        if (slot !== x && slot !== y) most = Math.max(most, longest[slot]!);
      }
      return most;
    };
    const apply = (changed: readonly number[]): Score => {
      for (const slot of changed) members[slot]!.length = 0;
      for (let team = 0; team < n; team += 1) {
        if (changed.includes(slotOf[team]!)) members[slotOf[team]!]!.push(team);
      }
      for (const slot of changed) rebuild(slot);
      return scoreNow();
    };
    for (let slot = 0; slot < slots; slot += 1) rebuild(slot);
    let score = scoreNow();
    let improved = true;
    while (improved) {
      improved = false;
      for (let a = 0; a < n; a += 1) {
        if (!free(a)) continue;
        for (let b = a + 1; b < n; b += 1) {
          const x = slotOf[a]!;
          const y = slotOf[b]!;
          if (x === y || !free(b)) continue;
          const ab = d(a, b);
          const over = ab > longTrip ? 1 : 0;
          const swapped: Score = {
            longest: Math.max(
              longestOthers(x, y),
              longestWithout(x, a),
              farthestBut(b, x, a),
              longestWithout(y, b),
              farthestBut(a, y, b),
            ),
            past:
              score.past +
              pastTo[at(b, x)]! -
              over -
              pastTo[at(a, x)]! +
              pastTo[at(a, y)]! -
              over -
              pastTo[at(b, y)]!,
            total:
              score.total +
              sumTo[at(b, x)]! -
              ab -
              sumTo[at(a, x)]! +
              sumTo[at(a, y)]! -
              ab -
              sumTo[at(b, y)]!,
          };
          if (!better(swapped, score)) continue;
          slotOf[a] = y;
          slotOf[b] = x;
          score = apply([x, y]);
          improved = true;
        }
      }
      if (evenSizes) continue;
      for (let a = 0; a < n; a += 1) {
        if (!free(a)) continue;
        for (let y = 0; y < slots; y += 1) {
          const x = slotOf[a]!;
          if (y === x || members[x]!.length <= smallest) continue;
          const moved: Score = {
            longest: Math.max(
              longestOthers(x, y),
              longestWithout(x, a),
              longest[y]!,
              top1[at(a, y)]!,
            ),
            past: score.past - pastTo[at(a, x)]! + pastTo[at(a, y)]!,
            total: score.total - sumTo[at(a, x)]! + sumTo[at(a, y)]!,
          };
          if (!better(moved, score)) continue;
          slotOf[a] = y;
          score = apply([x, y]);
          improved = true;
        }
      }
    }
    return score;
  };

  const seen = new Set<string>();
  const found: Candidate[] = [];
  const keep = (slotOf: Int32Array): void => {
    const score = improve(slotOf);
    // Free slots are interchangeable: name them by the first team in each.
    const names = new Map<number, number>();
    const key = Array.from(slotOf, (slot) => {
      if (slot < stayKeys) return slot;
      if (!names.has(slot)) names.set(slot, stayKeys + names.size);
      return names.get(slot)!;
    }).join(',');
    if (seen.has(key)) return;
    seen.add(key);
    found.push({ slots: slotOf, score });
  };
  if (today !== null) keep(today);
  const freeTeams = Array.from({ length: n }, (_, team) => team).filter(free);
  if (slots === stayKeys || freeTeams.length === 0) keep(build(-1));
  else {
    const starts = Math.min(freeTeams.length, startsFor(n));
    for (let i = 0; i < starts; i += 1) {
      keep(build(freeTeams[Math.floor((i * freeTeams.length) / starts)]!));
    }
  }
  // A stable sort: on a tie the earlier start (today's divisions first) comes first.
  return found
    .map((candidate, order) => ({ candidate, order }))
    .sort((p, q) =>
      better(p.candidate.score, q.candidate.score)
        ? -1
        : better(q.candidate.score, p.candidate.score)
          ? 1
          : p.order - q.order,
    )
    .map(({ candidate }) => candidate);
}

/** Today's divisions as slots, when they fit what is asked; otherwise null. */
function todaysSlots(
  teams: readonly SuggestionTeam[],
  part: Part,
  slots: number,
  evenSizes: boolean,
  smallest: number,
): Int32Array | null {
  const slotOfDivision = new Map<string | null, number>();
  part.stayKeys.forEach((key, slot) => slotOfDivision.set(key, slot));
  const slotOf = new Int32Array(part.teams.length);
  let next = part.stayKeys.length;
  for (const [position, index] of part.teams.entries()) {
    const division = teams[index]!.divisionId;
    if (!slotOfDivision.has(division)) {
      slotOfDivision.set(division, next);
      next += 1;
    }
    const slot = slotOfDivision.get(division)!;
    const stay = part.staySlot[position]!;
    if (stay >= 0 && stay !== slot) return null;
    slotOf[position] = slot;
  }
  if (next !== slots) return null;
  const sizes = new Array<number>(slots).fill(0);
  for (const slot of slotOf) sizes[slot] = sizes[slot]! + 1;
  const most = Math.max(...sizes);
  const least = Math.min(...sizes);
  if (evenSizes ? most - least > 1 : least < smallest) return null;
  return slotOf;
}

/** Suggest a level's divisions by distance. */
export function proposeDivisions(input: DivisionSuggestionInput): DivisionSuggestionResult {
  const { teams, count } = input;
  const leftOut: LeftOutTeam[] = [];
  const parts = new Map<string | null, Part>();
  const partOfKey = new Map<string, string | null>();
  for (const [index, team] of teams.entries()) {
    if (team.point === null) {
      leftOut.push({ teamId: team.id, reason: 'noPlace' });
      continue;
    }
    if (team.hasGames && team.divisionId === null) {
      leftOut.push({ teamId: team.id, reason: 'hasGames' });
      continue;
    }
    const stayKey = team.hasGames ? team.divisionId : team.pinnedTo;
    const part = parts.get(team.keptApart) ?? { teams: [], stayKeys: [], staySlot: [] };
    parts.set(team.keptApart, part);
    part.teams.push(index);
    if (stayKey === null) {
      part.staySlot.push(-1);
      continue;
    }
    if (partOfKey.has(stayKey) && partOfKey.get(stayKey) !== team.keptApart) {
      return { ok: false, problem: 'staysAcrossKeptApart' };
    }
    partOfKey.set(stayKey, team.keptApart);
    if (!part.stayKeys.includes(stayKey)) part.stayKeys.push(stayKey);
    part.staySlot.push(part.stayKeys.indexOf(stayKey));
  }
  const placed = [...parts.values()].reduce((sum, part) => sum + part.teams.length, 0);
  if (!Number.isInteger(count) || count < 1) return { ok: false, problem: 'tooFewDivisions' };
  if (placed < count) return { ok: false, problem: 'moreDivisionsThanTeams' };

  // Each part gets one division at least (and one for each group its teams stay in); the
  // rest go one by one to the part with the most teams for each division it has.
  const list = [...parts.values()];
  const shares = list.map((part) => Math.max(1, part.stayKeys.length));
  if (shares.reduce((sum, share) => sum + share, 0) > count) {
    return { ok: false, problem: 'tooFewDivisions' };
  }
  for (let given = shares.reduce((sum, share) => sum + share, 0); given < count; given += 1) {
    let most = -1;
    for (const [i, part] of list.entries()) {
      if (shares[i]! >= part.teams.length) continue;
      if (most < 0 || part.teams.length / shares[i]! > list[most]!.teams.length / shares[most]!) {
        most = i;
      }
    }
    shares[most] = shares[most]! + 1;
  }

  const chosen: { part: Part; slots: Int32Array }[] = [];
  let arrangements = 1;
  for (const [i, part] of list.entries()) {
    const n = part.teams.length;
    const slots = shares[i]!;
    const stays = new Array<number>(slots).fill(0);
    for (const slot of part.staySlot) if (slot >= 0) stays[slot] = stays[slot]! + 1;
    const sizes = slotSizes(n, slots, stays);
    const smallest = Math.min(2, Math.floor(n / slots));
    const most = Math.max(...sizes);
    const least = Math.min(...sizes);
    if (input.evenSizes ? most - least > 1 : least < smallest) {
      return { ok: false, problem: 'staysDoNotFit' };
    }
    const distance = new Float64Array(n * n);
    for (let a = 0; a < n; a += 1) {
      for (let b = a + 1; b < n; b += 1) {
        const miles = input.miles(teams[part.teams[a]!]!.point!, teams[part.teams[b]!]!.point!);
        distance[a * n + b] = miles;
        distance[b * n + a] = miles;
      }
    }
    const today = todaysSlots(teams, part, slots, input.evenSizes, smallest);
    const found = suggestPart(
      n,
      slots,
      distance,
      part.staySlot,
      part.stayKeys.length,
      sizes,
      smallest,
      input.evenSizes,
      input.longTripMiles,
      today,
    );
    arrangements = Math.max(arrangements, found.length);
    const pick = Math.max(0, Math.floor(input.arrangement));
    chosen.push({ part, slots: found[pick % found.length]!.slots });
  }

  return { ok: true, suggestion: nameGroups(input, chosen, leftOut, arrangements) };
}

/** Gives each group its key and division, and says who moves and what is left empty. */
function nameGroups(
  input: DivisionSuggestionInput,
  chosen: readonly { part: Part; slots: Int32Array }[],
  leftOut: readonly LeftOutTeam[],
  arrangements: number,
): DivisionSuggestion {
  const { teams, divisionIds } = input;
  const raw: { key: string | null; members: number[] }[] = [];
  for (const { part, slots } of chosen) {
    const groups = Array.from({ length: Math.max(...slots) + 1 }, (_, slot) => ({
      key: part.stayKeys[slot] ?? null,
      members: [] as number[],
    }));
    slots.forEach((slot, position) => groups[slot]!.members.push(part.teams[position]!));
    raw.push(...groups);
  }
  // A group with no stay takes the division it shares most teams with, the larger share
  // first, then the division's order, then the group's.
  const taken = new Set(raw.flatMap((group) => (group.key === null ? [] : [group.key])));
  const shared: { group: number; division: number; teams: number }[] = [];
  raw.forEach((group, g) => {
    if (group.key !== null) return;
    divisionIds.forEach((division, d) => {
      const together = group.members.filter((i) => teams[i]!.divisionId === division).length;
      if (together > 0) shared.push({ group: g, division: d, teams: together });
    });
  });
  shared.sort((a, b) => b.teams - a.teams || a.division - b.division || a.group - b.group);
  for (const { group, division } of shared) {
    const id = divisionIds[division]!;
    if (raw[group]!.key !== null || taken.has(id)) continue;
    raw[group]!.key = id;
    taken.add(id);
  }
  let fresh = 1;
  for (const group of raw) {
    if (group.key !== null) continue;
    while (taken.has(newGroupKey(fresh))) fresh += 1;
    group.key = newGroupKey(fresh);
    taken.add(group.key);
  }
  const place = (key: string): number => {
    const at = divisionIds.indexOf(key);
    return at < 0 ? divisionIds.length : at;
  };
  const groups: SuggestedGroup[] = raw
    .map((group) => {
      const key = group.key!;
      const members = [...group.members].sort((a, b) => a - b).map((i) => teams[i]!);
      return {
        key,
        divisionId: divisionIds.includes(key) ? key : null,
        teamIds: members.map((team) => team.id),
        trips: divisionTrips(members, input.miles, input.longTripMiles),
      };
    })
    .map((group, order) => ({ group, order }))
    .sort((a, b) => place(a.group.key) - place(b.group.key) || a.order - b.order)
    .map(({ group }) => group);
  const keyOf = new Map<string, string>();
  for (const group of groups) for (const id of group.teamIds) keyOf.set(id, group.key);
  const staying = new Set(leftOut.map((team) => team.teamId));
  const moved = teams
    .filter((team) => keyOf.has(team.id) && keyOf.get(team.id) !== team.divisionId)
    .map((team) => team.id);
  const emptied = divisionIds.filter(
    (division) =>
      !taken.has(division) &&
      !teams.some((team) => staying.has(team.id) && team.divisionId === division),
  );
  return { groups, moved, leftOut, emptied, arrangements };
}

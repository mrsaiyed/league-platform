// Reads the source league's export (step 2.78; T-591, T-592): the files' text in, plain typed
// data and a plain-words problem list out. Pure: no file system, nothing written, nothing
// kept. Tables the platform has no place for yet are counted and listed as waiting for
// stage 3. Made-up data only in tests (T-201).
import { echoValue, sourceWords } from './source-export-words.ts';
import {
  sourceExportLimits,
  type SourceData,
  type SourceExportInput,
  type SourceFile,
  type SourceGame,
  type SourceMediaRow,
  type SourceProblem,
  type SourceReadResult,
  type SourceTableCount,
  type SourceWaiting,
  type SourceAward,
} from './source-export-types.ts';

type Cell = string | number | boolean | null;
type Kind = 'id' | 'text' | 'int' | 'num' | 'bool' | 'time';
type Column = { name: string; kind: Kind; nullable?: true; min?: number | undefined };
type TableSpec = { table: string; required: boolean; why: string; columns: Column[] };
type Rec = { entry: number; v: Record<string, Cell> };

const id = (name: string): Column => ({ name, kind: 'id' });
const idOrNull = (name: string): Column => ({ name, kind: 'id', nullable: true });
const text = (name: string): Column => ({ name, kind: 'text' });
const textOrNull = (name: string): Column => ({ name, kind: 'text', nullable: true });
const int = (name: string, min?: number): Column => ({ name, kind: 'int', min });
const intOrNull = (name: string, min?: number): Column => ({
  name,
  kind: 'int',
  nullable: true,
  min,
});

/** The name columns of the source's weekly awards row, in the order they are shown. */
export const sourceAwardFields = [
  'akhlaq',
  'motm1',
  'motm2',
  'motm3',
  'champ',
  'mvp',
  'scoring',
] as const;

const SPECS: TableSpec[] = [
  {
    table: 'seasons',
    required: true,
    why: 'Every team and game belongs to a season.',
    columns: [
      id('id'),
      text('slug'),
      text('label'),
      { name: 'is_current', kind: 'bool' },
      intOrNull('current_week'),
      intOrNull('total_weeks'),
    ],
  },
  {
    table: 'teams',
    required: true,
    why: 'Games and rosters point at teams.',
    columns: [
      id('id'),
      id('season_id'),
      text('name'),
      textOrNull('conference'),
      textOrNull('captain'),
      int('sort_order'),
      id('franchise_id'),
      textOrNull('logo_url'),
      { name: 'logo_scale', kind: 'num', nullable: true },
    ],
  },
  {
    table: 'players',
    required: true,
    why: 'These are the season registrations, with the names.',
    columns: [id('id'), id('season_id'), text('name'), intOrNull('jersey_number'), id('person_id')],
  },
  {
    table: 'rosters',
    required: true,
    why: 'It says which team each player is on.',
    columns: [id('player_id'), id('team_id'), int('sort_order')],
  },
  {
    table: 'games',
    required: true,
    why: 'The games and their scores.',
    columns: [
      id('id'),
      id('season_id'),
      int('week'),
      int('game_index'),
      id('home_team_id'),
      id('away_team_id'),
      intOrNull('home_score', 0),
      intOrNull('away_score', 0),
      { name: 'scheduled_at', kind: 'time', nullable: true },
      idOrNull('forfeit_team_id'),
      textOrNull('status'),
    ],
  },
  {
    table: 'stat_definitions',
    required: true,
    why: 'It names the statistics (points, fouls and so on).',
    columns: [
      id('id'),
      text('name'),
      text('slug'),
      textOrNull('unit'),
      int('sort_order'),
      textOrNull('scope'),
    ],
  },
  {
    table: 'game_stat_values',
    required: true,
    why: 'The box scores, one row for each player and statistic.',
    columns: [
      id('game_id'),
      id('player_id'),
      id('stat_definition_id'),
      { name: 'value', kind: 'num', min: 0 },
      id('team_id'),
    ],
  },
  {
    table: 'game_dnp',
    required: false,
    why: '',
    columns: [id('game_id'), id('player_id')],
  },
  {
    table: 'player_stat_values',
    required: false,
    why: '',
    columns: [id('player_id'), id('stat_definition_id'), { name: 'value', kind: 'num', min: 0 }],
  },
  { table: 'people', required: false, why: '', columns: [id('id')] },
  { table: 'franchises', required: false, why: '', columns: [id('id')] },
  {
    table: 'awards',
    required: false,
    why: '',
    columns: [id('season_id'), int('week'), ...sourceAwardFields.map(textOrNull)],
  },
  {
    table: 'sponsors',
    required: false,
    why: '',
    columns: [
      id('id'),
      id('season_id'),
      text('type'),
      text('name'),
      textOrNull('logo_url'),
      textOrNull('label'),
    ],
  },
  {
    // The old site's text and settings (step 2.286): one row per key per season, or per
    // key league-wide (season empty); the value is text, sometimes JSON inside text.
    table: 'content_blocks',
    required: false,
    why: '',
    columns: [id('id'), text('key'), textOrNull('value'), idOrNull('season_id')],
  },
];

const SPEC_BY_TABLE = new Map(SPECS.map((s) => [s.table, s]));

/**
 * The site text's season awards (step 2.305): a `content_blocks` row keyed `playoffs_mvp` or
 * `dpoy`, of a season the export holds, with a name typed, is a season award on no week. The
 * two readers split the table row by row: such a row is read here and only here; every other
 * row (another key, or an award key with no name or no season of the export) is site text
 * (step 2.286), where the plan places or lists it. No row is lost, none is brought twice.
 */
export const sourceSeasonTextAwards = ['playoffs_mvp', 'dpoy'] as const;

function seasonTextAward(
  v: Readonly<Record<string, Cell>>,
  seasons: ReadonlyMap<string, string>,
): SourceAward | null {
  const key = v['key'];
  const seasonId = v['season_id'];
  const value = v['value'];
  if (typeof key !== 'string' || !(sourceSeasonTextAwards as readonly string[]).includes(key)) {
    return null;
  }
  if (typeof seasonId !== 'string' || !seasons.has(seasonId)) return null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  return { seasonId, week: null, field: key, name: value.trim() };
}

/**
 * Tables the platform has no place for until stage 3: their rows are kept, names and links
 * only (step 2.288), and not brought.
 */
const WAITING_TABLES = ['media_items', 'media_slots'] as const;

/**
 * Sign-in records the transfer never reads, by design (S-304): the old site's own sign-in
 * tables, and any table whose name says it holds passwords, tokens or sessions. They are
 * counted and named, never read further.
 */
const SIGN_IN_TABLES = new Set(['login_attempts', 'sessions', 'admin_sessions', 'password_resets']);
/** A link without its query (and what follows), where a signed link carries its token. */
const withoutQuery = (url: string | null): string | null =>
  url === null ? null : (url.split(/[?#]/)[0] ?? '');
const SIGN_IN_WORDS = new Set([
  'password',
  'passwords',
  'token',
  'tokens',
  'login',
  'logins',
  'secret',
  'secrets',
]);
export function isSignInTable(table: string): boolean {
  // Whole words of the name (fix round 1, L1): `practice_sessions` is a league's data.
  const words = table.toLowerCase().split('_');
  return (
    SIGN_IN_TABLES.has(table) ||
    words.some((w) => SIGN_IN_WORDS.has(w)) ||
    words[0] === 'session' ||
    words[0] === 'sessions'
  );
}

/** The known tables whose rows each become one row of the data, by the data's own name. */
const DATA_OF_TABLE: Readonly<Record<string, keyof SourceData>> = {
  seasons: 'seasons',
  teams: 'teams',
  players: 'players',
  rosters: 'rosters',
  games: 'games',
  game_dnp: 'didNotPlay',
  stat_definitions: 'statDefinitions',
  game_stat_values: 'gameStats',
  player_stat_values: 'seasonStats',
  sponsors: 'sponsors',
  game_logs: 'playLogs',
  content_blocks: 'siteTexts',
};

/** The table that holds the old site's settings (brought since step 2.286), and its playoff weeks' key. */
const CONTENT_TABLE = 'content_blocks';
const PLAYOFF_WEEKS_KEY = 'playoffs_by_week';

/** The play-by-play logs (step 2.284): a log is a document, read as it is, not as cells. */
const LOG_TABLE = 'game_logs';

const GAME_STATUSES = new Set(['scheduled', 'live', 'halftime', 'final']);

function toNumber(x: unknown): number | null {
  if (typeof x === 'number') return Number.isFinite(x) ? x : null;
  if (typeof x === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(x)) return Number(x);
  return null;
}

function toBool(x: unknown): boolean | null {
  if (typeof x === 'boolean') return x;
  if (typeof x === 'string') {
    const t = x.trim().toLowerCase();
    if (t === 'true' || t === 't') return true;
    if (t === 'false' || t === 'f') return false;
  }
  return null;
}

/** The name as the source's `name_key` makes it: lower case, trimmed, single-spaced. */
export function sourceNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

type Source = {
  /** The table's rows if it is present and usable; null when it is absent or unusable. */
  get(table: string): { rows: unknown[]; where: string } | null;
  where(table: string): string;
};

function sizeOf(file: SourceFile): number | null {
  return typeof file === 'string' ? null : file.tooLargeBytes;
}

/** The file's text as JSON; a leading byte-order mark (Windows tools write one) is ignored. */
function parseJson(text: string): unknown {
  return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
}

function isObject(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

export function readSourceExport(input: SourceExportInput): SourceReadResult {
  const problems: SourceProblem[] = [];
  const file = (table: string | null, message: string) =>
    problems.push({ level: 'file', table, entry: null, message });
  const row = (table: string, entry: number, message: string) =>
    problems.push({ level: 'row', table, entry, message });
  /** What cannot be trusted: it stops the transfer; the row is also left out of the data. */
  const stop = (table: string, entry: number, message: string) =>
    problems.push({ level: 'file', table, entry, message });
  const note = (table: string | null, entry: number | null, message: string) =>
    problems.push({ level: 'note', table, entry, message });

  // 1. Open the input: one list of rows per table, or a reason a table cannot be used.
  const lists = new Map<string, { rows: unknown[]; where: string }>();
  let singleTables: Record<string, unknown> | null = null;
  const failed = new Set<string>();
  const known = [...SPEC_BY_TABLE.keys(), LOG_TABLE, ...WAITING_TABLES];
  const whereOf = (table: string) =>
    input.form === 'folder' ? `${table}.json` : `The "${table}" table of ${input.name}`;

  /** A table that cannot be read: it stops the transfer if it is needed, else it waits. */
  const cannotRead = (table: string, message: string) => {
    failed.add(table);
    const level = SPEC_BY_TABLE.get(table)?.required === true ? 'file' : 'waiting';
    problems.push({ level, table, entry: null, message });
  };

  const takeList = (table: string, parsed: unknown) => {
    if (!Array.isArray(parsed)) {
      cannotRead(table, sourceWords.notAList(whereOf(table)));
    } else {
      lists.set(table, { rows: parsed, where: whereOf(table) });
    }
  };

  if (input.form === 'folder') {
    const total = Object.values(input.files).reduce<number>(
      (sum, f) => sum + (typeof f === 'string' ? f.length : f.tooLargeBytes),
      0,
    );
    if (total > sourceExportLimits.maxFolderBytes) {
      file(null, sourceWords.folderTooLarge(total, sourceExportLimits.maxFolderBytes));
      return finish(null, problems, [], {});
    }
    for (const table of known) {
      const f = input.files[`${table}.json`];
      if (f === undefined) {
        const csv = input.files[`${table}.csv`];
        if (csv !== undefined && SPEC_BY_TABLE.get(table)?.required) {
          cannotRead(table, sourceWords.csvFound(`${table}.json`, `${table}.csv`));
        }
        continue;
      }
      const big = sizeOf(f);
      if (big !== null || (typeof f === 'string' && f.length > sourceExportLimits.maxFileBytes)) {
        cannotRead(
          table,
          sourceWords.tooLarge(
            `${table}.json`,
            big ?? (f as string).length,
            sourceExportLimits.maxFileBytes,
          ),
        );
        continue;
      }
      try {
        takeList(table, parseJson(f as string));
      } catch {
        cannotRead(table, sourceWords.notJson(`${table}.json`));
      }
    }
  } else {
    const f = input.file;
    const big = sizeOf(f);
    if (
      big !== null ||
      (typeof f === 'string' && f.length > sourceExportLimits.maxSingleFileBytes)
    ) {
      file(
        null,
        sourceWords.tooLarge(
          input.name,
          big ?? (f as string).length,
          sourceExportLimits.maxSingleFileBytes,
        ),
      );
      return finish(null, problems, [], {});
    }
    let parsed: unknown;
    try {
      parsed = parseJson(f as string);
    } catch {
      file(null, sourceWords.notJson(input.name));
      return finish(null, problems, [], {});
    }
    if (!isObject(parsed) || !isObject(parsed['tables'])) {
      file(null, sourceWords.singleShape(input.name));
      return finish(null, problems, [], {});
    }
    const tables = parsed['tables'];
    singleTables = tables;
    for (const table of known) {
      if (Object.hasOwn(tables, table)) takeList(table, tables[table]);
    }
  }

  // Every other table the export holds: counted, never read further (step 2.288).
  const others = new Map<string, number | null>();
  const countOf = (parsed: unknown) => (Array.isArray(parsed) ? parsed.length : null);
  if (input.form === 'folder') {
    for (const [name, f] of Object.entries(input.files)) {
      if (!name.toLowerCase().endsWith('.json')) continue;
      const table = name.slice(0, -'.json'.length);
      if (known.includes(table)) continue;
      let count: number | null = null;
      if (typeof f === 'string') {
        try {
          count = countOf(parseJson(f));
        } catch {
          count = null;
        }
      }
      others.set(table, count);
    }
  } else if (singleTables !== null) {
    for (const [table, list] of Object.entries(singleTables)) {
      if (!known.includes(table)) others.set(table, countOf(list));
    }
  }

  // 2. Each table's rows into typed cells, a row at a time.
  const tableRows = new Map<string, Rec[]>();
  for (const spec of SPECS) {
    const found = lists.get(spec.table);
    if (found === undefined) {
      if (spec.required && !failed.has(spec.table)) {
        cannotRead(spec.table, sourceWords.missingFile(whereOf(spec.table), spec.why));
      }
      continue;
    }
    const { rows, where } = found;
    if (rows.length === 0) {
      if (spec.required) {
        cannotRead(spec.table, sourceWords.emptyTable(where, spec.why));
      } else tableRows.set(spec.table, []);
      continue;
    }
    const objects = rows.filter(isObject);
    if (objects.length === 0) {
      cannotRead(spec.table, sourceWords.rowsNotObjects(where));
      continue;
    }
    const absent = spec.columns
      .filter((c) => !c.nullable && !objects.some((o) => Object.hasOwn(o, c.name)))
      .map((c) => c.name);
    if (absent.length > 0) {
      cannotRead(spec.table, sourceWords.missingColumns(where, absent));
      continue;
    }
    const kept: Rec[] = [];
    rows.forEach((raw, index) => {
      const entry = index + 1;
      const at = `${where}, row ${entry}`;
      if (!isObject(raw)) return row(spec.table, entry, sourceWords.rowNotObject(at));
      const v: Record<string, Cell> = {};
      let good = true;
      for (const col of spec.columns) {
        const x = raw[col.name];
        if (x === undefined || x === null || (typeof x === 'string' && x.trim() === '')) {
          if (!col.nullable) {
            row(spec.table, entry, sourceWords.missingValue(at, col.name));
            good = false;
          }
          v[col.name] = null;
          continue;
        }
        const bad = (expect: string) => {
          row(spec.table, entry, sourceWords.badValue(at, col.name, expect, x));
          good = false;
        };
        if (col.kind === 'id' || col.kind === 'text' || col.kind === 'time') {
          if (typeof x !== 'string') {
            bad(col.kind === 'id' ? 'an id' : 'text');
          } else if (col.kind === 'time' && Number.isNaN(Date.parse(x))) {
            bad('a date and time');
          } else v[col.name] = x.trim();
        } else if (col.kind === 'bool') {
          const b = toBool(x);
          if (b === null) bad('true or false');
          else v[col.name] = b;
        } else {
          const n = toNumber(x);
          if (n === null || (col.kind === 'int' && !Number.isInteger(n))) {
            bad(col.kind === 'int' ? 'a whole number' : 'a number');
          } else if (col.min !== undefined && n < col.min) {
            bad(`a number of ${col.min} or more`);
          } else v[col.name] = n;
        }
      }
      if (good) kept.push({ entry, v });
    });
    tableRows.set(spec.table, kept);
  }

  const waiting: SourceWaiting[] = [];
  for (const table of WAITING_TABLES) {
    const found = lists.get(table);
    if (found !== undefined && found.rows.length > 0) {
      waiting.push({
        table,
        label: sourceWords.waitingLabel[table] ?? table,
        rows: found.rows.length,
      });
    }
  }

  // The media rows, names and links only (T-86): kept, not brought (step 2.288).
  const media: SourceMediaRow[] = [];
  const textOf = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x.trim() : null);
  for (const table of WAITING_TABLES) {
    for (const raw of lists.get(table)?.rows ?? []) {
      const r = isObject(raw) ? raw : {};
      const week = toNumber(r['week']);
      media.push({
        table,
        seasonId: textOf(r['season_id']),
        week: week !== null && Number.isInteger(week) ? week : null,
        kind: textOf(table === 'media_items' ? r['type'] : r['slot_key']),
        title: textOf(r['title']),
        // Kept without its query, where a signed link's token would be (fix round 1, L3).
        url: withoutQuery(textOf(r['url'])),
      });
    }
  }

  if (SPECS.some((s) => s.required && failed.has(s.table))) {
    return finish(null, problems, waiting, {}, media);
  }

  // 3. Links between tables, a row at a time, in the order the tables depend on each other.
  const S = (r: Rec, k: string) => r.v[k] as string;
  const N = (r: Rec, k: string) => r.v[k] as number;
  const at = (table: string, r: Rec) => `${lists.get(table)?.where ?? table}, row ${r.entry}`;
  const rowsOf = (table: string) => tableRows.get(table) ?? [];

  const firstSeen = (
    table: string,
    keyOf: (r: Rec) => string,
    what: (r: Rec) => string,
    source: readonly Rec[] = rowsOf(table),
  ) => {
    const seen = new Map<string, number>();
    return source.filter((r) => {
      const key = keyOf(r);
      const earlier = seen.get(key);
      if (earlier !== undefined) {
        row(table, r.entry, sourceWords.duplicate(at(table, r), what(r), earlier));
        return false;
      }
      seen.set(key, r.entry);
      return true;
    });
  };

  /** A rule the source keeps (a unique key): the second row with the same key is left out. */
  const firstWithKey = (
    table: string,
    source: readonly Rec[],
    keyOf: (r: Rec) => string,
    say: (where: string, first: number) => string,
  ) => {
    const seen = new Map<string, number>();
    return source.filter((r) => {
      const key = keyOf(r);
      const earlier = seen.get(key);
      if (earlier !== undefined) {
        row(table, r.entry, say(at(table, r), earlier));
        return false;
      }
      seen.set(key, r.entry);
      return true;
    });
  };

  const seasonRows = firstSeen(
    'seasons',
    (r) => S(r, 'id'),
    (r) => `the id "${echoValue(S(r, 'id'))}"`,
  );
  const seasonIds = new Set(seasonRows.map((r) => S(r, 'id')));
  const seasonLabel = new Map(seasonRows.map((r) => [S(r, 'id'), S(r, 'label')]));

  const peopleIds =
    tableRows.has('people') && rowsOf('people').length > 0
      ? new Set(rowsOf('people').map((r) => S(r, 'id')))
      : null;
  const clubIds =
    tableRows.has('franchises') && rowsOf('franchises').length > 0
      ? new Set(rowsOf('franchises').map((r) => S(r, 'id')))
      : null;

  const teamRowsById = firstSeen(
    'teams',
    (r) => S(r, 'id'),
    (r) => `the id "${echoValue(S(r, 'id'))}"`,
  ).filter((r) => {
    if (!seasonIds.has(S(r, 'season_id'))) {
      row(
        'teams',
        r.entry,
        sourceWords.dangling(at('teams', r), 'season_id', 'season', S(r, 'season_id')),
      );
      return false;
    }
    if (clubIds !== null && !clubIds.has(S(r, 'franchise_id'))) {
      row(
        'teams',
        r.entry,
        sourceWords.dangling(at('teams', r), 'franchise_id', 'club', S(r, 'franchise_id')),
      );
      return false;
    }
    return true;
  });
  const teamRows = firstWithKey(
    'teams',
    teamRowsById,
    (r) => `${S(r, 'season_id')}|${sourceNameKey(S(r, 'name'))}`,
    sourceWords.duplicateTeamName,
  );
  const teamSeason = new Map(teamRows.map((r) => [S(r, 'id'), S(r, 'season_id')]));

  const playerRowsById = firstSeen(
    'players',
    (r) => S(r, 'id'),
    (r) => `the id "${echoValue(S(r, 'id'))}"`,
  ).filter((r) => {
    if (!seasonIds.has(S(r, 'season_id'))) {
      row(
        'players',
        r.entry,
        sourceWords.dangling(at('players', r), 'season_id', 'season', S(r, 'season_id')),
      );
      return false;
    }
    if (peopleIds !== null && !peopleIds.has(S(r, 'person_id'))) {
      row(
        'players',
        r.entry,
        sourceWords.dangling(at('players', r), 'person_id', 'person', S(r, 'person_id')),
      );
      return false;
    }
    return true;
  });
  const playerRows = firstWithKey(
    'players',
    playerRowsById,
    (r) => `${S(r, 'season_id')}|${S(r, 'person_id')}`,
    sourceWords.duplicatePlayerSeason,
  );
  const playerById = new Map(playerRows.map((r) => [S(r, 'id'), r]));

  const rosterRows = firstSeen(
    'rosters',
    (r) => S(r, 'player_id'),
    (r) => `the player "${echoValue(S(r, 'player_id'))}" (a player is on one team)`,
  ).filter((r) => {
    const p = playerById.get(S(r, 'player_id'));
    if (p === undefined) {
      row(
        'rosters',
        r.entry,
        sourceWords.dangling(at('rosters', r), 'player_id', 'player', S(r, 'player_id')),
      );
      return false;
    }
    const team = teamSeason.get(S(r, 'team_id'));
    if (team === undefined) {
      row(
        'rosters',
        r.entry,
        sourceWords.dangling(at('rosters', r), 'team_id', 'team', S(r, 'team_id')),
      );
      return false;
    }
    if (team !== S(p, 'season_id')) {
      row('rosters', r.entry, sourceWords.otherSeason(at('rosters', r), 'the player and the team'));
      return false;
    }
    return true;
  });
  const onATeam = new Set(rosterRows.map((r) => S(r, 'player_id')));
  for (const p of playerRows) {
    if (!onATeam.has(S(p, 'id'))) {
      note(
        'players',
        p.entry,
        sourceWords.noTeam(S(p, 'name'), seasonLabel.get(S(p, 'season_id')) ?? ''),
      );
    }
  }

  const gameRowsById = firstSeen(
    'games',
    (r) => S(r, 'id'),
    (r) => `the id "${echoValue(S(r, 'id'))}"`,
  ).filter((r) => {
    const here = at('games', r);
    if (!seasonIds.has(S(r, 'season_id'))) {
      row('games', r.entry, sourceWords.dangling(here, 'season_id', 'season', S(r, 'season_id')));
      return false;
    }
    for (const col of ['home_team_id', 'away_team_id']) {
      const team = teamSeason.get(S(r, col));
      if (team === undefined) {
        row('games', r.entry, sourceWords.dangling(here, col, 'team', S(r, col)));
        return false;
      }
      if (team !== S(r, 'season_id')) {
        row('games', r.entry, sourceWords.otherSeason(here, 'the game and its teams'));
        return false;
      }
    }
    if (S(r, 'home_team_id') === S(r, 'away_team_id')) {
      row('games', r.entry, sourceWords.sameTeam(here));
      return false;
    }
    if ((r.v['home_score'] === null) !== (r.v['away_score'] === null)) {
      row('games', r.entry, sourceWords.oneScore(here));
      return false;
    }
    const forfeit = r.v['forfeit_team_id'];
    if (forfeit !== null && forfeit !== S(r, 'home_team_id') && forfeit !== S(r, 'away_team_id')) {
      row('games', r.entry, sourceWords.forfeitNotInGame(here));
      return false;
    }
    const status = r.v['status'];
    if (status !== null && !GAME_STATUSES.has(status as string)) {
      row('games', r.entry, sourceWords.badStatus(here, status));
      return false;
    }
    return true;
  });
  const gameRows = firstWithKey(
    'games',
    gameRowsById,
    (r) => `${S(r, 'season_id')}|${N(r, 'week')}|${N(r, 'game_index')}`,
    sourceWords.duplicateSlot,
  );
  const gameById = new Map(gameRows.map((r) => [S(r, 'id'), r]));
  const gameIds = new Set(gameById.keys());

  const defRows = firstSeen(
    'stat_definitions',
    (r) => S(r, 'id'),
    (r) => `the id "${echoValue(S(r, 'id'))}"`,
  );
  const defIds = new Set(defRows.map((r) => S(r, 'id')));

  const dnpRows = firstSeen(
    'game_dnp',
    (r) => `${S(r, 'game_id')}|${S(r, 'player_id')}`,
    (r) =>
      `the mark for player "${echoValue(S(r, 'player_id'))}" in game "${echoValue(S(r, 'game_id'))}"`,
  ).filter((r) => {
    if (!gameIds.has(S(r, 'game_id'))) {
      row(
        'game_dnp',
        r.entry,
        sourceWords.dangling(at('game_dnp', r), 'game_id', 'game', S(r, 'game_id')),
      );
      return false;
    }
    if (!playerById.has(S(r, 'player_id'))) {
      row(
        'game_dnp',
        r.entry,
        sourceWords.dangling(at('game_dnp', r), 'player_id', 'player', S(r, 'player_id')),
      );
      return false;
    }
    return true;
  });

  const statRows = firstSeen(
    'game_stat_values',
    (r) => `${S(r, 'game_id')}|${S(r, 'player_id')}|${S(r, 'stat_definition_id')}`,
    (r) =>
      `the value of statistic "${echoValue(S(r, 'stat_definition_id'))}" for player "${echoValue(S(r, 'player_id'))}" in game "${echoValue(S(r, 'game_id'))}"`,
  ).filter((r) => {
    const here = at('game_stat_values', r);
    const checks: [string, string, boolean][] = [
      ['game_id', 'game', gameIds.has(S(r, 'game_id'))],
      ['player_id', 'player', playerById.has(S(r, 'player_id'))],
      ['stat_definition_id', 'statistic', defIds.has(S(r, 'stat_definition_id'))],
      ['team_id', 'team', teamSeason.has(S(r, 'team_id'))],
    ];
    for (const [col, target, ok] of checks) {
      if (!ok) {
        row('game_stat_values', r.entry, sourceWords.dangling(here, col, target, S(r, col)));
        return false;
      }
    }
    const game = gameById.get(S(r, 'game_id')) as Rec;
    if (
      S(r, 'team_id') !== S(game, 'home_team_id') &&
      S(r, 'team_id') !== S(game, 'away_team_id')
    ) {
      stop('game_stat_values', r.entry, sourceWords.boxTeamNotInGame(here));
      return false;
    }
    if (S(playerById.get(S(r, 'player_id')) as Rec, 'season_id') !== S(game, 'season_id')) {
      stop('game_stat_values', r.entry, sourceWords.boxPlayerOtherSeason(here));
      return false;
    }
    return true;
  });

  const seasonStatRows = firstSeen(
    'player_stat_values',
    (r) => `${S(r, 'player_id')}|${S(r, 'stat_definition_id')}`,
    (r) =>
      `the season total of statistic "${echoValue(S(r, 'stat_definition_id'))}" for player "${echoValue(S(r, 'player_id'))}"`,
  ).filter((r) => {
    const here = at('player_stat_values', r);
    if (!playerById.has(S(r, 'player_id'))) {
      row(
        'player_stat_values',
        r.entry,
        sourceWords.dangling(here, 'player_id', 'player', S(r, 'player_id')),
      );
      return false;
    }
    if (!defIds.has(S(r, 'stat_definition_id'))) {
      row(
        'player_stat_values',
        r.entry,
        sourceWords.dangling(here, 'stat_definition_id', 'statistic', S(r, 'stat_definition_id')),
      );
      return false;
    }
    return true;
  });

  // Awards: names are typed text; list the ones that match no player or team of the season.
  for (const a of rowsOf('awards')) {
    const season = S(a, 'season_id');
    const names = new Set<string>();
    for (const p of playerRows)
      if (S(p, 'season_id') === season) names.add(sourceNameKey(S(p, 'name')));
    for (const t of teamRows)
      if (S(t, 'season_id') === season) names.add(sourceNameKey(S(t, 'name')));
    for (const field of sourceAwardFields) {
      const given = a.v[field];
      if (typeof given === 'string' && !names.has(sourceNameKey(given))) {
        note(
          'awards',
          a.entry,
          sourceWords.awardNoPlayer(seasonLabel.get(season) ?? season, N(a, 'week'), field, given),
        );
      }
    }
  }

  // 4. The plain data.
  const games: SourceGame[] = gameRows.map((r) => {
    const home = r.v['home_score'] as number | null;
    const away = r.v['away_score'] as number | null;
    const status = r.v['status'] as string | null;
    const scored = home !== null && away !== null;
    const forfeit = r.v['forfeit_team_id'] as string | null;
    const midGame = scored && (status === 'live' || status === 'halftime');
    const here = at('games', r);
    if (midGame) stop('games', r.entry, sourceWords.midGameScored(here, status));
    else if (scored && status !== null && status !== 'final' && forfeit === null) {
      note('games', r.entry, sourceWords.statusNotFinal(here, status));
    }
    if (forfeit !== null && !scored) note('games', r.entry, sourceWords.forfeitNoScore(here));
    else if (forfeit === null && !scored && status === 'final') {
      note('games', r.entry, sourceWords.finalNoScore(here));
    }
    return {
      id: S(r, 'id'),
      seasonId: S(r, 'season_id'),
      week: N(r, 'week'),
      gameIndex: N(r, 'game_index'),
      homeTeamId: S(r, 'home_team_id'),
      awayTeamId: S(r, 'away_team_id'),
      score: scored ? { home, away } : null,
      final: !midGame && (scored || forfeit !== null),
      status,
      scheduledAt: r.v['scheduled_at'] as string | null,
      forfeitTeamId: forfeit,
    };
  });

  // A conference is one name per season by the source's name key; its first spelling is kept.
  const conferenceSpelling = new Map<string, string>();
  const conferences: SourceData['conferences'][number][] = [];
  for (const t of teamRows) {
    const name = t.v['conference'] as string | null;
    if (name === null) continue;
    const key = `${S(t, 'season_id')}|${sourceNameKey(name)}`;
    if (conferenceSpelling.has(key)) continue;
    conferenceSpelling.set(key, name);
    conferences.push({ seasonId: S(t, 'season_id'), name });
  }
  const conferenceOf = (t: Rec): string | null => {
    const name = t.v['conference'] as string | null;
    return name === null
      ? null
      : (conferenceSpelling.get(`${S(t, 'season_id')}|${sourceNameKey(name)}`) ?? name);
  };
  const clubIdList = [...new Set(teamRows.map((r) => S(r, 'franchise_id')))];
  const personIdList = [...new Set(playerRows.map((r) => S(r, 'person_id')))];

  const logRows: { gameId: string; log: unknown }[] = [];
  {
    const found = failed.has(LOG_TABLE) ? undefined : lists.get(LOG_TABLE);
    found?.rows.forEach((raw, index) => {
      const at = `${found.where}, row ${index + 1}`;
      if (!isObject(raw)) return row(LOG_TABLE, index + 1, sourceWords.rowNotObject(at));
      const gameId = raw['game_id'];
      if (typeof gameId !== 'string' || gameId.trim() === '') {
        return row(LOG_TABLE, index + 1, sourceWords.missingValue(at, 'game_id'));
      }
      if (!isObject(raw['log'])) {
        return row(LOG_TABLE, index + 1, sourceWords.missingValue(at, 'log'));
      }
      logRows.push({ gameId: gameId.trim(), log: raw['log'] });
    });
  }
  // The old site's playoff weeks (step 2.302 part b): `content_blocks` is the old site's
  // text (step 2.286), and its `playoffs_by_week` row of a season is read here, `{ "<week>": true }`.
  const playoffWeeksOf = new Map<string, number[]>();
  {
    const found = lists.get(CONTENT_TABLE);
    found?.rows.forEach((raw, index) => {
      if (!isObject(raw) || raw['key'] !== PLAYOFF_WEEKS_KEY) return;
      const at = `${found.where}, row ${index + 1}`;
      const seasonId = raw['season_id'];
      if (typeof seasonId !== 'string' || !seasonIds.has(seasonId.trim())) {
        return note(CONTENT_TABLE, index + 1, sourceWords.playoffWeeksNoSeason(at));
      }
      const value = raw['value'];
      let marked: unknown = value;
      if (typeof value === 'string') {
        try {
          marked = JSON.parse(value);
        } catch {
          marked = null;
        }
      }
      if (!isObject(marked)) {
        return note(CONTENT_TABLE, index + 1, sourceWords.playoffWeeksNotRead(at, value));
      }
      const weeks = Object.entries(marked)
        .filter(([week, on]) => on === true && /^[1-9][0-9]{0,2}$/.test(week.trim()))
        .map(([week]) => Number(week.trim()))
        .sort((a, b) => a - b);
      playoffWeeksOf.set(seasonId.trim(), weeks);
    });
  }
  // The site text's season awards and the site text split `content_blocks` row by row (2.305).
  const textAwardOf = new Map(
    rowsOf(CONTENT_TABLE).map((r) => [r, seasonTextAward(r.v, seasonLabel)] as const),
  );
  const textAwards = [...textAwardOf.values()].filter((a): a is SourceAward => a !== null);
  const siteTextRows = rowsOf(CONTENT_TABLE).filter((r) => textAwardOf.get(r) === null);
  const data: SourceData = {
    seasons: seasonRows.map((r) => ({
      id: S(r, 'id'),
      slug: S(r, 'slug'),
      label: S(r, 'label'),
      isCurrent: r.v['is_current'] as boolean,
      currentWeek: r.v['current_week'] as number | null,
      totalWeeks: r.v['total_weeks'] as number | null,
      playoffWeeks: playoffWeeksOf.get(S(r, 'id')) ?? [],
    })),
    conferences,
    clubs: clubIdList.map((clubId) => ({ id: clubId })),
    teams: teamRows.map((r) => ({
      id: S(r, 'id'),
      seasonId: S(r, 'season_id'),
      clubId: S(r, 'franchise_id'),
      name: S(r, 'name'),
      conference: conferenceOf(r),
      captain: r.v['captain'] as string | null,
      sortOrder: N(r, 'sort_order'),
      logoUrl: r.v['logo_url'] as string | null,
      logoScale: r.v['logo_scale'] as number | null,
    })),
    people: personIdList.map((personId) => ({ id: personId })),
    players: playerRows.map((r) => ({
      id: S(r, 'id'),
      seasonId: S(r, 'season_id'),
      personId: S(r, 'person_id'),
      name: S(r, 'name'),
      jerseyNumber: r.v['jersey_number'] as number | null,
    })),
    rosters: rosterRows.map((r) => ({
      playerId: S(r, 'player_id'),
      teamId: S(r, 'team_id'),
      sortOrder: N(r, 'sort_order'),
    })),
    games,
    didNotPlay: dnpRows.map((r) => ({ gameId: S(r, 'game_id'), playerId: S(r, 'player_id') })),
    statDefinitions: defRows.map((r) => ({
      id: S(r, 'id'),
      name: S(r, 'name'),
      slug: S(r, 'slug'),
      unit: r.v['unit'] as string | null,
      sortOrder: N(r, 'sort_order'),
      scope: r.v['scope'] as string | null,
    })),
    gameStats: statRows.map((r) => ({
      gameId: S(r, 'game_id'),
      playerId: S(r, 'player_id'),
      statDefinitionId: S(r, 'stat_definition_id'),
      teamId: S(r, 'team_id'),
      value: N(r, 'value'),
    })),
    seasonStats: seasonStatRows.map((r) => ({
      playerId: S(r, 'player_id'),
      statDefinitionId: S(r, 'stat_definition_id'),
      value: N(r, 'value'),
    })),
    // Each filled name of a known season's row (step 2.282); the plan matches it.
    awards: rowsOf('awards')
      .filter((a) => seasonLabel.has(S(a, 'season_id')))
      .flatMap((a) =>
        sourceAwardFields.flatMap((field): SourceAward[] => {
          const given = a.v[field];
          return typeof given === 'string'
            ? [{ seasonId: S(a, 'season_id'), week: N(a, 'week'), field, name: given }]
            : [];
        }),
      )
      .concat(textAwards),
    // Each sponsor (step 2.283); the plan places it, and counts and lists one of a season
    // the export does not hold (fix 1) rather than it being dropped unsaid here.
    sponsors: rowsOf('sponsors').map((r) => ({
      id: S(r, 'id'),
      seasonId: S(r, 'season_id'),
      type: S(r, 'type'),
      name: S(r, 'name'),
      logoUrl: r.v['logo_url'] as string | null,
      label: r.v['label'] as string | null,
    })),
    // Each game's log (step 2.284): a row with no game id or no log is left out and said;
    // one of a game the export does not hold is counted by the plan.
    playLogs: logRows,
    // The old site's text (step 2.286): every row, its season as given (the plan lists a
    // row of a season the export does not hold); the plan places or lists each key.
    siteTexts: siteTextRows.map((r) => ({
      id: S(r, 'id'),
      key: S(r, 'key'),
      value: r.v['value'] as string | null,
      seasonId: r.v['season_id'] as string | null,
    })),
  };
  const counts: Record<string, number> = {};
  for (const [key, list] of Object.entries(data)) counts[key] = list.length;

  // The reader's own count of every table it was given (step 2.288, T-941): a table adds up
  // when each row it holds was taken into the data, kept, counted as a sign-in record, or
  // left out and named in the problems.
  const leftOutOf = (table: string) =>
    new Set(
      problems
        .filter((p) => p.table === table && p.entry !== null && p.level !== 'note')
        .map((p) => p.entry),
    ).size;
  const tables: SourceTableCount[] = [];
  for (const table of known) {
    const found = lists.get(table);
    if (found === undefined && !failed.has(table)) continue;
    const read = found === undefined ? null : found.rows.length;
    const waitingTable = (WAITING_TABLES as readonly string[]).includes(table);
    if (failed.has(table)) {
      tables.push({ table, how: 'unread', read, accounted: 0, leftOut: 0 });
      continue;
    }
    const leftOut = leftOutOf(table);
    const dataKey = DATA_OF_TABLE[table];
    let accounted: number;
    if (waitingTable) accounted = media.filter((m) => m.table === table).length;
    else if (dataKey !== undefined) {
      // A `content_blocks` row is taken as site text or as a season award, never both.
      accounted = data[dataKey].length + (table === CONTENT_TABLE ? textAwards.length : 0);
    } else if (table === 'awards') {
      // A row is taken when its season is in the export; each filled name is then placed
      // or listed by the plan.
      accounted = rowsOf('awards').filter((a) => seasonLabel.has(S(a, 'season_id'))).length;
    } else {
      // `people` and `franchises` hold ids only: a row is taken when a player or a team
      // brought uses its id; one nothing uses is not brought, so the table does not add up
      // and is named (review M3 of lane 2.286).
      const used = new Set(
        table === 'people' ? data.players.map((p) => p.personId) : data.teams.map((t) => t.clubId),
      );
      const rowsOfTable = tableRows.get(table) ?? [];
      const unused = rowsOfTable.filter((r) => !used.has(S(r, 'id'))).length;
      accounted = Math.max(0, rowsOfTable.length - leftOut - unused);
    }
    tables.push({ table, how: waitingTable ? 'kept' : 'brought', read, accounted, leftOut });
  }
  for (const [table, read] of others) {
    const signIn = isSignInTable(table);
    tables.push({
      table,
      how: signIn ? 'sign-in' : 'unknown',
      read,
      accounted: signIn && read !== null ? read : 0,
      leftOut: 0,
    });
  }
  return finish(data, problems, waiting, counts, media, tables);
}

/** True when the reader's own count of the table equals what it took, kept and named. */
export function tableAddsUp(t: SourceTableCount): boolean {
  return t.how !== 'unknown' && t.read !== null && t.read === t.accounted + t.leftOut;
}

function finish(
  data: SourceData | null,
  problems: SourceProblem[],
  waiting: SourceWaiting[],
  counts: Record<string, number>,
  media: readonly SourceMediaRow[] = [],
  tables: readonly SourceTableCount[] = [],
): SourceReadResult {
  return {
    data,
    problems,
    waiting,
    counts,
    media,
    tables,
    clean: data !== null && !problems.some((p) => p.level !== 'note'),
  };
}

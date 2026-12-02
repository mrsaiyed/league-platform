// What did not come across, and where it is kept (step 2.288; P9 F-3, T-595, T-941, S-304):
// the transfer's closing part and the record it keeps in the database. Pure: the record is
// a plain document the database keeps as it is. It holds names and links only (T-86): the
// media's titles and addresses, the old site's text keys (never their text), and the
// tables' counts; never a sign-in record's cells.
import type { SourceTransferPlan } from './plan-source-transfer.ts';
import { tableAddsUp } from './read-source-export.ts';
import { echoValue } from './source-export-words.ts';
import type { SourceMediaRow, SourceTableCount } from './source-export-types.ts';

/** What the reader gave the transfer about what it does not bring. */
export type LeftBehind = {
  readonly media: readonly SourceMediaRow[];
  readonly tables: readonly SourceTableCount[];
  /** The export's seasons, to name a media row's season. */
  readonly seasons: readonly { readonly id: string; readonly label: string }[];
};

/** The transfer's record (kept on the import row of kind `source-transfer`, migration 0061). */
export type LeftBehindRecord = {
  readonly version: 1;
  readonly media: readonly {
    readonly table: SourceMediaRow['table'];
    readonly season: string | null;
    readonly week: number | null;
    readonly kind: string | null;
    readonly title: string | null;
    readonly url: string | null;
  }[];
  readonly textKeys: readonly { readonly key: string; readonly seasons: number }[];
  readonly tables: readonly SourceTableCount[];
};

export function leftBehindRecord(plan: SourceTransferPlan, left: LeftBehind): LeftBehindRecord {
  const label = new Map(left.seasons.map((s) => [s.id, s.label]));
  return {
    version: 1,
    media: left.media.map((m) => ({
      table: m.table,
      season: m.seasonId === null ? null : (label.get(m.seasonId) ?? null),
      week: m.week,
      kind: m.kind,
      title: m.title,
      url: m.url,
    })),
    textKeys: plan.notPlaced.flatMap((n) =>
      n.kind === 'site-text-left' ? [{ key: n.key, seasons: n.seasons }] : [],
    ),
    tables: left.tables,
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const rowsWord = (n: number | null) => (n === null ? 'rows not counted' : plural(n, 'row', 'rows'));
const namesMax = 20;

function quotedNames(names: readonly string[]): string {
  const unique = [...new Set(names)];
  const shown = unique.slice(0, namesMax).map((n) => `"${echoValue(n)}"`);
  const more = unique.length - shown.length;
  return more > 0 ? `${shown.join(', ')} and ${more} more` : shown.join(', ');
}

function mediaLine(media: readonly SourceMediaRow[], record: string): string {
  const items = media.filter((m) => m.table === 'media_items');
  const slots = media.filter((m) => m.table === 'media_slots');
  const byKind = new Map<string, number>();
  for (const item of items) {
    const kind = item.kind ?? 'other';
    byKind.set(kind, (byKind.get(kind) ?? 0) + 1);
  }
  const parts = [...byKind].map(([kind, n]) => plural(n, `${kind} link`, `${kind} links`));
  if (slots.length > 0) parts.push(plural(slots.length, 'weekly slot', 'weekly slots'));
  const said = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  const names = media.map((m) => m.title ?? m.kind ?? '').filter((n) => n !== '');
  return `Media: ${said}${names.length > 0 ? `, ${quotedNames(names)}` : ''} — kept in your export file and ${record.replace(/^kept /, '')}; the platform has no media page yet.`;
}

/** The closing part of the report: one line per kind, then whether anything else was left. */
export function describeLeftBehind(
  plan: SourceTransferPlan,
  left: LeftBehind,
  dryRun: boolean,
): readonly string[] {
  const lines = ['', 'What did not come across, and where it is kept:'];
  const record = dryRun
    ? "would be kept in this transfer's record"
    : "kept in this transfer's record";
  if (left.media.length > 0) lines.push(`- ${mediaLine(left.media, record)}`);
  const keys = plan.notPlaced.flatMap((n) => (n.kind === 'site-text-left' ? [n.key] : []));
  if (keys.length > 0) {
    lines.push(
      `- The old site's text: ${plural(keys.length, 'key', 'keys')}, ${quotedNames(keys)} — kept in your export file, the keys ${record}; the platform has no place for them yet (each is listed above under "Could not place").`,
    );
  }
  const others = plan.notPlaced.filter(
    (n) => n.kind !== 'site-text-left' && n.kind !== 'waiting',
  ).length;
  if (others > 0) {
    lines.push(
      `- Other things the platform could not place: ${others}, each listed above under "Could not place"; they stay in your export file.`,
    );
  }
  const leftOut = left.tables.reduce((sum, t) => sum + t.leftOut, 0);
  if (leftOut > 0) {
    lines.push(
      `- Rows the reader left out: ${leftOut}, each named in the reader's list above; they stay in your export file.`,
    );
  }
  for (const t of left.tables) {
    if (t.how === 'sign-in') {
      lines.push(
        `- Sign-in records: ${echoValue(t.table)} (${rowsWord(t.read)}) — not brought, by design: sign-in records stay with the old site.`,
      );
    } else if (t.how === 'unknown') {
      lines.push(
        `- ${echoValue(t.table)} (${rowsWord(t.read)}): a table this transfer does not know — not read; it stays in your export file.`,
      );
    } else if (t.how === 'unread') {
      lines.push(
        `- ${echoValue(t.table)}: could not be read (see the reader's list above) — not brought; it stays in your export file.`,
      );
    }
  }
  const notAddingUp = left.tables.filter((t) => !tableAddsUp(t));
  if (notAddingUp.length === 0) {
    lines.push('Nothing else was left behind.');
  } else {
    const named = notAddingUp.map(
      (t) =>
        `${echoValue(t.table)} (${t.read === null ? 'not counted' : plural(t.read, 'row', 'rows')} in the export, ${t.accounted + t.leftOut} brought, kept or listed)`,
    );
    lines.push(
      `Not every row is accounted for, so this list may not be whole: ${named.join('; ')}.`,
    );
  }
  return lines;
}

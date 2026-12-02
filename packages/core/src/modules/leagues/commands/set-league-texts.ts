// League settings → Your site (step 2.285, P5, T-922, S-283): the owner or an admin gives
// the league's own words for its site: a one-line description under its name on its home,
// an About page, a Rules page, one contact link, and whether the league's contact email is
// shown beside it (S-283: off until ticked). Each is optional: a box left empty is none, and an empty About or Rules leaves no page in the
// menu. Plain text only, paragraphs and line breaks; the pages show it escaped, never as
// HTML. Not in an archived or suspended league (U-9: read-only). The save names the
// version it started from (T-46). Kept in five columns of `leagues` (0053), whose checks
// refuse the same characters as this command, written out the same way: a text the table
// would refuse is refused here first, in words (invalid-input), never as a failed save.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueTextsChanged } from '../events.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeagueTexts, LeaguesTx } from '../ports.ts';

export type SetLeagueTextsError = { readonly code: 'changed-since-read' };

/** The longest each text may be, in characters: the same as the table's checks (0053). */
export const leagueTextLimits = {
  description: 200,
  about: 8000,
  rules: 8000,
  contactLink: 500,
} as const satisfies Readonly<Record<Exclude<keyof LeagueTexts, 'showContactEmail'>, number>>;

const textKeys = ['description', 'about', 'rules', 'contactLink', 'showContactEmail'] as const;

/** Not text in About and Rules: control characters but the tab and the line break (0053). */
const notParagraphText = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
/** Not text in the description: every control character and the line and paragraph separators. */
const notLineText = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
/** A web address: http or https, then no space, control or invisible formatting character. */
const webAddressPattern =
  /^https?:\/\/[^\u0000-\u0020\u007f-\u00a0\u00ad\u1680\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2066-\u206f\u3000\ufeff]+$/i;

/**
 * Characters that draw nothing: spaces, invisible formatting characters (a zero-width
 * space, a word joiner, a soft hyphen) and the blank fillers. A text of only these is none.
 */
const invisibleOnly = /^[\s\p{Cf}\p{Z}\u115f\u1160\u2800\u3164\uffa0]*$/u;

/** Text as typed, with "\r\n" kept as "\n" and no spaces around it; nothing visible is none. */
const kept = (value: string): string | null => {
  const text = value.replace(/\r\n?/g, '\n').trim();
  return invisibleOnly.test(text) ? null : text;
};

/** Its length in characters, as the table counts it (0053): an emoji is one, not two. */
const characters = (text: string): number => [...text].length;

/**
 * A link a visitor can trust by its words: it parses as an address, names no user or
 * password before the host (`https://bank.example@elsewhere.example/`), and its host has
 * a dot between two non-empty parts (no `https://.` or `https://localhost/`).
 */
const isOpenWebLink = (text: string): boolean => {
  if (!webAddressPattern.test(text)) return false;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return false;
  }
  const parts = url.hostname.split('.');
  return (
    url.username === '' &&
    url.password === '' &&
    parts.length >= 2 &&
    parts.every((part) => part !== '')
  );
};

/** Paragraphs: any letters, tabs and line breaks, but no other control character. */
const paragraphs = (max: number) =>
  z
    .string()
    .transform(kept)
    .refine((text) => text === null || characters(text) <= max, { message: 'too long' })
    .refine((text) => text === null || !notParagraphText.test(text), {
      message: 'a character that is not text',
    });

/** One line: no line break or other control character. */
const oneLine = (max: number) =>
  z
    .string()
    .transform(kept)
    .refine((text) => text === null || characters(text) <= max, { message: 'too long' })
    .refine((text) => text === null || !notLineText.test(text), {
      message: 'one line only',
    });

/** One web address of the open web, http or https, with no spaces. */
const webAddress = z
  .string()
  .transform(kept)
  .refine(
    (text) =>
      text === null || (characters(text) <= leagueTextLimits.contactLink && isOpenWebLink(text)),
    { message: 'a web address starting with https://' },
  )
  .transform((text) => (text === null ? null : text.replace(/^https?/i, (s) => s.toLowerCase())));

export const setLeagueTexts = defineCommand({
  name: 'leagues.set_texts',
  permission: 'league.settings',
  input: z.object({
    description: oneLine(leagueTextLimits.description),
    about: paragraphs(leagueTextLimits.about),
    rules: paragraphs(leagueTextLimits.rules),
    contactLink: webAddress,
    showContactEmail: z.boolean(),
    version: z.number().int().positive(),
  }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<{ readonly version: number }, SetLeagueTextsError>> => {
    // T-403: the league's row first, before anything is read, so guarded saves take turns.
    await tx.leagues.lockLeague();
    const league = await tx.leagues.currentLeague();
    const before = await tx.leagues.leagueTexts();
    // The policy just read the league in this same transaction.
    if (league === undefined || before === undefined) {
      throw new Error('leagues.set_texts: the league is gone.');
    }
    if (league.version !== input.version) return fail({ code: 'changed-since-read' });
    const next: LeagueTexts = {
      description: input.description,
      about: input.about,
      rules: input.rules,
      contactLink: input.contactLink,
      showContactEmail: input.showContactEmail,
    };
    const changed = textKeys.filter((key) => before[key] !== next[key]);
    if (changed.length === 0) return ok({ version: league.version });
    const version = await tx.leagues.setTexts(next, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    // Which texts changed, never what they say (A-6).
    await recordActivity(tx, context, {
      action: 'leagues.set_texts',
      target: { type: 'league', id: context.leagueId },
      details: { changed: changed.join(',') },
    });
    emit({ type: leagueTextsChanged, leagueId: context.leagueId });
    return ok({ version });
  },
});

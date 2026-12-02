// League settings → Your site (step 2.285, P5, T-922, S-283): the owner or an admin gives
// the league's own words for its site: a one-line description under its name on its home,
// an About page, a Rules page and one contact link shown with its contact email. Each is
// optional: a box left empty is none, and an empty About or Rules leaves no page in the
// menu. Plain text only, paragraphs and line breaks; the pages show it escaped, never as
// HTML. Not in an archived or suspended league (U-9: read-only). The save names the
// version it started from (T-46). Kept in four columns of `leagues` (0054).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueTextsChanged } from '../events.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeagueTexts, LeaguesTx } from '../ports.ts';

export type SetLeagueTextsError = { readonly code: 'changed-since-read' };

/** The longest each text may be, in characters: the same as the table's checks (0054). */
export const leagueTextLimits = {
  description: 200,
  about: 8000,
  rules: 8000,
  contactLink: 500,
} as const satisfies Readonly<Record<keyof LeagueTexts, number>>;

const textKeys = ['description', 'about', 'rules', 'contactLink'] as const;

/** Text as typed, with "\r\n" kept as "\n" and no spaces around it; empty is none. */
const kept = (value: string): string | null => {
  const text = value.replace(/\r\n?/g, '\n').trim();
  return text.length === 0 ? null : text;
};

/** Paragraphs: any letters, tabs and line breaks, but no other control character. */
const paragraphs = (max: number) =>
  z
    .string()
    .transform(kept)
    .refine((text) => text === null || text.length <= max, { message: 'too long' })
    .refine((text) => text === null || !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(text), {
      message: 'a character that is not text',
    });

/** One line: no line break or other control character. */
const oneLine = (max: number) =>
  z
    .string()
    .transform(kept)
    .refine((text) => text === null || text.length <= max, { message: 'too long' })
    .refine((text) => text === null || !/[\u0000-\u001f\u007f]/.test(text), {
      message: 'one line only',
    });

/** One web address of the open web, http or https, with no spaces. */
const webAddress = z
  .string()
  .transform(kept)
  .refine(
    (text) =>
      text === null ||
      (text.length <= leagueTextLimits.contactLink && /^https?:\/\/[^\s]+$/i.test(text)),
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

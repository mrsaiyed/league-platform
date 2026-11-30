// A team's name or short name another team of the season already has (step 2.170, 2.106
// audit M10): the refusal names the team it clashes with ("Another team this season is
// already called Lions."), on the box the admin typed. Someone who typed only a name, whose
// short name was made from it, is told about the name, not a short name they never saw.
import { t } from '../../server/messages.ts';
import { shortNameFrom, type Fields } from './form-input.ts';

/** Another team of the season, as the Teams screens read it. */
export type OtherTeam = { readonly id: string; readonly slug: string; readonly name: string };

/** The box a clash is about and the sentence said beside it. */
export type Taken = { readonly box: 'name' | 'shortName'; readonly why: string };

const takenCodes: ReadonlySet<string> = new Set(['team-name-taken', 'team-short-name-taken']);

/** Whether a refusal's code is one of a taken name or short name. */
export const isTaken = (code: string) => takenCodes.has(code);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * What to say about a taken name or short name, from what was typed and the season's other
 * teams (`selfId`, the team being changed, left out). Undefined for any other refusal.
 * With the other teams unread (`others` undefined), the typed name or short name is named.
 */
export function takenRefusal(
  code: string,
  typed: Fields,
  others: readonly OtherTeam[] | undefined,
  selfId?: string,
): Taken | undefined {
  if (!isTaken(code)) return undefined;
  const name = (typed['name'] ?? '').trim();
  const typedShort = (typed['shortName'] ?? '').trim().toLowerCase();
  const shortName = typedShort === '' ? shortNameFrom(name) : typedShort;
  const rest = (others ?? []).filter((other) => other.id !== selfId);
  const sameName = rest.find((other) => same(other.name, name));
  if (sameName !== undefined) {
    return { box: 'name', why: t('adminTeams.taken.name', { name: sameName.name }) };
  }
  if (code === 'team-name-taken') {
    return { box: 'name', why: t('adminTeams.taken.name', { name }) };
  }
  return {
    box: 'shortName',
    why: t(typedShort === '' ? 'adminTeams.taken.madeShortName' : 'adminTeams.taken.shortName', {
      shortName,
    }),
  };
}

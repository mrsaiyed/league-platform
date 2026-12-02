// The sentence a refused People form says beside its button (step 2.50; named, step 2.155
// part 5): the command's own words when the message file has them, else the general ones.
import { catalogs } from '@srleagues/site';
import { t, type TextKey } from '../../server/messages.ts';
import { nameBeforeStop } from '../list-forms/index.ts';

/** The sentence for a refusal: the command's own when the message file has one. */
export function peopleRefusalText(command: string, code: string, name?: string): string {
  const english = catalogs['en'] ?? {};
  // "Not saved" is never the word for a removal, and a removal refused names who (step 2.155).
  const lead =
    command !== 'remove_person'
      ? 'adminPeople.refused'
      : name === undefined || name === ''
        ? 'adminPeople.notRemoved'
        : 'adminPeople.notRemovedNamed';
  const problem = [`error.people.${command}.${code}`, `error.${code}`].find((key) =>
    Object.hasOwn(english, key),
  );
  return t(lead, {
    name: nameBeforeStop(name ?? ''),
    problem: t((problem ?? 'error.unknown') as TextKey),
  });
}

/**
 * "Put them back" refused (a one-time notice, `notPutBack.<code>`): "Not put back: <name>.
 * <why>", the name read from the bin listing, never the form; "Not put back. <why>" when
 * the bin no longer lists them. Undefined for any other notice.
 */
export function notPutBackText(said: string, name: string | undefined): string | undefined {
  if (!said.startsWith('notPutBack.')) return undefined;
  const problem =
    said === 'notPutBack.person-profile-taken'
      ? t('error.leagues.restore_person.person-profile-taken')
      : said === 'notPutBack.league-archived' || said === 'notPutBack.league-suspended'
        ? // An archived or suspended league (step 2.167): said by its state.
          t(
            said === 'notPutBack.league-archived'
              ? 'error.league-archived'
              : 'error.league-suspended',
          )
        : t('error.leagues.restore_person.person-not-found');
  return name === undefined || name === ''
    ? t('adminPeople.putBack.notPutBack', { problem })
    : t('adminPeople.putBack.notPutBackNamed', { name: nameBeforeStop(name), problem });
}

/**
 * "Erase this person" refused (step 2.114): the codes the command really answers, a lost
 * permission's being `not-allowed` (define-command.ts), and `already-erased` for a second
 * erasure (a double click, a second tab, T-550).
 */
export function erasureRefusalText(code: string): string {
  switch (code) {
    case 'not-confirmed':
    case 'invalid-input':
      return t('adminPeople.erase.refused.not-confirmed');
    case 'not-allowed':
      return t('adminPeople.erase.refused.forbidden');
    case 'already-erased':
      return t('adminPeople.erase.refused.already-erased');
    // An archived or suspended league (step 2.167): said by its state.
    case 'league-archived':
    case 'league-suspended':
      return t(`error.${code}`);
    case 'person-not-found':
      return t('adminPeople.erase.refused.person-not-found');
    default:
      return t('adminPeople.erase.refused.other');
  }
}

/**
 * A walk-up's review refused (step 2.71; S-45, S-261): "Not confirmed. <why>" or "Not sent
 * to the bin. <why>", the command's own words when the message file has them.
 */
export function tableReviewRefusalText(
  command: 'review_table_player' | 'bin_table_player',
  code: string,
): string {
  const english = catalogs['en'] ?? {};
  const problem = [`error.teams.${command}.${code}`, `error.${code}`].find((key) =>
    Object.hasOwn(english, key),
  );
  return t(
    command === 'bin_table_player'
      ? 'adminPeople.tableReview.notBinned'
      : 'adminPeople.tableReview.notSaved',
    { problem: t((problem ?? 'error.unknown') as TextKey) },
  );
}

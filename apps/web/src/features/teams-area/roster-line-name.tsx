// A roster line's name on Admin → Teams (step 2.50; step 2.71): the name, or "#12" for a
// player added at the scorer's table with no name, never a blank line; the way to their
// record in People when it is open; then "to review" while they wait for an admin (S-6).
import type { ReactNode } from 'react';
import { t } from '../../server/messages.ts';
import { rosterName } from './roster-name.ts';

export function RosterLineName({
  line,
  href,
  between,
}: {
  readonly line: {
    readonly firstName: string;
    readonly lastName: string;
    readonly jerseyNumber: string | null;
    readonly needsReview?: boolean | undefined;
  };
  /** The person's record in People, for a role it is open to. */
  readonly href: string | undefined;
  /** What stands between the name and the review mark ("Show as: initials"). */
  readonly between?: ReactNode;
}) {
  const name = rosterName(line);
  return (
    <>
      <strong dir="auto">{href === undefined ? name : <a href={href}>{name}</a>}</strong>
      {between}
      {line.needsReview === true ? (
        <span data-flag="review"> {t('adminTeams.roster.toReview')}</span>
      ) : null}
    </>
  );
}

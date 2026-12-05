// The short row at the top of a team's page (step 2.184): each part is a plain link, and
// the one shown is marked for everyone (aria-current), so it works with scripts off.
import { t, type TextKey } from '../../server/messages.ts';
import { teamParts, type TeamPart } from './team-parts.ts';

export function TeamPartsNav({
  open,
  hrefs,
}: {
  /** The part shown now. */
  readonly open: TeamPart;
  /** Each part's own address. */
  readonly hrefs: (part: TeamPart) => string;
}) {
  return (
    <nav className="admin-team-parts" aria-label={t('adminTeams.part.label')}>
      <ul>
        {teamParts.map((part) => (
          <li key={part}>
            <a
              href={hrefs(part)}
              aria-current={open === part ? 'page' : undefined}
              data-team-part={part}
            >
              {t(`adminTeams.part.${part}` as TextKey)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

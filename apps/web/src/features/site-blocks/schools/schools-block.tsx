// The schools (or clubs) grid (step 2.319, S-324): a card per team of the season with its
// initials badge in the team's color, grouped by division, each a link to the team's page.
// Drawn from the tables the standings read (the same teams, the same addresses, made by the
// address helper there): no people and no children. Nothing is drawn with no teams.
import type { BlockOptions } from '@srleagues/contracts';
import { Section, safeColor } from '@srleagues/ui';
import type { CSSProperties } from 'react';
import { t } from '../../../server/messages.ts';
import type { HomeBlockData } from '../block-data.ts';

/** Up to two letters: the first of the first two words, or the first two letters of one. */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((w) => w !== '');
  const letters = (text: string) => Array.from(text);
  const first = words[0];
  if (first === undefined) return '';
  const second = words[1];
  const marks =
    second === undefined
      ? letters(first).slice(0, 2)
      : [letters(first)[0] ?? '', letters(second)[0] ?? ''];
  return marks.join('').toLocaleUpperCase();
}

/** White letters on a dark color, dark on a light one (the usual brightness rule). */
function inkOn(color: string): string {
  const n = Number.parseInt(color.slice(1), 16);
  const brightness = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return brightness > 160 ? '#1c2633' : '#ffffff';
}

export function SchoolsBlock({
  options,
  data,
}: {
  readonly options: BlockOptions<'schools'>;
  readonly data: HomeBlockData;
}) {
  const groups = data.tables.filter((table) => table.rows.length > 0);
  if (groups.length === 0) return null;
  const named = groups.length > 1;
  return (
    <div data-block="schools">
      <Section
        title={options.title ?? t('home.schools')}
        kicker={t('home.schools.kicker')}
        more={{ href: data.hrefs.teams, label: t('home.seeTeams') }}
      >
        {groups.map((group) => (
          <div key={group.key} className="schools-group" data-division={group.key}>
            {named ? <h3 className="schools-division">{group.caption}</h3> : null}
            <ul className="schools-grid">
              {group.rows.map((row) => {
                const color = safeColor(row.color);
                const style: CSSProperties | undefined =
                  color === undefined
                    ? undefined
                    : ({ '--school-color': color, '--school-ink': inkOn(color) } as CSSProperties);
                const badge = (
                  <>
                    <span className="schools-badge" aria-hidden="true" style={style}>
                      {initialsOf(row.team)}
                    </span>
                    <span className="schools-name">{row.team}</span>
                  </>
                );
                return (
                  <li key={row.id} className="schools-card">
                    {row.href === undefined ? badge : <a href={row.href}>{badge}</a>}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Section>
    </div>
  );
}

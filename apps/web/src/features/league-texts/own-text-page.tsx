// A league's About or Rules page (step 2.285, S-283): the text its owner or an admin wrote
// in League settings → Your site, as paragraphs of plain text, escaped. A league that has
// not written it has no such page (and no menu entry): its address is "not found".
import { PageHead } from '@srleagues/ui';
import { notFound } from 'next/navigation';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import type { OwnTextPage } from '../shell/index.ts';
import { paragraphsOf } from './paragraphs.ts';

const titles = { about: 'nav.about', rules: 'nav.rules' } as const;

export async function OwnTextPageView({
  league,
  page,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly page: OwnTextPage;
}) {
  const view = await loadLeaguePage(league, 'site');
  const { id, slug } = view.context.league;
  // The request's one read of the site, as the menu's (T-922): the two never disagree.
  const { texts } = await siteOfThisRequest(id, slug);
  const paragraphs = paragraphsOf(texts?.[page]);
  if (paragraphs.length === 0) return notFound();
  return (
    <main>
      <PageHead title={t(titles[page])} />
      <div className="league-own-text" data-own-text={page} dir="auto">
        {paragraphs.map((lines, n) => (
          <p key={n}>
            {lines.map((line, k) => (
              <span key={k}>
                {k > 0 ? <br /> : null}
                {line}
              </span>
            ))}
          </p>
        ))}
      </div>
    </main>
  );
}

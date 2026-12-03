import type { ReactNode } from 'react';
import { AwardsPage } from '../../../../features/awards-pages/index.ts';
import { HomePage } from '../../../../features/schedule-pages/index.ts';
import type { LeagueRouteProps } from '../../../../features/shell/index.ts';
import { FramedBlocks } from '../../../../features/site-blocks/index.ts';
import { EditSitePage, type Mirror } from '../../../../features/site-editor/index.ts';

/** Next.js's "not found", thrown by a page with nothing to show (no season, awards off). */
const notFoundDigest = 'NEXT_HTTP_ERROR_FALLBACK;404';

/** A page drawn for the mirror, or null where the page itself would say "not found". */
async function drawnOrNull(draw: (drew: () => void) => Promise<ReactNode>): Promise<ReactNode> {
  // A page with nothing to draw from (no season yet) answers without its blocks: null then.
  let blocksDrawn = false;
  try {
    const page = await draw(() => {
      blocksDrawn = true;
    });
    return blocksDrawn ? page : null;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'digest' in error) {
      if (error.digest === notFoundDigest) return null;
    }
    throw error;
  }
}

/**
 * Admin → Edit site (step 2.308). The league's real pages are read by their own features
 * and the blocks drawn by site-blocks: they meet the editor here, so none imports another.
 * Home and Awards are drawn from real data; the standings and a team's page show their
 * blocks by name in this first cut.
 */
export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  const mirror: Mirror = async (page, document, frame) => {
    switch (page) {
      case 'home':
        return drawnOrNull((drew) =>
          HomePage({
            league,
            search: {},
            yourTeam: null,
            document,
            draw: (_published, data) => {
              drew();
              return (
                <div className="site-wide edit-site-mirror">
                  <FramedBlocks page="home" document={document} data={data} frame={frame} />
                </div>
              );
            },
          }),
        );
      case 'awards':
        return drawnOrNull((drew) =>
          AwardsPage({
            league,
            search: {},
            mirrored: true,
            document,
            draw: (_published, data) => {
              drew();
              return <FramedBlocks page="awards" document={document} data={data} frame={frame} />;
            },
          }),
        );
      default:
        return null;
    }
  };
  return <EditSitePage league={league} search={await searchParams} mirror={mirror} />;
}

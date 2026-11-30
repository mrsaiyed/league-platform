import { UploadCopyPage } from '../../../../../features/tracker/index.ts';

// Its title is the league layout's (page-title.ts), with the league's name after it.
type UploadRouteProps = {
  readonly params: Promise<{ readonly league: string; readonly game: string }>;
};

/** The upload of a copy of a game (step 2.70): features/tracker/upload-copy-page.tsx. */
export default async function Page({ params }: UploadRouteProps) {
  const { league, game } = await params;
  return <UploadCopyPage league={league} game={game} />;
}

// A kept logo's address (step 2.274, S-241, T-836): `/{league}/logos/{logoId}`, built by
// the address helper (leagueUrl 'logo'). It answers the PNG only when the league's pages
// would be shown to this person (the gate's own answer for a league page) and the logo is
// one of this league's: another league's logo, a removed one, an id of the wrong shape and
// a league hidden from this person are the one same "not found". A logo's row never
// changes (a new logo has a new id), so the answer is kept for a year: by any cache when
// no one is signed in (a visitor may see the league), by the browser only otherwise. It
// is always `image/png` with `nosniff`, so no browser reads it as anything else, and it
// may never be framed or run script (its own Content-Security-Policy).
import type { LogoRecord } from '@srleagues/core';
import { isDatabaseId } from './database-id.ts';

/** What the logos' address and the pages that show logos read. */
export type LogosPorts = {
  /** The PNG of this league's logo with that id, or undefined. */
  readonly logoFile: (leagueId: string, logoId: string) => Promise<Uint8Array | undefined>;
  /** Every logo the league keeps (its own has team null), without the files. */
  readonly logosOf: (leagueId: string) => Promise<readonly LogoRecord[]>;
};

/** Whom the league's pages are shown to for this request, or null when they are not. */
export type LogoViewer = { readonly leagueId: string; readonly signedIn: boolean } | null;

const yearInSeconds = 31536000;

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** The answer of `GET /{league}/logos/{logoId}`. */
export async function logoAnswer(
  viewer: LogoViewer,
  logoId: string,
  ports: Pick<LogosPorts, 'logoFile'>,
): Promise<Response> {
  if (viewer === null || !isDatabaseId(logoId)) return notFound();
  const png = await ports.logoFile(viewer.leagueId, logoId.toLowerCase());
  if (png === undefined) return notFound();
  return new Response(new Blob([new Uint8Array(png)]), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(png.length),
      'Cache-Control': `${viewer.signedIn ? 'private' : 'public'}, max-age=${yearInSeconds}, immutable`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
    },
  });
}

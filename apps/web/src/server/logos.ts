// A kept logo's address (step 2.274, S-241, T-836): `/{league}/logos/{logoId}`, built by
// the address helper (leagueUrl 'logo'). It answers the PNG only when the league's pages
// would be shown to this person (the gate's own answer for a league page) and the logo is
// one of this league's: another league's logo, a removed one, an id of the wrong shape and
// a league hidden from this person are the one same "not found". A logo's row never
// changes (a new logo has a new id), so the answer is kept for a year: by any cache when
// no one is signed in (a visitor may see the league), by the browser only otherwise. It
// is always `image/png` with `nosniff`, so no browser reads it as anything else, and it
// may never be framed or run script: its Content-Security-Policy allows nothing. That
// policy is put on the answer by proxy.ts (isLogoAddress), not here alone: Next.js keeps
// the proxy's header of a name over the route's, so the page policy would otherwise win.
import {
  leagueUrl,
  type CommandDeps,
  type LeaguesTx,
  type LogoRecord,
  type LogosTx,
  type TeamsTx,
} from '@srleagues/core';
import { isDatabaseId } from './database-id.ts';

/** What the four logo commands run in: a team's and the league's stores, and the logos'. */
export type LogoCommandsTx = TeamsTx & LeaguesTx & LogosTx;

/** What the logos' address and the pages that show logos read, and the forms run. */
export type LogosPorts = {
  /**
   * The logo commands' transaction (teams.set_logo, teams.remove_logo, leagues.set_logo,
   * leagues.remove_logo); null where no logo can be kept (the made-up stand-in).
   */
  readonly deps: CommandDeps<LogoCommandsTx> | null;
  /** The PNG of this league's logo with that id, or undefined. */
  readonly logoFile: (leagueId: string, logoId: string) => Promise<Uint8Array | undefined>;
  /** Every logo the league keeps (its own has team null), without the files. */
  readonly logosOf: (leagueId: string) => Promise<readonly LogoRecord[]>;
  /**
   * The league's own logo alone, or undefined: what every page's header draws, so a page
   * view reads one row, not every team logo of every season (step 2.216 fix, M4).
   */
  readonly crestOf: (leagueId: string) => Promise<LogoRecord | undefined>;
};

/** Whom the league's pages are shown to for this request, or null when they are not. */
export type LogoViewer = { readonly leagueId: string; readonly signedIn: boolean } | null;

const yearInSeconds = 31536000;

/** A logo answer's Content-Security-Policy: nothing is loaded, framed or run. */
export const logoContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'; sandbox";

/**
 * Whether an address (its path, still as it came) is of the logo kind, `/{league}/logos/{id}`
 * (leagueUrl 'logo'): the proxy gives it the logo's policy instead of the page policy.
 */
export const isLogoAddress = (pathname: string): boolean =>
  /^\/[^/]+\/logos\/[^/]+$/.test(pathname);

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'private, no-store',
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
      'Content-Security-Policy': logoContentSecurityPolicy,
    },
  });
}

/** Where the pages find a league's kept logos: the crest, and each team's, or null. */
export type LogoAddresses = {
  readonly crest: string | null;
  readonly ofTeam: (teamId: string) => string | null;
};

/** The addresses of the league's kept logos, each built by the address helper (T-34). */
/** The address of the league's own logo, the crest read alone (`crestOf`), or null. */
export function crestAddress(
  league: Parameters<typeof leagueUrl>[0],
  crest: LogoRecord | undefined,
): string | null {
  return crest === undefined ? null : logoAddresses(league, [crest]).crest;
}

export function logoAddresses(
  league: Parameters<typeof leagueUrl>[0],
  logos: readonly LogoRecord[],
): LogoAddresses {
  const address = (logo: LogoRecord) => leagueUrl(league, 'logo', { logo: logo.id });
  const crest = logos.find((logo) => logo.teamId === null);
  const teams = new Map(
    logos.flatMap((logo) => (logo.teamId === null ? [] : [[logo.teamId, address(logo)] as const])),
  );
  return {
    crest: crest === undefined ? null : address(crest),
    ofTeam: (teamId) => teams.get(teamId.toLowerCase()) ?? null,
  };
}

// A season's sponsors as the public site lists them (step 2.283): each by name, its link
// (http or https only, opened in a new tab with `rel="noopener"`), and its tier's words.
import { sponsorLinkPattern } from '@srleagues/core';
import type { PublicSponsor } from '../../server/sponsors.ts';
import { t } from '../../server/messages.ts';

/** The sponsor's own address when it is a web one; any other is drawn as no link. */
export function safeSponsorLink(link: string | null): string | undefined {
  if (link === null) return undefined;
  return sponsorLinkPattern.test(link) ? link : undefined;
}

function tierText(sponsor: PublicSponsor): string {
  return sponsor.divisionName === null
    ? sponsor.tier
    : t('sponsors.ofDivision', { tier: sponsor.tier, division: sponsor.divisionName });
}

export function SponsorList({
  sponsors,
  place,
}: {
  readonly sponsors: readonly PublicSponsor[];
  /** Where it is drawn: the home's short list or the sponsors page. */
  readonly place: 'home' | 'page';
}) {
  return (
    <ul className="sponsor-list" data-sponsors={place}>
      {sponsors.map((sponsor, index) => {
        const link = safeSponsorLink(sponsor.link);
        return (
          <li key={`${sponsor.name}-${index}`} className="sponsor-item" data-sponsor="">
            {link === undefined ? (
              <span className="sponsor-name" dir="auto">
                {sponsor.name}
              </span>
            ) : (
              <a
                className="sponsor-name"
                dir="auto"
                href={link}
                target="_blank"
                rel="sponsored noopener noreferrer"
              >
                {sponsor.name}
              </a>
            )}{' '}
            <span className="sponsor-tier" dir="auto">
              {tierText(sponsor)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

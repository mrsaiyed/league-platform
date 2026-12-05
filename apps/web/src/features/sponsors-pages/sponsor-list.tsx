// A season's sponsors as the public site lists them (step 2.283): each by name, its link
// (http or https only, opened in a new tab with `rel="noopener"`), and its tier's words.
// Since 2.316 fix 1 each is a card (name above, tier below) in a row of cards, as the old
// site's "presented by" tiles, never a bulleted list. Since 2.323 (S-328) a sponsor's
// logo, when it keeps one, is drawn beside its name (inside its link when it has one); the
// name stays as the picture's text, so the picture itself is not read out again (alt "").
import { sponsorLinkPattern } from '@srleagues/core';
import type { ShownSponsor } from '../../server/sponsors.ts';
import { t } from '../../server/messages.ts';

/** The sponsor's own address when it is a web one; any other is drawn as no link. */
export function safeSponsorLink(link: string | null): string | undefined {
  if (link === null) return undefined;
  return sponsorLinkPattern.test(link) ? link : undefined;
}

function tierText(sponsor: ShownSponsor): string {
  return sponsor.divisionName === null
    ? sponsor.tier
    : t('sponsors.ofDivision', { tier: sponsor.tier, division: sponsor.divisionName });
}

export function SponsorList({
  sponsors,
  place,
}: {
  readonly sponsors: readonly ShownSponsor[];
  /** Where it is drawn: the home's short list or the sponsors page. */
  readonly place: 'home' | 'page';
}) {
  return (
    <ul className="sponsor-list sponsor-cards" data-sponsors={place}>
      {sponsors.map((sponsor, index) => {
        const link = safeSponsorLink(sponsor.link);
        const logo =
          sponsor.logo === null ? null : (
            <img
              className="sponsor-logo"
              src={sponsor.logo}
              alt=""
              width={48}
              height={48}
              loading="lazy"
              data-sponsor-logo=""
            />
          );
        return (
          <li
            key={`${sponsor.name}-${index}`}
            className="sponsor-item sponsor-card"
            data-sponsor=""
          >
            {link === undefined ? (
              <span className="sponsor-name" dir="auto">
                {logo}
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
                {logo}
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

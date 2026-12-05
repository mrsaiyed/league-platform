// League settings → Your site → Sponsors (step 2.283): each current season's sponsors (one
// season per program, T3 §12), then each past season that has sponsors (fix 1), each with
// boxes to change its name, tier, link and division ("The whole season" or one), a
// "Remove" with a tick, and "Move up" / "Move down"; then "Add a sponsor". It works with
// no script in the page, and a refused save keeps what was typed (ListForm). Since step
// 2.323 (S-328) each sponsor's form has a logo box too, as a team's (the picture is redrawn
// in the browser as a PNG at most 256 pixels a side), with "Remove logo" when one is kept.
import { randomUUID } from 'node:crypto';
import {
  allows,
  leagueScope,
  readSponsors,
  sponsorLinkMax,
  sponsorNameMax,
  sponsorTierMax,
  type SponsorsView,
} from '@srleagues/core';
import { leagueUrl } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import type { SponsorSeason } from '../../server/sponsors.ts';
import { ListForm } from '../list-forms/index.ts';
import {
  addSponsorAction,
  moveSponsorAction,
  removeSponsorAction,
  removeSponsorLogoAction,
  updateSponsorAction,
} from './sponsors-actions.ts';
import { settingAddress } from './section-address.ts';
import { sponsorsPlace } from './sponsors-place.ts';
import { sponsorsShown } from './sponsors-shown.ts';

type LeaguePageView = Awaited<ReturnType<typeof loadLeaguePage>>;

type League = Parameters<typeof leagueUrl>[0] & { readonly slug: string };

/** One season and its sponsors, as the session's person may read them. */
export type SponsorsBlock = { readonly season: SponsorSeason; readonly view: SponsorsView };

/**
 * What the panel shows: undefined when the person may not read sponsors (no block read). A
 * league with no season has no read to refuse, so there the person's own right decides: the
 * reads need `content.edit` over the whole league (2.299 review, Low 2).
 */
export async function sponsorsBlocksOf(
  view: LeaguePageView,
): Promise<readonly SponsorsBlock[] | undefined> {
  const ports = await webPorts();
  const { sponsors } = ports;
  if (sponsors.deps === null) return undefined;
  const context = commandContextOf(view.context);
  const seasons = await sponsors.sponsorSeasonsOf(view.context.league.id);
  const blocks: SponsorsBlock[] = [];
  let refused = false;
  for (const season of seasons) {
    const read = await readSponsors(context, { seasonId: season.id }, sponsors.deps);
    if (read.ok) blocks.push({ season, view: read.value });
    else refused = true;
  }
  const holder = seasons.length === 0 ? await ports.accessOf(context) : undefined;
  return sponsorsShown({
    seasons: seasons.length,
    mayEditLeagueWide: holder !== undefined && allows(holder, 'content.edit', leagueScope),
    blocks,
    refused,
  });
}

type Divisions = SponsorSeason['divisions'];

const boxes = (
  values: {
    readonly tier: string;
    readonly name: string;
    readonly link: string;
    readonly division: string;
  },
  divisions: Divisions,
) => [
  {
    kind: 'text' as const,
    name: 'name',
    label: t('adminSettings.sponsors.name'),
    value: values.name,
    required: true,
    maxLength: sponsorNameMax,
  },
  {
    kind: 'text' as const,
    name: 'tier',
    label: t('adminSettings.sponsors.tier'),
    value: values.tier,
    required: true,
    maxLength: sponsorTierMax,
  },
  {
    kind: 'url' as const,
    name: 'link',
    label: t('adminSettings.sponsors.link'),
    value: values.link,
    maxLength: sponsorLinkMax,
    help: t('adminSettings.sponsors.linkHelp'),
  },
  // The division a sponsor is of: only where the season has divisions.
  ...(divisions.length === 0
    ? []
    : [
        {
          kind: 'select' as const,
          name: 'division',
          label: t('adminSettings.sponsors.division'),
          value: values.division,
          required: false,
          options: [
            { value: '', label: t('adminSettings.sponsors.wholeSeason') },
            ...divisions.map((d) => ({ value: d.id, label: d.name })),
          ],
        },
      ]),
];

/** A sponsor's logo box (step 2.323): optional, its kept logo drawn above it. */
const logoBox = (
  league: League,
  sponsor: { readonly name: string; readonly logoId: string | null },
) => ({
  kind: 'logo' as const,
  name: 'logo',
  label: t('adminSettings.sponsors.logo'),
  hint: t('adminSettings.sponsors.logoHint'),
  required: false,
  current:
    sponsor.logoId === null
      ? null
      : {
          src: leagueUrl(league, 'logo', { logo: sponsor.logoId }),
          alt: t('adminSettings.sponsors.logoCurrent', { name: sponsor.name }),
        },
  ready: t('adminSettings.sponsors.logoReady'),
  unreadable: t('adminSettings.sponsors.logoUnreadable'),
  tooBig: t('adminSettings.sponsors.logoTooBig'),
});

export function SponsorsPanel({
  league,
  blocks,
  mayChange,
  said,
}: {
  readonly league: League;
  readonly blocks: readonly SponsorsBlock[];
  /** Whether the league may be changed now (not archived or suspended, U-9). */
  readonly mayChange: boolean;
  /** Whether the last change here was saved ("Saved" beside the heading). */
  readonly said: boolean;
}) {
  const address = settingAddress(league, 'league', 'site');
  const several = blocks.length > 1;
  return (
    <section
      className="staff-panel settings-sponsors"
      id={sponsorsPlace}
      aria-labelledby="sponsors-title"
    >
      <h2 id="sponsors-title">{t('adminSettings.sponsors.title')}</h2>
      <p>{t('adminSettings.sponsors.intro')}</p>
      {said ? (
        <p role="status" data-said="saved">
          {t('adminSettings.sponsors.saved')}
        </p>
      ) : null}
      {mayChange ? null : <p>{t('adminSettings.profile.readOnly')}</p>}
      {blocks.length === 0 ? <p>{t('adminSettings.sponsors.noSeason')}</p> : null}
      {blocks.map(({ season, view }) => {
        const changing = mayChange && view.mayEdit;
        const last = view.sponsors.length - 1;
        return (
          <div key={season.id} className="settings-sponsors-season" data-sponsors-season="">
            <h3 dir="auto">
              {several && season.programName !== ''
                ? t('adminSettings.sponsors.seasonOfProgram', {
                    season: season.name,
                    program: season.programName,
                  })
                : season.name}
            </h3>
            {view.sponsors.length === 0 ? <p>{t('adminSettings.sponsors.none')}</p> : null}
            <ol className="settings-sponsors-list">
              {view.sponsors.map((sponsor, place) => (
                <li key={sponsor.id} data-sponsor-row={sponsor.id}>
                  {changing ? (
                    <>
                      <ListForm
                        action={updateSponsorAction}
                        permalink={address}
                        hidden={{
                          league: league.slug,
                          sponsor: sponsor.id,
                          version: String(sponsor.version),
                          [requestTokenField]: randomUUID(),
                        }}
                        name={`sponsor-${sponsor.id}`}
                        label={t('adminSettings.sponsors.change', { name: sponsor.name })}
                        button={t('adminSettings.sponsors.save')}
                        fields={[
                          ...boxes(
                            {
                              name: sponsor.name,
                              tier: sponsor.tier,
                              link: sponsor.link ?? '',
                              division: sponsor.divisionId ?? '',
                            },
                            season.divisions,
                          ),
                          logoBox(league, sponsor),
                        ]}
                      />
                      {sponsor.logoId === null ? null : (
                        <ListForm
                          action={removeSponsorLogoAction}
                          permalink={address}
                          hidden={{
                            league: league.slug,
                            sponsor: sponsor.id,
                            [requestTokenField]: randomUUID(),
                          }}
                          name={`sponsor-logo-remove-${sponsor.id}`}
                          label={t('adminSettings.sponsors.logoRemoveOf', { name: sponsor.name })}
                          button={t('adminSettings.sponsors.logoRemove')}
                          kind="quiet"
                        />
                      )}
                      {(['up', 'down'] as const)
                        .filter((way) => (way === 'up' ? place > 0 : place < last))
                        .map((way) => (
                          <ListForm
                            key={way}
                            action={moveSponsorAction}
                            permalink={address}
                            hidden={{
                              league: league.slug,
                              sponsor: sponsor.id,
                              direction: way,
                              version: String(sponsor.version),
                              [requestTokenField]: randomUUID(),
                            }}
                            name={`sponsor-move-${way}-${sponsor.id}`}
                            label={t(
                              way === 'up'
                                ? 'adminSettings.sponsors.moveUpOf'
                                : 'adminSettings.sponsors.moveDownOf',
                              { name: sponsor.name },
                            )}
                            button={t(
                              way === 'up'
                                ? 'adminSettings.sponsors.moveUp'
                                : 'adminSettings.sponsors.moveDown',
                            )}
                            kind="quiet"
                          />
                        ))}
                      <ListForm
                        action={removeSponsorAction}
                        permalink={address}
                        hidden={{
                          league: league.slug,
                          sponsor: sponsor.id,
                          version: String(sponsor.version),
                          [requestTokenField]: randomUUID(),
                        }}
                        name={`sponsor-remove-${sponsor.id}`}
                        label={t('adminSettings.sponsors.removeOf', { name: sponsor.name })}
                        button={t('adminSettings.sponsors.remove')}
                        confirm={t('adminSettings.sponsors.removeConfirm', { name: sponsor.name })}
                        kind="danger"
                      />
                    </>
                  ) : (
                    <p dir="auto">
                      {sponsor.name}, {sponsor.tier}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            {changing ? (
              <ListForm
                action={addSponsorAction}
                permalink={address}
                hidden={{
                  league: league.slug,
                  season: season.id,
                  [requestTokenField]: randomUUID(),
                }}
                name={`sponsor-add-${season.id}`}
                label={t('adminSettings.sponsors.add')}
                button={t('adminSettings.sponsors.add')}
                fields={boxes({ name: '', tier: '', link: '', division: '' }, season.divisions)}
              />
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

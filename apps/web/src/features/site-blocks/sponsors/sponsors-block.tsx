// The season's sponsors (step 2.307), as today: nothing while the season has none. A block
// may keep to some tiers (part c), named by the tier's words; nothing when none is left.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { SponsorList } from '../../sponsors-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function SponsorsBlock({
  options,
  data,
}: {
  readonly options: BlockOptions<'sponsors'>;
  readonly data: HomeBlockData;
}) {
  const tiers = options.tiers;
  const sponsors =
    tiers === undefined ? data.sponsors : data.sponsors.filter((s) => tiers.includes(s.tier));
  if (sponsors.length === 0) return null;
  return (
    <Section
      title={t('home.sponsors')}
      kicker={t('home.sponsors.kicker')}
      more={{ href: data.hrefs.sponsors, label: t('home.allSponsors') }}
    >
      <SponsorList sponsors={sponsors} place="home" />
    </Section>
  );
}

// The season's sponsors (step 2.307), as today: nothing while the season has none.
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { SponsorList } from '../../sponsors-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function SponsorsBlock({ data }: { readonly data: HomeBlockData }) {
  if (data.sponsors.length === 0) return null;
  return (
    <Section
      title={t('home.sponsors')}
      kicker={t('home.sponsors.kicker')}
      more={{ href: data.hrefs.sponsors, label: t('home.allSponsors') }}
    >
      <SponsorList sponsors={data.sponsors} place="home" />
    </Section>
  );
}

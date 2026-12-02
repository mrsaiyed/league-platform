// The band near the foot that invites a visitor to see the teams (step 2.307), as today.
import { CallBand } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import type { HomeBlockData } from '../block-data.ts';

export function CallBandBlock({ data }: { readonly data: HomeBlockData }) {
  return (
    <CallBand
      title={t('home.call.title')}
      text={t('home.call.text')}
      action={{ href: data.hrefs.teams, label: t('home.call.action') }}
    />
  );
}

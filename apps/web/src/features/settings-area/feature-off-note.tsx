// A part switched off in League settings → Features (step 2.174, P4 §6, S-331): its admin
// screen says so, that what it holds is kept, and links to the switch. Words in the message
// files (`adminSettings.featureOff.<part>`, T-187).
import { t, type TextKey } from '../../server/messages.ts';

/** The parts whose admin screens carry the note, each with its switch's row in Features. */
export const featureOffRows = {
  awards: 'awards-page',
  liveStats: 'live-stats',
  sponsors: 'sponsors-page',
} as const;
export type FeatureOffPart = keyof typeof featureOffRows;

export function FeatureOffNote({
  part,
  href,
}: {
  readonly part: FeatureOffPart;
  /** The switch's own page in Features (settingAddress), or undefined for who cannot open it. */
  readonly href: string | undefined;
}) {
  return (
    <p className="ui-notice" data-kind="info" data-feature-off={part}>
      {t(`adminSettings.featureOff.${part}` as TextKey)}{' '}
      {href === undefined ? null : <a href={href}>{t('adminSettings.featureOff.switchOn')}</a>}
    </p>
  );
}

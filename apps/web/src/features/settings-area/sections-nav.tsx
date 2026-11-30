// The list of the six settings sections (step 2.267, design 2.270 §4, picture 3): the top of
// League settings, and beside a section's own page on a wide screen. Each row is a link to
// the section's own page, with its few-word hint and, where there is one, its main value.
import { sectionAnchor, settingsSections, type SettingsSection } from './settings-sections.ts';

/** A section's main value in a few words, shown in the list without opening it. */
export type SectionValues = Readonly<Partial<Record<SettingsSection, string | undefined>>>;

/** Privacy and public site's value: whether the league is published (none for other states). */
export const privacyValue = (status: string, say: (key: string) => string): SectionValues =>
  status === 'live' || status === 'draft' || status === 'archived'
    ? { privacy: say(`adminSettings.section.value.${status}`) }
    : {};

export function SectionsNav({
  hrefs,
  say,
  label,
  values = {},
  open,
}: {
  /** Each section's own page (section-address.ts). */
  readonly hrefs: Readonly<Record<SettingsSection, string>>;
  readonly say: (key: string) => string;
  /** The list's own name, for a screen reader. */
  readonly label: string;
  readonly values?: SectionValues;
  /** The section whose page this is, if any: marked as the current one. */
  readonly open?: SettingsSection | undefined;
}) {
  return (
    <nav className="settings-sections" aria-label={label}>
      <ul>
        {settingsSections.map((section) => (
          <li key={section} data-section={section}>
            <a href={hrefs[section]} aria-current={open === section ? 'page' : undefined}>
              <span className="settings-section-words">
                <span className="settings-section-name">
                  {say(`adminSettings.section.${section}`)}
                </span>
                <span className="settings-section-hint">
                  {say(`adminSettings.section.${section}.hint`)}
                </span>
              </span>
              {values[section] === undefined ? null : (
                <span className="settings-section-value">{values[section]}</span>
              )}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A section page's heading, under a link back to the list (shown on a phone only). */
export function SectionHeading({
  section,
  say,
  back,
}: {
  readonly section: SettingsSection;
  readonly say: (key: string) => string;
  /** The list's address. */
  readonly back: string;
}) {
  return (
    <div className="settings-section-head">
      <a className="settings-section-back" href={back}>
        {say('adminSettings.section.all')}
      </a>
      <h2 className="settings-section-title" id={sectionAnchor(section)} data-section={section}>
        {say(`adminSettings.section.${section}`)}
      </h2>
    </div>
  );
}

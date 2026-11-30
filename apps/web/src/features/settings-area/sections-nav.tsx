// The short list of the six settings sections (step 2.267, design §4), at the top of League
// settings and of Season settings: each a link, with its few-word hint, to the section on
// this page or on the other one. Step 2.269 adds each section's main value to its row.
import { sectionAnchor, settingsSections, type SettingsSection } from './settings-sections.ts';

export function SectionsNav({
  hrefs,
  say,
  label,
}: {
  /** Where each section is: an anchor on this page, or the other page's address. */
  readonly hrefs: Readonly<Record<SettingsSection, string>>;
  readonly say: (key: string) => string;
  /** The list's own name, for a screen reader. */
  readonly label: string;
}) {
  return (
    <nav className="settings-jump settings-sections" aria-label={label}>
      <ul>
        {settingsSections.map((section) => (
          <li key={section} data-section={section}>
            <a href={hrefs[section]}>
              <span className="settings-section-name">
                {say(`adminSettings.section.${section}`)}
              </span>
              <span className="settings-section-hint">
                {say(`adminSettings.section.${section}.hint`)}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A section's heading, with the anchor the list leads to. */
export function SectionHeading({
  section,
  say,
}: {
  readonly section: SettingsSection;
  readonly say: (key: string) => string;
}) {
  return (
    <h2 className="settings-section-title" id={sectionAnchor(section)} data-section={section}>
      {say(`adminSettings.section.${section}`)}
    </h2>
  );
}

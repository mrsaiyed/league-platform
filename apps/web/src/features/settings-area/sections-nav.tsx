// The list of the six settings sections (step 2.267, design 2.270 §4, picture 3): the top of
// League settings, and beside a section's own page on a wide screen. Each row is a link to
// the section's own page, with its few-word hint and, where there is one, its main value.
import type { ReactNode } from 'react';
import { SaidLine } from '../list-forms/index.ts';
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
  /** The list's address; none on a setting's own page, which leads back to its section. */
  readonly back?: string | undefined;
}) {
  return (
    <div className="settings-section-head">
      {back === undefined ? null : (
        <a className="settings-section-back" href={back}>
          {say('adminSettings.section.all')}
        </a>
      )}
      <h2 className="settings-section-title" id={sectionAnchor(section)} data-section={section}>
        {say(`adminSettings.section.${section}`)}
      </h2>
    </div>
  );
}

/** One setting's row in its section (step 2.267 part 3, T-822): its name and its value. */
export type SettingRow = {
  /** Its row key (settings-sections.ts), marked on the row. */
  readonly key: string;
  readonly name: string;
  /** Its current value in a few words. */
  readonly value?: string | undefined;
  /**
   * Its own form page; none for a row that has no page. A setting's row links to its page
   * even for an admin who may not change it: the page shows the form, disabled.
   */
  readonly href?: string | undefined;
  /** The row's own anchor, where a save comes back to. */
  readonly id?: string | undefined;
  /** "Saved: …", once, beside the row just saved. */
  readonly said?: string | undefined;
};

/** A few words of a value: a long one (a notice's text) is cut, whole words kept. */
export function fewWords(value: string, most = 40): string {
  if (value.length <= most) return value;
  const cut = value.slice(0, most);
  const space = cut.lastIndexOf(' ');
  return `${(space > most / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** A section's settings as rows; each opens its own short form page (plain links). */
export function SettingRows({
  rows,
  after,
}: {
  readonly rows: readonly SettingRow[];
  /** Rows of another kind that follow in the same list (Admins, Export, …). */
  readonly after?: ReactNode;
}) {
  return (
    <ul className="settings-rows">
      {rows.map((row) => {
        const words = (
          <>
            <span className="settings-row-name">{row.name}</span>
            {row.value === undefined ? null : (
              <span className="settings-row-value">{row.value}</span>
            )}
          </>
        );
        return (
          <li key={row.key} className="settings-row" data-row={row.key} id={row.id}>
            {row.href === undefined ? (
              <span className="settings-row-link">{words}</span>
            ) : (
              <a className="settings-row-link" href={row.href}>
                {words}
              </a>
            )}
            {row.said === undefined ? null : (
              <SaidLine kind="saved" takeFocus>
                {row.said}
              </SaidLine>
            )}
          </li>
        );
      })}
      {after}
    </ul>
  );
}

/** A setting page's way back to its section, above the section's heading. */
export function BackToSection({
  section,
  say,
  href,
}: {
  readonly section: SettingsSection;
  readonly say: (key: string, params?: Readonly<Record<string, string>>) => string;
  readonly href: string;
}) {
  return (
    <p className="settings-setting-back">
      <a href={href} data-back-to={section}>
        {say('adminSettings.section.backTo', { section: say(`adminSettings.section.${section}`) })}
      </a>
    </p>
  );
}

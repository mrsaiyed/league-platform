/** The place on the page the Profile part is, for links that cure a "Must fix" item. */
export const profilePlace = 'settings-profile';

/** A setting's own place on League settings (step 2.155 part 4), where the browser lands. */
export const settingPlace = (key: string): string => `setting-${key.replaceAll('.', '-')}`;

/** The place on the page the Words part is (step 2.139), where its form's answer lands. */
export const wordsPlace = 'settings-words';

/** The place on the page the Your site part is (step 2.285), where its form's answer lands. */
export const sitePlace = 'settings-site';

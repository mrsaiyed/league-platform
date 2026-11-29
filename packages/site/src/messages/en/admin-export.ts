// English interface text (T-187), one part of `en`, which ../en.ts joins:
// the Export page of League settings (step 2.132, O-9; T-557: the page is the notice).
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key.
export const enAdminExport = {
  // {date}: when it was asked for, in the league's time zone.
  'adminExport.askedAt': 'Asked for {date}',
  'adminExport.download': 'Download',
  // S-144: why an export could not be prepared, by its reason.
  'adminExport.failure.too-large':
    "It could not be prepared: the league's data is more than the 64 MB one export can hold.",
  'adminExport.fromSettings': "Download all of the league's data as spreadsheet files.",
  'adminExport.intro':
    'Everything the league holds, as spreadsheet files in one zip: teams, people, rosters, games, statistics, standings and settings. Only you can download the exports you prepare, for 24 hours after they are ready.',
  'adminExport.mine.none': 'You have not prepared an export yet.',
  'adminExport.mine.title': 'Your exports',
  // Shown only on the made-up stand-in, a copy on this computer with no database.
  'adminExport.needsDatabase':
    'This copy of the app runs without a database, so it cannot prepare an export.',
  'adminExport.passwordAgain':
    'If you have not typed your password in the last hour, you are asked for it first.',
  'adminExport.prepare': 'Prepare export',
  'adminExport.state.expired': 'Expired. Prepare a new one to download the data again.',
  'adminExport.state.preparing': 'Preparing. This page shows when it is ready.',
  // {date}: the moment the download stops working, in the league's time zone.
  'adminExport.state.ready': 'Ready to download until {date}.',
  'adminExport.title': 'Export',
} as const;

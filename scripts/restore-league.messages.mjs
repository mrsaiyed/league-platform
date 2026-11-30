// The words of scripts/restore-league.mjs (step 2.133), kept apart from its logic as the
// removal tool's are. Where and readiness problems are the removal tool's own words.
import { readinessLines, targetProblemLines } from './remove-league.messages.mjs';

export { readinessLines, targetProblemLines };

export const usage = [
  'Puts back a league its owner deleted, within 30 days of the deletion (step 2.133).',
  'Without --apply it only shows the league and when it was deleted, and changes nothing.',
  'With --apply it restores it: everything comes back as it was, and its unfinished work',
  '(invitation emails, exports, imports, the page cache) is queued again.',
  '',
  'node scripts/restore-league.mjs --short-name <name> --as <email> [--apply]',
  '  --short-name <name>  the short name (address) of the deleted league',
  '  --as <email>         your own email, as SR Leagues staff',
  '  --apply              restore it (without it: a preview only)',
  '  --db <folder>        a local test database folder (default: .local/seed-db)',
  '  --hosted             a hosted database instead, through the same two logins as',
  '                       npm run league:make (docs/operations/make-a-league.md)',
].join('\n');

export const missingOption = (name) => `--${name} is missing.`;
export const notFound = (slug) => `No league has the short name ${slug}. Nothing was restored.`;
export const staffUnknown = (email) =>
  `No account has the email ${email}: sign in once as yourself first. Nothing was restored.`;
export const notDeleted = (league) =>
  `${league.name} (${league.slug}) is not deleted: there is nothing to restore.`;
export const tooLate = (league) =>
  `${league.name} (${league.slug}) was deleted on ${league.deletedAt}, more than 30 days ago: ` +
  'too late to restore it. Nothing was restored.';
export const previewLines = (league) => [
  `League: ${league.name} (${league.slug})`,
  `Deleted by its owner on ${league.deletedAt}; it can be restored until ${league.restoreBy}.`,
  'This is a preview: nothing was restored. Run it again with --apply to restore it.',
];
export const restoredLines = (restored) => [
  `Restored: ${restored.name} (${restored.slug}), deleted on ${restored.deletedAt}.`,
  `Platform log entry: ${restored.logEntryId}`,
  ...restored.requeued.queued.map((q) => `Queued again: ${q.type}, ${q.count}`),
  ...restored.requeued.nothingToRedo,
];
export const failed = (code) =>
  `Something unexpected stopped it${code === undefined ? '' : ` (${code})`}. ` +
  'The restore is one step: the league is either restored whole or still deleted.';

// English interface text (T-187), one part of `en`, which ../en.ts joins:
// League settings → Delete this league (step 2.133, O-10; T-625), the owner's only.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key.
export const enAdminDelete = {
  'adminDelete.erased':
    'After 30 days the league is erased for good: its teams, schedule, scores, statistics, people and files. It cannot be brought back then. Accounts stay; only what they held in this league goes.',
  'adminDelete.fromSettings': 'Hide the league from everyone at once. Only the owner can do this.',
  'adminDelete.hidden':
    'Deleting hides the league from everyone at once: its pages, its schedule and scores, and every admin, scorekeeper and member in it.',
  'adminDelete.liveGame': 'A game is being scored right now; deleting stops it.',
  // {name}: the league's name, exactly as the owner must type it.
  'adminDelete.name': 'Type the league’s name, {name}, to confirm',
  'adminDelete.noPassword':
    'Your account has no password, so if you signed in more than an hour ago you are asked to sign in again first.',
  'adminDelete.password': 'Your password',
  'adminDelete.problem.changed':
    'The league was changed while this page was open, so nothing was deleted. Look again and try once more.',
  'adminDelete.problem.nameDiffers':
    'That is not the league’s name, so nothing was deleted. Type it exactly as it is written.',
  'adminDelete.problem.tooManyAttempts':
    'Too many wrong passwords, so nothing was deleted. Wait a few minutes, then try again.',
  'adminDelete.problem.wrongPassword': 'That password is not right, so nothing was deleted.',
  'adminDelete.restore':
    'Changed your mind? Write to us within 30 days and our staff can bring the league back exactly as it was.',
  'adminDelete.submit': 'Delete this league',
  'adminDelete.title': 'Delete this league',
} as const;

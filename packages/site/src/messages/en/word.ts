// English interface text (T-187), one part of `en`, which ../en.ts joins:
// Our own words for what a league may name in its own way (step 2.139, U-4, T5 §6). Pages
// never ask for these keys themselves: they ask `word()` (../word.ts), which gives the
// league's word where it set one and these where it did not. Written in lower case, as
// they stand in the middle of a sentence; `word()` capitalises one at a sentence's start.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
export const enWord = {
  'word.club.many': 'clubs',
  'word.club.one': 'club',
  'word.division.many': 'divisions',
  'word.division.one': 'division',
  'word.round.many': 'rounds',
  'word.round.one': 'round',
  'word.team.many': 'teams',
  'word.team.one': 'team',
  'word.teamLeader.many': 'captains',
  'word.teamLeader.one': 'captain',
} as const;

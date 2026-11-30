// English interface text (T-187), one part of `en`, which ../en.ts joins:
// A player's page (step 2.131).
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
export const enPlayer = {
  'player.away': 'at {team}',
  'player.career': 'Career in this league',
  'player.careerNote':
    'Every season on this page added up. An average is over the games the statistic was recorded in.',
  'player.col.date': 'Date',
  'player.col.game': 'Game',
  'player.col.minutes': 'MIN',
  'player.col.minutesFull': 'Minutes played',
  'player.col.result': 'Result',
  'player.col.what': 'Over',
  'player.games': 'Games',
  'player.gamesNone': 'No final games for this season yet.',
  'player.home': 'vs {team}',
  'player.kicker': 'Player',
  'player.opponentGone': 'a team no longer listed',
  'player.result.loss': 'L {us}–{them}',
  'player.result.tie': 'T {us}–{them}',
  'player.result.win': 'W {us}–{them}',
  'player.row.average': 'Per game',
  'player.row.total': 'Totals',
  'player.teamNumber': '{team}, number {number}',
  'player.teamsJoin': ' · ',
  'player.totals': 'Season totals',
} as const;

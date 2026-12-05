// English interface text (T-187), one part of `en`, which ../en.ts joins:
// A game's page and the statistics' names.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enGame = {
  'game.awaitingScore': 'Awaiting score',
  'game.back': 'Schedule',
  'game.beingCorrected': 'Being corrected',
  // After the team fouls, the team that shoots the bonus, as the tracker's badge says (2.123).
  'game.bonus.1': '{team} shoot the bonus.',
  'game.bonus.2': '{team} shoot the double bonus.',
  'game.boxScores': 'Box scores',
  'game.cancelled': 'This game has been cancelled.',
  // A live game's player lines (step 2.104), beside the statistics' own names (stat.*).
  'game.col.fg2': '2-pointers made',
  'game.col.fg2.short': '2PM',
  'game.col.minutes': 'Minutes',
  'game.col.minutes.short': 'MIN',
  'game.col.play': 'Play',
  'game.col.score': 'Score',
  // The play-by-play is one table a period (step 2.85): when on the clock, the play, and
  // the score after a basket, away team first as on the board above it.
  'game.col.time': 'Time',
  'game.corrected': 'Corrected on {date}',
  // A game brought from the old site, which recorded no day for it (S-216, step 2.259).
  'game.dayNotRecorded':
    'The old site did not record the day of this game: the day shown is the best guess from the games around it.',
  'game.didNotPlay': 'Did not play',
  'game.endedOn': 'Ended {day}',
  'game.finalScoreOnly': 'Only the final score was recorded for this game.',
  'game.forfeit': 'This game was decided by forfeit.',
  'game.forfeitBy': '{team} forfeited this game.',
  // A game the old site scored and then ruled a forfeit, brought as that forfeit (S-218).
  'game.forfeitOldScore':
    'The old site kept a score of {home}–{away} for this game before it was ruled a forfeit; its numbers are not counted here.',
  // Beside a player's name in a box score, read aloud (T-128, step 2.197).
  'game.foulLimit': 'At the foul limit: {fouls} fouls',
  'game.jerseyOnly': '#{jersey}',
  'game.latestPlay': 'Latest play: {play}',
  'game.live': 'The game, live',
  // The players' tables of a game under way hold two numbers each.
  'game.liveStats': 'Points and fouls',
  'game.nameNotShown': 'Name not shown',
  'game.newerPlays': 'Show newer plays',
  'game.noDate': 'Date to be announced',
  'game.noPlays': 'No plays have been recorded yet.',
  'game.noScoreYet': 'No score has been entered yet.',
  'game.noStats': 'No statistics were recorded for this game.',
  'game.notStarted': 'This game has not started yet.',
  // In place of a team's box score when nothing was recorded for it (a box score typed for
  // the other team only): no Total of dashes beside a score on the board (step 2.196).
  'game.nothingRecordedForTeam': 'No player numbers were recorded for this team.',
  'game.onFloor': 'On the floor',
  'game.periodClock': '{period} {clock}',
  'game.periodHalf': 'Half {number}',
  'game.periodOvertime': 'OT{number}',
  'game.periodQuarter': 'Q{number}',
  // A play an admin's correction added (step 2.250): said after the play.
  'game.play.correction': '{play} (added by a correction)',
  'game.play.foul': 'Foul on {player} ({team})',
  'game.play.foulTeam': 'Foul on {team}',
  'game.play.lineup': 'Starting players, {team}',
  // A basket moved to a teammate by a correction (step 2.250): where it was made, it still counts.
  'game.play.moveScore':
    'Correction: {from}’s {points} points from {period} now count for {player} ({team})',
  'game.play.moveScoreOne':
    'Correction: {from}’s free throw from {period} now counts for {player} ({team})',
  'game.play.moveScoreTeam': 'Correction: {points} points for {team} now count for another player',
  'game.play.noTeam.foul': 'Foul',
  'game.play.noTeam.lineup': 'Starting players',
  // A team's play whose team is not known: said without one.
  'game.play.noTeam.moveScore': 'Correction: {points} points now count for another player',
  'game.play.noTeam.score': '{points} points scored',
  'game.play.noTeam.scoreOne': '1 point scored',
  'game.play.noTeam.sub': 'Substitution',
  'game.play.noTeam.timeout': 'Timeout',
  'game.play.noTeam.turnover': 'Turnover',
  'game.play.noTeam.unfoul': 'Foul taken back',
  'game.play.noTeam.unscore': 'Basket taken back: {points} points no longer count',
  'game.play.noTeam.unscoreOne': 'Free throw taken back: 1 point no longer counts',
  'game.play.noTeam.untimeout': 'Timeout taken back',
  'game.play.noTeam.unturnover': 'Turnover taken back',
  'game.play.other': 'The clock or the game changed',
  'game.play.period': 'Start of {period}',
  'game.play.score': '{player} scored {points} for {team}',
  'game.play.scoreTeam': '{team} scored {points}',
  'game.play.sub': 'Substitution, {team}: {in} in for {out}',
  'game.play.subTeam': 'Substitution, {team}',
  'game.play.timeout': 'Timeout, {team}',
  'game.play.turnover': 'Turnover by {player} ({team})',
  'game.play.turnoverTeam': 'Turnover by {team}',
  'game.play.unfoul': 'Foul taken back ({team})',
  'game.play.unscore': 'Basket taken back: {player}’s {points} points for {team} no longer count',
  'game.play.unscoreOne': 'Free throw taken back: {player}’s 1 point for {team} no longer counts',
  'game.play.unscoreTeam': 'Basket taken back: {points} points for {team} no longer count',
  'game.play.untimeout': 'Timeout taken back ({team})',
  'game.play.unturnover': 'Turnover taken back ({team})',
  'game.playScore': '{awayScore}–{homeScore}',
  'game.playScoreSpoken': '{away} {awayScore}, {home} {homeScore}',
  'game.playedOn': 'Played {when}',
  'game.player': '{name}',
  'game.playerJersey': '#{jersey} {name}',
  'game.playersHidden': "This team shows its total only. Its players' statistics are not public.",
  // Under a box score whose Total's points are a final score its players' points do not
  // add up to, more or fewer (S-26 as changed by step 2.196): the score stands, no row is
  // made up.
  'game.playersPointsDiffer':
    "The players' points add to {players}. The final score was entered as {score}.",
  'game.plays': 'Play by play',
  'game.playsAsOpened': 'These are the plays up to when you opened this page.',
  'game.playsBeforeStart': 'Before the start',
  // Under "Play by play" of a game whose plays a transfer brought (step 2.284, P7, T-936).
  'game.playsFromOldSite': 'Plays from the old site',
  'game.postponed': 'This game has been postponed.',
  // Beside the scoreboard of a live game while the page has lost its live connection a few
  // seconds (step 2.104; 2.106, M18); gone once it is back.
  'game.reconnecting': 'Reconnecting. The score will catch up.',
  'game.region': 'The game',
  'game.rosterNotShared': "This team's roster is not shared on the site: only its total is shown.",
  // A played game the old site ruled a forfeit, counted as played by the owner's choice (S-300).
  'game.ruledForfeitCounted': 'Ruled a forfeit by the league; the numbers count as played.',
  'game.scheduledFor': 'Scheduled for {when}',
  'game.spokenScore': '{away} {awayScore}, {home} {homeScore}.',
  'game.stage.playoff': 'Playoffs',
  'game.startsAt': 'Starts {when}',
  'game.teamFouls': 'Team fouls this period: {away} {awayFouls}, {home} {homeFouls}.',
  'game.teamFouls.game': 'Team fouls this game: {away} {awayFouls}, {home} {homeFouls}.',
  'game.teamFouls.half': 'Team fouls this half: {away} {awayFouls}, {home} {homeFouls}.',
  // Under a box score whose Total counts turnovers charged to the team itself, which are
  // in no player's line (step 2.196).
  'game.teamTurnovers_one': 'The Total includes 1 turnover charged to the team, not to a player.',
  'game.teamTurnovers_other':
    'The Total includes {count} turnovers charged to the team, not to a player.',
  // Under the board of a game still to come (or put off): the two teams, each with its record.
  'game.teams': 'The two teams',
  // A game's page (step 2.45, P7 §5.3). Words with {braces} are filled on the device too.
  // Under the team fouls of a live game (step 2.104).
  'game.timeoutsLeft':
    'Timeouts left: {away} {awayFull} full, {awayShort} short; {home} {homeFull} full, {homeShort} short.',
  'game.title': '{away} at {home}',
  // A game of a sport with no tracker while it is under way (step 2.291).
  'game.underWayFinalToCome': 'Under way: final score to come',
  'game.wasSetFor': 'Was set for {when}',
  'stat.assists': 'Assists',
  'stat.assists.short': 'AST',
  'stat.blocks': 'Blocks',
  'stat.blocks.short': 'BLK',
  'stat.fg1': 'Free throws made',
  'stat.fg1.short': 'FTM',
  'stat.fg2': '2-pointers made',
  'stat.fg2.short': '2PM',
  'stat.fg3': '3-pointers made',
  'stat.fg3.short': '3PM',
  'stat.fouls': 'Fouls',
  'stat.fouls.short': 'PF',
  'stat.minutes': 'Minutes',
  'stat.minutes.short': 'MIN',
  'stat.points': 'Points',
  'stat.points.short': 'PTS',
  'stat.rebounds': 'Rebounds',
  'stat.rebounds.short': 'REB',
  'stat.steals': 'Steals',
  'stat.steals.short': 'STL',
  'stat.turnovers': 'Turnovers',
  'stat.turnovers.short': 'TO',
} as const;

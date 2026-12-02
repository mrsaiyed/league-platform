// English interface text (T-187), one part of `en`, which ../en.ts joins:
// The public schedule and its links.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enSchedule = {
  'schedule.allRounds': 'All {word:rounds}',
  'schedule.allTeams': 'All teams',
  // A game whose start has passed with no result yet: not still to come, and not decided.
  'schedule.awaitingResult': 'Awaiting result',
  // Under the public schedule's bracket title (step 2.304 part b).
  'schedule.bracket.kicker': 'Playoffs',
  'schedule.bracket.matchup': '{home} v {away}',
  'schedule.bracket.slot.final': 'Final',
  'schedule.bracket.slot.finalNumber': 'Final {number}',
  'schedule.bracket.slot.round': 'Bracket game {round}.{number}',
  'schedule.bracket.slot.semifinal': 'Semifinal {number}',
  'schedule.bracket.title': 'Bracket',
  'schedule.bracket.waiting': 'To be decided',
  'schedule.bracket.winner': '{team} go on',
  'schedule.dateAndTimeToBeSet': '{date}, time to be announced',
  'schedule.dateToBeSet': 'Date to be announced',
  // A game brought from an old site that recorded no day for it (S-216, step 2.273): its
  // day is a best guess, so it is said with this mark and never with a time.
  'schedule.dayNotRecorded': '{date} (day not recorded)',
  'schedule.dayNotRecordedNoDate': 'Day not recorded',
  'schedule.empty': 'No games have been scheduled for this season yet.',
  'schedule.gameNumber': 'Game {number}',
  // A round's heading whose games are on two days, or on three or more (step 2.261). For
  // translators: a round on two days or more has two games at least; "_one" is never shown.
  'schedule.gamesAcrossDays_one': '{count} game from {first} to {last}',
  'schedule.gamesAcrossDays_other': '{count} games from {first} to {last}',
  // A round whose games' days the old site never recorded (S-216, step 2.275): the
  // best-guess days carry the mark, as each game's own line does, never read as fact. A
  // round on two days or more has two games at least, so its "_one" form is not kept.
  'schedule.gamesDayNotRecordedNoDate_one': '{count} game, day not recorded',
  'schedule.gamesDayNotRecordedNoDate_other': '{count} games, days not recorded',
  'schedule.gamesDayNotRecorded_one': '{count} game on {date} (day not recorded)',
  'schedule.gamesDayNotRecorded_other': '{count} games on {date} (day not recorded)',
  'schedule.gamesDaysNotRecorded_other': '{count} games from {first} to {last} (days not recorded)',
  'schedule.gamesNoDate_one': '{count} game',
  'schedule.gamesNoDate_other': '{count} games',
  'schedule.gamesOnTwoDays_one': '{count} game on {first} and {last}',
  'schedule.gamesOnTwoDays_other': '{count} games on {first} and {last}',
  // A round with some games whose day was not recorded (step 2.275, fix 1): {summary} is
  // the round's line for the games with a day only (counting them alone), {count} the
  // games without one.
  'schedule.gamesSomeDaysNotRecorded_one': '{summary}, plus {count} with its day not recorded',
  'schedule.gamesSomeDaysNotRecorded_other': '{summary}, plus {count} with their day not recorded',
  'schedule.games_one': '{count} game on {date}',
  'schedule.games_other': '{count} games on {date}',
  // The inner pages' heads (step 2.147 part 2, second landing): a phrased title and one
  // sentence under the season's name, so the inner pages and the home page are one
  // family. Each is written to read well for any league and any sport. The plain names
  // ("Schedule", "Standings") stay for the menu and the browser's tab.
  'schedule.heading': 'Every game, every {word:round}.',
  'schedule.lead': 'Scores as they come in, and everything still to be played.',
  'schedule.link.awaiting': '{away} against {home}, {when}, awaiting the score',
  'schedule.link.beingCorrected': 'being corrected',
  'schedule.link.cancelled': 'cancelled',
  'schedule.link.final': 'final',
  // The same as the card's link says it to a screen reader, for a game won in overtime.
  // For translators: as display.finalOvertime, "_one" has no {count}; where a language's
  // "one" form covers other numbers too, write {count} into it or ask for an exact form for 1.
  'schedule.link.finalOvertime_one': 'final after overtime',
  'schedule.link.finalOvertime_other': 'final after {count} overtimes',
  'schedule.link.forfeit': 'forfeit',
  'schedule.link.live': 'live',
  'schedule.link.postponed': 'postponed',
  // What a game card's link says to a screen reader: every card leads to its game's page.
  'schedule.link.score': '{away} against {home}, {state}, {awayScore} to {homeScore}',
  'schedule.link.state': '{away} against {home}, {state}',
  'schedule.link.when': '{away} against {home}, {when}',
  'schedule.liveAnnouncement': '{away} {awayScore}, {home} {homeScore}: {status}',
  'schedule.noMatch': 'No games match that choice.',
  'schedule.noSeason': 'There is no season to show yet.',
  // On a game's card and its page, for a signed-in person who may score it (step 2.153;
  // S-38, S-50, S-70): the tracker for a game recorded live, Games for one recorded as a
  // final score or a box score. `which` is what a screen reader hears where several are
  // near: the button's words ({action}) and the game.
  'schedule.offer.enter': 'Fill in stats',
  'schedule.offer.score': 'Live',
  'schedule.offer.which': '{action}: {away} against {home}',
  'schedule.otherGames': 'Other games',
  'schedule.phase.current': 'This {word:round}',
  'schedule.phase.past': 'Finished',
  'schedule.phase.upcoming': 'Coming up',
  // A finished round that still holds a game waiting for a new day says so beside its mark.
  'schedule.postponedCount_one': '{count} game postponed',
  'schedule.postponedCount_other': '{count} games postponed',
  // A postponed game has no day to come: its old day is never written bare.
  'schedule.postponedFrom': 'Postponed from {date}',
  // The same on a scoreboard card, whose pill already says "Postponed": the word is not
  // said twice, and the day still has "From" before it.
  'schedule.postponedFromDay': 'From {date}',
  'schedule.postponedNoDate': 'New date to be announced',
  'schedule.roundName': '{Word:round} {number}',
  'schedule.showAll': 'Show every game',
  'schedule.team': 'Team',
  'schedule.title': 'Schedule',
  'schedule.venueCourt': '{venue}, {court}',
  'schedule.waitingForScore': 'Waiting for a score',
  'schedule.waitingForScore.kicker': 'Played, no score yet',
} as const;

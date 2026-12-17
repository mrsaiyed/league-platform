// English interface text (T-187), one part of `en`, which ../en.ts joins:
// The admin's schedule screens.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enScheduleAdmin = {
  'schedule.admin.addGame': 'Add a game',
  'schedule.admin.addGameSubmit': 'Add game',
  'schedule.admin.addRound': 'Add a {word:round}',
  'schedule.admin.addRoundDate': '{Word:round} date',
  'schedule.admin.addRoundError.date': 'Choose the day the {word:round} is played.',
  'schedule.admin.addRoundError.name': 'Give the {word:round} a name.',
  'schedule.admin.addRoundName': '{Word:round} name',
  'schedule.admin.addRoundNameHelp': 'For example "Week 1" or "Opening night".',
  'schedule.admin.addRoundNote':
    'The {word:round} is listed where its date puts it. Its games default to this date. Nobody else sees it until you publish.',
  'schedule.admin.addRoundSubmit': 'Add {word:round}',
  'schedule.admin.ask.court': '{place} is booked twice on {date} at {time}.',
  'schedule.admin.ask.outsideGame': '{game}, {date}',
  'schedule.admin.ask.outsideGameIn': '{game}, {date}, in {round}',
  'schedule.admin.ask.outside_one': '{count} game is outside its {word:round}: {games}.',
  'schedule.admin.ask.outside_other': '{count} games are outside their {word:rounds}: {games}.',
  'schedule.admin.ask.skipped': '{game} is on {date}, a date the league skips.',
  // Built around a team's name, so it reads right for any name ("Owls", "Team Ali").
  'schedule.admin.ask.team': '{team}: booked twice on {date} at {time}.',
  'schedule.admin.askAnyway': 'Publish anyway?',
  'schedule.admin.askToShow': "Ask the league's owner or an admin to show it.",
  'schedule.admin.away': 'Away team',
  // The way back to the team whose "Remove this team" led here (step 2.180).
  'schedule.admin.backToTeam': 'Back to {name}',
  'schedule.admin.blocker.change-no-longer-fits':
    'A change in the draft no longer fits the schedule.',
  'schedule.admin.blocker.draft-unreadable': 'The saved draft cannot be read.',
  'schedule.admin.blocker.game-already-started':
    'The draft changes a game that has already started or been decided.',
  'schedule.admin.blocker.game-cannot-be-removed':
    'The draft removes a game that has already been scored.',
  'schedule.admin.blocker.game-id-taken': 'A game in the draft already exists elsewhere.',
  'schedule.admin.blocker.game-without-time': 'A new game in the draft has no time.',
  'schedule.admin.blocker.nothing-to-publish': 'The draft changes nothing.',
  'schedule.admin.blocker.revision-out-of-date':
    'A newer schedule was published after this draft was started.',
  'schedule.admin.blocker.round-in-use':
    'The draft removes a {word:round} that a game with no date yet is still in.',
  'schedule.admin.blocker.team-left':
    'This game is new in the draft and one of its teams has left the league, so it cannot be published. Remove it from the draft, or undo “Left the league” on the team’s page.',
  'schedule.admin.blocker.unknown-court': 'A game in the draft names a court that is gone.',
  'schedule.admin.blocker.unknown-team':
    'A game in the draft names a team that is not in the season.',
  'schedule.admin.blocker.unknown-venue': 'A game in the draft names a venue that is gone.',
  // A blocker about one game names it, with a way to it (step 2.185).
  'schedule.admin.blockerGoTo': 'Go to {game}',
  'schedule.admin.bracket.formLabel': 'Bracket slots',
  'schedule.admin.bracket.four': 'Lay out four teams',
  'schedule.admin.bracket.fourLabel': 'Start from four teams',
  'schedule.admin.bracket.help':
    'Each slot is a place in the bracket (its column, the first column on the left), two sides and its game. A side is a seed of the regular-season standings, a team, or the winner of an earlier slot. When a slot\'s game is final, its winner goes on by itself. Choose "No slot" to take a slot away.',
  'schedule.admin.bracket.noGame': 'No game yet',
  'schedule.admin.bracket.noSlot': 'No slot',
  'schedule.admin.bracket.none':
    'There is no bracket yet. Start from four teams, or lay the slots out below.',
  'schedule.admin.bracket.place': 'Column {round}, slot {number}',
  'schedule.admin.bracket.problem.bracket-unsound':
    'A slot can only take the winner of a slot in an earlier column, each winner goes to one place, and each place and game is used once.',
  'schedule.admin.bracket.problem.game-not-in-season':
    'One of those games is no longer in this season. Choose another.',
  'schedule.admin.bracket.problem.invalid-input':
    'Something chosen is not one of the choices. Choose again.',
  'schedule.admin.bracket.problem.not-allowed': 'You can no longer change this bracket.',
  'schedule.admin.bracket.problem.season-archived':
    'This season is archived, so its bracket can no longer change.',
  'schedule.admin.bracket.problem.season-not-found': 'This season is no longer here.',
  'schedule.admin.bracket.problem.team-not-in-season':
    'One of those teams is no longer in this season. Choose another.',
  'schedule.admin.bracket.problem.unknown': 'That was not saved. Try again.',
  'schedule.admin.bracket.reopened':
    "This slot's game was played, but a game before it is no longer final, so a side waits until that game is final again.",
  'schedule.admin.bracket.row.away': 'Slot {row}: away side',
  'schedule.admin.bracket.row.game': 'Slot {row}: game',
  'schedule.admin.bracket.row.home': 'Slot {row}: home side',
  'schedule.admin.bracket.row.place': 'Slot {row}: place',
  'schedule.admin.bracket.save': 'Save the bracket',
  'schedule.admin.bracket.saved': 'The bracket is saved.',
  'schedule.admin.bracket.side.open': 'Open',
  'schedule.admin.bracket.side.seed': 'Seed {seed}',
  'schedule.admin.bracket.side.winner': 'Winner of {slot}',
  'schedule.admin.bracket.title': 'Playoff bracket',
  'schedule.admin.changeRoundDate': '{Word:round} date',
  'schedule.admin.changeRoundDateNote':
    'Games on the old date move to the new date with the {word:round}.',
  'schedule.admin.changeRoundDateSubmit': 'Change {word:round} date',
  'schedule.admin.chooseTeam': 'Choose a team',
  'schedule.admin.clash.court': '{place} is booked twice at {time} on {date}: {games}.',
  'schedule.admin.clash.skipped': '{game} is on {date}, a date the league skips.',
  'schedule.admin.clash.team': '{team} is in two games at {time} on {date}: {games}.',
  'schedule.admin.clashFlag': 'Clash: this game shares a team or a court with another game.',
  'schedule.admin.clashes': 'Clashes to fix',
  'schedule.admin.clashesNone': 'No clashes.',
  'schedule.admin.date': 'Date',
  'schedule.admin.discard': 'Discard the draft',
  'schedule.admin.discardNote': 'This throws away every unpublished change. It cannot be undone.',
  'schedule.admin.discardSubmit': 'Discard all draft changes',
  'schedule.admin.discarded': 'The draft was discarded.',
  // Said on the draft's line when publishing is blocked (step 2.185).
  'schedule.admin.draftBlocked': 'It cannot be published yet.',
  'schedule.admin.draftBlockedWhy': 'See why',
  'schedule.admin.draftChangesNone': 'The draft is the same as the published schedule.',
  'schedule.admin.draftChanges_one': 'Draft in progress: {count} change not yet published.',
  'schedule.admin.draftChanges_other': 'Draft in progress: {count} changes not yet published.',
  'schedule.admin.draftOutOfDate':
    'A new version of the schedule was published after this draft was started. Discard the draft and start again from the published schedule.',
  // The schedule's head and the draft's state, as drawn by step 2.103.
  'schedule.admin.draftPill': 'Draft',
  // Said on a laptop only, where a game can be dragged with the mouse (step 2.173, S-280).
  'schedule.admin.dragHeld': 'Save or undo your changes to this game first, then drag it.',
  'schedule.admin.dragHint':
    'With a mouse you can also drag a game by its name: onto another {word:round} to move it there, or onto another game to swap them.',
  'schedule.admin.dragSaving': 'Saving…',
  'schedule.admin.dragWanting':
    'This game cannot go to another {word:round} yet: fill in "{field}" in its "Edit this game" first.',
  'schedule.admin.dragWantingForm':
    'This game cannot go to another {word:round} yet: its "Edit this game" asks for something first.',
  'schedule.admin.edit': 'Edit this game',
  'schedule.admin.error.change-no-longer-fits': 'A change in the draft no longer fits.',
  'schedule.admin.error.change-refused': 'That change cannot be made to the schedule as it stands.',
  'schedule.admin.error.changed-since-read':
    'Someone else changed the schedule draft since you opened it. The page now shows their changes.',
  'schedule.admin.error.draft-not-found': 'There is no draft to work on.',
  'schedule.admin.error.draft-too-large':
    'The draft has grown too large. Publish it or discard it first.',
  'schedule.admin.error.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'schedule.admin.error.game-already-started':
    'A game in the draft has already started or been decided.',
  'schedule.admin.error.game-cannot-be-removed': 'A game in the draft has already been scored.',
  'schedule.admin.error.game-court-gone':
    'A game ticked was given a court that is not at its venue, so no game was moved.',
  'schedule.admin.error.game-id-taken': 'A game in the draft already exists elsewhere.',
  'schedule.admin.error.game-not-scheduled':
    'A game ticked is no longer scheduled (it was postponed, cancelled or played since), so no game was moved. Untick it and save again.',
  'schedule.admin.error.game-venue-gone':
    'A game ticked was given a venue that is not there, so no game was moved.',
  'schedule.admin.error.game-without-time': 'A new game in the draft has no time.',
  'schedule.admin.error.invalid-input': 'Something in the form is missing or not valid.',
  'schedule.admin.error.no-account': 'You need to be signed in.',
  'schedule.admin.error.no-games-chosen': 'Tick at least one game to move.',
  'schedule.admin.error.not-allowed': 'You do not have permission to do that.',
  'schedule.admin.error.nothing-to-publish': 'The draft changes nothing.',
  'schedule.admin.error.nothing-to-put-back':
    'That game is no longer waiting to be put back: the draft was published or discarded since, so nothing was added.',
  'schedule.admin.error.nothing-to-put-back-round':
    'That {word:round} is no longer waiting to be put back: the draft was published or discarded since, so nothing was added.',
  'schedule.admin.error.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'schedule.admin.error.round-cannot-be-added':
    'A new {word:round} in the draft could not be added to the season. Discard the draft and add it again.',
  'schedule.admin.error.round-cannot-be-updated':
    'A {word:round} in the draft is gone from the season.',
  'schedule.admin.error.round-in-use':
    'A game with no date yet is still in this {word:round}, so it cannot be removed.',
  'schedule.admin.error.season-not-found': 'That season is not there.',
  'schedule.admin.error.team-left':
    'One of those teams has left the league, so no new game is made for it. Its games already in the schedule stay, to forfeit or cancel from Games.',
  'schedule.admin.error.too-many-games': 'Move at most {max} games at once.',
  'schedule.admin.error.unknown-court': 'That court is not at the chosen venue.',
  'schedule.admin.error.unknown-team': 'One of those teams is not in this season.',
  'schedule.admin.error.unknown-venue': 'That venue is not there.',
  // A refusal said beside the box of a game's form it is about, naming it (step 2.155).
  'schedule.admin.fieldRefused': '{field}: {why}',
  'schedule.admin.followRoundDate': 'Move it to {date} too?',
  'schedule.admin.followRoundDateNo': 'No, keep {date}',
  'schedule.admin.followRoundDateYes': 'Yes, move it to {date}',
  // A game called off, in the grid: where it goes on from (step 2.158).
  'schedule.admin.gameCancelled': 'This game is cancelled, so it is not edited here.',
  'schedule.admin.gameChangedMeanwhile':
    'Someone else changed the schedule draft since you opened this page, so this game was not saved. What you typed is kept, and beside each box that differs is what is saved now. Save again to replace it with yours.',
  'schedule.admin.gameDetails': '{when}, {place}',
  'schedule.admin.gameDetailsRecording': '{when}, {place}, {recording}',
  'schedule.admin.gameLocked':
    'This game has started or been decided, so it cannot be edited here.',
  'schedule.admin.gamePostponed':
    'This game is postponed. Give it a new date in Games, under “Waiting for a new date”.',
  'schedule.admin.gameVs': '{away} at {home}',
  'schedule.admin.gameWhen': '{date}, {time}',
  'schedule.admin.gameWhere': '{venue}, {court}',
  'schedule.admin.generate.again': 'Generate again',
  'schedule.admin.generate.againNote':
    'Generating again gives another arrangement. It replaces every game in the draft you have not ticked to keep. Games already played or being played are never changed. Discarding the draft brings the published schedule back.',
  'schedule.admin.generate.checkAgain': 'Check again',
  'schedule.admin.generate.courts': 'Courts to use',
  'schedule.admin.generate.datesHelp': 'Dates like 2027-04-04, separated by commas.',
  'schedule.admin.generate.done':
    'Your schedule is in the draft below. Change what you like, then publish.',
  'schedule.admin.generate.failed': 'The schedule could not be generated. {reason}',
  'schedule.admin.generate.firstDate': 'First day of games',
  'schedule.admin.generate.gamesPerTeam': 'Each team plays this many games',
  'schedule.admin.generate.heading': 'Generate a schedule',
  'schedule.admin.generate.howMuch': 'How many games',
  'schedule.admin.generate.intro':
    'Fill in what you have and the site places the games in the draft. You can still add {word:rounds} and games by hand below.',
  'schedule.admin.generate.issue.acrossDivisions':
    '{team} and {other} play across {word:divisions}.',
  'schedule.admin.generate.issue.early':
    '{team} has {count} of {games} games at the earliest time.',
  'schedule.admin.generate.issue.gamesPerTeam': '{team} has {actual} games, not {expected}.',
  'schedule.admin.generate.issue.homeAway': '{team} has {home} home and {away} away games.',
  'schedule.admin.generate.issue.late': '{team} has {count} of {games} games at the latest time.',
  'schedule.admin.generate.issue.timesEachPair':
    '{team} and {other} meet {actual} times, not {expected}.',
  'schedule.admin.generate.issue.twiceInOneDay': '{team} plays twice on {date}.',
  'schedule.admin.generate.issue.twoWeeksRunning': '{team} and {other} meet two weeks running.',
  'schedule.admin.generate.issue.unavailable': '{team} plays on {date}, a date it cannot play.',
  'schedule.admin.generate.lastDate': 'Last day of games',
  'schedule.admin.generate.lockGame': '{game}, {when}',
  'schedule.admin.generate.locks': 'Games to keep where they are',
  'schedule.admin.generate.locksHelp':
    'A game you tick stays exactly as it is when you generate again.',
  'schedule.admin.generate.locksRound': '{round} ({count})',
  'schedule.admin.generate.noPlace': 'To generate a schedule, first add a venue and its courts.',
  'schedule.admin.generate.noPlaceLink': 'Add a venue',
  'schedule.admin.generate.noTeams':
    'To generate a schedule, first add at least two teams to this season.',
  'schedule.admin.generate.noTeamsLink': 'Add teams',
  'schedule.admin.generate.open': 'Fill in and generate',
  'schedule.admin.generate.playingDays': 'Days games are played',
  'schedule.admin.generate.replaceNote':
    'Generating replaces every game in the draft you have not ticked to keep, published games included. Games already played or being played are never changed. Discarding the draft brings the published schedule back.',
  'schedule.admin.generate.report': 'Fairness report',
  'schedule.admin.generate.report.away': 'Away',
  'schedule.admin.generate.report.early': 'Earliest time',
  'schedule.admin.generate.report.games': 'Games',
  'schedule.admin.generate.report.home': 'Home',
  'schedule.admin.generate.report.late': 'Latest time',
  'schedule.admin.generate.report.team': 'Team',
  'schedule.admin.generate.reportNone': 'Every fairness rule was met.',
  'schedule.admin.generate.requestFor': '{team}: dates it cannot play',
  'schedule.admin.generate.requests': 'Team requests',
  'schedule.admin.generate.rule.avoidSameMatchupTwoWeeksRunning':
    'No team meets the same team two weeks running',
  'schedule.admin.generate.rule.balanceHomeAndAway': 'Balance home and away games',
  'schedule.admin.generate.rule.keepGamesWithinDivision': 'Keep games within each {word:division}',
  'schedule.admin.generate.rule.noTeamTwiceInOneDay': 'No team plays twice on one day',
  'schedule.admin.generate.rule.spreadEarlyAndLateSlots': 'Share early and late games evenly',
  'schedule.admin.generate.rules': 'Fairness',
  'schedule.admin.generate.skipDates': 'Dates to skip',
  'schedule.admin.generate.submit': 'Generate',
  'schedule.admin.generate.timeNoAmPm':
    '“{time}” could be morning or evening: write it as 6:00 PM or 18:00.',
  'schedule.admin.generate.timeNotRead':
    '“{time}” is not a start time we can read: write it as 6:00 PM or 18:00.',
  'schedule.admin.generate.times': 'Start times',
  'schedule.admin.generate.timesEachPair': 'Each team plays each other team this many times',
  'schedule.admin.generate.timesHelp':
    'Separate them with commas, for example 6:00 PM, 7:30 PM or 18:00, 19:30.',
  'schedule.admin.generate.travel.day.0': 'Sundays',
  'schedule.admin.generate.travel.day.1': 'Mondays',
  'schedule.admin.generate.travel.day.2': 'Tuesdays',
  'schedule.admin.generate.travel.day.3': 'Wednesdays',
  'schedule.admin.generate.travel.day.4': 'Thursdays',
  'schedule.admin.generate.travel.day.5': 'Fridays',
  'schedule.admin.generate.travel.day.6': 'Saturdays',
  'schedule.admin.generate.travel.gym': 'Offer a gym in between',
  'schedule.admin.generate.travel.gymHelp': 'For a long trip',
  'schedule.admin.generate.travel.homeAway': 'Home–away',
  'schedule.admin.generate.travel.hosts': 'Hosts {hosted} of its {count} long ones',
  'schedule.admin.generate.travel.issue.homeGym':
    '{team} plays a home game away from its home gym: no court there was free.',
  'schedule.admin.generate.travel.issue.share':
    '{team} makes all {count} of its long trips: there was no fairer way.',
  'schedule.admin.generate.travel.longAll_one': 'The one long trip is on {days}.',
  'schedule.admin.generate.travel.longAll_other': 'All {count} long trips are on {days}.',
  'schedule.admin.generate.travel.longNone': 'No long trips.',
  'schedule.admin.generate.travel.longOnSchoolNights_one':
    '{count} long trip is on a school night: no other night was free.',
  'schedule.admin.generate.travel.longOnSchoolNights_other':
    '{count} long trips are on school nights: no other night was free.',
  'schedule.admin.generate.travel.longTrips': 'Long trips',
  'schedule.admin.generate.travel.miles': 'Miles',
  'schedule.admin.generate.travel.milesNote':
    "Miles: the season's away games, there and back, in a straight line. A long trip is over {miles} miles. Times are by car.",
  'schedule.admin.generate.travel.noPlace': 'No place yet',
  'schedule.admin.generate.travel.note':
    'Travel is weighed beside your other rules. A schedule always comes out; what could not be kept is listed.',
  'schedule.admin.generate.travel.offer.body':
    '{venue} is {far} from {farTeam} and {near} from {nearTeam}.',
  'schedule.admin.generate.travel.offer.game': '{home} v {away}',
  'schedule.admin.generate.travel.offer.keep': 'Keep it',
  'schedule.admin.generate.travel.offer.play': 'Play it there',
  'schedule.admin.generate.travel.offer.saving':
    "{team}'s drive goes from about {from} to about {to} miles; {other} drives {miles}.",
  'schedule.admin.generate.travel.offer.when': '{when} · {miles} for {team}',
  'schedule.admin.generate.travel.offers': 'A gym in between?',
  'schedule.admin.generate.travel.offers.more': 'Show {count} more',
  'schedule.admin.generate.travel.report': "Each {word:team}'s travel",
  'schedule.admin.generate.travel.schoolNights': 'No long trips on school nights',
  'schedule.admin.generate.travel.schoolNightsHelp': 'A league setting',
  'schedule.admin.generate.travel.schoolNightsOff': 'Off',
  'schedule.admin.generate.travel.share': 'Share long trips fairly',
  'schedule.admin.generate.travel.shareHelp': 'Nobody always makes the long drive',
  'schedule.admin.generate.travel.team': '{Word:team}',
  'schedule.admin.generate.travel.time.hours': 'about {hours} h',
  'schedule.admin.generate.travel.time.minutes': 'about {minutes} min',
  'schedule.admin.generate.travel.time.quarter.1': '¼',
  'schedule.admin.generate.travel.time.quarter.2': '½',
  'schedule.admin.generate.travel.time.quarter.3': '¾',
  'schedule.admin.generate.travel.title': 'Travel',
  'schedule.admin.generate.unknownTeam': 'A team no longer in the season',
  'schedule.admin.generate.unplaced_one':
    '{count} game found no place. Add it by hand or change the inputs:',
  'schedule.admin.generate.unplaced_other':
    '{count} games found no place. Add them by hand or change the inputs:',
  'schedule.admin.generate.waiting':
    'Generating your schedule. This page shows it when it is ready.',
  'schedule.admin.generate.waitingStuck': 'If nothing changes after a minute, generate again.',
  'schedule.admin.hiddenPill': 'Not public yet',
  'schedule.admin.home': 'Home team',
  'schedule.admin.importLink': 'Import games from a spreadsheet',
  'schedule.admin.intro':
    'Build the schedule here, {word:round} by {word:round}. Every change is saved to a draft that only you and the other schedulers see. Nothing reaches the public site until you publish it.',
  // "Move several games": many games into a round in one save (step 2.237).
  'schedule.admin.moveGames': 'Move several games',
  'schedule.admin.moveGamesBlamed': '{reason} The game: {game}.',
  'schedule.admin.moveGamesDate': 'New day for all of them (optional)',
  'schedule.admin.moveGamesDateHelp': 'Leave it empty to keep each game on its own day.',
  'schedule.admin.moveGamesGame': '{game}, {when}',
  'schedule.admin.moveGamesHelp':
    'Tick the games, choose where they go, and save once. Each game keeps its own time and place.',
  'schedule.admin.moveGamesOpen': 'Choose the games',
  'schedule.admin.moveGamesRound': '{round} ({count})',
  'schedule.admin.moveGamesSubmit': 'Move the games ticked',
  'schedule.admin.moveGamesTo': 'Move them to',
  'schedule.admin.moveToRoundDate': 'Move it to {date}',
  // "Give it a new date" on Games' "Waiting for a new date" (step 2.53, S-49, T-326).
  'schedule.admin.newDate.inDraft':
    'New date in the schedule draft: {when}. It counts once the schedule is published.',
  'schedule.admin.newDate.note':
    'The new date goes into the schedule draft, checked for clashes like any change, and shows on the league’s site when the schedule is published. Nobody is sent a message about it yet, so tell the teams yourself.',
  'schedule.admin.newDate.publish': 'Review and publish the schedule',
  'schedule.admin.newDate.save': 'Give it this date',
  'schedule.admin.newDate.takeBack': 'Take back the new date',
  'schedule.admin.newDate.title': 'Give it a new date',
  'schedule.admin.noDate': 'no date',
  'schedule.admin.noDraft': 'There is no draft yet. You are looking at the published schedule.',
  'schedule.admin.noDraftHidden':
    'No changes are waiting. This season is not public yet, so visitors see none of its schedule.',
  'schedule.admin.noGamesInRound': 'No games in this {word:round} yet.',
  'schedule.admin.noPlace': 'no venue yet',
  'schedule.admin.noPlaceOption': 'No venue yet',
  'schedule.admin.noRound': 'No {word:round}',
  'schedule.admin.noRounds': 'This season has no {word:rounds} yet.',
  'schedule.admin.noRoundsHelp': 'Add the first one here, then add its games.',
  'schedule.admin.noSeason': 'There is no season to schedule yet.',
  'schedule.admin.noTime': 'time to be set',
  'schedule.admin.offRoundDate': 'This game falls outside {round}, which is on {date}.',
  'schedule.admin.otherGames': 'Games with no {word:round}',
  // The top of the page, beside "Clashes to fix": a flag, not a clash (S-53, S-62, step 2.183).
  'schedule.admin.outsideLine': '{game}, {date}, in {round}. Move it to {roundDate}.',
  'schedule.admin.outsideLineNoMove': '{game}, {date}, in {round}.',
  'schedule.admin.outside_one': '{count} game is outside its {word:round}',
  'schedule.admin.outside_other': '{count} games are outside their {word:rounds}',
  'schedule.admin.place': 'Venue and court',
  'schedule.admin.playoffs.label': 'Playoffs for {round}',
  'schedule.admin.playoffs.mark': 'Mark as Playoffs',
  'schedule.admin.playoffs.markNote':
    'Its games leave the regular-season standings and count as the playoffs.',
  'schedule.admin.playoffs.marked': 'Playoffs',
  'schedule.admin.playoffs.problem.invalid-input': 'Say why in a few words (at most 500 letters).',
  'schedule.admin.playoffs.problem.not-allowed':
    'Only someone who may publish the schedule can change this.',
  'schedule.admin.playoffs.problem.reason-needed':
    'A game of this {word:round} is already decided: say why it moves.',
  'schedule.admin.playoffs.problem.round-has-no-games':
    'This {word:round} has no published games yet.',
  'schedule.admin.playoffs.problem.round-has-overturned-game':
    'A game of this {word:round} is overturned in the standings. Remove that adjustment first, then mark the {word:round}.',
  'schedule.admin.playoffs.problem.round-not-found':
    'This {word:round} is no longer in the published schedule.',
  'schedule.admin.playoffs.problem.season-archived':
    'This season is archived: nothing in it can be changed.',
  'schedule.admin.playoffs.problem.season-not-found': 'This season is no longer here.',
  'schedule.admin.playoffs.problem.unknown': 'That was not saved. Try again.',
  'schedule.admin.playoffs.reason': 'Why',
  'schedule.admin.playoffs.reasonHelp_one':
    '{count} game of this {word:round} is decided: the reason is kept with it.',
  'schedule.admin.playoffs.reasonHelp_other':
    '{count} games of this {word:round} are decided: the reason is kept with each.',
  'schedule.admin.playoffs.said.marked':
    '{round} is marked Playoffs. The standings now count the regular season only.',
  'schedule.admin.playoffs.said.unmarked':
    '{round} is back in the regular season. The standings count it again.',
  'schedule.admin.playoffs.unmark': 'Take off the Playoffs mark',
  'schedule.admin.playoffs.unmarkNote': 'Its games go back into the regular-season standings.',
  'schedule.admin.problem': 'Not saved: {reason}',
  'schedule.admin.problemPartial':
    'The new time and place were saved to the draft, but the recording change was not: {reason}',
  'schedule.admin.problemRoundGone': '{round}: that was not saved. {reason}',
  'schedule.admin.publish': 'Publish',
  'schedule.admin.publishBlocked': 'It cannot be published yet:',
  'schedule.admin.publishClashes_one': '{count} clash is still in the schedule.',
  'schedule.admin.publishClashes_other': '{count} clashes are still in the schedule.',
  'schedule.admin.publishCount_one': 'Publishing makes {count} change.',
  'schedule.admin.publishCount_other': 'Publishing makes {count} changes.',
  'schedule.admin.publishGame.added': 'New: {game}, {when}.',
  'schedule.admin.publishGame.backOnDate':
    'Back on its date: {game}, {when}. Publishing makes it scheduled again.',
  'schedule.admin.publishGame.changed': 'Changed: {game}.',
  'schedule.admin.publishGame.moved': 'Moved: {game}, {what}.',
  'schedule.admin.publishGame.noRound': 'no {word:round}',
  'schedule.admin.publishGame.place': '{to} instead of {from}',
  'schedule.admin.publishGame.removed': 'Removed: {game}, was {when}.',
  'schedule.admin.publishGame.round': 'now in {round}',
  'schedule.admin.publishGame.time': 'from {from} to {to}',
  'schedule.admin.publishGames': 'What changes',
  // A game postponed or called off after the draft moved it (step 2.326).
  'schedule.admin.publishKeptGame': 'A game not shown on this page',
  'schedule.admin.publishKept_one':
    'This game was postponed, called off or played after the draft moved it. Publishing keeps that and leaves out the draft’s move. To give it a new date, move it again in the draft.',
  'schedule.admin.publishKept_other':
    'These {count} games were postponed, called off or played after the draft moved them. Publishing keeps that and leaves out the draft’s moves. To give one a new date, move it again in the draft.',
  'schedule.admin.publishNothing':
    'The draft is the same as the published schedule, so there is nothing to publish.',
  'schedule.admin.publishReach':
    'It affects {teams} teams. Once published it shows on the league’s site, but the site does not send anyone a message about it yet, so tell the teams yourself. New games get their game number when published.',
  'schedule.admin.publishRecorded_one': '{count} game changes how it is recorded.',
  'schedule.admin.publishRecorded_other': '{count} games change how they are recorded.',
  'schedule.admin.publishRounds':
    '{Word:rounds} added: {added}. {Word:rounds} removed: {removed}. {Word:rounds} renamed: {renamed}. {Word:round} dates changed: {dates}.',
  'schedule.admin.publishSubmit': 'Publish this schedule',
  'schedule.admin.publishSummary':
    'Publishing will add {added}, move {moved}, remove {removed}, and change how {recorded} are recorded. It affects {teams} teams; the site does not send anyone a message about it yet.',
  'schedule.admin.publishUnknownGame': 'A game',
  'schedule.admin.publishUnknownTeam': 'a team no longer in the season',
  'schedule.admin.publishWhen': '{date} at {time}',
  'schedule.admin.publishWhenNoTime': '{date}, no time yet',
  'schedule.admin.published': 'The schedule is published. Visitors can see it now.',
  'schedule.admin.publishedAlready': 'This was published already: nothing more to do.',
  'schedule.admin.publishedBothHidden':
    'The schedule is published, but visitors cannot see this league until it is published, and {season} is hidden from them too.',
  'schedule.admin.publishedLeagueHidden':
    'The schedule is published, but visitors cannot see this league until it is published.',
  'schedule.admin.publishedPill': 'Published',
  // Final scores of this season's imports, recorded on publishing (step 2.336, S-385).
  'schedule.admin.publishedScores': "Final scores from this season's imports:",
  'schedule.admin.publishedScoresFailed':
    'The final scores from imports could not be recorded just now. The schedule is published all the same: record them from the import page.',
  'schedule.admin.publishedScoresLink': 'Go to the import page',
  'schedule.admin.publishedSeasonHidden':
    'The schedule is published, but visitors cannot see {season} yet.',
  // The games a publish removed went to the bin (step 2.77): the way to bring one back.
  'schedule.admin.publishedToBinLink': 'Bring it back',
  'schedule.admin.publishedToBin_one': 'Moved to the bin: {count} removed game.',
  'schedule.admin.publishedToBin_other': 'Moved to the bin: {count} removed games.',
  'schedule.admin.putBack': 'Put it back',
  'schedule.admin.putBackInDraft': 'Put it back in the draft',
  'schedule.admin.putBackNamed': 'Put it back in the draft: {game}',
  'schedule.admin.putBackRoundNamed': 'Put it back in the draft: {round}',
  'schedule.admin.recording':
    'How it is recorded: the final score only, a box score typed afterwards, or scored live',
  'schedule.admin.recording.box-score': 'Box score',
  'schedule.admin.recording.final-score': 'Final score only',
  'schedule.admin.recording.live': 'Live scoring',
  'schedule.admin.recording.rules': 'Follow the season rules',
  'schedule.admin.refused.date-out-of-range': 'Choose a date between the years {first} and {last}.',
  'schedule.admin.refused.empty-round-label': 'A {word:round} needs a name.',
  'schedule.admin.refused.game-exists': 'That game is already in the schedule.',
  'schedule.admin.refused.invalid-date': 'That is not a date.',
  'schedule.admin.refused.invalid-time': 'That is not a time.',
  'schedule.admin.refused.round-exists': 'That {word:round} is already in the schedule.',
  'schedule.admin.refused.round-has-games':
    'This {word:round} has games. Move or remove its games first, then remove the {word:round}.',
  'schedule.admin.refused.swap-with-itself': 'Choose a different game to swap with.',
  'schedule.admin.refused.team-plays-itself': 'A team cannot play itself.',
  'schedule.admin.refused.too-many-rounds':
    'This season has used every {word:round} number up to {max}. Start a new season to add more {word:rounds}.',
  'schedule.admin.refused.unknown-game': 'That game is not in the schedule.',
  'schedule.admin.refused.unknown-round': 'That {word:round} is not in the schedule.',
  'schedule.admin.rejected_one':
    '{count} change in the draft no longer fits the schedule and is being left out.',
  'schedule.admin.rejected_other':
    '{count} changes in the draft no longer fit the schedule and are being left out.',
  'schedule.admin.remove': 'Remove game',
  'schedule.admin.removeRound': 'Remove this {word:round}',
  'schedule.admin.removeRoundBlocked_one':
    'This {word:round} has {count} game, so it cannot be removed. Move or remove its game first.',
  'schedule.admin.removeRoundBlocked_other':
    'This {word:round} has {count} games, so it cannot be removed. Move or remove its games first.',
  'schedule.admin.removeRoundNote': 'It has no games, so it can be removed from the draft.',
  'schedule.admin.removeRoundUndated_one':
    'This {word:round} has {count} game with no date yet, so it cannot be removed.',
  'schedule.admin.removeRoundUndated_other':
    'This {word:round} has {count} games with no date yet, so it cannot be removed.',
  'schedule.admin.removedDraftOnly':
    'It was only in the draft, so nothing public has changed. Put it back now and it is exactly as it was; after your next change, or a reload, it is gone.',
  'schedule.admin.removedDraftOnlyNoRound':
    'It was only in the draft, so nothing public has changed. Put it back now and it is as it was, under "Games with no {word:round}"; after your next change, or a reload, it is gone.',
  // A game of the published schedule the draft removes stays where it was, struck through,
  // until the draft is published or discarded (step 2.185).
  'schedule.admin.removedInDraft': 'Removed in this draft.',
  'schedule.admin.removedInDraftNoRound':
    'Removed in this draft, from {round}, which the draft removes too. Put it back and it comes back here, with no {word:round}.',
  'schedule.admin.removedPublished':
    'Nothing public changes until you publish. Put it back now and it is exactly as it was. After you publish, it is moved to the bin, and can be brought back from there.',
  'schedule.admin.removedPublishedNoRound':
    'Nothing public changes until you publish. Put it back now and it is as it was, under "Games with no {word:round}". After you publish, it is moved to the bin, and can be brought back from there.',
  // A removed game that has started, been decided or called off since (step 2.185).
  'schedule.admin.removedRound': 'Removed in this draft: {round}.',
  'schedule.admin.removedRoundsNote':
    'A removed {word:round} comes back with its own number, name and date until the draft is published or discarded.',
  'schedule.admin.removedSince.cancelled':
    'Removed in this draft, and cancelled since: publishing still removes it. Putting it back in the draft keeps it in the schedule, still cancelled; the game itself is put back from its page in Games.',
  'schedule.admin.removedSince.final':
    'Removed in this draft, but it has been played since. Put it back in the draft to publish.',
  'schedule.admin.removedSince.forfeit':
    'Removed in this draft, but it has been decided by forfeit since. Put it back in the draft to publish.',
  'schedule.admin.removedSince.live':
    'Removed in this draft, but it has started since. Put it back in the draft to publish.',
  'schedule.admin.removedSince.postponed':
    'Removed in this draft, and postponed since: publishing still removes it. Putting it back in the draft keeps it in the schedule, still waiting in Games for a new date.',
  // A team in the bin, named in a game it played or was to play (A-17, step 2.180).
  'schedule.admin.removedTeam': '{name} (removed)',
  // A removed game one of whose teams is in the bin: put back, the draft could not be
  // published, so no "Put it back" is offered (step 2.185).
  'schedule.admin.removedTeamInBin':
    'Removed in this draft, and one of its teams is in the bin, so this game stays removed. The team is kept for 30 days.',
  'schedule.admin.renameRound': '{Word:round} name',
  'schedule.admin.renameRoundSubmit': 'Rename {word:round}',
  'schedule.admin.reviewPublish': 'Review and publish',
  'schedule.admin.roundDate': 'Date: {date}',
  'schedule.admin.roundEdit': 'Change or remove this {word:round}',
  'schedule.admin.roundField': '{Word:round}',
  // A round holding games with no date yet (step 2.181): one count, all its games.
  // Games the draft removes, struck through in the round, are said apart (step 2.185).
  'schedule.admin.roundGamesRemoved_one': '{count} game, {removed} removed in this draft',
  'schedule.admin.roundGamesRemoved_other': '{count} games, {removed} removed in this draft',
  'schedule.admin.roundGamesUndated_one': '{count} game, with no date yet',
  'schedule.admin.roundGamesUndated_other': '{count} games, {undated} of them with no date yet',
  'schedule.admin.roundGames_one': '{count} game',
  'schedule.admin.roundGames_other': '{count} games',
  'schedule.admin.roundNoDate': 'No date set',
  'schedule.admin.save': 'Save game',
  'schedule.admin.saved': 'Saved to the draft. It is not public until you publish.',
  'schedule.admin.savedGame': 'Saved to the draft: {game}.',
  'schedule.admin.savedGameAlreadyBack':
    '{game} is already back in the draft. Nothing more was changed.',
  'schedule.admin.savedGamePutBack': 'Put back in the draft: {game}, as it was.',
  'schedule.admin.savedGamePutBackNoRound':
    'Put back in the draft: {game}, under "Games with no {word:round}": {round} was removed from the draft.',
  'schedule.admin.savedGameRemoved': 'Saved to the draft: a game was removed here.',
  // Removing a game from the draft, and putting it back in one tap (step 2.161).
  'schedule.admin.savedGameRemovedNamed': 'Removed: {game}, {round}.',
  'schedule.admin.savedGameRemovedNoRound': 'Removed: {game}, from the games with no {word:round}.',
  'schedule.admin.savedGameRemovedRoundGone':
    'Removed: {game}, {round}. {round} has since been removed from the draft.',
  'schedule.admin.savedGameRound': 'Saved to the draft: {game} is now in {round}.',
  'schedule.admin.savedGamesMovedNoRound_one':
    'Saved to the draft: {count} game moved to the games with no {word:round}.',
  'schedule.admin.savedGamesMovedNoRound_other':
    'Saved to the draft: {count} games moved to the games with no {word:round}.',
  'schedule.admin.savedGamesMoved_one': 'Saved to the draft: {count} game moved to {round}.',
  'schedule.admin.savedGamesMoved_other': 'Saved to the draft: {count} games moved to {round}.',
  'schedule.admin.savedNow': 'Saved now:',
  'schedule.admin.savedNowNothing': '(nothing)',
  'schedule.admin.savedRound': 'Saved to the draft: {round}.',
  'schedule.admin.savedRoundAdded':
    'Saved to the draft: {round} was added. It is not public until you publish.',
  'schedule.admin.savedRoundPutBack':
    'Put back in the draft: {round}, as it was. It is not public until you publish.',
  'schedule.admin.savedRoundRemoved':
    'Saved to the draft: the {word:round} was removed. It is not public until you publish.',
  'schedule.admin.savedRoundRemovedNamed': 'Removed: {round}. It is not public until you publish.',
  'schedule.admin.seasonName': 'Season: {name}',
  'schedule.admin.seasonNotPublic': '{name} (not public yet)',
  'schedule.admin.showInSeasonSettings': 'Show it in Season settings.',
  'schedule.admin.swapChoose': 'Choose a game',
  'schedule.admin.swapNote':
    'The two games trade {word:rounds}, dates, times and courts. The teams stay.',
  'schedule.admin.swapOption': '{game}, {date}',
  'schedule.admin.swapSubmit': 'Swap',
  'schedule.admin.swapWith': 'Swap places with',
  'schedule.admin.time': 'Time',
  // Admin → Schedule: the grid of rounds and games (step 2.52).
  'schedule.admin.title': 'Schedule',
  'schedule.admin.toPutBack': 'Put it back from its page in Games',
  'schedule.admin.toWaiting': 'See the games waiting for a new date',
  // In the schedule's head (step 2.53): the postponed games, to give each a new date.
  'schedule.admin.toWaitingHead': 'Games waiting for a new date',
  // A game's team the season's list does not hold: words, never its id (step 2.180).
  'schedule.admin.unknownTeam': 'Team not in this season',
  'schedule.admin.venueCourt': '{venue}: {court}',
  'schedule.admin.venueOnly': '{venue} (any court)',
  'schedule.admin.venuesLink': 'Venues and courts',
} as const;

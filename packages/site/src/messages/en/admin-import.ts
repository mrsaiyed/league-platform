// English interface text (T-187), one part of `en`, which ../en.ts joins:
// The admin's fixture import.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enAdminImport = {
  // Games of the file the schedule has already, said before anything is added (step 2.166).
  'admin.import.alreadyRow': 'already in the schedule',
  'admin.import.alreadyScheduled_one':
    '{count} of these games is already in the schedule (row {rows}). Adding it puts it in twice: tick it below to leave it out, unless you mean to add it again.',
  'admin.import.alreadyScheduled_other':
    '{count} of these games are already in the schedule (rows {rows}). Adding them puts them in twice: tick them below to leave them out, unless you mean to add them again.',
  'admin.import.apply_one': 'Add {count} game to the schedule draft',
  'admin.import.apply_other': 'Add {count} games to the schedule draft',
  'admin.import.backToSchedule': 'Back to the schedule',
  'admin.import.clashes_one':
    '{count} clash needs a look in the schedule: a team, court or date is double-booked.',
  'admin.import.clashes_other':
    '{count} clashes need a look in the schedule: a team, court or date is double-booked.',
  'admin.import.col.away': 'Away',
  'admin.import.col.date': 'Date',
  'admin.import.col.home': 'Home',
  'admin.import.col.place': 'Venue and court',
  'admin.import.col.row': 'Row',
  'admin.import.col.score': 'Final score',
  'admin.import.col.time': 'Time',
  'admin.import.columns': 'Columns found: {columns}',
  'admin.import.discard': 'Stop reading and forget the file',
  'admin.import.done.apply': 'The games were added to the schedule draft.',
  'admin.import.done.apply-people': 'The people and teams were added.',
  'admin.import.done.discard': 'The file was forgotten. Nothing was imported.',
  'admin.import.done.discard-people': 'The file was forgotten. Nothing was imported.',
  // "Record the final scores" on a past import (step 2.336); the counts follow it.
  'admin.import.done.record-scores': 'The final scores this import carried were looked at again.',
  'admin.import.done.undo': 'The import was undone. Its games are no longer in the draft.',
  'admin.import.done.undo-people':
    'The import was undone. The people, teams and roster places it added were removed.',
  // Step 2.75 fix 2: said only when undo could not write the yes back (a child is still
  // recorded, or the admin saved a value since; S-109, S-281).
  'admin.import.done.undo-people-children':
    'The import was undone. Adding it had set “children in full” back to no: if the league has no child now, you can say yes again in League settings.',
  'admin.import.done.upload': 'The file was uploaded.',
  'admin.import.done.upload-people': 'The file was uploaded.',
  'admin.import.draftEmpty': 'The schedule draft is empty: everything is published.',
  'admin.import.draft_one': 'The schedule draft has {count} change that is not published yet.',
  'admin.import.draft_other': 'The schedule draft has {count} changes that are not published yet.',
  'admin.import.error.ages-unconfirmed':
    'Some birth dates make a person very young or very old. Tick the box to keep them, or fix the file and upload it again.',
  // Which row a refusal is about (step 2.75 fix 1), said after it.
  'admin.import.error.all-left-out':
    'Every row of the file is left out, so there is nothing to add. Untick a row to add it, or upload another file.',
  'admin.import.error.atRow': 'Row {row}.',
  'admin.import.error.birth-date-in-future':
    'A birth date in the file is after today. Fix it and upload the file again.',
  'admin.import.error.change-refused':
    'One of the games could not be added to the draft. Nothing was changed.',
  'admin.import.error.changed-since-read':
    'This import changed while you were looking at it. Here is how it stands now.',
  'admin.import.error.divisions-changed':
    'A {word:division} or team in the file changed after it was checked. Upload the file again. Nothing was added.',
  'admin.import.error.draft-changed':
    'The schedule draft was changed after this import, so undo could not be sure what to take out. Remove the games in the schedule instead.',
  'admin.import.error.draft-too-large':
    'The schedule draft would be too large with these games. Publish or split the file first.',
  'admin.import.error.draft-unreadable': 'The schedule draft cannot be read. Nothing was changed.',
  'admin.import.error.duplicate-unchosen':
    'Choose, for each possible duplicate, the person already in the league or a new person. Nothing was added.',
  'admin.import.error.duplicates-changed':
    'Someone with the same name as a row was added or removed since this preview. Upload the file again for a new preview. Nothing was added.',
  'admin.import.error.file-too-large':
    'The file is too large to import at once. The limit is about {size}, a little less for a file with many rows. Split it into smaller files.',
  'admin.import.error.import-not-found': 'That import is not there.',
  'admin.import.error.invalid-input': 'Something in the form was missing. Try again.',
  'admin.import.error.jersey-taken':
    'A number in the file is already worn on that team. Fix it and upload the file again.',
  'admin.import.error.league-archived':
    'This league is archived, so nothing here can be changed until it is un-archived.',
  'admin.import.error.league-suspended':
    'This league has been taken down, so nothing here can be changed.',
  'admin.import.error.left-out-not-named':
    'Only a row named above as already in the schedule or a likely repeat can be left out. Nothing was added. Look at the rows again and try once more.',
  'admin.import.error.no-account': 'Sign in again to import games.',
  'admin.import.error.no-file': 'Choose a spreadsheet file to upload first.',
  'admin.import.error.no-season':
    'This league has no current season yet, so there is nowhere to import games.',
  'admin.import.error.not-allowed': 'You are not allowed to import games in this league.',
  'admin.import.error.not-applied': 'Only an import that was added can be undone.',
  'admin.import.error.not-reading': 'This file has already been read.',
  'admin.import.error.not-ready': 'This import cannot be added: it is not a checked file waiting.',
  'admin.import.error.people-changed':
    'Something this import added has changed since (fixed on People, moved to the bin, put on another team or given a game), so nothing was undone. Tidy it by hand on People and Teams.',
  'admin.import.error.record-unreadable':
    'What this import added cannot be read, so it cannot be undone. Remove its games in the schedule.',
  'admin.import.error.report-unreadable':
    'The report of this import cannot be read. Upload the file again.',
  'admin.import.error.revision-out-of-date':
    'The schedule was published after the draft was started. Open the schedule, then try again.',
  'admin.import.error.same-name-choices-differ':
    'Rows with the same name that you said are one person need the same choice of who they are. Choose the same for each of them, or say they are different people. Nothing was added.',
  'admin.import.error.same-name-unconfirmed':
    'Some rows have the same name. Say for each group whether they are one person or different people. Nothing was added.',
  // Recording an import's scores needs both permissions (step 2.346): say which it takes.
  'admin.import.error.scores-not-allowed':
    'Recording an import’s final scores needs permission to import games and to score them, and you do not have both in this season. Ask someone who has both to record them.',
  'admin.import.error.season-archived':
    'That season is archived, so it is read-only: nothing can be imported into it, and nothing was changed.',
  'admin.import.error.season-not-found': 'That season is not there any more.',
  'admin.import.error.team-left':
    'A team named in the file has left the league since, so no game is made for it. Undo “Left the league” on the team’s page, or take its games out of the file and upload it again.',
  'admin.import.error.team-not-found':
    'A team named in the file is not there any more. Upload the file again. Nothing was added.',
  'admin.import.error.team-taken':
    'A team in the file could not be made: its name is taken. Rename it in the file and upload it again.',
  'admin.import.error.teams-changed':
    'A team named in the file was removed after it was checked. Upload the file again.',
  'admin.import.error.unknown': 'That did not work. Nothing was changed.',
  'admin.import.error.venues-changed':
    'A venue or court named in the file was removed after it was checked. Upload the file again.',
  'admin.import.fileLabel': 'Spreadsheet file (CSV)',
  'admin.import.fileName': 'File: {name}',
  'admin.import.gamesReady_one': '{count} game can be added.',
  'admin.import.gamesReady_other': '{count} games can be added.',
  'admin.import.gamesTableLabel': 'Games in the file, a table that scrolls sideways',
  'admin.import.gamesTitle': 'Games in the file',
  'admin.import.help':
    'Save the spreadsheet as CSV (UTF-8). Give it one row per game with columns for the date, home team and away team, and if you have them the time, venue, court, {word:round}, game number and final scores. Team and venue names must match the ones in this season. A score decided in overtime can carry the mark after it, such as “61-60 OT” or “61 2OT”.',
  'admin.import.intro':
    'Add many games at once from a spreadsheet. The games go into the schedule draft, so nothing reaches the public until you publish the schedule.',
  // A row the admin keeps or leaves out before adding (step 2.326, S-351).
  'admin.import.leaveOut': 'Leave out row {row}',
  'admin.import.leaveOutAll': 'Leave out every row named above',
  'admin.import.leaveOutTitle': 'Rows to leave out (a row not ticked is added)',
  'admin.import.likelyRepeatRow': 'likely a repeat, home and away swapped',
  'admin.import.likelyRepeats_one':
    '{count} of these games is likely already in the schedule with home and away swapped (row {rows}). Tick it below to leave it out, or leave it to add it as well.',
  'admin.import.likelyRepeats_other':
    '{count} of these games are likely already in the schedule with home and away swapped (rows {rows}). Tick them below to leave them out, or leave them to add them as well.',
  'admin.import.moreGames_one': 'And {count} more game not shown here.',
  'admin.import.moreGames_other': 'And {count} more games not shown here.',
  'admin.import.moreProblems_one': 'And {count} more row with a problem.',
  'admin.import.moreProblems_other': 'And {count} more rows with problems.',
  'admin.import.noFileName': 'File with no name',
  'admin.import.noSeason':
    'This league has no current season yet, so there is nowhere to import games. Set up a season first.',
  'admin.import.none': '–',
  // A preview's count of the scores the file marked as overtime ("61-60 OT", step 2.144).
  'admin.import.overtimeScores_one': '{count} of those scores is marked as decided in overtime.',
  'admin.import.overtimeScores_other': '{count} of those scores are marked as decided in overtime.',
  // The season's past fixtures imports with their undo (step 2.166).
  'admin.import.past.applied': 'Added {when}',
  'admin.import.past.games_one': '{count} game',
  'admin.import.past.games_other': '{count} games',
  'admin.import.past.help':
    'Each file added to this season’s schedule draft. Its undo works while the draft is as the import left it.',
  'admin.import.past.scoresWaiting_one': '{count} final score not recorded yet',
  'admin.import.past.scoresWaiting_other': '{count} final scores not recorded yet',
  'admin.import.past.see': 'See its report',
  'admin.import.past.title': 'Past imports',
  'admin.import.past.why.draft-edited':
    'It can no longer be undone: the draft was changed after this import. Remove its games by hand in the schedule.',
  'admin.import.past.why.draft-gone':
    'It can no longer be undone: the draft it went into was published or thrown away. Remove its games by hand in the schedule.',
  'admin.import.past.why.record-unreadable':
    'It can no longer be undone: its record could not be read. Remove its games by hand in the schedule.',
  'admin.import.past.why.undone': 'Undone {when}: its games were taken out of the draft.',
  'admin.import.people.ageRow': 'Row {row}: {years} years old',
  'admin.import.people.agesConfirm': 'Keep these birth dates',
  'admin.import.people.agesTitle': 'Birth dates to check',
  'admin.import.people.apply': 'Add the people and teams',
  'admin.import.people.col.birthDate': 'Birth date',
  'admin.import.people.col.name': 'Name',
  'admin.import.people.col.number': 'Number',
  'admin.import.people.col.role': 'Role',
  'admin.import.people.col.row': 'Row',
  'admin.import.people.col.team': 'Team',
  'admin.import.people.countUpTo_one':
    'The file names {count} person, or up to {most} if the same-named rows are different people.',
  'admin.import.people.countUpTo_other':
    'The file names {count} people, or up to {most} if the same-named rows are different people.',
  'admin.import.people.count_one': 'The file names {count} person.',
  'admin.import.people.count_other': 'The file names {count} people.',
  'admin.import.people.created':
    'Added: {people} people, {teams} teams, {entries} places on rosters.',
  'admin.import.people.createdDivisions':
    '{Word:divisions} created: {divisions}. Teams put in or moved to a {word:division}: {moved}.',
  'admin.import.people.division.moved': '{team}: moved to {division} from {from}',
  'admin.import.people.division.new-team': '{team}: created in {division}',
  'admin.import.people.division.placed': '{team}: put in {division}',
  'admin.import.people.division.stays': '{team}: stays in {division}',
  'admin.import.people.divisionRefused':
    'Row {row}: {team} stays in {from}, not moved to {division}, because it has games. Move it on its team page if you mean to.',
  'admin.import.people.divisionStays_one': '{count} team is already in its {word:division}.',
  'admin.import.people.divisionStays_other': '{count} teams are already in their {word:divisions}.',
  'admin.import.people.divisionsTitle': '{Word:divisions}',
  'admin.import.people.divisionsToCreate': '{Word:divisions} to create: {divisions}',
  'admin.import.people.duplicateFor': 'Row {row}: {first} {last}',
  'admin.import.people.duplicateForBorn': 'Row {row}: {first} {last}, born {year}',
  'admin.import.people.duplicateNew': 'Add as a new person',
  'admin.import.people.duplicateUse': 'Use {name}, already in the league',
  'admin.import.people.duplicateUseBorn': 'Use {name}, born {year}, already in the league',
  'admin.import.people.duplicateUseBornTeam': 'Use {name}, born {year}, on {team}',
  'admin.import.people.duplicateUseTeam': 'Use {name}, on {team}',
  'admin.import.people.duplicatesHelp':
    'These rows have the same name as someone already in the league. Nothing is merged without you: choose for each row.',
  'admin.import.people.duplicatesTitle': 'Possible duplicates',
  'admin.import.people.expired':
    'This preview was erased: a preview keeps the names in the file for 24 hours, or until a person is erased. Upload the file again.',
  'admin.import.people.fileLabel': 'People and teams file (CSV)',
  'admin.import.people.help':
    'One row per person: first name and last name, and if you have them birth date, team, number and role (player or coach). A row with only a team name adds that team. Teams the season has not got are created. A {Word:division} column puts each team in its {word:division}, and {word:divisions} the season has not got are created.',
  'admin.import.people.refused.roster-full': 'the roster is full',
  'admin.import.people.refused.roster-locked': 'rosters are locked',
  'admin.import.people.refused.team-left': 'the team has left',
  'admin.import.people.refusedDivisionRow':
    'Row {row}: the team has games, so it stayed in its {word:division}.',
  'admin.import.people.refusedRow': 'Row {row}: added to the league, not to the team ({reason}).',
  'admin.import.people.refusedTitle': 'Not put on a team',
  'admin.import.people.role.coach': 'Coach',
  'admin.import.people.role.player': 'Player',
  'admin.import.people.rosterCount_one': '{count} place on a team roster.',
  'admin.import.people.rosterCount_other': '{count} places on team rosters.',
  'admin.import.people.rowsTableLabel': 'Rows in the file, a table that scrolls sideways',
  'admin.import.people.rowsTitle': 'Rows',
  'admin.import.people.sameInFileApart': 'These are different people: add one for each row',
  'admin.import.people.sameInFileHelp':
    'These rows have the same name and the same birth date, or none. Say for each group whether they are one person, added once and put on every team its rows name, or different people, one for each row. If they are one person and also possible duplicates, choose the same for each of their rows.',
  'admin.import.people.sameInFileOne': 'These rows are one person',
  'admin.import.people.sameInFileRow': 'Rows {rows}: {first} {last}',
  'admin.import.people.sameInFileTitle': 'One person or two?',
  'admin.import.people.teamsToCreate': 'Teams to create: {teams}',
  'admin.import.people.template': 'Download the people and teams template (CSV)',
  'admin.import.people.title': 'Import people and teams',
  'admin.import.people.undo': 'Undo this import',
  'admin.import.people.undoHelp':
    'Undo removes the people, teams, roster places and {word:divisions} this import added, and puts teams it moved back in their {word:divisions}, as long as none of them has changed since.',
  'admin.import.people.upload': 'Upload people and teams',
  'admin.import.place': '{venue}, {court}',
  'admin.import.problemRow': 'Row {row}: {message}',
  'admin.import.problemsHelp':
    'Fix these rows in the spreadsheet and import them again later if you need them. The other rows can be added now.',
  'admin.import.problemsTitle_one': '{count} row will be left out',
  'admin.import.problemsTitle_other': '{count} rows will be left out',
  // An import's final scores, recorded on publishing or from its button (step 2.336, S-385):
  // the command's own counts, in words.
  'admin.import.recordScores': 'Record the final scores',
  'admin.import.recorded.changed':
    'An import changed while its final scores were being recorded, perhaps by someone else at the same time. Open the import page to see which are still waiting.',
  'admin.import.recorded.failed':
    'Some imports’ final scores could not be recorded. Open the import page to see which are still waiting.',
  'admin.import.recorded.leftAlone_one':
    '{count} was left as it was: its game already has a result, was cancelled, or is scored in the live tracker.',
  'admin.import.recorded.leftAlone_other':
    '{count} were left as they were: their games already have a result, were cancelled, or are scored in the live tracker.',
  'admin.import.recorded.none': 'There were no final scores left to record.',
  'admin.import.recorded.notAllowed':
    'Final scores were not recorded: that needs permission to score games as well as to import them, which you do not have in this season. Someone who has both can record them from the import page.',
  'admin.import.recorded.postponed_one': '{count} is waiting: its game was postponed.',
  'admin.import.recorded.postponed_other': '{count} are waiting: their games were postponed.',
  'admin.import.recorded.recorded_one': '{count} final score was recorded.',
  'admin.import.recorded.recorded_other': '{count} final scores were recorded.',
  'admin.import.recorded.refused_one':
    "{count} was not recorded: it is a tie, and this season's rules do not allow ties.",
  'admin.import.recorded.refused_other':
    "{count} were not recorded: they are ties, and this season's rules do not allow ties.",
  'admin.import.recorded.waiting_one': '{count} is waiting: its game is not published yet.',
  'admin.import.recorded.waiting_other': '{count} are waiting: their games are not published yet.',
  'admin.import.reload': 'Reload',
  'admin.import.roundsToAdd': 'Adding these games also adds these {word:rounds}: {rounds}.',
  'admin.import.rowsRead_one': '{count} row read.',
  'admin.import.rowsRead_other': '{count} rows read.',
  'admin.import.score': '{home}–{away}',
  // A score the file marked as overtime: "OT" as the public pill writes it (display.finalOvertime).
  // For translators: "_one" has no {count}.
  'admin.import.scoreOvertime_one': '{home}–{away} OT',
  'admin.import.scoreOvertime_other': '{home}–{away} {count}OT',
  'admin.import.scoresRecorded_one': '{count} final score has been recorded.',
  'admin.import.scoresRecorded_other': '{count} final scores have been recorded.',
  'admin.import.scoresWaiting_one':
    '{count} final score will be recorded once its game is published.',
  'admin.import.scoresWaiting_other':
    '{count} final scores will be recorded once their games are published.',
  'admin.import.scores_one': '{count} of them has a final score.',
  'admin.import.scores_other': '{count} of them have final scores.',
  'admin.import.season': 'Importing into: {season}',
  'admin.import.status.applied': 'These games were added to the schedule draft.',
  'admin.import.status.failed': 'This file could not be used.',
  'admin.import.status.reading':
    'The file is being read. This usually takes a few seconds: reload the page to see the report.',
  'admin.import.status.ready':
    'The file has been checked. Look over the report, then add the games.',
  'admin.import.status.undone': 'This import was undone: its games were taken out of the draft.',
  // The link to the empty fixtures file with the columns named (step 2.144, P3).
  'admin.import.template': 'Download the template (CSV)',
  // The fixture import screen (Admin → Schedule → Import fixtures, P7 §4 "Also", O-4).
  'admin.import.title': 'Import games',
  'admin.import.undo': 'Undo this import',
  'admin.import.undoHelp':
    'Undo takes exactly these games out of the draft again. It works until someone changes or publishes the draft.',
  'admin.import.upload': 'Upload and check',
  'admin.import.uploadAnother': 'Upload a different file',
  'admin.import.warningsTitle': 'Worth a look',
} as const;

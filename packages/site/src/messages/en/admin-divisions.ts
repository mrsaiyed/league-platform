// English interface text (T-187), one part of `en`, which ../en.ts joins:
// Admin → Season settings → Divisions (step 2.49).
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
export const enAdminDivisions = {
  'adminDivisions.add.submit': 'Add the {word:division}',
  'adminDivisions.add.title': 'Add a {word:division}',
  'adminDivisions.change.label': 'Change {name}',
  'adminDivisions.change.submit': 'Save',
  'adminDivisions.field.color': 'Color',
  'adminDivisions.field.name': 'Name',
  'adminDivisions.field.nameHelp': 'Such as East, or Mecca Conference. Up to 120 letters.',
  // A division's color is a choice of two (step 2.170), as a team's is.
  'adminDivisions.field.noDivisionColor': 'No {word:division} color',
  'adminDivisions.field.thisColor': 'This color',
  'adminDivisions.heldByDivisions':
    '{name} cannot be removed while {word:divisions} sit under it. Remove them first.',
  'adminDivisions.heldByTeams_one':
    '{name} cannot be removed while a team is in it. Move it to another {word:division}, or out of {word:divisions}, in Teams first.',
  'adminDivisions.heldByTeams_other':
    '{name} cannot be removed while {count} teams are in it. Move them to another {word:division}, or out of {word:divisions}, in Teams first.',
  'adminDivisions.intro':
    'Group the season’s teams. Each {word:division} has its own name and color, in the order you set.',
  'adminDivisions.list': 'The season’s {word:divisions}',
  'adminDivisions.move.down': 'Move down',
  'adminDivisions.move.downLabel': 'Move {name} down',
  'adminDivisions.move.up': 'Move up',
  'adminDivisions.move.upLabel': 'Move {name} up',
  'adminDivisions.noSeason':
    'The league has no season yet. {Word:divisions} belong to a season, so they come once it has one.',
  'adminDivisions.none':
    'This season has no {word:divisions}, so all its teams play in one group. Add a {word:division} to split them.',
  // The dot picture (step 2.357, T-1099): a sketch of where the placed teams are, staff only.
  'adminDivisions.picture.bar': '10 miles',
  'adminDivisions.picture.label':
    'A sketch of where the {count} placed {word:teams} are, one color a {word:division}, with no map behind it. The same facts are in the lists below.',
  'adminDivisions.picture.staffOnly': 'Staff only',
  'adminDivisions.picture.title': 'Where the {word:teams} are',
  // While a school or team of the season has no place (step 2.354, S-416).
  'adminDivisions.placesMissing_one': '{placed} of {count} school has a place.',
  'adminDivisions.placesMissing_other': '{placed} of {count} schools have a place.',
  'adminDivisions.problem.changed-since-read':
    'Someone else changed this just now. The screen shows it as it is now: try again.',
  'adminDivisions.problem.division-has-subdivisions':
    '{Word:divisions} sit under this one. Remove them first.',
  'adminDivisions.problem.division-has-teams':
    'A team is in this {word:division} now. Move it to another {word:division} in Teams first.',
  'adminDivisions.problem.division-name-taken':
    'Another {word:division} of this season has that name. Choose another one.',
  'adminDivisions.problem.division-not-found':
    'That {word:division} is not there any more. The screen shows the {word:divisions} as they are now.',
  'adminDivisions.problem.division-parent-in-bin':
    'The {word:division} it sat under is in the bin. Put that one back first.',
  'adminDivisions.problem.divisions-incomplete':
    'The {word:divisions} changed just now. The screen shows them as they are now: try again.',
  'adminDivisions.problem.invalid-input': 'Give the {word:division} a name, of up to 120 letters.',
  'adminDivisions.problem.not-allowed': 'You cannot change this season’s {word:divisions}.',
  'adminDivisions.problem.not-confirmed': 'Tick the box first, to say you are sure.',
  'adminDivisions.problem.restore-name-taken':
    'Another {word:division} has its name now. Rename that one, then put this one back.',
  'adminDivisions.problem.season-not-found':
    'That season is not there any more. Reload the page to see the seasons as they are.',
  'adminDivisions.problem.unknown': 'That could not be done just now. Try again.',
  'adminDivisions.putBack.label': 'Put {name} back',
  'adminDivisions.putBack.submit': 'Put it back',
  'adminDivisions.remove.body':
    'It goes to the bin, where it is kept for 30 days. Nothing else goes with it.',
  'adminDivisions.remove.confirm': 'Yes, remove {name}',
  'adminDivisions.remove.label': 'Remove {name}',
  'adminDivisions.remove.submit': 'Remove the {word:division}',
  'adminDivisions.said.created': 'Added: {name}.',
  'adminDivisions.said.moved': 'Moved: {name}.',
  'adminDivisions.said.removed': 'Removed: {name}. It is kept in the bin for 30 days.',
  'adminDivisions.said.restored': 'Put back: {name}.',
  'adminDivisions.said.saved': 'Saved: {name}.',
  // Suggest by distance (step 2.358; design divisions-by-place §6, S-417, S-418): staff only.
  'adminDivisions.suggest.again': 'Suggest again',
  'adminDivisions.suggest.cancel': 'Cancel',
  'adminDivisions.suggest.compare': 'Longest trip: {today} today, {suggested} suggested.',
  'adminDivisions.suggest.count': '{Word:divisions}',
  'adminDivisions.suggest.empty': '{name} will be empty. Remove it by hand if you wish.',
  'adminDivisions.suggest.even': 'Keep sizes even',
  'adminDivisions.suggest.evenEach_one': '1 {word:team} in each',
  'adminDivisions.suggest.evenEach_other': '{count} {word:teams} in each',
  'adminDivisions.suggest.from': 'From {name}',
  'adminDivisions.suggest.go': 'Go',
  'adminDivisions.suggest.groups': 'The suggestion',
  'adminDivisions.suggest.hasGames': 'Has games: stays',
  'adminDivisions.suggest.intro': 'Near {word:teams} together. You decide.',
  'adminDivisions.suggest.leftOut': 'Not in the suggestion, staying where they are: {names}.',
  'adminDivisions.suggest.longTripFigure': '{figure} miles',
  'adminDivisions.suggest.longTripLabel': 'A long trip is over',
  'adminDivisions.suggest.longest': 'Longest trip {miles} ({time}) · usual {usual}',
  'adminDivisions.suggest.make': 'Suggest',
  'adminDivisions.suggest.move': 'Move',
  'adminDivisions.suggest.moveTo': 'Move {team} to',
  'adminDivisions.suggest.moved_one': '1 {word:team} moves.',
  'adminDivisions.suggest.moved_other': '{count} {word:teams} move.',
  'adminDivisions.suggest.newName': '{Word:division} {number}',
  'adminDivisions.suggest.nothingYet':
    'Nothing changes until you press Use these {word:divisions}.',
  'adminDivisions.suggest.open': 'Suggest {word:divisions} by distance',
  'adminDivisions.suggest.pastFigure': 'Past your {figure} miles:',
  'adminDivisions.suggest.pastTrip': '{from} to {to}.',
  'adminDivisions.suggest.pin': 'Pin {team}',
  'adminDivisions.suggest.pinButton': 'Pin',
  'adminDivisions.suggest.pinned': 'Pinned',
  'adminDivisions.suggest.problem.moreDivisionsThanTeams':
    'There are more {word:divisions} than teams with a place. Ask for fewer.',
  'adminDivisions.suggest.problem.staysAcrossKeptApart':
    'Teams kept apart are pinned to the same {word:division}. Unpin one.',
  'adminDivisions.suggest.problem.staysDoNotFit':
    'The teams that stay where they are do not fit these sizes. Turn off Keep sizes even, or ask for another number.',
  'adminDivisions.suggest.problem.tooFewDivisions': 'Ask for more {word:divisions}.',
  'adminDivisions.suggest.refused.changed-since-read':
    'The teams or {word:divisions} changed since the suggestion, so nothing was saved. Here is the suggestion again.',
  'adminDivisions.suggest.refused.division-name-taken':
    'A {word:division} already has the name of a new one, so nothing was saved. Rename it, then try again.',
  'adminDivisions.suggest.refused.other': 'Nothing was saved. Here is the suggestion again.',
  'adminDivisions.suggest.refused.team-has-games':
    'A team got a game since the suggestion, so nothing was saved. It stays where it is: here is the suggestion again.',
  'adminDivisions.suggest.teams_one': '1 {word:team}',
  'adminDivisions.suggest.teams_other': '{count} {word:teams}',
  'adminDivisions.suggest.title': 'Suggest {word:divisions} by distance',
  'adminDivisions.suggest.today': 'Today {from} and {to} are both in {name}.',
  'adminDivisions.suggest.use': 'Use these {word:divisions}',
  'adminDivisions.suggest.used_one': 'Done: 1 {word:team} moved.',
  'adminDivisions.suggest.used_other': 'Done: {count} {word:teams} moved.',
  'adminDivisions.teamsNone': 'No teams in it yet.',
  'adminDivisions.teams_one': '1 team: {names}',
  'adminDivisions.teams_other': '{count} teams: {names}',
  'adminDivisions.title': '{Word:divisions}',
  'adminDivisions.toTeams': 'Go to Teams',
  // Each division checked for long trips (step 2.357; S-405, S-414, S-418): staff only.
  'adminDivisions.travel.longest': 'Longest trip: {miles}, {from} to {to} ({time}).',
  'adminDivisions.travel.noPlace': 'No place yet: {names}.',
  'adminDivisions.travel.usual': 'Usual trip: {miles} ({time}).',
  'adminDivisions.travel.warning_one':
    '{name}: {miles}, {from} to {to} ({time}). 1 trip in this {word:division} is past {figure} miles, the league’s long trip.',
  'adminDivisions.travel.warning_other':
    '{name}: {miles}, {from} to {to} ({time}). {count} trips in this {word:division} are past {figure} miles, the league’s long trip.',
} as const;

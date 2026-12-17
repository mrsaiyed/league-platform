// English interface text (T-187), one part of `en`, which ../en.ts joins:
// The admin's teams and rosters.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enAdminTeams = {
  'adminTeams.add.choose': 'Choose a person',
  // The heading of the form that puts someone already in the league on this roster; the
  // form for a new player comes first (step 2.194's walk).
  'adminTeams.add.fromLeague': 'Someone already in the league',
  'adminTeams.add.noOne': 'Everyone in the league list is already on this roster.',
  // When the league's list of people has nobody in it at all.
  'adminTeams.add.nobody':
    'Nobody is in the league’s list yet. Add a new player with the form above.',
  // Step 2.157: for a role that may not read the league's list of people (a club admin).
  'adminTeams.add.notAllowed':
    "Your role in this league does not include its list of people, so no one can be chosen from it here. If it should, ask the league's owner or an admin.",
  'adminTeams.add.number': 'Jersey number (0 to 99, or 00)',
  'adminTeams.add.person': 'Person',
  'adminTeams.add.readFailed':
    'The roster or the league list could not be read just now. Reload the page to try again.',
  'adminTeams.add.role': 'Role',
  'adminTeams.add.submit': 'Add to the roster',
  'adminTeams.add.title': 'Add someone to this team',
  'adminTeams.allTeams': 'All teams',
  'adminTeams.byNumber': '#{number}',
  // A team form refused because the team or the line changed meanwhile (step 2.155 part 3):
  // the screen keeps what was typed and shows "Saved now" beside it, and this says so.
  'adminTeams.changedMeanwhile':
    'Someone else changed this team since you opened this page, so it was not saved. What you typed is kept, and beside each box that differs is what is saved now. Save again to replace it with yours.',
  'adminTeams.confirm': 'Yes, I am sure: move it to the bin',
  // A refused "Add team", beside the box it is about (step 2.155): each names its box.
  'adminTeams.create.problem.color':
    'The color could not be read. Choose it again, or choose “No team color”.',
  'adminTeams.create.problem.name': "The team's name is needed, at most 120 characters.",
  'adminTeams.create.problem.shortName':
    'The web address name can have only small letters, numbers and single dashes, like blue-jays.',
  // At the top of the new team's own page, beside its name, once (step 2.155).
  'adminTeams.create.saved': 'Saved: {name} was added to the season.',
  'adminTeams.create.submit': 'Add team',
  'adminTeams.create.title': 'Add a team',
  'adminTeams.done.added': 'Added to the roster.',
  'adminTeams.done.left': 'The player was marked as having left.',
  'adminTeams.done.moved': 'The roster order was saved.',
  'adminTeams.done.putBack':
    'The player was put back on the roster. Their games and numbers are as they were.',
  'adminTeams.done.putBackNoNumber':
    'The player is back on the roster with no number, because someone else now wears theirs. Give them a number.',
  'adminTeams.done.removed': 'Moved to the bin: the team is kept there for 30 days.',
  // Step 2.184: the removal's answer on Teams leads to the team's people, now on People.
  'adminTeams.done.removedPeople': 'The people on its roster are still on the league list.',
  'adminTeams.done.removedRosterNone': 'Nobody was on its roster.',
  'adminTeams.done.removedRoster_one': '{count} person was on its roster.',
  'adminTeams.done.removedRoster_other': '{count} people were on its roster.',
  'adminTeams.done.removedToPeople': 'See them in People',
  'adminTeams.done.teamBack': 'The mark is off: the team is playing in the league again.',
  'adminTeams.done.teamLeft': 'The team is marked as having left the league.',
  'adminTeams.done.updated': 'The team was saved.',
  'adminTeams.edit.submit': 'Save team details',
  'adminTeams.edit.title': 'Team details',
  'adminTeams.field.color': 'Color',
  'adminTeams.field.division': '{Word:division}',
  // A team's color offered from its logo (step 2.272): worked out in the admin's own
  // browser from the picture's pixels; the picture is not sent or kept, only the color.
  'adminTeams.field.logo': "Take the color from the team's logo",
  'adminTeams.field.logoHint':
    "This picture only picks the team's colors. To show it as the team's logo, save it under Logo.",
  'adminTeams.field.logoNoColor': 'No color was found in that picture. Pick one above.',
  'adminTeams.field.logoOffered': 'Color taken from the logo. Keep it or pick another, then save.',
  'adminTeams.field.logoUnreadable':
    'That file could not be read as a picture. Try a PNG, JPEG or SVG, or pick a color above.',
  'adminTeams.field.name': 'Name',
  // A team's color is a choice of two (step 2.170): none, the league's own colors, or this one.
  'adminTeams.field.noTeamColor': 'No team color',
  'adminTeams.field.rosterVisibility': 'Who sees the people on this team',
  'adminTeams.field.shortName':
    'Web address name (we make one from the name if you leave this empty)',
  'adminTeams.field.shortNameHint': 'Small letters, numbers and single dashes, like gym-rats.',
  'adminTeams.field.statsVisibility': "Who sees this team's players' statistics",
  'adminTeams.field.thisColor': 'This color',
  // A refusal said beside the box it is about, naming it (step 2.155).
  'adminTeams.fieldRefused': '{field}: {why}',
  'adminTeams.find.allOnRoster': 'Everyone found here is already on this roster.',
  'adminTeams.find.byNameOnly':
    'People are found here by name, not by email address, so nothing was searched. Type part of their name.',
  'adminTeams.find.clear': 'Show everyone',
  'adminTeams.find.foundFor': 'People whose name holds “{search}”.',
  'adminTeams.find.label': 'Find a person by name',
  'adminTeams.find.next': 'Next page',
  'adminTeams.find.nobody':
    'Nobody in the league list here. Try another name, or add them as someone new above.',
  'adminTeams.find.page': 'Page {page} of the league list, 200 to a page.',
  'adminTeams.find.previous': 'Previous page',
  'adminTeams.find.submit': 'Find',
  // After a team's name in the list, with the space before it: " (North)".
  'adminTeams.inDivision': ' ({division})',
  // S-87: a team that leaves the league mid-season. Its results stay, it is marked in
  // public, and it is offered for no new game; its games to come are the admin's to settle.
  'adminTeams.leftLeague.body':
    'If this team leaves the league mid-season, mark it here. Its results stay, so other teams’ records still add up. It is marked “Left the league” in the standings and on Teams, and it is offered for no new game. Its games still to come stay in the schedule: forfeit or cancel each one from Games.',
  'adminTeams.leftLeague.isLeft':
    'This team has left the league. Its results stay, it is marked “Left the league” in the standings and on Teams, and it is offered for no new game. Its games still to come are yours to forfeit or cancel, each one, from Games.',
  'adminTeams.leftLeague.mark': 'Mark as having left the league',
  'adminTeams.leftLeague.title': 'If this team leaves the league',
  'adminTeams.leftLeague.titleLeft': 'This team has left the league',
  'adminTeams.leftLeague.toLaterGames': 'See its games still to come',
  'adminTeams.leftLeague.undo': 'Take the mark off: it has not left',
  'adminTeams.leftLeague.undoBody':
    'Marked by mistake, or the team is back? Taking the mark off makes it a team of the league again, offered for new games.',
  'adminTeams.leftMark': 'Left the league',
  'adminTeams.logo.current': 'The logo of {name}',
  'adminTeams.logo.field': 'Choose a picture',
  'adminTeams.logo.hint':
    'A PNG, JPEG or SVG picture. Your device makes it at most 256 pixels wide and high and keeps it as a PNG.',
  'adminTeams.logo.ready': 'This is the logo as it will be kept. Save it to keep it.',
  'adminTeams.logo.remove': 'Remove logo',
  'adminTeams.logo.removeLabel': 'Remove the logo of {name}',
  'adminTeams.logo.submit': 'Save logo',
  'adminTeams.logo.title': 'Logo',
  'adminTeams.logo.tooBig':
    'That picture is too large a file even made smaller: a logo can be at most 64 KB. Choose a simpler picture.',
  'adminTeams.logo.unreadable': 'This browser cannot show that file as a picture. Choose another.',
  'adminTeams.newPerson.firstName': 'First name',
  'adminTeams.newPerson.lastName': 'Last name',
  'adminTeams.newPerson.submit': 'Add the person and put them on the roster',
  'adminTeams.newPerson.title': 'A new player, not in the league yet',
  'adminTeams.noDivision': 'No {word:division}',
  'adminTeams.noName': 'No name yet',
  // The admin's Teams screens (step 2.51, P4 §3, P7 §2).
  'adminTeams.noSeason': 'This league has no current season yet. Add one in Season settings first.',
  'adminTeams.none': 'No teams yet.',
  // Step 2.293: a season asked for on Teams that is not one this person may manage the
  // teams of (another program's, for an admin limited to one): said, nothing of it shown.
  'adminTeams.notYourSeason': 'This is not a season whose teams you manage.',
  // Fix 1: the way out of that panel, to Teams with no season asked (their current one).
  'adminTeams.notYourSeason.back': 'Show your teams',
  'adminTeams.openRoster': 'Roster',
  'adminTeams.ownColors': "The league's own colors",
  // A person's name as the Teams screens show it; a language may put the parts the other way.
  // Step 2.184: a team's page in parts, reached by the short row at its top.
  'adminTeams.part.add': 'Add a player',
  'adminTeams.part.details': 'Details',
  'adminTeams.part.label': 'Parts of this team’s page',
  'adminTeams.part.numbers': 'Who sees the numbers',
  'adminTeams.part.remove': 'Remove this team',
  'adminTeams.part.roster': 'Roster',
  'adminTeams.personName': '{firstName} {lastName}',
  'adminTeams.places.atGym': 'At its home gym, {gym}',
  'adminTeams.places.back': 'Back to the teams',
  'adminTeams.places.changed':
    'Someone changed this since the page was drawn. The page now shows what is saved; try again.',
  'adminTeams.places.choices': '“{text}” is the name of more than one town. Which one?',
  'adminTeams.places.cleared': 'Saved: no place yet.',
  'adminTeams.places.count_one': '{placed} of {count} {word:team} has a place',
  'adminTeams.places.count_other': '{placed} of {count} {word:teams} have a place',
  'adminTeams.places.divisionsLink': '{Word:divisions}: check the trips, or suggest by distance',
  'adminTeams.places.empty': 'This season has no teams yet.',
  'adminTeams.places.field': 'ZIP code or town of {name} (Town, ST)',
  'adminTeams.places.fieldShort': 'ZIP code or town',
  'adminTeams.places.found': 'Found: {text}',
  'adminTeams.places.groupNeeding': 'No place yet',
  'adminTeams.places.groupPlaced': 'Has a place',
  'adminTeams.places.itsTeams': 'Its teams: {teams}',
  'adminTeams.places.link': 'Where {word:teams} are',
  'adminTeams.places.lone': '{Word:teams} on their own',
  'adminTeams.places.needing': 'Still needing a place: {names}',
  'adminTeams.places.next': 'Next: check your {word:divisions}',
  'adminTeams.places.none': 'No place yet',
  'adminTeams.places.notFound':
    'We don’t know “{text}”. Try the gym’s ZIP code, or the town as Town, ST.',
  'adminTeams.places.paste.hint':
    'One {word:team} a line: its name, then its ZIP code or town. For example: Amberwick Collegiate, 76502',
  'adminTeams.places.paste.label': 'The list',
  'adminTeams.places.paste.noName':
    'No school or team of this season has this name, so it was not saved.',
  'adminTeams.places.paste.noPlace': 'No ZIP code or town after the name, so it was not saved.',
  'adminTeams.places.paste.saved_one': 'Saved {count} place.',
  'adminTeams.places.paste.saved_other': 'Saved {count} places.',
  'adminTeams.places.paste.submit': 'Save the list',
  'adminTeams.places.paste.title': 'Paste a list',
  'adminTeams.places.paste.unsaved': 'Not saved',
  'adminTeams.places.pick': 'Which town?',
  'adminTeams.places.refused':
    'Not saved: your role in this league does not include saying where its schools are.',
  'adminTeams.places.save': 'Save the place',
  'adminTeams.places.saved': 'Saved: {text}',
  'adminTeams.places.sub':
    'Where each school plays, given once for all its teams, so {word:divisions} and schedules can keep trips short. Staff only: it is never on a public page.',
  'adminTeams.places.teamsNoPlace': 'No place yet, left out of distances: {teams}',
  'adminTeams.places.title': 'Where {word:teams} are',
  'adminTeams.places.tooLong': 'A place is at most 80 letters: a ZIP code, or a town as Town, ST.',
  'adminTeams.places.usePick': 'Use this town',
  // Step 2.293 (S-288): the program a season or team is of, said to someone who manages
  // more than one (a school's boys' and girls' teams, say).
  'adminTeams.programLine': 'Program: {program}',
  // The bin has its screen (step 2.77): the notice after a removal leads to it.
  // A-17: only a team with no games, played or without a result, goes to the bin. The team
  // is "it" throughout the panel, as in step 2.161's "its roster".
  'adminTeams.remove.body':
    'A team with no games, played or waiting for a result, can be moved to the bin. It is kept for 30 days.',
  'adminTeams.remove.cannot':
    '{name} cannot be removed this season: its results are part of other teams’ records.',
  'adminTeams.remove.gamesUnknown':
    'How many games the team has could not be read just now. Reload the page to try again.',
  // Published games the draft removes: they hold the team until the draft is published.
  'adminTeams.remove.inDraft_one':
    '{count} of them is removed in the draft, which is not published yet: publish the schedule to finish.',
  'adminTeams.remove.inDraft_other':
    '{count} of them are removed in the draft, which is not published yet: publish the schedule to finish.',
  // Advice for a team with results that has left: never a way to remove it.
  'adminTeams.remove.leftAdvice':
    'If the team has left the league, mark it so above, under “If this team leaves the league”: it stays, with the games it played, and its games still to come are yours to forfeit or cancel in Games.',
  'adminTeams.remove.noDay': 'no day yet',
  'adminTeams.remove.notYet': '{name} cannot be removed yet: it has games without a result.',
  'adminTeams.remove.notYetWay':
    'Remove them from the schedule in Schedule, or cancel this week’s in Games. Do not record them as forfeited: a forfeit is a result, and a team with a result cannot be removed.',
  'adminTeams.remove.openNone': 'It has no game without a result.',
  // "{which}": up to three games, each adminTeams.remove.roundDay, joined by "; ".
  'adminTeams.remove.openWhich_one': 'It has {count} game without a result yet: {which}.',
  'adminTeams.remove.openWhich_other': 'It has {count} games without a result yet: {which}.',
  'adminTeams.remove.open_one': 'It has {count} game without a result yet.',
  'adminTeams.remove.open_other': 'It has {count} games without a result yet.',
  'adminTeams.remove.playedNone': 'This team has played no games.',
  'adminTeams.remove.played_one': 'This team has played {count} game.',
  'adminTeams.remove.played_other': 'This team has played {count} games.',
  'adminTeams.remove.rosterNone': 'Nobody is on its roster now.',
  'adminTeams.remove.rosterUnknown':
    'The roster could not be read just now, so how many people are on it is not shown.',
  'adminTeams.remove.roster_one':
    '{count} person is on its roster now. Once the team is removed, they can be taken off the league list.',
  'adminTeams.remove.roster_other':
    '{count} people are on its roster now. Once the team is removed, they can be taken off the league list.',
  'adminTeams.remove.roundDay': '{Word:round} {round}, {day}',
  'adminTeams.remove.submit': 'Move the team to the bin',
  'adminTeams.remove.title': 'Remove this team',
  'adminTeams.remove.toGames': 'Go to Games',
  'adminTeams.remove.toPublish': 'Go to publishing',
  'adminTeams.remove.toSchedule': 'Go to Schedule',
  'adminTeams.roster.atLargest':
    'This roster is at the season’s largest size ({max}, coaches not counted), so nobody more can join until someone is marked as having left.',
  'adminTeams.roster.backAlready':
    'They are on this roster again, so there is nothing to put back.',
  'adminTeams.roster.belowSmallest':
    'A reminder: this roster has {count} of the {min} players the season asks for at least. Nothing is stopped.',
  // Step 2.184: a roster line is one line; "Edit" opens that player's own form.
  'adminTeams.roster.close': 'Close',
  'adminTeams.roster.edit': 'Edit',
  'adminTeams.roster.editLabel': 'Edit {name}',
  'adminTeams.roster.entryLabel': 'The roster line of {name}',
  'adminTeams.roster.leftLine': '{name}, left on {date}',
  'adminTeams.roster.leftOn': 'Left the team on',
  'adminTeams.roster.leftOnHelp': 'The day they left: today or a day before.',
  'adminTeams.roster.leftTitle': 'Left the team',
  'adminTeams.roster.locksOn':
    'Rosters in this season lock on {date}. From that day on only the owner and admins change a roster.',
  'adminTeams.roster.markLeft': 'Mark as left the team',
  'adminTeams.roster.moveDown': 'Move down',
  'adminTeams.roster.moveUp': 'Move up',
  'adminTeams.roster.name': 'Name',
  'adminTeams.roster.noNumber': 'No number',
  'adminTeams.roster.none': 'Nobody is on this roster yet.',
  // S-84: a person on the roster who is in the bin, not on the league list (step 2.77).
  'adminTeams.roster.notOnTheList': '(not on the league list: in the bin)',
  'adminTeams.roster.number': 'Number',
  'adminTeams.roster.numberTwice': '(#{number} is worn by two players)',
  'adminTeams.roster.offTheList':
    'They were taken off the league list, so they cannot be put back on the roster.',
  'adminTeams.roster.putBack': 'Put back on the roster (marked by mistake)',
  'adminTeams.roster.readFailed':
    'The roster could not be read just now, so it is not shown. Reload the page to try again.',
  'adminTeams.roster.role': 'Role',
  'adminTeams.roster.role.captain': '{Word:teamLeader}',
  'adminTeams.roster.role.coach': 'Coach',
  'adminTeams.roster.role.player': 'Player',
  'adminTeams.roster.saveEntry': 'Save number and role',
  'adminTeams.roster.title': 'Roster',
  'adminTeams.roster.toReview': '(added at the scorer’s table, to review)',
  // What a refused box of a team's page or its roster is for (step 2.170): each names its rule.
  'adminTeams.rosterShown.about':
    "Staff only: visitors and other teams see the team's results but none of its people: no names, numbers, player statistics or player pages. When the team was continued from season to season, saving it here sets every season of this team, before and after, in one go, and switching back to shown clears them all. A team added fresh each season is set season by season, here in each season, finished ones too. The team's staff, the league's admins and whoever scores the team's games still see its people's full names: scorers are sent the roster, names included, because a game cannot be scored without its players. To keep the names from more people, set who may score to “Only games they are assigned to” in the league's settings.",
  'adminTeams.rosterShown.shown': 'Shown on the public site',
  'adminTeams.rosterShown.staff':
    "The team's staff, the league's admins and whoever scores its games",
  'adminTeams.rosterShown.submit': 'Save who sees the roster',
  'adminTeams.rosterShown.title': 'Roster on the public site',
  'adminTeams.rule.jerseyNumber':
    'A jersey number is a whole number from 0 to 99, or 00. Leave it empty for no number.',
  'adminTeams.rule.person': 'Choose a person from the list.',
  'adminTeams.rule.personName': 'A name is needed, at most 100 characters.',
  'adminTeams.rule.role': 'Choose one of the roles: player, {word:teamLeader} or coach.',
  'adminTeams.rule.rosterVisibility': 'Choose one of the choices in the list.',
  'adminTeams.rule.statsVisibility': 'Choose one of the choices in the list.',
  // Said on the player's own line, naming them (step 2.161; R-32 for the number).
  'adminTeams.said.added': 'Saved: {name} was added to {team}.',
  'adminTeams.said.entrySaved': 'Saved: the number and role of {name}.',
  'adminTeams.said.left': '{name} was marked as having left {team}.',
  'adminTeams.said.putBack':
    '{name} is back on the roster. Their games and numbers are as they were.',
  'adminTeams.said.putBackNoNumber':
    '{name} is back on the roster with no number: {number} is now worn by {wearer}. Give them a number.',
  'adminTeams.said.putBackNoNumberNoWearer':
    '{name} is back on the roster with no number: someone else on the team now wears {number}. Give them a number.',
  // Beside the team's details, once, after they were saved (step 2.155).
  'adminTeams.saved.details': 'Saved: the details of {name}.',
  'adminTeams.saved.logo': 'Saved: the logo of {name}.',
  'adminTeams.saved.logoRemoved':
    'Removed: the logo of {name}. Its initials and color show in its place.',
  'adminTeams.saved.rosterShown': 'Saved: who sees the roster of {name}.',
  'adminTeams.saved.stats': 'Saved: who sees the statistics of {name}.',
  'adminTeams.savedNow': 'Saved now:',
  'adminTeams.savedNowNothing': '(nothing)',
  'adminTeams.seasonLine': 'Teams of {season}',
  'adminTeams.stats.everyone': 'Everyone',
  'adminTeams.stats.staff': "Only the team's staff and the league's admins",
  'adminTeams.stats.submit': 'Save who sees the statistics',
  'adminTeams.stats.title': "Who sees this team's statistics",
  // A name or short name another team of the season has (step 2.170), naming it: a short
  // name made from the name, not typed, is said as the name it came from.
  'adminTeams.taken.madeShortName':
    'Another team this season has the web address name {shortName}, which was made from this name. Type a web address name of its own.',
  'adminTeams.taken.name': 'Another team this season is already called {name}.',
  'adminTeams.taken.shortName':
    'Another team this season already has the web address name {shortName}. Choose another.',
  'adminTeams.team.sub': 'This team’s roster, its details, who sees its numbers, and removing it.',
  'adminTeams.where.about':
    'Only your league’s staff see where a team is. It is used to suggest {word:divisions} and to weigh travel in the schedule.',
  'adminTeams.where.away': '{name}: {miles}, {time}',
  'adminTeams.where.choice': 'Where the team is',
  'adminTeams.where.farthest': 'Farthest',
  'adminTeams.where.found': 'Found: {text}',
  'adminTeams.where.foundGym': 'Found: {gym}, ZIP code {zip}',
  'adminTeams.where.foundSchool': 'Found: {text}, the place of {school}',
  'adminTeams.where.gym': 'Its home gym',
  'adminTeams.where.gymField': 'Its home gym',
  'adminTeams.where.gymGone': 'That gym is not there any more. Choose another one.',
  'adminTeams.where.gymNeeded': 'Choose its home gym, or another of the choices.',
  'adminTeams.where.gymNoPlace':
    '{gym} has no ZIP code yet, so it does not say where the team is. Give it one in Schedule → Venues.',
  'adminTeams.where.gymNone': 'Choose a gym',
  'adminTeams.where.nearest': 'Nearest',
  'adminTeams.where.noGyms': 'The league has no venues yet, so a home gym cannot be chosen.',
  'adminTeams.where.noOthers':
    'No other team of this season has a place yet, so there is no distance to show.',
  'adminTeams.where.noPlace': 'No place yet: left out of distances.',
  'adminTeams.where.none': 'No place yet',
  'adminTeams.where.noneHelp': 'Until you know where it plays',
  'adminTeams.where.place': 'A ZIP code or a town',
  'adminTeams.where.placeChoiceHelp': 'When it has no gym of its own',
  'adminTeams.where.placeField': 'ZIP code or town (Town, ST)',
  'adminTeams.where.placeHelp':
    'A town alone is taken when only one state has a town of that name.',
  'adminTeams.where.placeNeeded': 'Type its ZIP code or town, or pick another of the choices.',
  'adminTeams.where.saved': 'Saved where {name} is.',
  'adminTeams.where.school': 'The place of its school',
  'adminTeams.where.schoolHelp': '{school}',
  'adminTeams.where.staffOnly': 'Staff only',
  'adminTeams.where.submit': 'Save where the team is',
  'adminTeams.where.title': 'Where the team is',
  'adminTeams.where.typeOne':
    '“{text}” is the name of more than one town. Type one of them: {choices}.',
} as const;

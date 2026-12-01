// English interface text (T-187), one part of `en`, which ../en.ts joins:
// the admin's People screens (step 2.50): the league list, adding a person, one person's record.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
export const enAdminPeople = {
  'adminPeople.add.submit': 'Add to the league',
  'adminPeople.add.title': 'Add a person',
  'adminPeople.addAnother': 'Add another',
  'adminPeople.added':
    'Added to the league: {name}. They are on no team yet; a team’s page in Teams puts them on its roster.',
  'adminPeople.birthDate.check_one':
    'That date of birth makes them {count} year old today. Check the year; if it is right, tick the box and save again.',
  'adminPeople.birthDate.check_other':
    'That date of birth makes them {count} years old today. Check the year; if it is right, tick the box and save again.',
  'adminPeople.birthDate.checked': 'Yes, this date of birth is right',
  'adminPeople.details.title': 'Details',
  'adminPeople.empty':
    'Everyone in the league will be listed here: players, coaches and {word:teamLeaders}, on a team or not. Add the first person.',
  'adminPeople.erase.body':
    'This person’s record was erased: the league’s copy of their name, birth date and contact email is gone for good, and so is their family’s profile unless another league still uses it or it is the person’s own account’s profile; then that profile stays until the family or the account deletes it. Their game lines stay, shown on public pages without a name, so the team and league totals still add up. If they have an account, their role in this league and the invitation they accepted (with their email address on it) stay until the league’s owner removes their role or they delete their account.',
  'adminPeople.erase.cannotUndo':
    'This cannot be undone. The league’s copy of their name, birth date and contact email is deleted for good, and so is their family’s profile unless another league still uses it or it is the person’s own account’s profile; then that profile stays until the family or the account deletes it. Their game lines stay without a name. If they have an account, their role in this league and the invitation they accepted (with their email address on it) stay until the league’s owner removes their role or they delete their account.',
  'adminPeople.erase.confirm': 'I understand this cannot be undone',
  'adminPeople.erase.done': 'Erased. Their game lines stay, without a name.',
  'adminPeople.erase.open': 'Erase this person',
  'adminPeople.erase.refused.already-erased':
    'Already erased. This person’s record was erased before, so there was nothing left to erase.',
  'adminPeople.erase.refused.forbidden':
    'Not erased. Only the league’s owner and admins can erase a person.',
  'adminPeople.erase.refused.not-confirmed':
    'Not erased. Choose why and tick the box to say you understand it cannot be undone.',
  'adminPeople.erase.refused.other':
    'Not erased. Something went wrong: reload the page and try again.',
  'adminPeople.erase.refused.person-not-found':
    'Not erased. This person is no longer on the league list.',
  'adminPeople.erase.sub': 'Erased',
  'adminPeople.erase.submit': 'Erase for good',
  'adminPeople.erase.title': 'Erased person',
  'adminPeople.erase.what':
    'For a person or guardian who asks for their details to be deleted. Unlike hiding a name, this deletes their details for good; their game lines stay, without a name.',
  'adminPeople.field.birthDate': 'Date of birth (optional)',
  'adminPeople.field.birthDateHelp': 'Only if your league collects dates of birth.',
  'adminPeople.field.child': 'Child or adult',
  'adminPeople.field.child.adult': 'An adult (18 or over)',
  'adminPeople.field.child.child': 'A child (under 18)',
  'adminPeople.field.child.unknown': 'Not recorded',
  'adminPeople.field.childByDate':
    'The date of birth makes them a child, so they are treated as a child until their 18th birthday, whatever this choice says.',
  'adminPeople.field.childByTick':
    'The date of birth makes them an adult, but they are marked as a child, so they are treated as a child: shown with less on public pages. To show more, change this to “An adult”.',
  'adminPeople.field.childHelp': 'Children are shown with less on the league’s public pages.',
  'adminPeople.field.email': 'Email (optional)',
  'adminPeople.field.emailHelp': 'Nothing is sent to it yet.',
  'adminPeople.field.firstName': 'First name',
  'adminPeople.field.lastName': 'Last name',
  'adminPeople.firstChild':
    'This is the first child recorded in this league, so the confirmation that parents agreed to children’s full names is back to no and a saved choice of full names is cleared. Until you confirm again in League settings, this child is shown by first name and last initial.',
  'adminPeople.list.count_one': '{count} person',
  'adminPeople.list.count_other': '{count} people',
  'adminPeople.list.first': 'Back to the first page',
  'adminPeople.list.label': 'Everyone in the league',
  'adminPeople.list.next': 'Next {count}',
  'adminPeople.list.noTeam': 'No team this season',
  'adminPeople.list.pastEnd': 'This page is past the end of the list.',
  'adminPeople.list.previous': 'Previous {count}',
  'adminPeople.list.range': 'Page {page}: people {from} to {to}',
  'adminPeople.meanwhile':
    'Someone else saved meanwhile: {value}. Saving again puts what you typed in its place.',
  'adminPeople.meanwhile.empty':
    'Someone else emptied this meanwhile. Saving again puts what you typed in its place.',
  'adminPeople.noMatch':
    'No one in the league matches that search. Check the spelling, or add them.',
  'adminPeople.noMatch.add': 'Add {name}',
  'adminPeople.notRemoved': 'Not removed. {problem}',
  'adminPeople.notRemovedNamed': 'Not removed: {name}. {problem}',
  'adminPeople.person.sub':
    'Their details as the league keeps them. A change shows on every page of the league at once.',
  'adminPeople.private.body':
    'Only the league’s owner, admins and registrars see these. They are never shown on public pages.',
  'adminPeople.private.title': 'Private details',
  'adminPeople.publicShows': 'Public pages show: {name}.',
  'adminPeople.publicShows.hidden':
    'Public pages show no name: the league shows its players by number only.',
  'adminPeople.publicShows.noName': 'Public pages show no name: none is recorded.',
  'adminPeople.publicShows.removed': 'Public pages show no name: they asked to be taken off them.',
  'adminPeople.putBack':
    'Put back on the league list: {name}, as they were. They are on no team; a team’s page in Teams puts them on its roster.',
  'adminPeople.putBack.notPutBack': 'Not put back. {problem}',
  'adminPeople.putBack.notPutBackNamed': 'Not put back: {name}. {problem}',
  'adminPeople.putBack.submit': 'Put them back',
  'adminPeople.putBack.submitNamed': 'Put {name} back',
  'adminPeople.readFailed':
    'The league list could not be read just now. Reload the page to try again.',
  'adminPeople.refused': 'Not saved. {problem}',
  'adminPeople.refused.marked': 'Not saved. Check the box marked above: it says what to change.',
  'adminPeople.remove.body':
    'They come off the league list. Someone who never played on a team is deleted for good after 30 days. Someone who has played stays in the league’s bin, and the games they played keep their numbers.',
  'adminPeople.remove.confirm': 'Yes, I am sure',
  'adminPeople.remove.onRoster':
    'They are on a team’s roster, so they cannot be taken off the league list yet. Take them off the roster first, on the team’s page:',
  'adminPeople.remove.submit': 'Remove from the league list',
  'adminPeople.remove.title': 'Remove from the league list',
  'adminPeople.removed':
    'Removed from the league list: {name}. If they never played on a team they are deleted for good after 30 days; if they have played they stay in the league’s bin, and their games keep their numbers.',
  'adminPeople.removed.unnamed':
    'Removed from the league list. If they never played on a team they are deleted for good after 30 days; if they have played they stay in the league’s bin, and their games keep their numbers.',
  'adminPeople.request.initials':
    'Shown to the public as: initials only, as they or their guardian asked.',
  'adminPeople.request.removed':
    'Shown to the public as: not at all, as they or their guardian asked to be taken off public pages.',
  'adminPeople.sameName.checked': 'Yes, add another person of this name',
  'adminPeople.sameName.noTeam': 'on no team',
  'adminPeople.sameName.onTeams': 'on the {teams}',
  'adminPeople.sameName.one': 'There is already a {name}, {where}. Add another?',
  'adminPeople.sameName.several':
    'There are already {number} people called {name}: {where}. Add another?',
  'adminPeople.save.submit': 'Save details',
  'adminPeople.saved': 'Saved: {name}.',
  'adminPeople.search.clear': 'Show everyone',
  'adminPeople.search.label': 'Search by name',
  'adminPeople.search.noEmail':
    'Search by a name. An email address is not searched here, so that it never ends up in the page’s address.',
  'adminPeople.search.submit': 'Search',
  // "Show as" on a person's record (step 2.146, R-23): what they or their guardian asked
  // for about their name on public pages, with why; beside the recorded name in the lists.
  'adminPeople.showAs.body':
    'When a player or their parent or guardian asks for less of their name on public pages, record it here. Removed keeps their numbers, without a name, so team totals still add up.',
  'adminPeople.showAs.choice.initials': 'Initials',
  'adminPeople.showAs.choice.none': 'As the league shows everyone',
  'adminPeople.showAs.choice.removed': 'Removed from public pages',
  'adminPeople.showAs.label': 'Show as',
  'adminPeople.showAs.list.initials': 'Show as: initials',
  'adminPeople.showAs.list.removed': 'Show as: removed',
  'adminPeople.showAs.reason.choose': 'Choose why',
  'adminPeople.showAs.reason.guardianAsked': 'A parent or guardian asked',
  'adminPeople.showAs.reason.label': 'Why',
  'adminPeople.showAs.reason.leagueDecided': 'The league decided',
  'adminPeople.showAs.reason.personAsked': 'They asked',
  'adminPeople.showAs.saved': 'Saved: how {name} is shown on public pages.',
  'adminPeople.showAs.submit': 'Save Show as',
  'adminPeople.showAs.title': 'Show as',
  'adminPeople.sub':
    'Everyone in the league, on a team or not. Find someone, fix their details or add someone new.',
  // Step 2.71: the review list of players added at the scorer's table (S-6, S-45, S-261).
  'adminPeople.tableReview.bin': 'Send to the bin',
  'adminPeople.tableReview.binned':
    'Sent to the bin: {name}. They can be brought back from the bin.',
  'adminPeople.tableReview.confirm': 'Confirm',
  'adminPeople.tableReview.confirmed':
    'Confirmed: {name}. They are on their team’s roster like any other player now.',
  'adminPeople.tableReview.firstName': 'First name',
  'adminPeople.tableReview.game': 'Added at the game of {day}',
  'adminPeople.tableReview.gameNoDay': 'Added at a game with no date yet',
  'adminPeople.tableReview.label': 'Players to review',
  'adminPeople.tableReview.lastName': 'Last name',
  'adminPeople.tableReview.noNumber': 'No number',
  'adminPeople.tableReview.none': 'No one added at the scorer’s table is waiting for review.',
  'adminPeople.tableReview.notBinned': 'Not sent to the bin. {problem}',
  'adminPeople.tableReview.notSaved': 'Not confirmed. {problem}',
  'adminPeople.tableReview.number': '#{number}',
  'adminPeople.tableReview.sub':
    'Players a scorekeeper added at the table. Give each a name if you know it and confirm them, or send one added by mistake to the bin.',
  'adminPeople.tableReview.title': 'Waiting for your review',
  'adminPeople.teams.add': 'Add to a team',
  'adminPeople.teams.addLabel': 'Add to another team',
  // The picker's label for someone on no team yet.
  'adminPeople.teams.addLabelFirst': 'Add to a team',
  'adminPeople.teams.admin': 'Its page in Teams',
  // What the picker shows before a team is chosen.
  'adminPeople.teams.choose': 'Choose a team',
  'adminPeople.teams.none': 'On no team’s roster this season.',
  // A team the person is on, before the links to its two pages.
  'adminPeople.teams.on': 'On {team}',
  'adminPeople.teams.public': 'Its public page',
  'adminPeople.teams.title': 'Teams',
  'adminPeople.tickedGrown.link': 'Ticked as children, 18 or over',
  'adminPeople.tickedGrown.none': 'No one ticked as a child is 18 or over by their birth date.',
  'adminPeople.tickedGrown.on':
    'Showing only people ticked as children whose birth date makes them 18 or over. Open a record to untick them.',
  'adminPeople.treated.adultByBoth':
    'Treated as an adult: the date of birth and the choice both say so.',
  'adminPeople.treated.adultByChoice': 'Treated as an adult, because they are marked as an adult.',
  'adminPeople.treated.adultByDate': 'Treated as an adult, because of the date of birth.',
  'adminPeople.treated.adultNotRecorded':
    'Treated as an adult: nothing records their age, and this is an adult league.',
  'adminPeople.treated.childByBoth':
    'Treated as a child: the date of birth and the choice both say so.',
  'adminPeople.treated.childByChoice': 'Treated as a child, because they are marked as a child.',
  'adminPeople.treated.childNotRecorded':
    'Treated as a child: nothing records their age, and in this league anyone whose age is not recorded is shown as a child.',
  // S-136 as amended in step 2.146's fix round: why a walk-up is shown as a child.
  'adminPeople.treated.childWalkUp':
    'Treated as a child: they were added at the scorer’s table and nothing records their age. Choose “An adult” or “A child”, or give a date of birth, and this no longer applies.',
  'adminPeople.walkUps.link': 'Added at the scorer’s table, age not recorded',
  'adminPeople.walkUps.none': 'No one added at the scorer’s table is without a recorded age.',
  'adminPeople.walkUps.on':
    'Showing only people added at the scorer’s table with no date of birth and no child-or-adult choice. They are shown as children until you open a record and mark them.',
  'adminPeople.wholeName.check':
    '“{first}” in the first-name box looks like a whole name. Put the last name in its own box; if this is the first name as it is, tick the box and save again.',
  'adminPeople.wholeName.checked': 'Yes, this is the first name',
  'adminPeople.wrong.birthDate': 'Type a real date of birth: not after today, and not before 1900.',
  'adminPeople.wrong.contactEmail': 'Type a whole email address, such as name@example.com.',
  'adminPeople.wrong.firstName': 'Type a first name, up to 100 letters.',
  'adminPeople.wrong.lastName': 'Type a last name, up to 100 letters.',
} as const;

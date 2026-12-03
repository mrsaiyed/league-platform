// English interface text (T-187), one part of `en`, which ../en.ts joins:
// League settings → Set-up (step 2.269, S-227), a new league's short set-up, in the words of
// the design's mock screens (docs/design/mocks, step 2.270).
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key.
export const enLeagueSetup = {
  'leagueSetup.allSettings': 'All settings',
  'leagueSetup.alreadySetUp':
    'This league is set up. Change any of its answers in League settings and Season settings.',
  'leagueSetup.ask.after': 'After',
  'leagueSetup.ask.changedMeanwhile':
    'Someone changed these settings while you were looking: here is what would change now.',
  'leagueSetup.ask.gamesDecided':
    'Games have already been decided this season: the standings may move when the rules change.',
  'leagueSetup.ask.kept': 'Nothing changes until you say so. Who plays and names are kept.',
  'leagueSetup.ask.no': 'Keep what I have',
  'leagueSetup.ask.nothing': 'Your settings already match it.',
  'leagueSetup.ask.now': 'Now',
  'leagueSetup.ask.setting': 'Setting',
  // {kind}: the kind of league chosen ("Adult league").
  'leagueSetup.ask.title': '{kind}: what would change',
  'leagueSetup.ask.word': 'A group of teams is called',
  'leagueSetup.ask.wordNow': '{Word:division}',
  'leagueSetup.ask.yes': 'Use these settings',
  'leagueSetup.divisions.count': '{Word:divisions}',
  // {number}: 1, 2, 3...: the empty groups the divisions screen makes, renamed later.
  'leagueSetup.divisions.name': '{Word:division} {number}',
  'leagueSetup.divisions.nameTaken':
    'That was not saved: this season already has a {word:division} by one of those names. Rename it in {Word:divisions}, or skip this.',
  'leagueSetup.divisions.sub': 'You can name them later.',
  'leagueSetup.divisions.teams': 'About how many teams',
  'leagueSetup.divisions.teamsHint': 'For building the schedule',
  // The school kind's teams are schools (the design's mock).
  'leagueSetup.divisions.teamsSchools': 'About how many schools',
  'leagueSetup.divisions.title': 'How many {word:divisions}?',
  // {kind}: the kind of league now saved ("Youth league").
  'leagueSetup.later.changed':
    'Saved: {kind}. Its settings are in League settings and Season settings.',
  'leagueSetup.later.readOnly':
    'This league is archived or suspended, so its kind cannot be changed now.',
  'leagueSetup.later.see': 'See what changes',
  'leagueSetup.later.sub':
    'Choose another kind to see its usual settings. Nothing changes until you say so.',
  'leagueSetup.later.title': 'Kind of league',
  // {design}: a design's name ("Crest"); {pages}: one leagueSetup.look.pages line (step 2.311).
  'leagueSetup.look': 'Starts in the {design} design. {pages}',
  'leagueSetup.look.design.association': 'Association',
  'leagueSetup.look.design.crest': 'Crest',
  'leagueSetup.look.pages.association':
    'Home puts the schedule and the standings by district first, ready in Edit site to publish.',
  'leagueSetup.look.pages.none': 'Every page starts in its standard layout.',
  'leagueSetup.look.pages.recreational':
    'Home shows results, standings and the week’s awards, with an Awards page, ready in Edit site to publish.',
  // Two letters drawn in a design's title face on its set-up picture (step 2.311): never read
  // aloud (the picture is hidden from screen readers; the design's name is said beside it).
  'leagueSetup.look.swatchLetters': 'Aa',
  'leagueSetup.next': 'Next',
  'leagueSetup.notSaved': 'That was not saved. Check it and try again, or skip it.',
  'leagueSetup.offer.start': 'Set up the league',
  'leagueSetup.offer.sub':
    'A few short questions, and we fill in the usual settings for you. You can skip any of them.',
  'leagueSetup.offer.title': 'Set up your league',
  'leagueSetup.place.city': 'City or town',
  'leagueSetup.place.name': 'League name',
  'leagueSetup.place.sub': 'How the league is named on its pages.',
  'leagueSetup.place.title': 'Name and place',
  'leagueSetup.rules.accept': 'Looks right',
  'leagueSetup.rules.bonus': 'Bonus',
  // {fouls}: the team foul from which the other team shoots the bonus.
  'leagueSetup.rules.bonusFrom': 'From foul {fouls}',
  'leagueSetup.rules.clock': 'Clock',
  'leagueSetup.rules.game': 'Game',
  // {periods}: how many; {length}: each one's length ("8 min"). Two halves.
  'leagueSetup.rules.gameHalves': '{periods} halves of {length}',
  // {periods}: how many; {length}: each one's length ("8 min"). Neither halves nor quarters.
  'leagueSetup.rules.gamePeriods': '{periods} periods of {length}',
  // {periods}: how many; {length}: each one's length ("8 min"). Four quarters.
  'leagueSetup.rules.gameQuarters': '{periods} quarters of {length}',
  'leagueSetup.rules.mercy': 'Mercy rule',
  // {points}: the lead at which the mercy rule starts.
  'leagueSetup.rules.mercyLead': 'From a {points}-point lead',
  'leagueSetup.rules.mercyNone': 'None',
  'leagueSetup.rules.recording': 'Games recorded as',
  'leagueSetup.rules.statistics': 'Statistics',
  'leagueSetup.rules.sub': 'Tap a line to change it.',
  'leagueSetup.rules.teamFouls': 'Team fouls start again',
  'leagueSetup.rules.title': 'Starting settings',
  'leagueSetup.rules.who': 'Who plays',
  'leagueSetup.rules.words': 'Words',
  // {years}: the year, or the two years a season spans ("2026–2027").
  'leagueSetup.seasonName.fall': 'Fall {years}',
  'leagueSetup.seasonName.spring': 'Spring {years}',
  'leagueSetup.seasonName.summer': 'Summer {years}',
  'leagueSetup.seasonName.winter': 'Winter {years}',
  'leagueSetup.settingsLink': 'Kind of league and its usual settings',
  'leagueSetup.skip': 'Skip this question',
  'leagueSetup.skipAll': 'Skip the set-up',
  // "Sport" on the set-up's first screen (step 2.290). Each sport's name, by its key.
  'leagueSetup.sport': 'Sport',
  'leagueSetup.sport.baseball': 'Baseball',
  'leagueSetup.sport.basketball': 'Basketball',
  'leagueSetup.sport.flag_football': 'Flag football',
  'leagueSetup.sport.football': 'American football',
  'leagueSetup.sport.other': 'Another sport',
  'leagueSetup.sport.otherName': 'Another sport: its name',
  'leagueSetup.sport.otherNameHint':
    'Only for "Another sport": with a sport of the list it is not kept.',
  'leagueSetup.sport.soccer': 'Soccer',
  'leagueSetup.sport.softball': 'Softball',
  'leagueSetup.sport.sub':
    'Only basketball has live scoring. Other sports keep final scores, with draws and points as the sport usually has them. You can change any of it later.',
  'leagueSetup.sport.volleyball': 'Volleyball',
  // {at}: this screen; {of}: how many there are.
  'leagueSetup.stepOf': 'Set-up {at} of {of}',
  'leagueSetup.title': 'Set-up',
  'leagueSetup.type.own': 'I’ll set it all myself',
  'leagueSetup.type.own.sub': 'The basic settings. Change what you like.',
  // Before set-up a word the admin typed for a group of teams is kept whatever kind is chosen.
  'leagueSetup.type.ownWordKept': 'Your own word for a group of teams, “{Word:division}”, is kept.',
  'leagueSetup.type.recreational': 'Adult league',
  'leagueSetup.type.recreational.sub': 'Rec and city leagues. Two halves, running clock.',
  'leagueSetup.type.school': 'School league',
  'leagueSetup.type.school.sub': 'Schools in districts. High school rules.',
  'leagueSetup.type.sub':
    'We fill in the usual settings for you. You can change any of them later.',
  'leagueSetup.type.title': 'What kind of league is it?',
  'leagueSetup.type.youth': 'Youth league',
  'leagueSetup.type.youth.sub': 'Kids’ teams by age group. Shorter quarters.',
  'leagueSetup.value.minutes': '{minutes} min',
  'leagueSetup.value.minutesSeconds': '{minutes} min {seconds} s',
  'leagueSetup.value.none': 'None',
  'leagueSetup.who.adult': 'Adults',
  'leagueSetup.who.confirm':
    'I confirm everyone who plays is 18 or over (needed when moving to adults)',
  'leagueSetup.who.confirmNeeded':
    'Moving to adults shows players’ full names. Tick the box to confirm everyone is 18 or over.',
  'leagueSetup.who.mixed': 'Both',
  'leagueSetup.who.sub':
    'This decides how players’ names are shown. Change it later in League settings.',
  'leagueSetup.who.title': 'Who plays?',
  'leagueSetup.who.youth': 'Under-18s',
} as const;

// English interface text (T-187), one part of `en`, which ../en.ts joins:
// the Admins page of League settings and the invitation's accept page (step 2.97).
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key.
export const enAdminAccess = {
  // The link from Admins to the activity log's own screen (step 2.77).
  'adminAccess.activity.all': 'See the whole activity log',
  'adminAccess.activity.none': 'No one has been invited or removed yet.',
  'adminAccess.activity.someone': 'Someone without access now',
  'adminAccess.activity.title': 'Latest changes',
  'adminAccess.cancel': 'Cancel invitation',
  // {role}: a role's name, given for one program of the league only.
  'adminAccess.forOneProgram': '{role}, for one program',
  'adminAccess.fromSettings': 'Invite someone to help run the league, or remove their access.',
  'adminAccess.handOver.accept': 'Accept and become the owner',
  'adminAccess.handOver.body':
    'A league always has one owner: the one who can hand it over or delete it. Choose another admin of the whole league. Nothing changes until they accept, and you can withdraw the offer until then.',
  'adminAccess.handOver.choose': 'The admin to hand the league to',
  'adminAccess.handOver.decline': 'Decline',
  'adminAccess.handOver.fromSettings':
    'Make another admin the owner. Nothing changes until they accept.',
  'adminAccess.handOver.noAdmins':
    'The league has no other admin yet. Give someone the admin role for the whole league under Admins first, then hand the league to them.',
  'adminAccess.handOver.noPassword':
    'Your account has no password, so if you signed in more than an hour ago you are asked to sign in again first.',
  'adminAccess.handOver.offeredBody':
    'If you accept, you become the league’s owner: the one who can hand it over or delete it. If you decline, nothing changes.',
  'adminAccess.handOver.offeredFromSettings':
    'The owner has offered you this league. Open it to accept or decline.',
  'adminAccess.handOver.offeredTitle': 'The owner has offered you this league',
  'adminAccess.handOver.open':
    'You offered this league to {name}. Nothing changes until they accept.',
  'adminAccess.handOver.openLeaves': 'Once they accept, you stop being an admin of this league.',
  'adminAccess.handOver.openStays': 'Once they accept, you stay an admin of this league.',
  'adminAccess.handOver.password': 'Your password',
  'adminAccess.handOver.problem.changedAtOnce': 'Something changed at the same moment. Try again.',
  'adminAccess.handOver.problem.noOpenOffer': 'That offer is no longer open, so nothing changed.',
  'adminAccess.handOver.problem.notAnAdmin':
    'That person is not an admin of the whole league, so nothing changed.',
  'adminAccess.handOver.problem.notTheNamedAdmin':
    'That offer is to another admin, so only they can answer it. Nothing changed.',
  'adminAccess.handOver.problem.notTheOwner': 'You no longer own this league, so nothing changed.',
  'adminAccess.handOver.problem.offerOpen':
    'An offer is already open. Withdraw it first to offer the league to someone else.',
  'adminAccess.handOver.problem.tooManyAttempts':
    'Too many wrong passwords, so nothing changed. Wait a few minutes, then try again.',
  'adminAccess.handOver.problem.wrongPassword': 'That password is not right, so nothing changed.',
  'adminAccess.handOver.said.accepted': 'You are now the owner of this league.',
  'adminAccess.handOver.said.declined': 'You declined the offer. Nothing else changed.',
  'adminAccess.handOver.said.withdrawn': 'The offer was withdrawn. Nothing else changed.',
  'adminAccess.handOver.stay': 'Stay an admin of this league once they accept',
  'adminAccess.handOver.submit': 'Offer the league',
  'adminAccess.handOver.title': 'Hand over this league',
  'adminAccess.handOver.withdraw': 'Withdraw the offer',
  'adminAccess.intro': 'The people who help run the league, and the invitations still open.',
  'adminAccess.invitation.complained':
    'Could not be delivered: the person asked not to get our email. Ask them to open an invitation from this league by its link, or to confirm a new address.',
  'adminAccess.invitation.expired': 'Ran out',
  'adminAccess.invitation.ranOut': 'The link has run out. Send it again to give them a new one.',
  'adminAccess.invitation.undelivered':
    'Could not be delivered: the address does not exist. Check it with them, then cancel this invitation and invite the right address, or send it again once it is fixed.',
  // {date}: the day the link stops working, in the league's time zone.
  'adminAccess.invitation.until': 'The link works until {date}.',
  'adminAccess.invitation.waiting': 'Waiting',
  'adminAccess.invitations.none':
    'No invitations are waiting. Someone you invite is listed here until they accept.',
  'adminAccess.invitations.title': 'Invitations not yet accepted',
  'adminAccess.invite.body':
    'They get an email with a link. They sign in, or create an account, and accept it. The link works for {days} days.',
  'adminAccess.invite.chooseRole': 'Choose a role',
  'adminAccess.invite.email': 'Their email address',
  'adminAccess.invite.role': 'Role',
  'adminAccess.invite.roles': 'What each role can do',
  'adminAccess.invite.submit': 'Send the invitation',
  'adminAccess.invite.title': 'Invite someone',
  // The activity log's screen (step 2.77, A-6): filters, paging, and what an entry adds.
  'adminAccess.log.any': 'Anyone',
  'adminAccess.log.anyKind': 'Everything',
  'adminAccess.log.binGamesLink': 'Games it removed are in the bin: bring one back',
  'adminAccess.log.binLink': 'It is in the bin: bring it back',
  'adminAccess.log.clear': 'Show everything',
  'adminAccess.log.dateUnclear':
    'This date was not understood, so the log is not limited by it. Choose a day from 2000 to 2100.',
  // An erasure's reason (S-140), after "Why: ".
  'adminAccess.log.erasureReason.guardianAsked': 'a parent or guardian asked',
  'adminAccess.log.erasureReason.leagueDecided': 'the league decided',
  'adminAccess.log.erasureReason.personAsked': 'the person asked',
  'adminAccess.log.filter': 'Show',
  'adminAccess.log.filters': 'Choose what the log shows',
  'adminAccess.log.from': 'From',
  // A game named in an entry: its two teams, and its day in the league's time zone.
  'adminAccess.log.gameName': '{home} against {away} on {date}',
  'adminAccess.log.gameNameNoDate': '{home} against {away}',
  'adminAccess.log.intro': 'Who changed what in the league, and when. The newest change is first.',
  'adminAccess.log.kind': 'What was changed',
  'adminAccess.log.kind.access': 'Who has access',
  'adminAccess.log.kind.games': 'Games and results',
  'adminAccess.log.kind.people': 'People',
  'adminAccess.log.kind.schedule': 'Schedule',
  'adminAccess.log.kind.settings': 'Settings and seasons',
  'adminAccess.log.kind.standings': 'Standings',
  'adminAccess.log.kind.teams': 'Teams',
  'adminAccess.log.newer': 'Newer',
  'adminAccess.log.none': 'Nothing matches these choices. Try a wider one.',
  'adminAccess.log.noneAtAll': 'Nothing has been changed in the league yet.',
  'adminAccess.log.older': 'Older',
  'adminAccess.log.pages': 'More of the log',
  'adminAccess.log.platform': 'SR Leagues',
  // {reason}: the words the person gave when they made the change.
  'adminAccess.log.reason': 'Why: {reason}',
  // A season's status entry says what visitors see now (from the reviews of step 2.93).
  'adminAccess.log.season.active': 'It is now shown to visitors.',
  'adminAccess.log.season.completed': 'It is now marked as finished.',
  'adminAccess.log.season.draft': 'It is now hidden from visitors.',
  'adminAccess.log.system': 'The league itself, overnight',
  'adminAccess.log.title': 'Activity log',
  'adminAccess.log.to': 'To',
  'adminAccess.log.who': 'Who',
  // A choice of "Who": the name, and each role they hold, so no two read the same.
  'adminAccess.log.whoChoice': '{name} ({roles})',
  'adminAccess.log.whoChoiceAgain': '{name} ({roles}), number {number}',
  // A-14: someone on the list who has not given their name. Never their email address.
  'adminAccess.noName': 'No name yet',
  'adminAccess.owner': 'The owner can do everything, and cannot be removed here.',
  'adminAccess.people.title': 'People with access',
  'adminAccess.problem.already-invited':
    'This address already has an invitation to this role waiting. Use “Send again” on it below.',
  'adminAccess.problem.confirm': 'Tick the box first, to say you are sure.',
  'adminAccess.problem.email': 'Enter one email address, like name@example.com.',
  'adminAccess.problem.grant-already-revoked': 'That access had already been removed.',
  'adminAccess.problem.grant-not-found': 'That access had already been removed.',
  'adminAccess.problem.invitation-closed': 'That invitation was already accepted or cancelled.',
  'adminAccess.problem.invitation-not-found': 'That invitation is not there any more.',
  'adminAccess.problem.invitation-withdrawn':
    'The person who sent this invitation can no longer give this role, so it cannot be sent again. Cancel it, and invite them yourself.',
  'adminAccess.problem.league-read-only':
    'This league is archived or suspended, so no one new can join it.',
  'adminAccess.problem.not-allowed': 'You are not allowed to do that.',
  'adminAccess.problem.role': 'Choose one of the roles in the list.',
  'adminAccess.problem.unknown': 'That could not be done just now. Try again.',
  'adminAccess.remove.confirm': 'Yes, remove this access',
  'adminAccess.remove.open': 'Remove access',
  // {name}: the person's name, or "No name yet"; {role}: a role's name.
  'adminAccess.remove.question':
    '{name} will lose their access as {role} at once, on every device they use.',
  'adminAccess.remove.questionSelf':
    'You will lose your own access as {role} at once, and this page will close for you.',
  'adminAccess.remove.submit': 'Remove access',
  'adminAccess.resend': 'Send again',
  'adminAccess.roleAbout.admin':
    'Admin: everything the owner can do, except handing the league over, deleting it and its payout account.',
  'adminAccess.roleAbout.editor': 'Editor: the site, news, media, awards and sponsors.',
  'adminAccess.roleAbout.registrar': 'Registrar: registration and the list of people.',
  'adminAccess.roleAbout.scheduler': 'Scheduler: the schedule and the games.',
  'adminAccess.roleAbout.scorekeeper': 'Scorekeeper: scoring games, and nothing else.',
  'adminAccess.saved.cancelled': 'Invitation cancelled. Its link no longer works.',
  'adminAccess.saved.invited': 'Invitation sent. It is listed here until it is accepted.',
  'adminAccess.saved.removed': 'Access removed. It ended at once, on every device.',
  'adminAccess.saved.resent': 'Sent again, with a new link. The link sent before no longer works.',
  'adminAccess.title': 'Admins',
  'adminAccess.you': 'You',
  'invitation.accepted.body': 'You accepted this invitation already: you are {role} in {league}.',
  'invitation.accepted.go': 'Go to {league}',
  'invitation.accepted.title': 'Already accepted',
  'invitation.notUsable.body':
    'An invitation link works once, for 14 days, and stops working when it is cancelled or sent again. Ask the person who invited you to send it again.',
  'invitation.notUsable.home': 'Go to SR Leagues',
  'invitation.notUsable.title': 'This link does not work',
  'invitation.open.accept': 'Accept the invitation',
  'invitation.open.body': '{league} invites you to help run it as {role}.',
  'invitation.open.otherAddress':
    'This invitation was sent to a different email address. If you have an account with that address, use it instead.',
  'invitation.open.program': 'The role is for one of its programs.',
  'invitation.open.signedInAs':
    'You are signed in as {email}. Accepting gives this account the role.',
  'invitation.open.title': 'Join {league}',
  'invitation.title': 'Your invitation',
  'invitation.useAnother': 'Use another account',
  'invitation.visitor.body':
    'To see the invitation and accept it, sign in, or create an account if you do not have one. You will come straight back here.',
  'invitation.visitor.signIn': 'Sign in',
  'invitation.visitor.signUp': 'Create an account',
} as const;

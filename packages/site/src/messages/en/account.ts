// English interface text (T-187), one part of `en`, which ../en.ts joins:
// Accounts, signing in and who holds what.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enAccount = {
  // Step 2.157: the refusal's ways on, for someone the league may be shown to.
  'access.noAccess.backToLeague': 'Back to {league}',
  // For someone who is not signed in.
  'access.noAccess.body':
    'This page is for the people who run this league. If you should have access, ask the league to invite you.',
  // For someone signed in who holds no part of the league's admin: a coach, a member, a
  // signed-in stranger at a league they may see.
  'access.noAccess.notStaff':
    "This page is for the people who run {league}. If you should be one of them, ask the league's owner or an admin.",
  // For staff of this league at a page their role does not include.
  'access.noAccess.notYourRole':
    "Your role in this league does not include this page. If it should, ask the league's owner or an admin.",
  // A role as the refusal names the person's own (access.noAccess.youAre), in the
  // middle of a sentence.
  'access.noAccess.role.admin': 'an admin',
  'access.noAccess.role.captain': 'a {word:teamLeader}',
  'access.noAccess.role.club_admin': 'a {word:club} admin',
  'access.noAccess.role.coach': 'a coach',
  'access.noAccess.role.editor': 'an editor',
  'access.noAccess.role.registrar': 'a registrar',
  'access.noAccess.role.scheduler': 'a scheduler',
  'access.noAccess.role.scorekeeper': 'a scorekeeper',
  'access.noAccess.signedInAs': 'You are signed in as {email}.',
  'access.noAccess.switch': 'Use another account',
  // U-6: an address you are not allowed to open.
  'access.noAccess.title': 'You do not have access',
  // The staff refusal names the person's own roles here, joined in the language's way:
  // "You are a scheduler in this league." (step 2.157).
  'access.noAccess.youAre': 'You are {roles} in this league.',
  'account.alreadySignedOutNotice':
    'This device was already signed out. To sign out your other devices, sign in and choose "Sign out everywhere" again.',
  'account.deleteAccount.changedAtOnce':
    'Something changed at the same moment. Nothing was deleted. Try again.',
  'account.deleteAccount.confirm': 'Delete my account for good',
  'account.deleteAccount.endsRestore':
    'You deleted these leagues less than 30 days ago, so they could still be put back. Deleting your account ends that at once, and they are erased for good:',
  'account.deleteAccount.heading': 'Delete my account',
  'account.deleteAccount.help':
    'This erases your name, your email address and your sign-in for good, and the profiles only you manage. A league keeps its game records, with your name taken off. It cannot be undone.',
  'account.deleteAccount.keep': 'Keep my account',
  'account.deleteAccount.notice': 'Your account was deleted, and you are signed out.',
  'account.deleteAccount.ownsLeagues':
    'Your account cannot be deleted while you own a league. Hand it over or delete it first:',
  'account.deleteAccount.password': 'Your password',
  'account.deleteAccount.passwordHelp': 'Type your password again to delete your account.',
  'account.deleteAccount.start': 'Delete my account',
  'account.deleteAccount.wrongPassword': 'That is not your password. Nothing was deleted.',
  'account.devices': 'Signed-in devices',
  'account.devicesUnreadable':
    'We could not read the list of devices just now. Reload the page to try again.',
  'account.email.changed': 'Your email is now {email}. Every other device was signed out.',
  'account.email.code': 'The 6-digit code',
  'account.email.codeExpired':
    'That code no longer works. Type your new email and password again for a new one.',
  'account.email.codeWrong': 'That code is not right. Check the newest email and try again.',
  'account.email.confirm': 'Change my email',
  // "Your email" on the account page (T-73, S-129): {email} is the new address typed.
  'account.email.heading': 'Your email',
  'account.email.help':
    'Type the new address and your password. We send a 6-digit code to the new address and tell the old one. Nothing changes until you type the code here.',
  'account.email.invalid': 'Type a whole email address, like name@example.com.',
  'account.email.newEmail': 'New email',
  'account.email.noPassword':
    'Your account has no password yet. Sign out, choose one with "Forgot your password?", then change your email here.',
  'account.email.notSent': 'We could not send the code. Try again in a minute.',
  'account.email.password': 'Your password',
  'account.email.same': 'That is already your email.',
  'account.email.send': 'Send the code',
  'account.email.sent':
    'We sent a 6-digit code to {email}. Your email does not change until you type it here.',
  'account.email.wrongPassword': 'That is not your current password.',
  'account.lastActive': 'Last active {when}',
  // Beside a league the person helps run, on their own lists: the way to its admin.
  'account.leagueAdmin': 'Admin',
  'account.leagueDeletedNotice':
    'The league was deleted. Write to us within 30 days if you want our staff to bring it back.',
  'account.leagues': 'Your leagues',
  'account.leagues.group.member': 'Leagues you belong to',
  'account.leagues.group.owner': 'Leagues you own',
  'account.leagues.group.staff': 'Leagues you help run',
  'account.leagues.state.archived': 'Archived',
  'account.leagues.state.draft': 'Draft, not published yet',
  'account.leagues.state.live': 'Published',
  'account.leagues.state.suspended': 'Suspended',
  'account.leaguesEmpty':
    'The leagues you belong to will be listed here, with your role in each, once a league adds you.',
  'account.leave.body':
    'Leaving ends your access to this league and your following of it. What you did here stays: the games you scored, the changes you made and your place in past seasons.',
  'account.leave.fromList': 'Leave this league',
  'account.leave.handOver': 'Hand over this league',
  'account.leave.noPassword':
    'Your account has no password, so if you signed in more than an hour ago you are asked to sign in again first.',
  'account.leave.owner':
    'You own this league, so you cannot leave it. Hand it over to another admin, or delete it, first.',
  'account.leave.password': 'Your password',
  'account.leave.problem.changedAtOnce': 'Something changed at the same moment. Try again.',
  'account.leave.problem.tooManyAttempts':
    'Too many wrong passwords, so you have not left. Wait a few minutes, then try again.',
  'account.leave.problem.wrongPassword':
    'That password is not right, so you have not left the league.',
  'account.leave.submit': 'Leave this league',
  'account.leave.title': 'Leave this league',
  'account.leftLeagueNotice': 'You left the league. What you did there stays.',
  'account.menu': 'Your account menu',
  'account.menu.account': 'Your account',
  'account.menu.admin': 'Admin',
  'account.menu.myGames': 'My games to score',
  'account.menu.myTeam': 'My team',
  'account.menu.myTeams': 'My teams',
  'account.name.alreadyNamed': 'Your name is already saved. Open your account to change it.',
  'account.name.firstName': 'First name',
  'account.name.heading': 'Your name',
  'account.name.help': 'The leagues you belong to show this name to their staff.',
  'account.name.intro':
    'Before you go on: what is your name? The staff of the leagues you join see it, and forms fill it in for you. You can change it later on your account page.',
  'account.name.invalid':
    'Please fill in both names, each at most 100 characters. What you typed is kept below.',
  'account.name.lastName': 'Last name',
  'account.name.noNameYet': 'Please give your name first.',
  'account.name.save': 'Save my name',
  'account.name.saved': 'Your name is saved.',
  'account.name.title': 'Your name',
  'account.password.heading': 'Your password',
  'account.password.help':
    'Changing it signs out every other device that uses your account. This one stays signed in, and we email you to say it changed.',
  'account.password.new': 'New password',
  'account.password.newHelp': 'At least 8 characters.',
  'account.password.noPassword':
    'Your account has no password, because you sign in with Google. To set one, sign out and use “Forgot your password?” on the sign-in screen.',
  'account.password.old': 'Current password',
  'account.password.save': 'Change my password',
  'account.password.saved': 'Your password is changed. Every other device is signed out.',
  'account.password.wrongOld': 'Your current password is wrong. Nothing was changed.',
  // Step 2.133 part 2 (T-699): a deleted account's old password, before its removal.
  'account.problem.accountDeleted': 'This account was deleted.',
  'account.problem.addressRefused':
    'You are signed in, but we cannot open an account for this email address. Nothing has been lost, and we have noted it. Please contact us, or sign out and sign in with another email address.',
  'account.problem.linkConflict':
    'You are signed in, but your email address belongs to an account that is joined to a different sign-in. Nothing has been lost: this needs putting right on our side, and we have noted it. Please contact us. Until then, you can sign out here.',
  'account.problem.notConfirmed':
    'You are signed in, but your email address has not been confirmed yet, so we cannot open your account. Sign out, then sign in again. If this keeps happening, please contact us.',
  // Step 2.212: the website started while the sign-in service could not answer.
  'account.problem.signInUnavailable':
    'Signing in is not available right now. Nothing has been lost. Please try again in a minute.',
  'account.problem.title': 'We cannot open your account',
  'account.role.on-a-team': 'On a team',
  'account.signInOrCreate': 'Sign in or create an account',
  'account.signOut': 'Sign out',
  'account.signOutEverywhere': 'Sign out everywhere',
  'account.signOutEverywhereAsk': 'Sign out every device that uses your account, this one too?',
  'account.signOutEverywhereConfirm': 'Yes, sign out everywhere',
  'account.signOutEverywhereHelp': 'Signs out every device that uses your account, this one too.',
  'account.signOutEverywhereKeep': 'No, keep them signed in',
  // Signing out with a game open on the device and plays not yet sent (step 2.127).
  'account.signOutWaiting_one':
    '{count} play is not sent yet. It stays on this device and is sent when you sign in again. Sign out?',
  'account.signOutWaiting_other':
    '{count} plays are not sent yet. They stay on this device and are sent when you sign in again. Sign out?',
  // Finding one's way when signed in (step 2.127): the account button at the top right of
  // every league page (U-8), the account page's leagues, the front page.
  'account.signedInAs': 'Signed in as {email}',
  'account.signedInAt': 'Signed in {when}',
  'account.signedOutEverywhereNotice': 'You are signed out on every device that used your account.',
  'account.signedOutNotice': 'You are signed out.',
  'account.sport.basketball': 'Basketball',
  'account.sport.unknown': 'Sport unknown',
  'account.start.heading': 'Start a league',
  'account.start.help':
    'Start a league of your own. It stays a draft that only you and the admins you add can see, until you publish it. Next, the set-up asks what kind of league it is, where it plays and who plays.',
  'account.start.name': 'League name',
  'account.start.problem.name-invalid':
    'Name: at most 120 characters, on one line, with no hidden direction marks.',
  'account.start.problem.name-missing': 'Name: give the league a name.',
  'account.start.problem.refused': 'The league could not be started. Nothing was made. Try again.',
  'account.start.problem.shortName-blocked':
    'Short name: that word is one of ours (the site uses it for its own pages). Choose another.',
  'account.start.problem.shortName-invalid':
    'Short name: 3 to 40 lowercase letters, numbers and hyphens.',
  'account.start.problem.shortName-missing':
    'Short name: the name has too few letters to make one from. Type one: 3 to 40 lowercase letters, numbers and hyphens.',
  'account.start.problem.shortName-offensive':
    'Short name: that word is not allowed (it is on our list of offensive words). Choose another.',
  'account.start.problem.taken':
    'Another league has that short name, or its old address still forwards there. Choose another. Nothing was made.',
  'account.start.problem.time-zone': "Time zone: choose the league's time zone.",
  'account.start.problem.too-many':
    'One person may start at most {count} a day, and you have reached that. Try again tomorrow. Nothing was made.',
  'account.start.shortName': 'Short name (its address)',
  'account.start.shortNameHelp':
    'Lowercase letters, numbers and hyphens, 3 to 40 long. Leave it empty to make one from the name.',
  'account.start.submit': 'Start the league',
  'account.start.timeZone': 'Time zone',
  'account.start.timeZoneAll': 'All time zones',
  'account.start.timeZoneChoose': 'Choose a time zone',
  'account.start.timeZoneCommon': 'Common time zones',
  'account.thisDevice': 'This device',
  'account.when.day': '{date} at {time}',
  'account.when.today': 'today at {time}',
  'account.when.yesterday': 'yesterday at {time}',
  'code.again': 'Send a new code',
  'code.changeAddress': 'Change it',
  'code.label': 'Code',
  // With no sign-up or reset under way on this device (an old tab): no address to name and
  // no code sent, so it says so, the same for every visitor (step 2.163).
  'code.nothingWaiting': 'Nothing is waiting for a code on this device. Start again.',
  'code.sentAgain': 'We sent a new code to {email}. Use the newest one.',
  'code.sentAgainReset': 'If {email} has an account, we sent it a new code. Use the newest one.',
  'code.sentReset': 'If {email} has an account, we sent it a code. It works for {minutes} minutes.',
  'code.sentSignUp': 'We sent a 6-digit code to {email}. It works for {minutes} minutes.',
  'code.startAgain': 'Start again',
  'code.submit': 'Continue',
  'code.title': 'Enter your code',
  'code.wrongAddress': 'Wrong address?',
  'confirm.google': 'Sign in with Google again',
  'confirm.intro': 'This needs your password when you have not entered it in the last hour.',
  'confirm.submit': 'Continue',
  'confirm.title': 'Enter your password again',
  'device.label': '{browser} on {system}',
  'device.unknown': 'A web browser',
  // To the old address when a change of email is asked and when it is made (T-73, S-129).
  'email.emailChangeAsked.body':
    'Someone signed in to your account asked at {when} to move it to {email}. Nothing changes unless the code we sent to that address is typed.',
  'email.emailChangeAsked.notYou':
    'If this was not you, choose a new password and use "Sign out everywhere" on your account page:',
  'email.emailChangeAsked.subject': 'Someone asked to change your email',
  'email.emailChanged.body':
    'The email of your account was changed to {email} at {when}, and every other device was signed out. This address no longer signs in.',
  'email.emailChanged.notYou': 'If this was not you, tell us at once:',
  'email.emailChanged.subject': 'Your email was changed',
  'email.invitation.action': 'Accept the invitation',
  'email.invitation.expiry':
    'It stops working {days} days after the invitation was sent, or as soon as it is re-sent or cancelled.',
  'email.invitation.howTo':
    'Open the link, then sign in or create your account, and you are in. The link works once.',
  'email.invitation.intro': 'You have been invited to help run {league} as {role}.',
  'email.invitation.linkFallback':
    'If the button does not work, copy this address into your browser:',
  'email.invitation.notExpected':
    'If you were not expecting this, you can ignore this email and nothing will happen.',
  // The invitation email (P4 §4, T-226), built by packages/emails. {league} is the
  // league's name, {role} a role's name from above, {days} how long a link works.
  'email.invitation.subject': 'You are invited to help run {league}',
  'email.newDevice.body': 'Your account was signed in on {device} at {when}.',
  'email.newDevice.notYou':
    'If this was not you, choose a new password and use "Sign out everywhere" on your account page:',
  'email.newDevice.subject': 'Your account was signed in on a new device',
  'email.passwordChanged.body':
    'The password of your account was changed at {when}, and every other device was signed out.',
  'email.passwordChanged.notYou':
    'If this was not you, choose a new password with "Forgot your password?" on the sign-in page:',
  'email.passwordChanged.subject': 'Your password was changed',
  'email.signInCode.code': 'Your code is {code}. It works for {minutes} minutes.',
  'email.signInCode.existing':
    'You already have an account with this address. Entering this code lets you choose a new password.',
  'email.signInCode.notExpected':
    'If you did not ask for this, you can ignore this email. Nobody can use the code without your mailbox.',
  'email.signInCode.subjectEmailChange': 'Your code to change your email',
  'email.signInCode.subjectReset': 'Your code to choose a new password',
  // Sign-in emails (T-67, T-70, T-85), built by packages/emails. {code} is the 6-digit
  // code, {minutes} how long it works, {device} a device's name, {when} a time, {url}
  // an address of ours.
  'email.signInCode.subjectSignUp': 'Your code to create your account',
  'forgot.backToSignIn': 'Back to sign in',
  'forgot.intro':
    'Enter your email. If it has an account, we will send it a 6-digit code, and then you choose a new password.',
  'forgot.title': 'Choose a new password',
  'password.existing':
    'You already have an account. This changes its password and signs out your other devices.',
  'password.hide': 'Hide',
  'password.rules': 'At least 8 characters. Passwords that have leaked are refused.',
  'password.show': 'Show',
  'password.submit': 'Save and sign in',
  'password.title': 'Choose your password',
  'password.titleReset': 'Choose a new password',
  // The bot check in front of sign-in and sign-up (T4 §6, record 081).
  // Refused, though the form keeps the email typed (record 081, F4 and C2). Each has a
  // wording for a screen that draws "Continue with Google" and one for a screen that does
  // not (M27): Google is offered only where its button really is.
  'problem.backToYourGame':
    'Sign in again to go back to your game. What you entered is kept on this device.',
  'problem.botCheckDidNotLoad':
    'The check that you are a person could not load on this connection. Please try again, or try another connection (mobile data instead of this Wi-Fi, for example), or use Continue with Google.',
  'problem.botCheckDidNotLoadNoGoogle':
    'The check that you are a person could not load on this connection. Please try another connection (mobile data instead of this Wi-Fi, for example), or try again in a few minutes.',
  'problem.botCheckFailed':
    "We could not check that you are a person. Please wait a moment and try again. If it keeps happening, your browser may be blocking part of this page: allow JavaScript for this site in your browser's settings, or use Continue with Google.",
  'problem.botCheckFailedNoGoogle':
    "We could not check that you are a person. Please wait a moment and try again. If it keeps happening, your browser may be blocking part of this page: allow JavaScript for this site in your browser's settings, or try again in a few minutes.",
  'problem.botCheckUnavailable':
    'We could not check that you are a person just now. Please try again in a few minutes.',
  'problem.botCheckUnreachable':
    'We cannot send a code just now, because the check that you are a person is not answering. Please try again in a few minutes.',
  'problem.codeExpired': 'That code has run out. Ask for a new one.',
  'problem.codeNotSent': 'We could not send the email just now. Please try again in a minute.',
  'problem.codeUsedUp': 'Too many tries with this code. Ask for a new one.',
  'problem.codeWrong': 'That code is not right. Check the email and try again.',
  'problem.googleFailed': 'Signing in with Google did not work. Please try again.',
  // The test copy only (step 2.205): an account made with Google would hold a real address.
  'problem.googleOff':
    'This is a test copy, so it does not sign in with Google. Use a made-up email address, such as someone@example.test.',
  'problem.invalidEmail': 'That does not look like an email address.',
  // The wait in whole minutes, rounded up (record 081), with the ways in that do not wait,
  // and no blame: a stranger's tries pause it too (step 2.234, S-133). "Reset your
  // password" is a link drawn after these words; Google is named only where it is drawn.
  'problem.lockedOutGoogle_one':
    'For safety, signing in with a password is paused for {count} minute. To get in now, use "Continue with Google" below, or choose a new password:',
  'problem.lockedOutGoogle_other':
    'For safety, signing in with a password is paused for {count} minutes. To get in now, use "Continue with Google" below, or choose a new password:',
  'problem.lockedOut_one':
    'For safety, signing in with a password is paused for {count} minute. To get in now, choose a new password:',
  'problem.lockedOut_other':
    'For safety, signing in with a password is paused for {count} minutes. To get in now, choose a new password:',
  'problem.noPassword': 'Your account has no password. Sign in with Google again instead.',
  // The test copy only (step 2.205): the same words whether or not an account exists.
  'problem.onlyMadeUpAddresses':
    'This is a test copy, so it takes only made-up email addresses, such as someone@example.test.',
  'problem.passwordLeaked':
    'That password appears in lists of leaked passwords. Please choose another.',
  'problem.passwordTooLong': 'Your password is too long. Please choose a shorter one.',
  'problem.passwordTooShort': 'Your password needs at least 8 characters.',
  // Fits both routes it ends: sign-up and the forgotten password (step 2.163).
  'problem.proofInvalid': 'That took too long. Start again.',
  'problem.signInAgain': 'Please sign in again.',
  'problem.signInToScore': 'Sign in to score this game.',
  // Step 2.212: the website started while the sign-in service could not answer.
  'problem.signInUnavailable':
    'Signing in is not available right now. Please try again in a minute.',
  'problem.signOutEverywhereFailed':
    'We could not sign out your other devices. This one is signed out: sign in and try again.',
  // The wait in whole minutes, rounded up (record 081), and no blame (step 2.234, S-133).
  'problem.tooManyAttemptsGoogle_one':
    'For safety, this is paused for {count} minute. Please try again after that, or use "Continue with Google" now.',
  'problem.tooManyAttemptsGoogle_other':
    'For safety, this is paused for {count} minutes. Please try again after that, or use "Continue with Google" now.',
  'problem.tooManyAttempts_one':
    'For safety, this is paused for {count} minute. Please try again after that.',
  'problem.tooManyAttempts_other':
    'For safety, this is paused for {count} minutes. Please try again after that.',
  'problem.wrongEmailOrPassword': 'Wrong email or password.',
  'problem.wrongPassword': 'Wrong password.',
  'role.admin': 'Admin',
  'role.captain': '{Word:teamLeader}',
  'role.club_admin': '{Word:club} admin',
  'role.coach': 'Coach',
  'role.editor': 'Editor',
  // The fixed roles (A-3, P4 §4), by the name the access module gives each.
  'role.owner': 'Owner',
  'role.registrar': 'Registrar',
  'role.scheduler': 'Scheduler',
  'role.scorekeeper': 'Scorekeeper',
  'signIn.already.account': 'Go to your account',
  'signIn.already.body': 'You are signed in as {email}.',
  'signIn.already.carryOn': 'Carry on',
  'signIn.already.switch': 'Sign out and use another account',
  'signIn.already.title': 'You are already signed in',
  'signIn.backTo': 'Back to {league}',
  // With scripts off, each form its own words (record 081, F5). Continue with Google is a
  // plain form that works without scripts and has no check (script-policy-test.mjs proves
  // it): spoken of only on a screen that draws it (M27).
  'signIn.botCheckNeedsScripts.reset':
    "Asking for a code to choose a new password first checks that you are a person. Your browser is blocking part of this page: allow JavaScript for this site in your browser's settings, then try again.",
  'signIn.botCheckNeedsScripts.signIn':
    "Signing in with a password checks that you are a person. Your browser is blocking part of this page: allow JavaScript for this site in your browser's settings, then try again. Or use Continue with Google, which works without it.",
  'signIn.botCheckNeedsScripts.signInNoGoogle':
    "Signing in with a password checks that you are a person. Your browser is blocking part of this page: allow JavaScript for this site in your browser's settings, then try again.",
  'signIn.botCheckNeedsScripts.signUp':
    "Creating an account first checks that you are a person. Your browser is blocking part of this page: allow JavaScript for this site in your browser's settings, then try again. Or use Continue with Google, which works without it.",
  'signIn.botCheckNeedsScripts.signUpNoGoogle':
    "Creating an account first checks that you are a person. Your browser is blocking part of this page: allow JavaScript for this site in your browser's settings, then try again.",
  'signIn.botCheckWaiting': 'Checking that you are a person…',
  'signIn.createAccount': 'New here? Create an account',
  // The sign-in screens (step 1.14, P6 §2 and §5). The same words whether or not an
  // account exists (T-68).
  'signIn.email': 'Email',
  'signIn.forgot': 'Forgot your password?',
  'signIn.fromLeague': 'Sign in to carry on at {league}.',
  'signIn.google': 'Continue with Google',
  'signIn.haveAccount': 'Already have an account? Sign in',
  'signIn.or': 'or',
  'signIn.password': 'Password',
  // The way in drawn inside a lock-out's words (step 2.234): to the forgotten-password route.
  'signIn.resetPassword': 'Reset your password',
  'signIn.submit': 'Sign in',
  'signUp.intro': 'Enter your email. We will send a 6-digit code to prove it is yours.',
  'signUp.sendCode': 'Email me a code',
  'signUp.title': 'Create your account',
} as const;

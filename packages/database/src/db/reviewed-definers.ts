// T-469: the SECURITY DEFINER functions the app's login may run, each with the reason it
// was reviewed and let through. Such a function runs as its owner, which sees past the
// league fence, so it is the one way a login fenced to one league could read another's
// rows. The start-up guard (check-fence.ts) refuses any other in a schema the login, or a
// role it may become, may use, of any return type and whoever may run it (T-499: PostgreSQL
// checks the right to run an aggregate's transition function, an operator's or a cast's
// against another role than the caller); the isolation check (isolation-coverage.test.ts)
// proves this list is exactly the security-definer functions the migrations make, in any
// schema (step 2.124: one in a schema only Supabase's browser roles may use, which the
// guard still reports for a login that reaches it), so adding a line here is a review. Each reason was written from
// the function's body as the migrations leave it. Trigger functions are here too since
// T-499: no one can call them, but the rule no longer asks who may.

/** `schema.name(arguments)` as the catalog states it, and the reviewed reason. */
export const reviewedDefiners: ReadonlyMap<string, string> = new Map([
  [
    'live_listening.may_listen(topic text)',
    'whether a browser may listen to one hosted Realtime channel (step 2.124, T-233): answers no unless its owner sees every league; reads only whether the league named in the channel exists, is live or archived and not in the bin, and for a game channel whether that game is in that league and not in the bin; returns a boolean, no row leaves it; executed by anon and authenticated only, in a schema of its own (0069)',
  ],
  [
    'public.access_list_names()',
    'names on the access list of the league the transaction set (current_league_id): the id and display name of each account holding a grant there, and its owner; no league set, no rows (0012, record 008)',
  ],
  [
    'public.access_list_names(scope_league uuid)',
    'names on the access list of the league the caller names, which must be the league the transaction set (current_league_id), else it refuses (42501): the id and display name of each account holding a grant there, and its owner (0045, T-802)',
  ],
  [
    'public.account_for_sign_in(given_sign_in_id text, given_email text)',
    'the account for a sign-in the sign-in store has just proved: finds it by sign-in id, else links the unlinked account with that email, else makes one; returns an id only and reads no league table (0012, record 052); it trusts its caller to have proved the email',
  ],
  [
    'public.account_of_sign_in(wanted text)',
    'the account one sign-in id belongs to: its id only, from accounts; reads no league table (0012, record 052)',
  ],
  [
    'public.block_email_address(wanted text, why text)',
    'blocks one address key (64 hex characters, never an address) for a hard bounce (a league-less row, every league) or a complaint (a row of the transaction’s own league, current_league_id; refused with no league), refusing any other key or reason (22023); a second block keeps the first; writes only email_status.blocked_addresses, reads no league table, returns nothing (0049, step 2.137)',
  ],
  [
    'public.change_own_email(given_email text)',
    'moves the address of the account the transaction set, after a confirmed change of email (T-73, T-458): refuses an .invalid address, takes the address’s lock, returns taken when another account holds it (by lower()), else sets that one account’s email and returns changed; reads no league table (0032)',
  ],
  [
    'public.check_league_has_default_program()',
    'trigger function only, run on a write to leagues or programs: refuses to end a transaction in which a league that still exists has no default program; reads only that league’s own leagues and programs rows, returns nothing (0003, 0005)',
  ],
  [
    'public.check_league_slug_free()',
    'trigger function only, run on a write to leagues: refuses a short name that still forwards to another league; reads only league_slug_history’s short names and league ids, returns the row it was given (0003, 0005)',
  ],
  [
    'public.check_old_slug_free()',
    'trigger function only, run on a write to league_slug_history: refuses a former short name another league holds or forwards; reads only short names and league ids, returns the row it was given (0003, 0005)',
  ],
  [
    'public.create_own_profile(given_first_name text, given_last_name text, given_birth_date date)',
    'makes the own profile of the account the transaction set, once: that account’s personal rows only; reads no league table (0012)',
  ],
  [
    'public.email_address_blocked(wanted text)',
    'which block stops the transaction’s league’s email to one address key: bounced (a league-less row), complained (a row of the transaction’s own league, current_league_id) or null, from email_status.blocked_addresses; reads no league table (0049, S-251, step 2.137)',
  ],
  [
    'public.email_free_for_own_account(given_email text)',
    'whether no account but the one the transaction set holds an address (T-458), by lower() under the address’s lock: a yes or a no, never whose; reads accounts only, no league table (0032)',
  ],
  [
    'public.empty_binned_person(given_person uuid)',
    'the bin’s purge (T-51), which acts for nobody: erases in place, by empty_person_in_place, only a person of the league the transaction set who is in the bin; answers erased, already-erased or not-found (0035)',
  ],
  [
    'public.league_ids_for_nightly_jobs()',
    'the worker’s nightly timer (step 2.91, T-569): every league’s id and nothing else, in a fixed order, so it can queue one bin.empty job per league; no name, slug, status or row of any league table',
  ],
  [
    'public.leagues_started_today()',
    'the account page’s "Start a league" (step 2.289, T-923): refused with no account set (current_account_id), under an owner the league fence holds (require_view_of_every_league) and at any isolation but read committed; takes a lock for that account, then counts that account’s own leagues.create entries with startedBy owner of the last 24 hours across every league’s activity log; answers one number about the caller and nothing about any league or other person (0052)',
  ],
  [
    'public.purge_binned_games(cutoff timestamp with time zone)',
    'the bin’s purge (T-51, T-570), which acts for nobody: in the league the transaction set only, every statement naming it, removes standings adjustments (a pair together) and games that went to the bin at or before the cutoff and more than 30 days ago by the database’s clock, never a final or forfeited game nor one with plays, corrections, player lines, an adjustment or a roster entry added at it; answers two counts',
  ],
  [
    'public.purge_deleted_league(cutoff timestamp with time zone)',
    'the purge of a deleted league (O-10, T-615), which acts for nobody: only the league the transaction set, and only once its owner deleted it at or before the cutoff and more than 30 days ago by the database’s clock, the league row locked first; writes the platform log’s entry, removes its history through purge_league_history and then every row it holds, each statement naming it, and the league; accounts and profiles stay; answers whether it purged (0039; its logos before its teams since 0046; its awards, then their types, before its rounds, teams, people and seasons since 0055; its sponsors before its divisions and seasons since 0056; its old site plays before its games since 0057)',
  ],
  [
    'public.claim_sign_in_removals(how_many integer, lease_seconds integer)',
    'the worker’s claim of the sign-in users to remove after an erasure (step 2.133 part 2, T-695): reads and updates only sign_in.users_to_remove, moving each due row’s run_after past a lease and counting the attempt; answers ids only and whether a live account is still linked to the user, never an address (0041, T-699)',
  ],
  [
    'public.sign_in_removals_waiting()',
    'the worker’s count of the sign-in users waiting to be removed (step 2.133 part 2, T-702): reads only sign_in.users_to_remove and answers a count, never an id or an address (0041)',
  ],
  [
    'public.settle_sign_in_removal(removal uuid, removed boolean, error_code text)',
    'the worker’s settling of one sign-in user to remove (step 2.133 part 2, T-695): removed or already gone deletes that one row of sign_in.users_to_remove; otherwise moves its run_after by the queue’s doubling, the exponent at most 5, at most 2400 s (T-700), keeping a fixed code only (0041)',
  ],
  [
    'public.check_owner_not_erased()',
    'the trigger that refuses an erased account as a league’s new owner (step 2.133, T-693): reads one account row, the new owner’s, FOR KEY SHARE, and only whether its email is its erased placeholder; writes nothing',
  ],
  [
    'public.empty_person(given_league uuid, given_person uuid)',
    'erases in place, by empty_person_in_place, a person of the league the transaction set, only when the account it set is that league’s owner or an admin (T-551), refusing anyone else; answers erased, already-erased or not-found (0035)',
  ],
  [
    'public.erase_account()',
    'erases the account the transaction set (T-52): removes its address’s key from email_status.blocked_addresses and empties it on every league’s email_deliveries rows (0049, step 2.137 fix 1); refuses while it owns a league; empties in place each league’s person linked to a profile that goes, by empty_person_in_place (T-529); ends that account’s grants, removes its game assignments and scoring sessions, empties its accepted invitations’ email and its address on those never accepted, in every league; removes its sign-in user, sessions, devices and proofs and the address’s codes, proofs, code requests, guesses and locks, a known device’s under the address too (T-504); and nothing of anyone else’s (0035)',
  ],
  [
    'public.find_league_by_slug(wanted text)',
    'the league one short name in an address names, before any league is set (T-221): id, short name, state, in the bin, forwarded; one value at a time (0005)',
  ],
  [
    'public.keep_email(given_to text, given_kind text, given_subject text, given_text text)',
    'the test copy’s kept emails (record 098): adds one email to a made-up address to kept_emails.emails and trims the oldest; no league column, returns nothing (0023)',
  ],
  [
    'public.lock_ownership_accounts()',
    'the first lock of every command about a league’s owner (T-719): refuses where its owner is fenced; reads the owner of the league the transaction set (current_league_id), not deleted, which that league’s readers see already, and locks that owner’s account row and the row of the account the transaction set, for key share in id order; answers the owner’s id, or nothing with no league or account set or a row missing; changes nothing (0042)',
  ],
  [
    'public.my_leagues()',
    'the leagues of the account the transaction set (record 066): their id, short name, name, state and that account’s own roles and roster place; nothing for no account (0018)',
  ],
  [
    'public.my_owned_leagues()',
    'the leagues the account the transaction set owns (step 2.133, O-11, S-150): id, short name, name and whether deleted, only those not deleted and those deleted within 30 days; nothing for no account; writes nothing',
  ],
  [
    'public.newest_migration()',
    'the number of the newest migration file applied (step 2.211, T-582): one integer from migration_log.applied, never a name, checksum or date; reads no league table and takes no argument (0038)',
  ],
  [
    'public.record_worker_beat(queue_waiting integer, queue_oldest_seconds integer)',
    'the worker’s beat (step 2.209 part 2): moves the one row of worker_watch.beat to now, with pg-boss’s own waiting count and oldest age, at most once in 15 seconds; executed by queue_owner only (the worker’s login), refused in a transaction with a league or account set; takes two counts, returns nothing and reads no league table (0040)',
  ],
  [
    'public.take_jobs(how_many integer, lease_seconds integer)',
    'the worker taking due jobs of every league (record 012): refused in a transaction with a league or account set; returns each job’s id, league, type, ids and lease, no other league data (0006)',
  ],
  [
    'public.forget_former_email_key(former text)',
    'after a confirmed change of email (T-875, step 2.137 fix 2): empties the address key of the delivery rows of the address the account set held before, only where no account holds that address and no pending invitation of the row’s league is to it; refused with a league set or no account set; returns a count only (0049)',
  ],
  [
    'public.lift_email_block(wanted text, why text)',
    'lifts one block on one address key (S-251, step 2.137 fix 1): the hard bounce’s (league-less) row, or the complaint row of the transaction’s own league (current_league_id) only, never another league’s; any other reason lifts nothing; writes only email_status.blocked_addresses and says whether there was one (0049)',
  ],
  [
    'public.unblock_email_address(wanted text)',
    'lifts every block on one address key once its owner confirmed a change of email: removes its rows of email_status.blocked_addresses and says whether there was one; reads no league table (0049, step 2.137)',
  ],
  [
    'public.worker_health_figures()',
    'the health answer’s figures (step 2.209 part 2, T-142): the worker’s last beat and its age, the count of due waiting jobs of every league and the oldest one’s age in seconds, and pg-boss’s own two as the worker last wrote them; counts and times only, no id, type, league or person; takes no argument (0040)',
  ],
]);

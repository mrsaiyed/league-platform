# Changing a password or key (rotating a secret)

> **Not yet followed.** This procedure counts as written only once it has been followed in the supervised session the founder starts with the lead beside them (T8 §11, T-165). Until then it is **not verified**. When a part has been followed, the lead writes "Followed on (date)" beside it.

Change a password or key when it may have been seen by someone who should not have it (pasted into a chat, shown on a shared screen, left in a file), when someone who knew it leaves, or as a habit. **The founder types every new value**; the lead reads the screen and never holds it. Each new value is made in the password manager first.

The test copy holds made-up data only, so a few minutes of the website refusing to start while a value is changed is harmless. Do not change one while a game is being scored.

## The tables' owner (the migration login)

This is the strongest login: it owns every table and sees every league. It is never a setting on Render, so changing it touches nothing that is running.

1. Supabase dashboard, the test copy's project, **Database settings**: **Reset database password**. Paste the new one from your password manager.
2. Update it in your password vault, and only there. It is never kept in a file: not in `.env`, and not in `.env.staging`, which an AI session reads. You paste it when the release command asks for it.
3. Check: run the release command once ([releasing and going back](releasing-and-going-back.md), section 1), paste the **new** password when it asks, and see "Already applied" with nothing new. Run it once more and paste the **old** one: it must be refused ("the database refused the password or login"). The password is never part of the command you type.

The owner's password once pasted into a chat is still to be changed this way (`STATUS.md`, "Needs the founder").

## The website's login (`app_login`)

1. Make a new password in your password manager.
2. At your own terminal, connect with `psql` as the tables' owner and type `\password app_login`, then paste the new password twice (nothing shows): [new test copy](new-test-copy.md), step 4, part 3. Not in the SQL editor, which could keep a typed password in its saved queries or the database's logs (to confirm). From now on the running website cannot open new connections until step 3.
3. In Render, the web service, **Environment**: change the password inside `PLATFORM_DATABASE_URL`, save, and deploy the **same** commit that is running (Manual Deploy, the commit shown in Events).
4. Check: the log shows no refusal, and the health address answers `"status":"ok"` with its database check.

## The sign-in key (`SUPABASE_SECRET_KEY`)

1. Supabase dashboard, **API keys**: make a new secret key (to confirm the button's name on the day).
2. In Render, change `SUPABASE_SECRET_KEY` to the new key, save, and deploy the same commit that is running. Once the worker has its own service, change it there too (the worker uses it to remove the sign-in users of deleted accounts, T-695).
3. Check: the health answer is `"ok"`; signing in on a phone works.
4. Only then, in Supabase, delete the old key.

## The worker's login (later)

As the website's login, with `worker_login` and the worker's own service.

## A Render API key

None is kept (audit 2.110, M7). If one was made for a session, delete it in Render's account settings before leaving.

## What the supervised session must prove (not verified until then)

At least one change of the website's login, followed from step 1 to its check: the old password refused, the new one working, the website back to `"ok"`.

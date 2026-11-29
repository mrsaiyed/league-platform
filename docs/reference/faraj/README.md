# Faraj League's current database: its layout, for the transfer

The founder sent these on 2026-11-29 (a hand-over made from Faraj's live project on 2026-11-28 at 22:49 UTC). They unblock steps 2.78 to 2.80 (reading Faraj's export, the transfer and the totals check).

- `faraj-schema.sql`: the STRUCTURE only. It is Faraj's migrations 001 to 016 joined in order: tables, constraints, triggers, functions, views and row security. It holds nobody's data. The only rows in it are the five default statistic columns that migration 014 adds.
- `layout.txt`: the hand-over's plain description of the tables, the triggers, the views and each table's exact columns.

**What is NOT here, on purpose (T-201):** the data file (real players' names and every game). It never goes into this repository, nor to a builder or an unattended run. Builders write and test 2.78 to 2.80 on made-up data shaped like this layout. The real transfer is run only in a session the founder started, against an unpublished league, and its report is checked by the founder (STAGE-2.md, "The transfer of Faraj's history").

## What the snapshot holds (counts only)

2 seasons (8 and 7 weeks), 12 teams in 7 clubs, 86 season registrations of 57 people, 85 roster places, 42 games (all scored; 21 marked final and 21 with no status, which Faraj counts as final; 1 forfeit), a box score for every game (1,288 statistic rows: points, 3s, 2s, 1s, fouls, minutes), 63 did-not-play marks, 14 play-by-play logs, 6 award rows, 4 sponsors, 51 site-content rows. No season holds totals without game lines (`player_stat_values` is empty), so the open question in STAGE-2.md about such seasons does not arise.

## Where Faraj's layout is not ideal, and how the transfer puts it right

The platform's own tables are the proper structure. The transfer maps Faraj's rows into them through the normal commands (step 2.79), so these weak points are fixed on the way in, not copied:

1. **A person has no name of their own.** `people` is only an id. The name lives on each season's `players` row, and a trigger links seasons by matching names. Two people with the same name are merged, and a renamed person is split. On the platform a person is a record with a name, and the transfer reports every name match across seasons for the founder to confirm.
2. **Awards are typed names, not links.** `awards` holds the winners as text (`mvp`, `motm1`…). The transfer matches each name to a person and lists the ones it cannot place, never guessing.
3. **Settings are untyped text.** `content_blocks` keeps about 30 kinds of setting and page content as key/value text, often JSON inside text. On the platform these become typed settings and content (stage 3 for awards, draft, media and the About page, MVP.md).
4. **Conference and captain are free text.** `teams.conference` ("Mecca"/"Medina") becomes a division. `teams.captain` becomes a team leader linked to a person when the name matches.
5. **"Final" has two spellings.** A game with scores and no status counts as final. The transfer writes every scored game as final, and reports any game with scores whose status says otherwise.
6. **One shared admin password, no history of who changed what.** On the platform each admin has their own account and role, and every change is in the activity log.
7. **A table of visitors' login attempts.** It is not transferred (throwaway, personal data). A setting about it on the live project is with the founder (see the hand-over in `docs/build/STATUS.md`).
8. **One registration is on no team** (86 registrations, 85 roster places). The transfer lists it rather than dropping it silently.

## The live Faraj site itself

The steps in the hand-over for moving Faraj's current site to a new Supabase project change the live site and its secrets. They are the founder's own hands (STATUS.md, "Needs the founder"): no build session connects to Faraj's projects.

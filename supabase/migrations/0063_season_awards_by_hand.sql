-- 0063: the season's own awards, and awards given and removed by hand (step 2.305; P5 §4
-- "Awards", T-944, S-305, S-306).
--
-- 1. `public.award_types.removed_at`: an award the admin removed. It is marked, never
--    deleted, so a transfer run again (whose rows are found by ids worked out from the
--    source, T-608) leaves it removed rather than bringing it back, as a removed sponsor is.
-- 2. `public.awards.removed_at`: an award given that the admin removed, the same way.
--
-- No grant changes: app_user keeps select, insert and update and still deletes nothing (a
-- league's purge removes the rows, 0055). The league fence is the tables' own (0055).
--
-- Made once: the columns are new and empty to start. Nothing is dropped or renamed (T-183).

alter table public.award_types add column removed_at timestamptz;
alter table public.awards add column removed_at timestamptz;

comment on column public.award_types.removed_at is
  'When the league''s admin removed this award (step 2.305): kept, so a transfer run again leaves it removed.';
comment on column public.awards.removed_at is
  'When the league''s admin removed this award given (step 2.305): kept, so a transfer run again leaves it removed.';

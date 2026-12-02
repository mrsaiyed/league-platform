-- 0061: a source transfer's record (step 2.288, T-941; P9 F-3, T-595, T-86).
--
-- `public.imports` takes one more kind, `source-transfer`: the record a source transfer
-- keeps of what did not come across, so nothing depends on the owner keeping the export
-- file. Made applied (status `applied`, applied_at set) in no season, by the caller-only
-- command `imports.keep_source_transfer_record`; each run that writes keeps one. Its
-- `report` holds the old site's media rows (title, address, type or slot, week, season
-- name), the old site's text keys (never their text) and the reader's count of every
-- table: names and links only, no personal data beyond names already brought (T-86).
-- The league fence, grants, purge and erasure of imports are unchanged and cover it.
--
-- The kind's check is replaced by a wider one: every row it held passes it. Nothing else
-- is dropped or renamed (T-183).

alter table public.imports drop constraint imports_kind;

alter table public.imports
  add constraint imports_kind check (kind in ('fixtures', 'people', 'teams', 'source-transfer'));

comment on column public.imports.kind is
  'fixtures, people or teams (a spreadsheet import, T3 §11), or source-transfer: the record of what a source transfer did not bring (step 2.288).';

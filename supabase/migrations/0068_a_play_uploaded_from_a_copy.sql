-- 0068: a play that came in through a copy upload is marked by the server (step 2.244;
-- T6 section 4, T-370, T-372, T-990).
--
-- Since step 2.70 an event whose command ID is in a "Send these plays" batch counts as
-- the sending device's own whoever recorded it, so that a tablet can still send its late
-- plays after the owner uploaded its copy (T-370). From here an own-ID event counts as
-- the device's own only if the sender's account recorded it or it came in through a copy
-- upload. This column says the second: 'copy-upload' when the upload endpoint
-- (POST .../games/{game}/copy) sent the play through the commands door, null for a play
-- the scoring screen or anything else recorded. Only the server writes it, from the
-- address the play came in by: nothing in an uploaded file sets it.
--
-- game_events is only ever added to (T-45): every event recorded before this migration
-- keeps null, which only makes "Send these plays" stricter for those events, never
-- looser. Made once: a column and its check are added, nothing is renamed (T-183).

alter table public.game_events
  add column recorded_through text
    constraint game_events_recorded_through_known check (recorded_through in ('copy-upload'));

comment on column public.game_events.recorded_through is
  'How the play came in when not by the scoring screen (T-990, step 2.244): ''copy-upload'' for a play the copy upload endpoint sent, written only by the server. Null otherwise. An event whose command ID a "Send these plays" batch names counts as the sender''s own only if the sender recorded it or this is ''copy-upload'' (T-370).';

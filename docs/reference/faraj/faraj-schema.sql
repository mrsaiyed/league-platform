-- Faraj League — full database schema (structure only, no league data)
-- Generated 2026-11-28 22:49 UTC from supabase/migrations/001_initial_schema.sql … 016_stats_views.sql, in order.
--
-- Run this FIRST on a brand-new, empty Supabase project (SQL Editor, or
-- psql "<connection string>" -f faraj_schema.sql), then run faraj_data.sql.
-- Needs PostgreSQL 15+ (every current Supabase project is) and the Supabase
-- roles anon / authenticated / service_role, which every Supabase project has.
--
-- These are the exact migration files the live database was built from, joined
-- together unchanged. The live tables' columns were checked against them and
-- match. Note: 014 inserts five default stat_definitions rows; faraj_data.sql
-- replaces them with the live rows (same slugs, the live ids).


-- ==========================================================================
-- 001_initial_schema.sql
-- ==========================================================================

-- Faraj League: Initial schema
-- Run in Supabase Dashboard → SQL Editor (paste and execute)
-- Or with Supabase CLI: npx supabase db push

-- Enable uuid extension (Supabase has it by default)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- seasons
CREATE TABLE seasons (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- teams
CREATE TABLE teams (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  conference TEXT NOT NULL,
  captain TEXT,
  sort_order INT NOT NULL DEFAULT 0
);

-- players
CREATE TABLE players (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  jersey_number INT
);

-- rosters (player ↔ team assignment)
CREATE TABLE rosters (
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  PRIMARY KEY (player_id, team_id)
);

-- games
CREATE TABLE games (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  week INT NOT NULL,
  game_index INT NOT NULL,
  home_team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  away_team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  home_score INT,
  away_score INT
);

-- awards (weekly + season)
CREATE TABLE awards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  week INT NOT NULL,
  akhlaq TEXT,
  motm1 TEXT,
  motm2 TEXT,
  motm3 TEXT,
  champ TEXT,
  mvp TEXT,
  scoring TEXT
);

-- stat_definitions (extensible stat types)
CREATE TABLE stat_definitions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  unit TEXT,
  sort_order INT NOT NULL DEFAULT 0
);

-- player_stat_values (flexible stats per player)
CREATE TABLE player_stat_values (
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stat_definition_id UUID NOT NULL REFERENCES stat_definitions(id) ON DELETE CASCADE,
  value NUMERIC NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, stat_definition_id)
);

-- sponsors (per season)
CREATE TABLE sponsors (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  name TEXT,
  logo_url TEXT,
  label TEXT
);

-- RLS: enable and allow public read for all tables
ALTER TABLE seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE rosters ENABLE ROW LEVEL SECURITY;
ALTER TABLE games ENABLE ROW LEVEL SECURITY;
ALTER TABLE awards ENABLE ROW LEVEL SECURITY;
ALTER TABLE stat_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_stat_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE sponsors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read seasons" ON seasons FOR SELECT TO anon USING (true);
CREATE POLICY "Public read teams" ON teams FOR SELECT TO anon USING (true);
CREATE POLICY "Public read players" ON players FOR SELECT TO anon USING (true);
CREATE POLICY "Public read rosters" ON rosters FOR SELECT TO anon USING (true);
CREATE POLICY "Public read games" ON games FOR SELECT TO anon USING (true);
CREATE POLICY "Public read awards" ON awards FOR SELECT TO anon USING (true);
CREATE POLICY "Public read stat_definitions" ON stat_definitions FOR SELECT TO anon USING (true);
CREATE POLICY "Public read player_stat_values" ON player_stat_values FOR SELECT TO anon USING (true);
CREATE POLICY "Public read sponsors" ON sponsors FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 002_phase3_schema.sql
-- ==========================================================================

-- Faraj League: Phase 3 schema additions
-- Run after 001_initial_schema.sql
-- Supabase CLI: npx supabase db push (or run via Dashboard SQL Editor)

-- Add scheduled_at to games (game time)
ALTER TABLE games ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;

-- Add current_week to seasons (admin sets which week is current)
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS current_week INT;

-- media_items for Media page (Highlights & Interviews)
CREATE TABLE IF NOT EXISTS media_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  week INT NOT NULL,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  type TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

-- content_blocks for editable page copy (About, Draft)
CREATE TABLE IF NOT EXISTS content_blocks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  key TEXT NOT NULL,
  value TEXT,
  season_id UUID REFERENCES seasons(id) ON DELETE CASCADE
);

-- RLS for new tables
ALTER TABLE media_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read media_items" ON media_items FOR SELECT TO anon USING (true);
CREATE POLICY "Public read content_blocks" ON content_blocks FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 003_phase36_game_stat_values.sql
-- ==========================================================================

-- Faraj League: Phase 3.6 game stat sheets
-- Run after 002_phase3_schema.sql
-- Supabase CLI: npx supabase db push (or run via Dashboard SQL Editor)

-- Add scope to stat_definitions (game = stat sheet, season = aggregates only)
ALTER TABLE stat_definitions ADD COLUMN IF NOT EXISTS scope TEXT;

-- game_stat_values: per-game, per-player stats
CREATE TABLE IF NOT EXISTS game_stat_values (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  stat_definition_id UUID NOT NULL REFERENCES stat_definitions(id) ON DELETE CASCADE,
  value NUMERIC NOT NULL DEFAULT 0,
  PRIMARY KEY (game_id, player_id, stat_definition_id)
);

-- RLS
ALTER TABLE game_stat_values ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read game_stat_values" ON game_stat_values FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 004_phase37_media_slots.sql
-- ==========================================================================

-- Faraj League: Phase 3.7 media slots (Baseline Breakdown, Match Highlights)
-- Run after 003_phase36_game_stat_values.sql
-- Supabase CLI: npx supabase db push (or run via Dashboard SQL Editor)

-- media_slots: editable slots per week (baseline_ep1-3, highlights_g1-3)
CREATE TABLE IF NOT EXISTS media_slots (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  week INT NOT NULL,
  slot_key TEXT NOT NULL,
  title TEXT,
  url TEXT,
  CONSTRAINT media_slots_season_week_slot_key UNIQUE (season_id, week, slot_key)
);

-- RLS
ALTER TABLE media_slots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read media_slots" ON media_slots FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 005_roster_sort_order.sql
-- ==========================================================================

-- Roster sort_order: players displayed in order added to team (draft order)
ALTER TABLE rosters ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

-- ==========================================================================
-- 006_phase5_login_attempts.sql
-- ==========================================================================

-- Phase 5: Rate limiting for auth-login
-- Run after 001-005. No RLS; only service_role writes.

CREATE TABLE login_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ip TEXT NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_login_attempts_ip_time ON login_attempts(ip, attempted_at);

-- ==========================================================================
-- 007_total_weeks.sql
-- ==========================================================================

-- Add total_weeks to seasons (admin sets how many weeks the season has)
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS total_weeks INT;

-- ==========================================================================
-- 008_game_dnp.sql
-- ==========================================================================

-- Faraj League: DNP (Did Not Play) tracking per game
-- Run after 007_total_weeks.sql

CREATE TABLE IF NOT EXISTS game_dnp (
  game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, player_id)
);

ALTER TABLE game_dnp ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read game_dnp" ON game_dnp FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 009_forfeit_team_id.sql
-- ==========================================================================

-- Add forfeit_team_id to games table.
-- When set, the referenced team is the forfeiting team (automatic loss).
-- Forfeit does not affect PF/PA — only W/L record.
ALTER TABLE games ADD COLUMN IF NOT EXISTS forfeit_team_id UUID REFERENCES teams(id) ON DELETE SET NULL;

-- ==========================================================================
-- 010_seasons_multi.sql
-- ==========================================================================

-- Faraj League: multi-season support
-- Run after 009_forfeit_team_id.sql

-- Collapse any pre-existing duplicates down to the newest current season so the
-- unique index below can be created.
UPDATE seasons SET is_current = false
WHERE is_current
  AND id <> (SELECT id FROM seasons WHERE is_current ORDER BY created_at DESC LIMIT 1);

-- At most one season may be current at a time. The public site loads the current
-- season by default, so a second one would make that choice non-deterministic.
CREATE UNIQUE INDEX IF NOT EXISTS seasons_one_current_idx
  ON seasons (is_current) WHERE is_current;

-- Season lookups by slug happen on every page load.
CREATE INDEX IF NOT EXISTS idx_seasons_created_at ON seasons (created_at DESC);

-- ==========================================================================
-- 011_team_logo.sql
-- ==========================================================================

-- Faraj League: per-season team logos
-- Run after 010_seasons_multi.sql

-- Logos used to be resolved by matching the team name against files committed
-- in images/teams/, which meant renaming a team silently changed (or lost) its
-- logo, and two seasons could never show different logos for the same club.
-- teams rows are already per-season, so putting the logo here scopes it too.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- Logos are cropped into a circle, so each needs its own zoom. NULL means the
-- renderer's default. Kept alongside logo_url because the two are only useful
-- together.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS logo_scale NUMERIC;

ALTER TABLE teams DROP CONSTRAINT IF EXISTS teams_logo_scale_range;
ALTER TABLE teams ADD CONSTRAINT teams_logo_scale_range
  CHECK (logo_scale IS NULL OR (logo_scale > 0 AND logo_scale <= 10));

-- ==========================================================================
-- 012_game_clock.sql
-- ==========================================================================

-- Faraj League: live game status and clock
-- Run after 011_team_logo.sql

-- Before this, a game showed a winner the moment it had any score — so a game
-- in progress read as finished as soon as one team led. These columns let the
-- public site tell "in progress" from "final".
--
-- status: NULL for everything recorded before this migration. A NULL status on
-- a game that has scores is treated as final, so past seasons are unaffected.
ALTER TABLE games ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE games ADD COLUMN IF NOT EXISTS period INT;

-- The clock is stored as "this many seconds remained, as of this instant".
-- Viewers extrapolate from clock_updated_at while clock_running is true, so a
-- running clock ticks smoothly on a phone without the tracker writing a row
-- every second.
ALTER TABLE games ADD COLUMN IF NOT EXISTS clock_seconds INT;
ALTER TABLE games ADD COLUMN IF NOT EXISTS clock_running BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE games ADD COLUMN IF NOT EXISTS clock_updated_at TIMESTAMPTZ;

ALTER TABLE games DROP CONSTRAINT IF EXISTS games_status_values;
ALTER TABLE games ADD CONSTRAINT games_status_values
  CHECK (status IS NULL OR status IN ('scheduled', 'live', 'halftime', 'final'));

-- ==========================================================================
-- 013_game_logs.sql
-- ==========================================================================

-- Faraj League: saved game logs (the live tracker's play-by-play)
-- Run after 012_game_clock.sql

-- Until now the tracker's event log lived only in the scorekeeper's browser
-- (localStorage); just the totals reached the database. This keeps the whole
-- log per game, so a final game's box score can show its play-by-play on both
-- sites, and so every play keeps its wall-clock time (`at`) for lining up with
-- the game video later.
--
-- log: { "version": 1, "events": [...], "names": { "<player id>": "<name>" } }
--   events are the tracker's own (type, playerId, teamId, points, period,
--   clock, elapsed, at …), cut at the undo cursor; names is a snapshot so the
--   log still reads if a player is later renamed or removed.
-- Written only by the admin-game-log Edge Function (admin token required).
CREATE TABLE IF NOT EXISTS game_logs (
  game_id UUID PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  log JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE game_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read game_logs" ON game_logs;
CREATE POLICY "Public read game_logs" ON game_logs FOR SELECT TO anon USING (true);

-- ==========================================================================
-- 014_tracker_stat_columns.sql
-- ==========================================================================

-- Faraj League: the stat columns the live tracker writes
-- Run after 013_game_logs.sql, and only once the site code that keeps these
-- off the public site is live (config.PUBLIC_STAT_SLUGS = points only). The
-- site from before that shows every stat column on the public box scores and
-- stats page, so running this first would put all of these on show meanwhile.

-- The tracker saves a stat only when a column with its slug exists here
-- (STAT_SLUGS in lib/game-tracker.js); a missing one is named in a warning.
-- The 3s, 2s and 1s made are counted from which of +3, +2 or +1 was tapped.
-- Creating these on the admin Stats tab does the same — the tab makes these
-- slugs of the names "3s Made", "2s Made" and "1s Made" — and this does it in
-- one go. Safe to re-run: a slug that already exists is left as it is.
INSERT INTO stat_definitions (name, slug, unit, sort_order, scope) VALUES
  ('3s Made', '3s_made', NULL, 1, 'game'),
  ('2s Made', '2s_made', NULL, 2, 'game'),
  ('1s Made', '1s_made', NULL, 3, 'game'),
  ('Fouls',   'fouls',   NULL, 4, 'game'),
  ('Minutes', 'minutes', 'min', 5, 'game')
ON CONFLICT (slug) DO NOTHING;

-- ==========================================================================
-- 015_career_history.sql
-- ==========================================================================

-- Faraj League: career history
-- Run after 014_tracker_stat_columns.sql (it does not depend on 014, so order
-- between the two does not matter). Needs PostgreSQL 15+, as every current
-- Supabase project is. Safe to run more than once.
--
-- Until now every row was scoped to one season: a player who played two seasons
-- was two unrelated `players` rows, "Noor" in two seasons two unrelated `teams`
-- rows, and a stat line knew its player but not the team it was scored for (that
-- was read from the player's roster *now*, which is wrong once anyone moves). So
-- nothing could add up a career. This adds:
--
--   people      one row per real person. players is now what it always was in
--               practice: a person's registration in one season (name as entered
--               that season, jersey number, roster spot).
--   franchises  one row per club across seasons. teams stays a club's entry in
--               one season (name, captain, logo, conference that season).
--   game_stat_values.team_id
--               the team a stat was scored for, fixed when the row is written.
--
-- Nothing in the site or the Edge Functions has to change for the links: new
-- players and teams are linked to their person and club by name as they are
-- inserted (see the triggers below), and a stat row takes its team from the
-- roster when it is written. Career, season and team numbers are in the views
-- of migration 016. Deploy the admin-players function alongside it, though:
-- the version before this removed a player from their team before deleting
-- them, so a delete this migration refuses would leave them off their team.
--
-- It also tightens what the database itself guarantees, now that it holds
-- history worth keeping:
--   * deleting a player or a team no longer silently deletes every stat or game
--     they ever had, and a season with recorded stats cannot be deleted in one
--     go either: the delete is refused instead (deleting a game, which the admin
--     warns about, still takes its stats with it);
--   * games can only be between two different teams of their own season, with
--     one game per week and game number, and no negative scores or stats;
--   * a season registration is on at most one team, of its own season;
--   * team names are unique within a season (the site looks teams up by name);
--   * content_blocks holds one row per key per season — admin-content could
--     write a key twice and then kept adding copies (the draft settings had 63);
--   * awards.akhlaq_post_url, which production has but no migration created.

DO $$
BEGIN
  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'Migration 015 needs PostgreSQL 15 or later (this is %)', current_setting('server_version');
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Drift: a column production already has (added in the dashboard) that the
-- awards admin reads and writes. A database built from these files lacked it.
ALTER TABLE awards ADD COLUMN IF NOT EXISTS akhlaq_post_url TEXT;

-- ---------------------------------------------------------------------------
-- Helpers

-- How two spellings of one name are compared: case, outer spaces and runs of
-- spaces ignored. "Raza  Saiyed " and "raza saiyed" are the same name.
CREATE OR REPLACE FUNCTION name_key(name TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$ SELECT lower(regexp_replace(btrim(name), '\s+', ' ', 'g')) $$;

-- Migration-only helpers (pg_temp: gone when the session ends). Both leave a
-- constraint that is already there alone, so running this file again changes
-- nothing.

-- Add a constraint unless one of that name exists.
CREATE FUNCTION pg_temp.add_constraint(tbl REGCLASS, con_name TEXT, def TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = tbl AND conname = con_name) THEN
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', tbl, con_name, def);
  END IF;
END $$;

-- Swap whatever foreign keys sit on exactly this one column, whatever they were
-- named (production has drifted from these files before), for one that says
-- what should happen on delete.
CREATE FUNCTION pg_temp.replace_fk(tbl REGCLASS, col TEXT, con_name TEXT, def TEXT) RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE c RECORD;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = tbl AND conname = con_name) THEN RETURN; END IF;
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attname = col
    WHERE con.conrelid = tbl AND con.contype = 'f' AND con.conkey = ARRAY[att.attnum]
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', tbl, c.conname);
  END LOOP;
  EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', tbl, con_name, def);
END $$;

-- History is protected with ON DELETE NO ACTION: a player, team or person that
-- a stat or game still points at cannot be deleted, and neither can a season
-- that has recorded stats. History is removed only by deleting its games, which
-- takes their stats with them; an empty season, team or player deletes as before.

-- ---------------------------------------------------------------------------
-- people: one row per person, across every season they play

CREATE TABLE IF NOT EXISTS people (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE people IS
  'One row per real person, across every season they play. A players row is that person''s registration in one season; '
  'their name is the one on their latest registration (see people_directory).';

ALTER TABLE people ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read people" ON people;
CREATE POLICY "Public read people" ON people FOR SELECT TO anon USING (true);

ALTER TABLE players ADD COLUMN IF NOT EXISTS person_id UUID;
COMMENT ON TABLE players IS
  'A person''s registration in one season: the name as entered that season, jersey number, roster spot. '
  'person_id ties a player''s seasons together.';
COMMENT ON COLUMN players.person_id IS
  'The person this registration belongs to. Set automatically on insert by name (players_link_person); '
  'fix a wrong match with merge_people() or split_person().';

CREATE INDEX IF NOT EXISTS players_name_key_idx ON players (name_key(name));

-- The person a registration under this name in this season belongs to:
-- someone registered under the same name in another season (the most recently
-- active, if there are two), or NULL. Someone already registered in this
-- season is never picked, so two different people with one name in one season
-- stay two people.
CREATE OR REPLACE FUNCTION matching_person(p_name TEXT, p_season_id UUID, p_exclude UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT cand.person_id
  FROM players cand
  JOIN seasons s ON s.id = cand.season_id
  WHERE name_key(cand.name) = name_key(p_name)
    AND cand.person_id IS NOT NULL
    AND cand.person_id IS DISTINCT FROM p_exclude
    AND NOT EXISTS (SELECT 1 FROM players same
                    WHERE same.person_id = cand.person_id AND same.season_id = p_season_id)
  ORDER BY s.created_at DESC, cand.person_id
  LIMIT 1
$$;

-- That person, or a new one.
CREATE OR REPLACE FUNCTION person_for_registration(p_name TEXT, p_season_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  found UUID := matching_person(p_name, p_season_id);
BEGIN
  IF found IS NULL THEN
    INSERT INTO people DEFAULT VALUES RETURNING id INTO found;
  END IF;
  RETURN found;
END $$;

-- Backfill, oldest season first, one row at a time so each registration sees
-- the links made before it. A rerun finds nothing left to link.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT p.id, p.name, p.season_id
    FROM players p JOIN seasons s ON s.id = p.season_id
    WHERE p.person_id IS NULL
    ORDER BY s.created_at, p.name, p.id
  LOOP
    UPDATE players SET person_id = person_for_registration(r.name, r.season_id) WHERE id = r.id;
  END LOOP;
END $$;

ALTER TABLE players ALTER COLUMN person_id SET NOT NULL;
DO $$ BEGIN
  PERFORM pg_temp.add_constraint('players', 'players_person_id_fkey',
    'FOREIGN KEY (person_id) REFERENCES people (id) ON DELETE NO ACTION');
  PERFORM pg_temp.add_constraint('players', 'players_one_per_season', 'UNIQUE (season_id, person_id)');
END $$;
CREATE INDEX IF NOT EXISTS players_person_id_idx ON players (person_id);

-- On insert: link to a person by name (unless one is given).
-- On a rename: a registration that is its person's only one was most likely a
-- typo when it was entered (so it matched nobody), so a corrected name moves it
-- to the person it now matches. A person with several seasons keeps the link:
-- that is just this season's spelling.
CREATE OR REPLACE FUNCTION players_link_person() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.person_id IS NULL THEN
      NEW.person_id := person_for_registration(NEW.name, NEW.season_id);
    END IF;
  ELSIF name_key(NEW.name) IS DISTINCT FROM name_key(OLD.name)
        AND NEW.person_id = OLD.person_id
        AND NOT EXISTS (SELECT 1 FROM players o WHERE o.person_id = OLD.person_id AND o.id <> OLD.id) THEN
    -- Nobody else has the new name: the same person, renamed.
    NEW.person_id := coalesce(matching_person(NEW.name, NEW.season_id, OLD.person_id), OLD.person_id);
  END IF;
  RETURN NEW;
END $$;

-- A person nobody is registered as any more (after a delete, merge or relink)
-- goes. It runs after any update, not just "UPDATE OF person_id": a rename that
-- relinks changes person_id from the trigger above, and a column changed by a
-- trigger does not count as one the update named.
CREATE OR REPLACE FUNCTION players_drop_orphan_person() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.person_id IS DISTINCT FROM NEW.person_id THEN
    DELETE FROM people pe
    WHERE pe.id = OLD.person_id
      AND NOT EXISTS (SELECT 1 FROM players p WHERE p.person_id = pe.id);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS players_link_person ON players;
CREATE TRIGGER players_link_person
  BEFORE INSERT OR UPDATE OF name ON players
  FOR EACH ROW EXECUTE FUNCTION players_link_person();
DROP TRIGGER IF EXISTS players_drop_orphan_person ON players;
CREATE TRIGGER players_drop_orphan_person
  AFTER UPDATE OR DELETE ON players
  FOR EACH ROW EXECUTE FUNCTION players_drop_orphan_person();

-- ---------------------------------------------------------------------------
-- franchises: one row per club, across every season it plays

CREATE TABLE IF NOT EXISTS franchises (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMENT ON TABLE franchises IS
  'One row per club, across every season it plays. A teams row is the club''s entry in one season; '
  'its name is the one on its latest season''s team.';

ALTER TABLE franchises ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read franchises" ON franchises;
CREATE POLICY "Public read franchises" ON franchises FOR SELECT TO anon USING (true);

ALTER TABLE teams ADD COLUMN IF NOT EXISTS franchise_id UUID;
COMMENT ON TABLE teams IS
  'A club''s entry in one season: its name, conference, captain and logo that season. '
  'franchise_id ties a club''s seasons together.';
COMMENT ON COLUMN teams.franchise_id IS
  'The club this season''s team belongs to. Set automatically on insert by name (teams_link_franchise); '
  'fix a wrong match with merge_franchises().';

-- Same rule as for people: a club known by that name in another season and
-- not yet in this one (the most recently active first), or NULL ...
CREATE OR REPLACE FUNCTION matching_franchise(p_name TEXT, p_season_id UUID, p_exclude UUID DEFAULT NULL)
RETURNS UUID
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT cand.franchise_id
  FROM teams cand
  JOIN seasons s ON s.id = cand.season_id
  WHERE name_key(cand.name) = name_key(p_name)
    AND cand.franchise_id IS NOT NULL
    AND cand.franchise_id IS DISTINCT FROM p_exclude
    AND NOT EXISTS (SELECT 1 FROM teams same
                    WHERE same.franchise_id = cand.franchise_id AND same.season_id = p_season_id)
  ORDER BY s.created_at DESC, cand.franchise_id
  LIMIT 1
$$;

-- ... and that club, or a new one.
CREATE OR REPLACE FUNCTION franchise_for_team(p_name TEXT, p_season_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  found UUID := matching_franchise(p_name, p_season_id);
BEGIN
  IF found IS NULL THEN
    INSERT INTO franchises DEFAULT VALUES RETURNING id INTO found;
  END IF;
  RETURN found;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT t.id, t.name, t.season_id
    FROM teams t JOIN seasons s ON s.id = t.season_id
    WHERE t.franchise_id IS NULL
    ORDER BY s.created_at, t.sort_order, t.name, t.id
  LOOP
    UPDATE teams SET franchise_id = franchise_for_team(r.name, r.season_id) WHERE id = r.id;
  END LOOP;
END $$;

ALTER TABLE teams ALTER COLUMN franchise_id SET NOT NULL;
DO $$ BEGIN
  PERFORM pg_temp.add_constraint('teams', 'teams_franchise_id_fkey',
    'FOREIGN KEY (franchise_id) REFERENCES franchises (id) ON DELETE NO ACTION');
  PERFORM pg_temp.add_constraint('teams', 'teams_one_per_season', 'UNIQUE (franchise_id, season_id)');
END $$;

-- The site finds a season's teams by name (standings, schedule), so two with
-- one name in a season would collide. Also serves lookups by season.
CREATE UNIQUE INDEX IF NOT EXISTS teams_season_name_key ON teams (season_id, name_key(name));

-- On insert, link by name; on a rename, a club's only season moves to the club
-- its corrected name matches (see players_link_person).
CREATE OR REPLACE FUNCTION teams_link_franchise() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.franchise_id IS NULL THEN
      NEW.franchise_id := franchise_for_team(NEW.name, NEW.season_id);
    END IF;
  ELSIF name_key(NEW.name) IS DISTINCT FROM name_key(OLD.name)
        AND NEW.franchise_id = OLD.franchise_id
        AND NOT EXISTS (SELECT 1 FROM teams o WHERE o.franchise_id = OLD.franchise_id AND o.id <> OLD.id) THEN
    NEW.franchise_id := coalesce(matching_franchise(NEW.name, NEW.season_id, OLD.franchise_id), OLD.franchise_id);
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION teams_drop_orphan_franchise() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.franchise_id IS DISTINCT FROM NEW.franchise_id THEN
    DELETE FROM franchises f
    WHERE f.id = OLD.franchise_id
      AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.franchise_id = f.id);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS teams_link_franchise ON teams;
CREATE TRIGGER teams_link_franchise
  BEFORE INSERT OR UPDATE OF name ON teams
  FOR EACH ROW EXECUTE FUNCTION teams_link_franchise();
DROP TRIGGER IF EXISTS teams_drop_orphan_franchise ON teams;
CREATE TRIGGER teams_drop_orphan_franchise
  AFTER UPDATE OR DELETE ON teams
  FOR EACH ROW EXECUTE FUNCTION teams_drop_orphan_franchise();

-- ---------------------------------------------------------------------------
-- rosters: a registration is on at most one team, and only a team of its season.
-- (admin-players already moves a player by deleting their roster row first.)

DO $$ BEGIN
  PERFORM pg_temp.add_constraint('rosters', 'rosters_one_team_per_player', 'UNIQUE (player_id)');
END $$;
CREATE INDEX IF NOT EXISTS rosters_team_id_idx ON rosters (team_id);

CREATE OR REPLACE FUNCTION rosters_same_season() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (SELECT season_id FROM players WHERE id = NEW.player_id)
     IS DISTINCT FROM (SELECT season_id FROM teams WHERE id = NEW.team_id) THEN
    RAISE EXCEPTION 'A player can only be put on a team from their own season'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'rosters_same_season';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS rosters_same_season ON rosters;
CREATE TRIGGER rosters_same_season
  BEFORE INSERT OR UPDATE ON rosters
  FOR EACH ROW EXECUTE FUNCTION rosters_same_season();

-- ---------------------------------------------------------------------------
-- games: two different teams, both of the game's own season; one game per slot.
-- Deleting a team that has games is refused (it used to delete the games, and
-- every stat in them, without a word).

DO $$ BEGIN
  -- What the games' (team, season) foreign keys point at.
  PERFORM pg_temp.add_constraint('teams', 'teams_id_season_key', 'UNIQUE (id, season_id)');
  PERFORM pg_temp.replace_fk('games', 'home_team_id', 'games_home_team_fkey',
    'FOREIGN KEY (home_team_id, season_id) REFERENCES teams (id, season_id) ON DELETE NO ACTION');
  PERFORM pg_temp.replace_fk('games', 'away_team_id', 'games_away_team_fkey',
    'FOREIGN KEY (away_team_id, season_id) REFERENCES teams (id, season_id) ON DELETE NO ACTION');
  PERFORM pg_temp.add_constraint('games', 'games_two_teams', 'CHECK (home_team_id <> away_team_id)');
  PERFORM pg_temp.add_constraint('games', 'games_scores_not_negative',
    'CHECK ((home_score IS NULL OR home_score >= 0) AND (away_score IS NULL OR away_score >= 0))');
  PERFORM pg_temp.add_constraint('games', 'games_forfeit_by_a_team_in_it',
    'CHECK (forfeit_team_id IS NULL OR forfeit_team_id IN (home_team_id, away_team_id))');
  -- The schedule shows one game per week and game number; a second one hid the first.
  PERFORM pg_temp.add_constraint('games', 'games_one_per_slot', 'UNIQUE (season_id, week, game_index)');
END $$;

CREATE INDEX IF NOT EXISTS games_home_team_id_idx ON games (home_team_id);
CREATE INDEX IF NOT EXISTS games_away_team_id_idx ON games (away_team_id);

-- ---------------------------------------------------------------------------
-- game_stat_values: every stat line remembers the team it was scored for.

ALTER TABLE game_stat_values ADD COLUMN IF NOT EXISTS team_id UUID;
COMMENT ON COLUMN game_stat_values.team_id IS
  'The team the player was on for this game, fixed when the row is written. Set from the roster by '
  'game_stat_values_set_team, so moving a player to another team later never rewrites old games.';

-- Existing rows: every player's roster today is the history, as nobody has
-- been moved mid-season. Checked rather than assumed.
UPDATE game_stat_values v
SET team_id = r.team_id
FROM games g, rosters r
WHERE g.id = v.game_id
  AND r.player_id = v.player_id
  AND r.team_id IN (g.home_team_id, g.away_team_id)
  AND v.team_id IS NULL;

DO $$
DECLARE n INT;
BEGIN
  SELECT count(*) INTO n FROM game_stat_values WHERE team_id IS NULL;
  IF n > 0 THEN
    RAISE EXCEPTION USING MESSAGE = format(
      '%s game stat rows are for players on neither team in their game; nothing was changed. Find them with: '
      'SELECT v.* FROM game_stat_values v JOIN games g ON g.id = v.game_id WHERE NOT EXISTS (SELECT 1 FROM rosters r '
      'WHERE r.player_id = v.player_id AND r.team_id IN (g.home_team_id, g.away_team_id))', n);
  END IF;
END $$;

ALTER TABLE game_stat_values ALTER COLUMN team_id SET NOT NULL;
DO $$ BEGIN
  PERFORM pg_temp.add_constraint('game_stat_values', 'game_stat_values_team_id_fkey',
    'FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE NO ACTION');
  -- Deleting a player used to delete every stat they had; now it is refused
  -- while they have any. (A whole game can still be deleted, stats and all: the
  -- admin asks first. So can a stat column.)
  PERFORM pg_temp.replace_fk('game_stat_values', 'player_id', 'game_stat_values_player_fkey',
    'FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE NO ACTION');
  PERFORM pg_temp.add_constraint('game_stat_values', 'game_stat_values_not_negative', 'CHECK (value >= 0)');
END $$;

CREATE INDEX IF NOT EXISTS game_stat_values_player_id_idx ON game_stat_values (player_id);
CREATE INDEX IF NOT EXISTS game_stat_values_team_id_idx ON game_stat_values (team_id);
CREATE INDEX IF NOT EXISTS game_stat_values_stat_definition_id_idx ON game_stat_values (stat_definition_id);

-- Written one row at a time by admin-game-stats, which has already checked the
-- player is on one of the two teams. An upsert of an existing row keeps the
-- team it was first written with (it is not in the update), so a later move
-- never rewrites an old game.
CREATE OR REPLACE FUNCTION game_stat_values_set_team() RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  home UUID;
  away UUID;
BEGIN
  SELECT home_team_id, away_team_id INTO home, away FROM games WHERE id = NEW.game_id;
  IF NEW.team_id IS NULL THEN
    SELECT r.team_id INTO NEW.team_id
    FROM rosters r
    WHERE r.player_id = NEW.player_id AND r.team_id IN (home, away);
  END IF;
  IF NEW.team_id IS NULL OR NEW.team_id NOT IN (home, away) THEN
    RAISE EXCEPTION 'That player is not on either team in this game'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'game_stat_values_team_in_game';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS game_stat_values_set_team ON game_stat_values;
CREATE TRIGGER game_stat_values_set_team
  BEFORE INSERT OR UPDATE OF game_id, player_id, team_id ON game_stat_values
  FOR EACH ROW EXECUTE FUNCTION game_stat_values_set_team();

-- Manual season totals are history too.
DO $$ BEGIN
  PERFORM pg_temp.replace_fk('player_stat_values', 'player_id', 'player_stat_values_player_fkey',
    'FOREIGN KEY (player_id) REFERENCES players (id) ON DELETE NO ACTION');
  PERFORM pg_temp.add_constraint('player_stat_values', 'player_stat_values_not_negative', 'CHECK (value >= 0)');
END $$;

CREATE INDEX IF NOT EXISTS game_dnp_player_id_idx ON game_dnp (player_id);

-- ---------------------------------------------------------------------------
-- content_blocks: one row per key per season (or per key, league-wide).
-- admin-content looked a key up with "exactly one row", so once a key had two
-- rows it found none and inserted another, every save. The site uses the last
-- copy it reads, which is the last one in the table, so that is the one kept.

DELETE FROM content_blocks older
USING content_blocks newer
WHERE newer.key = older.key
  AND newer.season_id IS NOT DISTINCT FROM older.season_id
  AND newer.ctid > older.ctid;

CREATE UNIQUE INDEX IF NOT EXISTS content_blocks_key_season_key
  ON content_blocks (key, season_id) NULLS NOT DISTINCT;
CREATE INDEX IF NOT EXISTS content_blocks_season_id_idx ON content_blocks (season_id);

-- ---------------------------------------------------------------------------
-- Fixing a wrong match. Run in the SQL editor; not callable through the API.

-- Two people who are one (a name spelt differently one season): every
-- registration of merge_id moves to keep_id. Refused if both played the same season.
CREATE OR REPLACE FUNCTION merge_people(keep_id UUID, merge_id UUID) RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF keep_id = merge_id THEN RAISE EXCEPTION 'That is the same person twice'; END IF;
  IF NOT EXISTS (SELECT 1 FROM people WHERE id = keep_id) OR NOT EXISTS (SELECT 1 FROM people WHERE id = merge_id) THEN
    RAISE EXCEPTION 'Both ids must be people (see people_directory)';
  END IF;
  UPDATE players SET person_id = keep_id WHERE person_id = merge_id;
END $$;

-- One registration that is not the person it was matched to (two people with
-- one name): it gets a person of its own. Returns the new person's id.
CREATE OR REPLACE FUNCTION split_person(registration_id UUID) RETURNS UUID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  fresh UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM players WHERE id = registration_id) THEN
    RAISE EXCEPTION 'No players row has that id';
  END IF;
  INSERT INTO people DEFAULT VALUES RETURNING id INTO fresh;
  UPDATE players SET person_id = fresh WHERE id = registration_id;
  RETURN fresh;
END $$;

-- Two clubs that are one (a club renamed between seasons).
CREATE OR REPLACE FUNCTION merge_franchises(keep_id UUID, merge_id UUID) RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF keep_id = merge_id THEN RAISE EXCEPTION 'That is the same club twice'; END IF;
  IF NOT EXISTS (SELECT 1 FROM franchises WHERE id = keep_id) OR NOT EXISTS (SELECT 1 FROM franchises WHERE id = merge_id) THEN
    RAISE EXCEPTION 'Both ids must be franchises (see franchise_directory)';
  END IF;
  UPDATE teams SET franchise_id = keep_id WHERE franchise_id = merge_id;
END $$;

-- Functions in public are callable through the API by default. These change
-- data, and the triggers' helpers are not meant to be called on their own.
REVOKE ALL ON FUNCTION merge_people(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION split_person(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION merge_franchises(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION matching_person(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION person_for_registration(TEXT, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION matching_franchise(TEXT, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION franchise_for_team(TEXT, UUID) FROM PUBLIC, anon, authenticated;
-- The triggers call these as whoever is writing: the Edge Functions' service_role.
GRANT EXECUTE ON FUNCTION matching_person(TEXT, UUID, UUID), person_for_registration(TEXT, UUID),
  matching_franchise(TEXT, UUID, UUID), franchise_for_team(TEXT, UUID) TO service_role;

-- ==========================================================================
-- 016_stats_views.sql
-- ==========================================================================

-- Faraj League: stats views — careers, seasons, teams and clubs
-- Run after 015_career_history.sql. Safe to run more than once.
--
-- Read-only views over the per-game stat sheets, worked out each time they are
-- read, so they can never disagree with the sheets. Query them in the SQL
-- editor (or through the API: they show only what the tables already show to
-- everyone). Nothing on the site uses them yet.
--
--   people_directory        everyone who has played: name, seasons, teams
--   franchise_directory     every club: name, seasons, the names it has used
--   player_game_stats       one row per player per game: the box score line
--   player_season_stats     per player, per season, per team they played for
--   player_franchise_stats  per player, per club, across seasons
--   player_career_stats     per player, all-time
--   team_game_stats         one row per team per game
--   team_season_stats       per team, per season (W/L, points, fouls)
--   franchise_stats         per club, all-time
--
-- The totals count only games that are over (marked final, or from before
-- games had a status and have a score or a forfeit — the site's own rule), and
-- come in three rows per player or team: stage 'regular', 'playoffs' (weeks the
-- admin marked as playoff weeks) and 'all'. For example:
--
--   SELECT name, games, points, points_per_game, fouls, minutes, points_per_minute
--   FROM player_career_stats WHERE stage = 'all' ORDER BY points DESC;
--
--   SELECT season, team, games, points, points_per_game
--   FROM player_season_stats WHERE name = 'Raza Saiyed' AND stage = 'all';
--
-- Averages are over the games where that stat was recorded: points have been
-- kept since the first season, but fouls, minutes and the 3s/2s/1s only since
-- the live tracker started saving them (migration 014). Per-minute rates use
-- only games with minutes, for the same reason. A stat column added later on
-- the admin Stats tab needs adding to player_game_stats to show up here.
-- Manual season totals (player_stat_values, the site's fallback when a season
-- has no game sheets) are not included: every season so far has game sheets.

-- ---------------------------------------------------------------------------
-- Helpers

-- Text to JSON, or NULL when it is not valid JSON (content_blocks are free text).
CREATE OR REPLACE FUNCTION try_jsonb(t TEXT) RETURNS JSONB
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
BEGIN
  RETURN t::jsonb;
EXCEPTION WHEN others THEN
  RETURN NULL;
END $$;

-- Whether a game is over, by the site's rule (gameStatus in lib/game-clock.js):
-- marked final; or, from before games had a status, it has a score or a forfeit.
CREATE OR REPLACE FUNCTION game_is_final(status TEXT, home_score INT, away_score INT, forfeit_team_id UUID)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT coalesce(status = 'final',
                  forfeit_team_id IS NOT NULL OR (home_score IS NOT NULL AND away_score IS NOT NULL))
$$;

-- W, L or T for one team in a game. A forfeit decides it whatever the score
-- (as calcStandings does); otherwise the score does. NULL until there is one.
CREATE OR REPLACE FUNCTION game_result(team_id UUID, home_team_id UUID, home_score INT, away_score INT, forfeit_team_id UUID)
RETURNS TEXT
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN forfeit_team_id IS NOT NULL THEN CASE WHEN forfeit_team_id = team_id THEN 'L' ELSE 'W' END
    WHEN home_score IS NULL OR away_score IS NULL THEN NULL
    WHEN home_score = away_score THEN 'T'
    WHEN (home_score > away_score) = (team_id = home_team_id) THEN 'W'
    ELSE 'L'
  END
$$;

-- 'playoffs' in a week the admin marked as a playoff week (the season's
-- playoffs_by_week content block, as the site reads it), else 'regular'.
CREATE OR REPLACE FUNCTION game_stage(p_season_id UUID, p_week INT) RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM content_blocks cb
    WHERE cb.season_id = p_season_id
      AND cb.key = 'playoffs_by_week'
      AND try_jsonb(cb.value) -> p_week::TEXT = 'true'::JSONB
  ) THEN 'playoffs' ELSE 'regular' END
$$;

-- ---------------------------------------------------------------------------
-- Directories

CREATE OR REPLACE VIEW people_directory WITH (security_invoker = true) AS
SELECT
  pe.id                                                                     AS person_id,
  (array_agg(p.name ORDER BY s.created_at DESC))[1]                         AS name,
  count(*)                                                                  AS seasons,
  (array_agg(s.label ORDER BY s.created_at))[1]                             AS first_season,
  (array_agg(s.label ORDER BY s.created_at DESC))[1]                        AS last_season,
  string_agg(coalesce(t.name, 'no team') || ' (' || s.label || ')', ', ' ORDER BY s.created_at) AS teams_by_season,
  string_agg(DISTINCT p.name, ' / ')                                        AS names_used
FROM people pe
JOIN players p ON p.person_id = pe.id
JOIN seasons s ON s.id = p.season_id
LEFT JOIN rosters r ON r.player_id = p.id
LEFT JOIN teams t ON t.id = r.team_id
GROUP BY pe.id;
COMMENT ON VIEW people_directory IS
  'Everyone who has registered for a season, once each: their latest name, how many seasons, and which team each season.';

CREATE OR REPLACE VIEW franchise_directory WITH (security_invoker = true) AS
SELECT
  f.id                                                   AS franchise_id,
  (array_agg(t.name ORDER BY s.created_at DESC))[1]      AS name,
  count(*)                                               AS seasons,
  (array_agg(s.label ORDER BY s.created_at))[1]          AS first_season,
  (array_agg(s.label ORDER BY s.created_at DESC))[1]     AS last_season,
  string_agg(DISTINCT t.name, ' / ')                     AS names_used
FROM franchises f
JOIN teams t ON t.franchise_id = f.id
JOIN seasons s ON s.id = t.season_id
GROUP BY f.id;
COMMENT ON VIEW franchise_directory IS 'Every club once, with its latest name and the seasons it has played.';

-- ---------------------------------------------------------------------------
-- Per game

-- A player's line in one game: every stat on their sheet, one column each.
-- Players marked DNP for a game have no line in it.
CREATE OR REPLACE VIEW player_game_stats WITH (security_invoker = true) AS
WITH lines AS (
  SELECT
    v.game_id,
    v.player_id,
    v.team_id,
    sum(v.value) FILTER (WHERE d.slug = 'points')  AS points,
    sum(v.value) FILTER (WHERE d.slug = '3s_made') AS threes_made,
    sum(v.value) FILTER (WHERE d.slug = '2s_made') AS twos_made,
    sum(v.value) FILTER (WHERE d.slug = '1s_made') AS free_throws_made,
    sum(v.value) FILTER (WHERE d.slug = 'fouls')   AS fouls,
    sum(v.value) FILTER (WHERE d.slug = 'minutes') AS minutes
  FROM game_stat_values v
  JOIN stat_definitions d ON d.id = v.stat_definition_id
  WHERE NOT EXISTS (SELECT 1 FROM game_dnp dnp WHERE dnp.game_id = v.game_id AND dnp.player_id = v.player_id)
  GROUP BY v.game_id, v.player_id, v.team_id
)
SELECT
  p.person_id,
  p.name,
  l.player_id,
  g.season_id,
  s.label                                                                         AS season,
  l.game_id,
  g.week,
  g.game_index,
  g.scheduled_at,
  game_stage(g.season_id, g.week)                                                 AS stage,
  game_is_final(g.status, g.home_score, g.away_score, g.forfeit_team_id)          AS is_final,
  l.team_id,
  t.name                                                                          AS team,
  t.franchise_id,
  opp.id                                                                          AS opponent_id,
  opp.name                                                                        AS opponent,
  l.team_id = g.home_team_id                                                      AS is_home,
  CASE WHEN l.team_id = g.home_team_id THEN g.home_score ELSE g.away_score END    AS team_score,
  CASE WHEN l.team_id = g.home_team_id THEN g.away_score ELSE g.home_score END    AS opponent_score,
  game_result(l.team_id, g.home_team_id, g.home_score, g.away_score, g.forfeit_team_id) AS result,
  l.points,
  l.threes_made,
  l.twos_made,
  l.free_throws_made,
  l.fouls,
  l.minutes
FROM lines l
JOIN games g     ON g.id = l.game_id
JOIN seasons s   ON s.id = g.season_id
JOIN players p   ON p.id = l.player_id
JOIN teams t     ON t.id = l.team_id
JOIN teams opp   ON opp.id = CASE WHEN l.team_id = g.home_team_id THEN g.away_team_id ELSE g.home_team_id END;
COMMENT ON VIEW player_game_stats IS
  'One row per player per game they played: the team they played for, the opponent, the result and their stats '
  '(NULL where a stat was not recorded that game). is_final is false for a game still being played.';

-- A team's side of one game: the score, the result and its players' totals.
CREATE OR REPLACE VIEW team_game_stats WITH (security_invoker = true) AS
SELECT
  g.id                                                                            AS game_id,
  g.season_id,
  s.label                                                                         AS season,
  g.week,
  g.game_index,
  g.scheduled_at,
  game_stage(g.season_id, g.week)                                                 AS stage,
  game_is_final(g.status, g.home_score, g.away_score, g.forfeit_team_id)          AS is_final,
  side.team_id,
  t.name                                                                          AS team,
  t.franchise_id,
  side.opponent_id,
  o.name                                                                          AS opponent,
  side.is_home,
  side.points_for,
  side.points_against,
  game_result(side.team_id, g.home_team_id, g.home_score, g.away_score, g.forfeit_team_id) AS result,
  g.forfeit_team_id IS NOT NULL                                                   AS is_forfeit,
  box.players_used,
  box.threes_made,
  box.twos_made,
  box.free_throws_made,
  box.fouls,
  box.minutes
FROM games g
JOIN seasons s ON s.id = g.season_id
CROSS JOIN LATERAL (VALUES
  (g.home_team_id, g.away_team_id, true,  g.home_score, g.away_score),
  (g.away_team_id, g.home_team_id, false, g.away_score, g.home_score)
) AS side (team_id, opponent_id, is_home, points_for, points_against)
JOIN teams t ON t.id = side.team_id
JOIN teams o ON o.id = side.opponent_id
LEFT JOIN LATERAL (
  SELECT
    count(*)              AS players_used,
    sum(threes_made)      AS threes_made,
    sum(twos_made)        AS twos_made,
    sum(free_throws_made) AS free_throws_made,
    sum(fouls)            AS fouls,
    sum(minutes)          AS minutes
  FROM player_game_stats pgs
  WHERE pgs.game_id = g.id AND pgs.team_id = side.team_id
) box ON true;
COMMENT ON VIEW team_game_stats IS
  'Two rows per game, one for each team: score, result, and its players'' combined stats (fouls are team fouls '
  'for the whole game). Includes games not yet played; filter on is_final.';

-- ---------------------------------------------------------------------------
-- Player totals

CREATE OR REPLACE VIEW player_season_stats WITH (security_invoker = true) AS
SELECT
  person_id,
  name,
  player_id,
  season_id,
  season,
  team_id,
  team,
  franchise_id,
  CASE WHEN grouping(stage) = 1 THEN 'all' ELSE stage END                         AS stage,
  count(*)                                                                        AS games,
  count(*) FILTER (WHERE result = 'W')                                            AS wins,
  count(*) FILTER (WHERE result = 'L')                                            AS losses,
  sum(points)                                                                     AS points,
  sum(threes_made)                                                                AS threes_made,
  sum(twos_made)                                                                  AS twos_made,
  sum(free_throws_made)                                                           AS free_throws_made,
  sum(fouls)                                                                      AS fouls,
  sum(minutes)                                                                    AS minutes,
  count(minutes)                                                                  AS games_with_minutes,
  max(points)                                                                     AS high_points,
  round(avg(points), 1)                                                           AS points_per_game,
  round(avg(fouls), 1)                                                            AS fouls_per_game,
  round(avg(minutes), 1)                                                          AS minutes_per_game,
  round(sum(points) FILTER (WHERE minutes IS NOT NULL) / nullif(sum(minutes), 0), 3) AS points_per_minute,
  round(sum(fouls)  FILTER (WHERE minutes IS NOT NULL) / nullif(sum(minutes), 0), 3) AS fouls_per_minute
FROM player_game_stats
WHERE is_final
GROUP BY person_id, name, player_id, season_id, season, team_id, team, franchise_id, ROLLUP (stage);
COMMENT ON VIEW player_season_stats IS
  'Per player, per season, per team they played for (a player moved mid-season has a row for each team). '
  'stage is regular, playoffs or all.';

CREATE OR REPLACE VIEW player_franchise_stats WITH (security_invoker = true) AS
SELECT
  pgs.person_id,
  pd.name,
  pgs.franchise_id,
  fd.name                                                                         AS franchise,
  CASE WHEN grouping(pgs.stage) = 1 THEN 'all' ELSE pgs.stage END                 AS stage,
  count(DISTINCT pgs.season_id)                                                   AS seasons,
  count(*)                                                                        AS games,
  count(*) FILTER (WHERE pgs.result = 'W')                                        AS wins,
  count(*) FILTER (WHERE pgs.result = 'L')                                        AS losses,
  sum(pgs.points)                                                                 AS points,
  sum(pgs.threes_made)                                                            AS threes_made,
  sum(pgs.twos_made)                                                              AS twos_made,
  sum(pgs.free_throws_made)                                                       AS free_throws_made,
  sum(pgs.fouls)                                                                  AS fouls,
  sum(pgs.minutes)                                                                AS minutes,
  count(pgs.minutes)                                                              AS games_with_minutes,
  max(pgs.points)                                                                 AS high_points,
  round(avg(pgs.points), 1)                                                       AS points_per_game,
  round(avg(pgs.fouls), 1)                                                        AS fouls_per_game,
  round(avg(pgs.minutes), 1)                                                      AS minutes_per_game,
  round(sum(pgs.points) FILTER (WHERE pgs.minutes IS NOT NULL) / nullif(sum(pgs.minutes), 0), 3) AS points_per_minute,
  round(sum(pgs.fouls)  FILTER (WHERE pgs.minutes IS NOT NULL) / nullif(sum(pgs.minutes), 0), 3) AS fouls_per_minute
FROM player_game_stats pgs
JOIN people_directory pd    ON pd.person_id = pgs.person_id
JOIN franchise_directory fd ON fd.franchise_id = pgs.franchise_id
WHERE pgs.is_final
GROUP BY pgs.person_id, pd.name, pgs.franchise_id, fd.name, ROLLUP (pgs.stage);
COMMENT ON VIEW player_franchise_stats IS
  'Per player, per club, across every season they played for it. stage is regular, playoffs or all.';

CREATE OR REPLACE VIEW player_career_stats WITH (security_invoker = true) AS
SELECT
  pgs.person_id,
  pd.name,
  CASE WHEN grouping(pgs.stage) = 1 THEN 'all' ELSE pgs.stage END                 AS stage,
  count(DISTINCT pgs.season_id)                                                   AS seasons,
  string_agg(DISTINCT fd.name, ', ')                                              AS teams,
  count(*)                                                                        AS games,
  count(*) FILTER (WHERE pgs.result = 'W')                                        AS wins,
  count(*) FILTER (WHERE pgs.result = 'L')                                        AS losses,
  sum(pgs.points)                                                                 AS points,
  sum(pgs.threes_made)                                                            AS threes_made,
  sum(pgs.twos_made)                                                              AS twos_made,
  sum(pgs.free_throws_made)                                                       AS free_throws_made,
  sum(pgs.fouls)                                                                  AS fouls,
  sum(pgs.minutes)                                                                AS minutes,
  count(pgs.minutes)                                                              AS games_with_minutes,
  max(pgs.points)                                                                 AS high_points,
  round(avg(pgs.points), 1)                                                       AS points_per_game,
  round(avg(pgs.fouls), 1)                                                        AS fouls_per_game,
  round(avg(pgs.minutes), 1)                                                      AS minutes_per_game,
  round(sum(pgs.points) FILTER (WHERE pgs.minutes IS NOT NULL) / nullif(sum(pgs.minutes), 0), 3) AS points_per_minute,
  round(sum(pgs.fouls)  FILTER (WHERE pgs.minutes IS NOT NULL) / nullif(sum(pgs.minutes), 0), 3) AS fouls_per_minute
FROM player_game_stats pgs
JOIN people_directory pd    ON pd.person_id = pgs.person_id
JOIN franchise_directory fd ON fd.franchise_id = pgs.franchise_id
WHERE pgs.is_final
GROUP BY pgs.person_id, pd.name, ROLLUP (pgs.stage);
COMMENT ON VIEW player_career_stats IS
  'Per player, all-time: seasons, the clubs they have played for, totals, averages and per-minute rates. '
  'stage is regular, playoffs or all.';

-- ---------------------------------------------------------------------------
-- Team totals

CREATE OR REPLACE VIEW team_season_stats WITH (security_invoker = true) AS
SELECT
  season_id,
  season,
  team_id,
  team,
  franchise_id,
  CASE WHEN grouping(stage) = 1 THEN 'all' ELSE stage END                         AS stage,
  count(*)                                                                        AS games,
  count(*) FILTER (WHERE result = 'W')                                            AS wins,
  count(*) FILTER (WHERE result = 'L')                                            AS losses,
  sum(points_for)                                                                 AS points_for,
  sum(points_against)                                                             AS points_against,
  sum(points_for) - sum(points_against)                                           AS point_diff,
  round(avg(points_for), 1)                                                       AS points_per_game,
  round(avg(points_against), 1)                                                   AS points_against_per_game,
  sum(fouls)                                                                      AS fouls,
  round(avg(fouls), 1)                                                            AS fouls_per_game,
  count(*) FILTER (WHERE is_forfeit)                                              AS forfeits
FROM team_game_stats
WHERE is_final
GROUP BY season_id, season, team_id, team, franchise_id, ROLLUP (stage);
COMMENT ON VIEW team_season_stats IS
  'Per team, per season: record, points for and against, and team fouls. stage is regular, playoffs or all.';

CREATE OR REPLACE VIEW franchise_stats WITH (security_invoker = true) AS
SELECT
  tgs.franchise_id,
  fd.name,
  CASE WHEN grouping(tgs.stage) = 1 THEN 'all' ELSE tgs.stage END                 AS stage,
  count(DISTINCT tgs.season_id)                                                   AS seasons,
  count(*)                                                                        AS games,
  count(*) FILTER (WHERE tgs.result = 'W')                                        AS wins,
  count(*) FILTER (WHERE tgs.result = 'L')                                        AS losses,
  sum(tgs.points_for)                                                             AS points_for,
  sum(tgs.points_against)                                                         AS points_against,
  sum(tgs.points_for) - sum(tgs.points_against)                                   AS point_diff,
  round(avg(tgs.points_for), 1)                                                   AS points_per_game,
  round(avg(tgs.points_against), 1)                                               AS points_against_per_game,
  sum(tgs.fouls)                                                                  AS fouls,
  round(avg(tgs.fouls), 1)                                                        AS fouls_per_game
FROM team_game_stats tgs
JOIN franchise_directory fd ON fd.franchise_id = tgs.franchise_id
WHERE tgs.is_final
GROUP BY tgs.franchise_id, fd.name, ROLLUP (tgs.stage);
COMMENT ON VIEW franchise_stats IS 'Per club, all-time: seasons, record, points and team fouls. stage is regular, playoffs or all.';

-- 0059 (0057 in its lane): a site's pages being edited (step 2.307; T5 §2 and §5, T-91, T-937, S-297).
--
-- A league's pages are documents now (packages/contracts, site-pages.ts): each page a
-- stack of blocks. A release already keeps the published pages (`site_releases.pages`,
-- 0020); this adds the draft beside the design and menu drafts: `sites.pages_draft`, the
-- pages being edited, which Edit site (step 2.308) saves and a publish copies into the
-- next release. Nothing reads it yet. The public site is drawn from the latest release,
-- never from a draft (A-9, C-3).
--
-- Every site that exists gets the empty document, `{"version": 1}`, which is every page
-- in its default: the page as it was drawn before documents existed (T-937), so no league
-- changes. The database checks the shape it can check, as for the other drafts: an
-- object that names its format version, within the release's own size for pages (1 MB).
-- Which blocks and options it may hold is the schema's in code, checked when it is saved
-- and again when it is published and drawn (T-91).
--
-- The column is the league's like the rest of its row: the league fence of 0020 covers
-- it, and app_user's update on `sites` already reaches it.
--
-- Safe to run twice: the column and its checks are added only if missing. Nothing is
-- dropped or renamed (T-183). Its number is 0059: 0057 is step 2.284's and 0058 step
-- 2.302's (the plan named 0060). Migrations run without a gap, so in its lane, before
-- those two land, the file is 0057, and it is renamed 0059 when it lands after them.

alter table public.sites
  add column if not exists pages_draft jsonb not null default '{"version": 1}';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sites_pages_draft_document'
      and conrelid = 'public.sites'::regclass
  ) then
    alter table public.sites
      add constraint sites_pages_draft_document check (public.is_versioned_document(pages_draft));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'sites_pages_draft_size'
      and conrelid = 'public.sites'::regclass
  ) then
    alter table public.sites
      add constraint sites_pages_draft_size check (octet_length(pages_draft::text) <= 1048576);
  end if;
end
$$;

comment on column public.sites.pages_draft is
  'The pages being edited: a pages document (T5 §2, packages/contracts site-pages.ts), {"version": 1} for every page in its default (step 2.307, T-937). Copied into the next release when published.';

-- 0054: a league's own words on its site (step 2.285, P5 site customization, P2 league
-- pages; T-922, S-283).
--
-- Four texts of the league's own, each optional and each its owner's or admins' to change
-- in League settings → Your site, read by its public pages:
--   site_description: one line under the league's name on its home (no line breaks).
--   site_about: the About page, paragraphs and line breaks.
--   site_rules: the Rules page, paragraphs and line breaks.
--   site_contact_link: one web address (http or https), shown at the foot of every page.
--   site_show_contact_email: whether the league's contact email is shown there too
--     (S-283, fix round 1): off until the owner or an admin ticks it, so a league that
--     gives only its social link does not publish its email.
-- Plain text only: the pages show it escaped, never as HTML. Empty until given, like the
-- city (0014); kept as typed with no spaces around it, and "\r\n" kept as "\n". The
-- limits and the characters refused are the command's own (setLeagueTexts), written out
-- character by character so they do not depend on the server's locale: a row the command
-- did not write cannot hold more. Refused in every text: the control characters (C0 but
-- the tab and the line break of paragraphs, DEL, C1); in the description also the line
-- and paragraph separators; in the link every space and invisible formatting character.
--
-- Safe to run twice: each column and check is added only if missing (T-183).

alter table public.leagues add column if not exists site_description text;
alter table public.leagues add column if not exists site_about text;
alter table public.leagues add column if not exists site_rules text;
alter table public.leagues add column if not exists site_contact_link text;
alter table public.leagues add column if not exists site_show_contact_email boolean not null default false;

alter table public.leagues drop constraint if exists leagues_site_description_text;
alter table public.leagues add constraint leagues_site_description_text check (
  site_description is null
  or (
    site_description = btrim(site_description)
    and length(site_description) between 1 and 200
    and site_description !~ '[[:cntrl:]]'
    and site_description !~ '[\u0001-\u001f\u007f-\u009f\u2028\u2029]'
  )
);

alter table public.leagues drop constraint if exists leagues_site_about_text;
alter table public.leagues add constraint leagues_site_about_text check (
  site_about is null
  or (
    site_about = btrim(site_about)
    and length(site_about) between 1 and 8000
    and site_about !~ '[\u0001-\u0008\u000b-\u001f\u007f-\u009f]'
  )
);

alter table public.leagues drop constraint if exists leagues_site_rules_text;
alter table public.leagues add constraint leagues_site_rules_text check (
  site_rules is null
  or (
    site_rules = btrim(site_rules)
    and length(site_rules) between 1 and 8000
    and site_rules !~ '[\u0001-\u0008\u000b-\u001f\u007f-\u009f]'
  )
);

alter table public.leagues drop constraint if exists leagues_site_contact_link_address;
alter table public.leagues add constraint leagues_site_contact_link_address check (
  site_contact_link is null
  or (
    length(site_contact_link) <= 500
    and site_contact_link ~ '^https?://[^\u0001-\u0020\u007f-\u00a0\u00ad\u1680\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2066-\u206f\u3000\ufeff]+$'
  )
);

comment on column public.leagues.site_description is
  'One line under the league''s name on its home (step 2.285). Plain text; empty until given.';
comment on column public.leagues.site_about is
  'The league''s About page (step 2.285): paragraphs, plain text. Empty: no About page in the menu.';
comment on column public.leagues.site_rules is
  'The league''s Rules page (step 2.285): paragraphs, plain text. Empty: no Rules page in the menu.';
comment on column public.leagues.site_contact_link is
  'One web address shown at the foot of the league''s pages (step 2.285), such as its social page.';
comment on column public.leagues.site_show_contact_email is
  'Whether the league''s contact email is shown at the foot of its pages (S-283). Off until ticked.';

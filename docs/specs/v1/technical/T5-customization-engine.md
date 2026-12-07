# T5 — The customization engine

[Spec home](../README.md) · Decisions T-90 to T-104

How "an admin can change anything by arranging parts we built" ([P5](../product/P5-site-customization.md)) works underneath. Four mechanisms cover all of it: **design values**, **page documents**, **defined settings**, and **features**.

## 1. Design values

A league's design is a small JSON document, checked against a schema.

```json
{
  "version": 1,
  "base": "dark",
  "colors": {
    "background": "#0b2233",
    "panel": "#0f2c40",
    "text": "#f3ead2",
    "primary": "#c8a84b",
    "accent": "#2fa89a",
    "highlight": "#e2725b"
  },
  "fonts": { "heading": "cinzel", "body": "jost" },
  "corners": "soft",
  "cards": "outlined",
  "spacing": "roomy",
  "logo": "asset:7f3c…",
  "icon": "asset:91ab…"
}
```

- **T-90:** the league layout turns this into CSS variables (`--color-primary` and so on) once per page. Every component is styled in terms of those variables. There is no per-league stylesheet and no generated CSS file. One screen is outside this on purpose (**T-267**, record 064): the scoring screen has one look of its own for every league, with its own variables, because it is read at arm's length in a gym and a league's colors must never make a score hard to read. Sign-in, the account pages and our own pages carry our neutral look in the same way.
- `highlight` is the third color of C-15: `--color-highlight`, used sparingly by the display pieces and never for body text. A document saved without one uses its accent, so a design stored before the highlight existed stays valid.
- Fonts come from a fixed list we host ourselves. The document stores a font's key, never a web address.
- **T-262:** every face in that list is served from our own address. Its files come into the product inside an open-licence package the web app depends on at one exact version (the `@fontsource-variable` packages; every face is under the SIL Open Font License 1.1), and the web app links them once for every page. No page asks another site for a font, when it is read or when the product is built. A page downloads only the faces it draws, for the scripts it uses, and shows its text in a face the device already has until they arrive (`font-display: swap`), so a font never holds up a page. A score is set only in a face whose figures are lining and even-width; a design whose heading face has none uses its body face for scores ([record 059](../../../architecture/decisions/059-the-designs-faces-served-from-our-own-address.md)).
- A **starting design** is simply a stored copy of such a document plus default page layouts.
- **Step 2.311 (T-959):** the site's `design_draft` (and the `starting_design` it began from) is saved on its own by `leagues.save_site_design_draft` (`site.edit`, naming the site's version), and Edit site's Publish publishes it with the draft pages; every release sets the draft to the design it published, so with no draft saved Publish keeps the published design. A draft design that does not pass its schema is never published: the published one is kept. A new league's kind writes its preset design there through that command during the set-up.
- **Step 2.306 (C-2):** the document has an optional `backdrop` (`plain` or `geometric`; left out means plain, so stored designs stay valid), drawn as a pattern of fine lines in the design's main color at 3 parts in a hundred, so no text on it changes its contrast. `lato` joins the font list (light, regular and bold cuts). The starting design `heritage-navy` carries the colors, faces and pattern of the older site a league may be moved from; the practice site's transfer start and `league:make --for-transfer` open in it, and an admin may pick another.
- **T-277:** the document's schema and the starting designs are written once, in `packages/contracts` (where core may read them), and the site package re-exports them. A design is checked against that schema when it is published and again before it is drawn; a league's published design is kept in T3 §10's `site_releases` ([record 073](../../../architecture/decisions/073-a-leagues-design-on-the-database.md)).
- On save we compute contrast between text and background colors and return warnings (C-1, section 8 of P5). Edit site's Design panel (step 2.314) refuses a design whose text or highlight is under 4.5 to 1 on the page or a panel, and the refusal is core's: `leagues.save_site_design_draft` and `leagues.publish_site_design` both refuse such a design (`unreadable`, naming the pair, the ratio and the nearest shade that reads), writing nothing, so a design saved or published any other way is held to it too; the arithmetic (`contrastWarnings`) lives in packages/contracts, which the site package re-exports, and the web action only shows core's refusal (S-318, T-970, which replaces T-961); `readSiteDraft` gives the draft design and its starting design, so the mirror is drawn in the design the next Publish publishes (T-962).
- Division and team colors live on their own rows (`divisions.color`, `teams.color`) and reach components the same way.

## 2. Page documents

A page is a JSON document: an ordered list of sections, each with a type and options.

```json
{
  "version": 1,
  "sections": [
    {
      "id": "s1",
      "type": "banner",
      "options": { "badge": "Fall 2026", "headline": "Faraj League", "image": "asset:…" }
    },
    {
      "id": "s2",
      "type": "headline-numbers",
      "options": { "show": ["teams", "players", "divisions", "rounds-played"] }
    },
    { "id": "s3", "type": "recent-results", "options": { "count": 3, "style": "banded-card" } },
    { "id": "s4", "type": "standings", "options": { "layout": "compact", "division": "all" } },
    { "id": "s5", "type": "awards", "options": { "cadence": "round", "latest": true } },
    {
      "id": "s6",
      "type": "trophy",
      "options": { "style": "3d", "title": "Faraj League Champions" }
    }
  ]
}
```

As built (step 2.307, T-937): a league's pages are one document, `{ "version": 1, "pages": { "home": { "sections": [...] }, "awards": {...}, "standings": {...}, "team": {...} } }`, in `packages/contracts` (`site-pages.ts`). A page the document does not hold, and every release written before (`{ "version": 1 }`), is drawn from its default document, equal to the page as it was before documents existed; a stored page that no longer passes falls back to its default alone, the league's good pages kept (step 2.345, T-1077); on the home, a "no games" panel is drawn once however many results blocks, and an upcoming block with a number is titled from the games it draws (S-397) (a test draws today's home beside the default in every state and finds them the same, byte for byte). Drawn from documents: Home (banner, headline numbers, upcoming, recent results, standings compact or full, leaders, sponsors, call band, awards, text), Awards (awards, text), Standings (standings, recent results, text) and a team's page (team games, team stats, text). The banner takes a badge, the season tag on or off, a headline, a text, a second line in any script (right-to-left kept) and its buttons on or off; the headline numbers take the tiles to show and their order (teams, played, progress, rounds; progress is the games to play, or the points scored once none are left); upcoming (the matchups) takes how many games still to start; recent results how many; awards take a cadence (all, round, season), latest only, and a title. On the home page recent results followed at once by the standings stand side by side, with the leaders that fit beside the standings in the first such pair; standings that stand alone have none beside them, and the leaders block then shows every leader that fits across (S-301). On the standings page the tables are always whole and the results count is the page's: a compact layout or a count there is refused. Pages never import the blocks: a page hands its data to a `draw` its route gives it. Part c (T-952, S-312, S-313): Home and Awards also take a `champion-card` (the season named by its slug, else the newest with a champion: the team given the season's first season award that went to a team) and a `trophy` (every champion by season, newest first, `style` list or banner-wall, a `title`; the 3D style is step 2.310 and refused until then); Home takes a `bracket` (the season's public bracket; nothing without one). Standings take `division` (one division's table by its id; every table when none matches) and `seeds` (off leaves the seed column out); sponsors take `tiers` (by the tier's words); recent results take `style` (cards or rows). On the standings page a division, seeds or a results style is refused. The champions and the bracket are read only for a page that holds their blocks (Edit site's draft included), so a default page reads what it read before. Edit site offers the three new blocks and the trophy's title and style, the results' style and the seeds; the champion card's season, the standings' division and the sponsors' tiers wait for their pickers. The draft is `sites.pages_draft` (migration 0059). A save or publish of it names the site's version its page was drawn from and is refused, nothing written, if anyone changed the site since (T-46, T-949); a design publish carries the latest release's pages forward.

As built (step 2.316, T-963): the cards of the awards, champion, bracket and trophy blocks are styled in the league site's one stylesheet with the design's variables, never inline per block; the award marks are inline SVG drawn in the design's highlight. The banner's `champion` option (a boolean, off unless set) shows the newest champion's plate; a page whose banner has it reads the champions as the champion card and trophy do.

As built (step 2.347, S-400): a home draws its live games exactly once whatever its blocks: with its first banner, or at the top of the page's first column when it has no banner (alone in a column on a home with no blocks); a second banner draws none. The games waiting for a score are drawn once, by the first upcoming block; a later one draws only its games to come. Edit site's preview draws each block alone, so each banner there shows the live games.

- **T-91:** the document is validated when saved and again when published: known section types only, each section's options against that section's own schema, and size limits (sections per page, text lengths, images per gallery).
- **T-92:** a section's options hold arrangement and wording, never league data. `standings` says "compact, all divisions"; the teams and records come from the database at display time. This is why restoring an old page never rolls back results (C-3).

## 3. The section registry

Every section type is defined once, in its own folder ([T2](T2-repo-and-code-structure.md) section 5), by the same five things:

```ts
defineSection({
  type: 'standings',
  name: 'Standings',
  feature: null,                    // or 'awards', 'draft'... if it belongs to an optional feature
  options: StandingsOptions,        // Zod schema with defaults and limits
  load: (ctx, options) => …,        // fetches public data for this league and season
  View,                             // React component that draws it
  Editor                            // its options panel in Edit site
});
```

- **T-93: a section can only load data through public queries.** `load` receives a context that can read what the public may see (T-81) and nothing else, so no section can leak a private field however it is configured.
- The page renderer walks the document, runs every section's `load` in parallel, and renders each `View` on the server.
- Sections whose `feature` is switched off are skipped on the site and hidden from the "add section" list.
- **T-94:** adding a new section type touches only its folder and one registry line. Existing leagues are unaffected until an admin adds it.

## 4. Drawing and caching a page

1. A request for `/farajleague/standings` finds the league and its current published release.
2. The renderer draws the page from the release's design, menu and page document.
3. The result is cached at Cloudflare and in the app, labeled with what it depends on: the release number, and data labels such as `league:{id}:standings`.
4. When something changes, only the matching labels are cleared: publishing the site clears the release label; finalizing a game clears `standings`, `results` and `stats` for that season.

**T-309 (step 2.26, [record 106](../../../architecture/decisions/106-page-cache-labels.md)):** every label starts with its league (T-66) and holds ids only: `league:{id}` on every shared answer of the league, `league:{id}:season:{id}:standings` (and `:results`, `:stats`) on a season's pages, `league:{id}:game:{id}` on a game's page and its snapshot. Deciding or reopening a game records one `cache.clear` job in the result's transaction (ids: the season and the game, T-130, T-131); after commit the worker clears that season's three labels and the game's, nothing of another season or league. A league's status changing (published, unpublished, suspended, brought back) and the setting for how players' names show being saved or cleared record a league-wide `cache.clear` job with no ids in the same transaction, and the worker clears `league:{id}`. The labels are sent in the `Cache-Tag` header and cleared through the page cache in `packages/providers` (a local stand-in that records what it clears; Cloudflare's purge by tag, not verified against the live service; nothing, where no zone is given yet). Today only the game snapshot is shared (2 seconds, T-119); every page answers `private, no-store`, and a check walks every page for every kind of person to prove it (`npm run test:web`).

Before any page is cached longer than the snapshot, two things must be in place (record 106). First, every other change that alters what visitors see must clear its labels; today these clear nothing: a team's statistics visibility, adding or removing a standings adjustment, overturning or awarding a result, changing a season's rules, rebuilding standings, a game moved to or from the bin, a game cancelled or postponed, and a person or team restored. Second, the worker in staging and production uses a page cache that does nothing ("off", `apps/worker/src/wire-worker.ts`), so the step that caches pages must give it a real adapter there.

Clearing by label is a Cloudflare feature, and which plans include it is checked when stage 1 starts. The fallback is clearing by address prefix (everything under `/farajleague/`), which is coarser but just as correct.

**T-95:** personal additions (the bell, "my next game", my team highlighted) are loaded separately after the cached page, with the visitor's session. The cached page is identical for everyone. The first is a staff-only team's numbers for its staff and the league's admins (step 2.46, T-287): the statistics, team and game pages ask `/api/v1/leagues/{leagueId}/staff-numbers` after they arrive.

Since step 2.176 part 1 (T-989, [record 066](../../../architecture/decisions/066-the-leagues-a-person-belongs-to.md)): the account button's signed-in form is read after the page by one private read (`/api/v1/leagues/{leagueId}/account-menu`, `private, no-store`); the page holds a visitor's sign-in link for everyone, and with scripts off keeps it (`/account` says who is signed in). Since part 2 (T-995): the refusal screen that Next.js draws into every page is a visitor's and reads no session; when it comes into view inside the app it asks for the whole page, which the proxy answers 403 and the server draws for whoever is signed in (record 108; such an answer is never kept). A public page's title and preview never ask who is looking (only the admin's and "my" addresses do, and they are never kept). "You are signed out." is in the page for everyone whose address asks for it and is shown only once the account-menu read says nobody is signed in (with scripts off, as the address asks). A team page holds both "Make this my team" and "Stop using this as my team" and the private my-team read shows the one that fits (S-348). Since part 3 (T-997): the league home is the same page for everyone; the my-team read names the address it opens on for this person or device (`opensOn`: a member's team where the league starts members on their team, or the team this device chose) and the page goes there (`location.replace`, unless the address asks to stay, `start=league`); with scripts off the home holds a plain "My team" link to `/{league}/my`, one tap to a member's team (S-350). A player's page is read for a visitor whoever asks; a league admin's or a team's staff's copy (a staff-only team's lines, a name the public is not shown) comes from the staff-numbers read (`page=player`) and is drawn in its place, also over the league's "not found" at the address of a player of staff-only teams only. A public league page (every route but "my") is worked out as a visitor's without reading the session, as the proxy already did; only a league hidden from a visitor, and an address that is no page, read it. A session that is none of our accounts' (a new sign-up who has not given a name, R-21) asking for such a page is sent to the account page by the proxy, which asks the sign-in service once for it, since the page no longer does. So the page's server work, and the order its streamed parts come in, is the same for every caller: the web shell check compares every public page of the made-up league asked by a visitor, the owner, a league admin and a coach, byte for byte in the same order but for the nonce and a live game's send time (a player's page seen by an admin included), and a browser test serves a visitor's stored answer with its stored policy header to the signed-in owner and sees its scripts run and the account button filled. Until a shared cache that keeps the script policy header with the body exists, every answer stays `private, no-store`.

**What must clear a kept page, and the upper limit (T-995, from the area 5 review of step 2.93 part 3).** Before a shared cache keeps any league page, each of these clears the pages that show it, besides publishing the site and deciding or reopening a game: a privacy setting of the league (names, photos, numbers, who may be shown); a person's "Show as" name; a person or game moved to the bin, restored, or erased; any roster change (added, removed, left, number); a team's statistics level; a child's tick or birth date; the league's audience (adult or youth) and its status; a team added, renamed, recoloured or removed, and a logo kept or removed; the schedule (a game added, moved, cancelled or postponed); a standings adjustment, an overturned or awarded result and a season's rules; and the league's own texts and design. Whatever clears it, no league page is kept longer than **five minutes** (`s-maxage=300` at most, never `stale-while-revalidate` past it), so a change that a label misses is gone within that time. A page that may be kept is only one of the menu's public pages, a team's, a player's or a game's page of a shown league: never the admin, "my" pages, the tracker, an invitation, the sign-in pages, a refusal or a "not found".

## 5. Draft, preview, publish, restore

- Edits change `sites.design_draft`, `sites.menu_draft` and `pages.draft`. They save automatically a moment after each change, with the version check of T-46.
- **Preview** draws the drafts with the same renderer. It is available only to that league's admins.
- **Publish** validates everything, then in one transaction writes a new `site_releases` row containing the design, the menu and every page document, and points the site at it. Cache labels are cleared after the transaction commits.
- **T-96: a release is never changed after it is written.** Restoring version 12 creates version 31 with version 12's content.
- **T-97:** the editor is the public renderer plus overlays, not a separate imitation of the site. What the admin sees while editing is what will be published.

## 6. Defined settings

Every setting in the product (reminder timing, whether player pages exist) is declared once in code. Rules that change results, such as the tiebreaker order, are not settings: they are season rules (S-1, [decision record 019](../../../architecture/decisions/019-where-setting-values-are-stored.md)). A declaration looks like this:

```ts
defineSetting({
  key: 'notifications.reminderLeadHours',
  type: z.number().int().min(1).max(72),
  default: 24,
  levels: ['league', 'season'], // where it can be set
  permission: 'league.settings',
  label: 'setting.notifications.reminderLeadHours.label', // the words are in the message files (T-187)
});
```

- **T-98:** the admin screens for settings are generated from these declarations, so a setting cannot exist without a default, limits, a label and a permission.
- **T-419:** beside each label key `setting.<key>.label` the message files hold a short name, `setting.<key>.name` (a few words, no full stop, "Names on public pages"), which the sentences about one setting use: "Saved: <name>.", "<name> is back to its default." and a refusal's "<name>: <why>".
- A value is looked up from most specific to least: season, then program, then league, then our default. The values an admin sets are kept in `setting_values`, one row per key and place ([T3](T3-data-model.md) section 4, T-231).
- **Wording** (U-4) is the same idea for labels: components ask for `word(wording, 'division')` and get "Conference" in Faraj. A league sets four words, each for one and for more than one (division, round, team leader, club; S-203), in League settings → Words; they are plain text (S-204), kept in `leagues.wording` in the shape `packages/contracts` writes down, and `word()` sits beside the message files (T-774). A message never types one of the words: it holds `{word:division}`, `{Word:rounds}` and the like, which the translator fills from the league of the request (T-775), kept for that request on the framework's own store so that a server action's answers are in the league's words too, while a job such as the invitation email words with the league it read itself (T-778); a test of the message files fails the build on a word typed outside them (T-776). The team-leader word is the captain, our own word "captain" (S-205).
- Settings that affect results (season rules) are versioned and locked as described in S-1.

## 7. Features

An optional feature (awards, draft, sponsors, media, news, registration fees, player pages) is declared with its key, what it depends on, whether it has to be part of the league's agreement with us, and what it brings: section types, standard pages, an admin area, notification types.

- **T-99:** switching a feature off hides all of that and stops its jobs. Its tables and data are untouched, so switching it back on restores everything.
- **T-974:** today a feature's switch is a declared setting (section 6) that names its part, `feature: 'sponsors'`; it must be able to be switched off (`false` or `'off'`), and a part has one switch. League settings → Features lists every one (S-331): player pages (`site.playerPages`), live stats (`site.liveStats`), awards (`site.awards`) and sponsors (`site.sponsors`). Each part reads its own switch where it draws or acts, the protective way where it hides people's information. The rest of this section (dependencies, the agreement, the rollout flag) comes with the first paid feature.
- **T-100:** three separate questions are never mixed: does the league's **agreement** with us include it, has the league **switched it on**, and have **we** released it yet (a rollout flag we control). A feature shows only when all three are yes. The third is, for now, one list in code for every league (T-289).

## 8. Sports

A sport is declared the same way: its key, period presets, its list of statistics (key, label, abbreviation, whether tracked live or derived), default standings rules, and optionally a live engine.

- Basketball is the only sport with a live engine at first (`packages/sports/basketball`, already built and tested).
- **T-101:** a sport without a live engine still works everywhere else (B-6), because schedules, final scores and standings do not depend on the engine.

## 9. The 3D trophy

- It is the `trophy` section with `style: "3d"`.
- Its data is a list the platform already has: each completed season's champion team, captain and roster.
- Faraj's existing layout logic (which plate goes where, how names are engraved) is pure code with tests and moves across nearly unchanged. Its 3D drawing code becomes the section's `View`.
- **T-102:** the 3D code is downloaded only on pages that use that style, so no other league's pages get slower because the trophy exists.
- As built (step 2.310, T-1088, T-1089): the layout is `apps/web/src/features/site-blocks/trophy/trophy-layout.ts`, the drawing `trophy-scene.ts` with three.js 0.186.1, fetched by a dynamic `import()` only when a 3D trophy comes near; the options are the title (the plaque's words), the style and the metal (S-401). Name layout is not an option yet: plates are engraved as the real one is.
- As built (step 2.349, T-1090, S-403): the plaque engraves the league's own name above the title and, when the league keeps a logo (its crest), the logo at its left, loaded by the drawing from the site itself (a logo that cannot load leaves the name alone); the block's heading is centred small spaced capitals and the turn arrows are thin chevron icons, their accessible names unchanged.
- Its options (title, metal color, name layout) are the section's schema. Faraj's values are one configuration of it.
- A league's own trophy (C-5, later) is a further style with its own model or picture. Its uploads follow T-80.

## 10. Proving "exactly as it is" for Faraj

- **T-103 (changed with C-7):** the acceptance test for Faraj is the feature list in [P9](../product/P9-faraj-and-tcsaal.md) section 1.1, demonstrated row by row, plus the founder's side-by-side review. Stored screenshots of the current site are the reference for that review, not an automatic gate. Once the founder has signed off, screenshots of the new Faraj pages become an automatic check on every change, so later work on the platform cannot quietly alter Faraj's site.
- Where matching needs a look the platform lacks (for example the banded game card), we add it as a named style option of the relevant section, available to every league.

## 11. Changing formats later

- **T-104:** every document (design, page, form, season rules) carries a version. When a format changes, an upgrade function converts old to new at the moment a document is read. Published releases are therefore never rewritten in bulk and never break.
- Retiring a section type or option follows the same route: the upgrader maps it to its replacement.

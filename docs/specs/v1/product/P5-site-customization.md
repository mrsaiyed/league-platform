# P5 — Site customization

[Spec home](../README.md) · Decisions C-1 to C-14

"Maximum admin customizability" has to mean something exact, or it becomes a promise we cannot keep. This file says what an admin can change, how they change it, and where the line is.

## 1. The principle

**C-1 (agreed): an admin can change anything about how their site looks and what it shows by choosing, arranging and configuring parts we built. They cannot add parts we did not build.**

That gives a league a site that looks like its own, and gives us one product to maintain. When a league needs a part that does not exist, we build it for everyone (B-3). Faraj's own stated goal, "the admin never has to touch the code or database", is the same idea.

Letting a league add its own code is "maybe later" (the founder, November 12). It becomes possible only once a league's site sits on its own separate address (U-13, U-2), and it would arrive as an add-on with its own safety rules. Nothing in the first stages depends on it.

There are six layers of customization. From most used to least:

| Layer        | Example                                                                                                        |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| **Content**  | Wording, images, news, sponsors, awards                                                                        |
| **Design**   | Colors, fonts, logo, the overall style                                                                         |
| **Menu**     | Which pages exist, their order and names                                                                       |
| **Pages**    | Which sections are on each page, in what order, set up how                                                     |
| **Wording**  | "Conference" instead of "Division", "Week" instead of "Round"                                                  |
| **Behavior** | Standings rules, which stats are kept, game format, which features are on ([P7](P7-teams-schedule-gameday.md)) |

## 2. Design

One screen, with a live preview beside it.

- **Colors**: background, panels, text, a main color, an accent and a highlight. The highlight is a third color used sparingly, on the few things that should catch the eye (a live marker, a winning score, the button that matters most on a page), and never for body text (C-15). Each division and each team can also have its own color (Faraj's gold Mecca and teal Medina). We warn when text would be hard to read against its background and suggest the nearest readable shade. In Edit site's Design panel (step 2.314) a text or highlight color under 4.5 to 1 on the page or a panel is refused, not saved, with the pair named and the nearest readable shade given (S-318).
- **Fonts**: a heading font and a body font from a curated list of about 30. No font uploads at first.
- **Logo and icon**: uploaded once, used in the header, browser tab, share images and emails.
- **Style options**: square or rounded corners, flat or outlined cards, compact or roomy spacing, light or dark base.
- **Starting designs**: complete combinations of all of the above. Picking one never changes content, only appearance, and can be undone.
- **A new league's start from its kind (S-314, step 2.311)**: each kind of league (S-228) names a starting design and starting pages, and the set-up screen names both for each kind. The kind chosen during the set-up puts its pages in the site's draft, never published by itself: a school league (an association) starts with the schedule and the standings by district first, adult and youth leagues with the rec pages, "I'll set it all myself" with every page in its default. Choosing another kind during the set-up changes the pages still as a kind started them and keeps any the owner changed. The kind's starting design goes into the site's draft design the same way, replaced while nobody changed it and kept once the owner did, and Edit site's Publish publishes the draft design with the pages (S-315): a school league opens in the association design after its first Publish, the other kinds in crest. The association design is a starting design of its own, a sober light office look (S-316), offered wherever a starting design is. A `schools` block (S-324, step 2.319) draws a card per team of the season with its initials badge in the team's colors, grouped by division and linking to each team's page; it draws nothing with no teams, and the school kind's starting Home holds it after the standings. The practice association publishes its starting pages and design, as a transfer's starting pages are; a real owner's league keeps the draft until Publish. The set-up screen draws each kind's design as a small swatch card in its colors and title face, beside its name and its pages (step 2.311 part b). A league a person starts on the account page has a site from the start (S-325, step 2.320): its first published version is the first starting design, so this draft exists; the league stays a draft until its owner publishes it.

**C-2 (agreed November 12): Faraj's current look becomes one of the starting designs**, under a neutral name, for any league to pick. Later, any league can offer its own design for others to copy, if it chooses to.

**C-16 (your direction, November 14): the first starting design is built from the first Al-Hadi demo, and every color in it is the admin's to change.** After seeing the first redesigned pages you said: "the initial build we had for the alhadi demo looked better than this… for the ui we want to prioritize simplicity but not make it boring. different color pops or something. lets start with alhadi branding how we did for the initial demo with the maroon and white and their specific gold accent, see if we can build a page around that; then the idea is that the admin can switch those colors to whatever he wants." So the first starting design, under a neutral name, carries that demo's maroon, white and gold, its serif titles, hero, team emblems, scoreboard match cards and leader cards; it has a light sibling; Faraj's look (C-2) stays as another starting design. The pieces take every color from the league's design, so a league that changes them gets the same quality in its own colors. The rule for every screen is "simple, not boring". Your "different color pops" is read, by the lead and not yet confirmed by you, as one color the eye lands on, worked out from the league's own three (the main color where it reads on the page, otherwise the highlight, otherwise the accent) and spent on a short list of things (`docs/build/DESIGN.md`, section 4, line 16); so C-15's "the highlight only for a live marker and a winning score" is now read through that one color: the Live marker is still the highlight itself, and a winning score is in the color the eye lands on, which is the highlight only where the main color does not read. How I read your words into a build (the list of pieces, the light sibling, the proof in three color sets) is in `docs/build/DESIGN.md`, and is mine to get right.

## 3. Menu

The admin sees the menu as a list they can drag to reorder. They can rename any item, hide it, add a page they created, add a link to another website, and group items under a dropdown. On phones the menu becomes a slide-in drawer, as on Faraj's site today. The season picker's position (in the header or in the drawer) is a setting.

## 4. Pages and sections

Every page is a stack of **sections** (on screen: **blocks**, S-297). A league starts with the standard pages already built: Home, Schedule, Standings, Teams, Stats, and whichever optional ones are switched on (Awards, Draft, Media, Sponsors, News, About, Register). The admin can change the sections on any of them and create new pages from scratch.

As built in step 2.285 (T-922, S-283, before the page builder): League settings → League → "Your site" holds four optional plain texts of the league's own. The description is the line under the league's name on its home; About and Rules are pages of their own (`/{league}/about`, `/{league}/rules`, from the address helper), in the menu only when written, and "not found" when empty; the contact link is shown at the foot of every page once given, and the contact email beside it only when the admin ticks "Show our contact email on the site" (off until ticked). The words `about` and `rules` are site names under a league: no program or custom page takes them. Text is shown escaped, never as HTML; a blank line starts a paragraph.

**Sections that show the league's own data**

| Section              | Options                                                                            |
| -------------------- | ---------------------------------------------------------------------------------- |
| Headline numbers     | Which numbers (teams, players, divisions, weeks played); each tile links somewhere |
| Upcoming games       | How many; which division or team; card or list style                               |
| Recent results       | Same                                                                               |
| Live now             | Appears only while a game is live                                                  |
| Standings            | Full or compact; which division; which columns                                     |
| Schedule             | All rounds grouped as past, current and upcoming; or one round; filter by team     |
| Team grid            | Card style; show record, seed, logo                                                |
| Team roster          | Which team; show jersey numbers, captain                                           |
| Stat leaders         | Which stats; how many players                                                      |
| Stats table          | Which columns; sortable                                                            |
| Playoff bracket      | Which stage                                                                        |
| News list            | How many; with or without images                                                   |
| Register call-out    | Wording; shows spots left and the closing date                                     |
| Awards               | Weekly or season; which awards                                                     |
| Champion banner      | Current or chosen season; with team photo                                          |
| Trophy display       | Style (section 6)                                                                  |
| Sponsors             | By tier; logo sizes; whose sponsors (the league's, a division's, or one team's)    |
| Draft board or recap | Live board during the draft; recap after                                           |
| Media by round       | Which collections (Faraj's Top Plays, Baseline Episodes, Match Highlights)         |

**Sections for the league's own content**

Large banner (image, badge, headline, buttons) · Text · Image · Photo gallery · Video · Button row · Questions and answers (collapsible) · Notice bar · Countdown to a date · Contact details · Social links and "follow us" button · Spacer or divider · Embed from an approved service.

Each block has a few clearly named options. A page is a stack of blocks: the admin adds a block anywhere in the stack, removes it, and moves it to another place in the stack, by dragging on a laptop or with Move up and Move down on a phone or keyboard (S-297). The same block may stand on several pages, and more than once on one. There is no free-form positioning: blocks never overlap or sit side by side by hand, and inside a block the layout comes from its options. This is what keeps every league's site working on every phone.

## 5. How editing works

1. The admin opens **Edit site** from the admin menu. They see their real page, drawn from the draft (a mirror of the site), and a page picker for every page of the site.
2. Pointing at (or tapping) a section shows its toolbar: **Edit · Move up · Move down · Duplicate · Hide · Remove**. On a laptop a block is dragged by its handle to any place in the page's stack; a line shows where it will land.
3. Text is edited by clicking on it and typing. Other options open in a side panel.
4. A **+** between sections opens the section list.
5. A switch at the top previews the page as a phone, tablet or laptop.
6. **Design** opens a side panel: starting design, light or dark theme, every color including the background, fonts, corners and cards. The page beside it changes as they choose.
7. All changes are a **draft**. The public site does not change. A badge shows "unpublished changes".
8. **Preview** opens the draft as visitors would see it. **Publish** makes it live at once.
9. **History** lists every published version with who and when. Any version can be restored.

Built so far (step 2.324, S-329, T-972): **History** sits beside **Design** for whoever may publish the site (`site.publish`: the owner, admins and editors; a scorekeeper, scheduler or registrar sees no History link and is refused). It lists every published version, newest first, with its number, when it was published (in the league's own time zone) and who published it ("you", the person's name, "SR Leagues staff" for a version our staff published while holding no role in the league, such as the first one of a league our staff made (step 2.328, S-360), or "someone who no longer has a role here"), and marks the one visitors see. **Restore to draft** on a version copies its design, its starting design and its pages into the draft in one change; it never publishes by itself and never touches a game, a score or a team (C-3). Releases have no menu of their own yet (no menu editor writes one), so there is no menu to copy. The mirror then draws the restored draft and the badge **Unpublished changes** shows (item 7, shown whenever the draft's pages or design differ from what visitors see); **Publish** makes it live as a new version, so the history only grows. An archived or suspended league still shows its History but refuses a restore (U-9, S-308); a restore drawn before someone else changed the draft is refused, nothing written (T-949). The size switch (item 5) is three plain links, **Phone · Tablet · Laptop**, that draw the mirror 390, 768 and 1280 pixels wide, the choice kept in the page's address so it works with scripts off; the mirror's frame scrolls sideways when the window is narrower. Since step 2.330 (T-1029) the blocks in the frame answer the frame's width, not the window's: Phone on a laptop draws the page as a phone 390 wide draws it (its phone layout, nothing cut), and Tablet and Laptop likewise; with no size chosen the mirror follows the window as before. Dragging a block (item 2) stays out: Move up and Move down place a block.

Quick presses are kept (step 2.339, T-1060): on a phone the owner can press Show, Hide, Move, a design choice and Save one after another without waiting for each to save. Each press waits its turn and is saved in the order made, so the owner's own earlier press is never taken for someone else's change; only a change by another person or another window since the page was drawn gets "Someone else changed this page", as before. With scripts off each press is a plain form, as before.

**C-3 (agreed): site edits are always draft-then-publish, and restoring an old version never touches league data.** Restoring last month's home page does not undo last month's scores; pages hold arrangement and wording, not results.

**C-4 (agreed): content that changes weekly is edited in the dashboard, not by redesigning pages.** News posts, award winners, sponsors and media links are entries in lists. The sections that show them update by themselves.

Removing a sponsor in League settings → Your site → Sponsors asks first (S-294, decided for you): its own tick, "Yes, remove (the sponsor's name)", beside "Remove"; without it nothing is removed and the panel says why.

## 6. Custom features: the trophy case

Faraj's site has a 3D model of the league's real trophy. Its plates are engraved with each champion team: team and season, the captain, then the roster. Visitors scroll around it. Nothing like it comes with an ordinary league website.

**C-5 (agreed, changed November 12): the trophy is a "Trophy display" section, part of the Awards feature. Faraj's trophy is built first; a league bringing its own trophy comes later.**

The trophy is a block like any other: the admin places it on any page, Faraj's on Home and on Awards (S-297). The champion card (the champion's engraved plate: team, season, captain, roster) is its own block for the same data. The season awards are the admin's: five (Championship, Most Valuable Player, Scoring Leader, Playoffs MVP, Defensive Player of the Year) are there from the start (a league made here is made with them, and a transfer from an old site lands on the same five), and the admin renames, removes or adds to them; the admin gives, changes and removes any award, weekly or season, by hand in League settings → League → Awards; any season award given to a team shows that team's roster as it ended the season, with the captain marked (a player who left the team is not on it, S-309); a player award is given by someone who may see the league's people (an editor gives awards to teams, and sees each winner named as a visitor would); the Awards page lists "Season awards" under the weekly ones (S-305, S-306, S-309, step 2.305).

- It fills itself from data the league already has: each season's champion team, its captain and its roster. Marking a champion at the end of a season adds the next plate.
- Options: the plaque title ("Faraj League Champions"), metal color, how names are laid out on a plate, and the display style.
- Styles at first: **3D trophy** (modelled on Faraj's real trophy, because Faraj needs it), **banner wall**, and **simple list**. A league that does not have that trophy still gets its champions history in a plainer form.
- As built (step 2.307, S-312): a season's champion is the team given its first season award that went to a team, in the awards' order (the Championship unless the admin puts another team award first). The champion card shows the season the admin names, else the newest with a champion; the trophy's list and banner-wall styles are built, and since step 2.310 the 3D style (S-401, S-402: the admin's metal, brass first; plates engrave only names shown publicly, the oldest 24 on the model; without scripts or WebGL2 the plates are plain cards). With no champion neither draws anything.
- As built (step 2.316, S-320, S-321): drawn as the old Faraj site draws them. The champion card and the season awards are cards, each with a mark (S-320) and its title, the champion's roster a compact grid of names; the season's own awards are a grid of cards (two across on a phone), drawn by an awards block of cadence season wherever it stands, and the awards page then does not draw them again; the week's awards are cards too. The bracket is a game card per slot (both teams, the score once played, the winner marked), the rounds side by side on a laptop and one under the other on a phone. The banner-wall trophy hangs each champion as a banner (season, team, captain). The banner can show a "Reigning champions" plate naming the newest champion (off unless turned on). The starting pages a transfer leaves turn the plate on and hang the trophy as banners. A trophy with no style chosen (as Edit site adds one) hangs as banners too; the admin picks the list in its options (S-323).
- **Later: your own trophy.** Every league's trophy is different. A league would upload photos of its real trophy and answer a few questions: its shape, how many plates it has, and whether it wants a full 360° view or a still picture with the names beside it. From that we make its trophy style. At first each one is work we do by hand, so it is a paid setup, and the result is still a style of this same section, not code for one customer (B-3). A builder that leagues use by themselves is further off.

This is the pattern for every "we are different" request: find the general feature inside the special one, build that, and make the special version one of its settings.

**C-6 (agreed): other Faraj-specific parts follow the same rule** and are listed one by one in [P9](P9-faraj-and-tcsaal.md): the weekly awards including the Akhlaq award, the media collections, sponsor tiers, the draft recap, conference descriptions on the About page.

## 7. "Exactly as it currently is"

**C-7 (agreed, changed November 12) meaning and test.** "Exactly as it is" means Faraj can move onto the product without its visitors losing anything that matters. Every page, every piece of information and everything a visitor can do today is still there, and the site still looks like Faraj: its colors, fonts, logo and trophy. It does not mean identical to the pixel. Where our standard version of something is as good or better, we use it.

The test: the list in [P9](P9-faraj-and-tcsaal.md) section 1.1 is checked row by row on the rebuilt site, which is built using only the admin (no special code). The founder, who runs Faraj, then reviews old and new side by side at phone and laptop sizes and signs off. Screenshots help that review; they are not an automatic pass or fail.

This is about what visitors see. The admin side is deliberately not copied (A-1).

Some differences are intended and better:

- **C-8 (agreed): each page gets a real address.** Today Faraj is one page with tabs (`#schedule`). On the platform it is `/farajleague/schedule`. Moving between pages stays instant, links can be shared, the back button works, and search engines can find each page. Old links are forwarded.
- Pages load with their content already in place, without the brief "Loading..." the current site shows.
- A signed-in player sees their own team highlighted and a "my next game" strip. Signed-out visitors see what they see today.

## 8. Where the line is

| Not allowed                                | Why                                                                | What we offer instead                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Pasting HTML, JavaScript or CSS            | Safety between leagues (U-1); we could not keep such sites working | Sections, design options, approved embeds                                                      |
| Uploading fonts                            | Licensing and page speed                                           | Curated list; requests considered                                                              |
| Removing the account button or legal links | People must be able to sign in and read the terms                  | Their position follows the design                                                              |
| Unreadable color combinations              | Accessibility                                                      | A warning and a suggested fix; the admin may still proceed for decoration, never for body text |
| Changing other leagues' or our pages       | Obviously                                                          |                                                                                                |

**C-9 (agreed): approved embeds at launch** are YouTube, Vimeo, Instagram, Google Maps and Google Calendar. Others are added on request after we check them.

## 9. Images, news and sharing

- **C-10:** uploaded images are resized and compressed automatically. The admin chooses the crop. Every image can have a text description for screen readers; we prompt for it.
- **C-11:** news posts are written in a simple editor: headings, bold, lists, links, images, video. A post can be pinned to the home page and can be sent as an announcement ([P8](P8-notifications.md)).
- **C-12:** every page has a title and description for search engines and link previews, filled in sensibly by default and editable. Game pages produce a share image with both teams and the score. Built so far (step 2.134, S-213, T-796, T-797): each tab reads "Schedule · League" (the league's name alone on its home; a team's page its own name, "Harbor Hawks · League", step 2.345, S-396); a shared link previews with that title, the league's name and a sentence about the page, a game's with both teams, the score and the league, and a forfeit, a correction under way, a cancelled or a postponed game said as its page says it (S-214); the admin and "my" pages to someone sent away from them, and a page that is not there, preview as our site's name only; no title or preview names a person; a draft league's pages, to a visitor, carry only our site's name and icon. Not yet: the admin editing them, and the game's share image (it waits for uploads, stage 3). Every page answers with an icon: ours, until a league's own can be served.

## 10. Big leagues

**C-13 (agreed): design is set once for the whole league; each program can override the accent color and its own landing page.** TCSAAL looks like TCSAAL everywhere, while basketball and volleyball can each have their own front page.

**C-14 (later): a club page** (a member school) uses a fixed layout showing that school's teams across programs, with the school's logo and colors. Clubs do not get the full editor.

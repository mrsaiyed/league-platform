// The pieces a page is laid out with: its head, its sections with their short rule, the
// panel, the grid of cards, the strip of big numbers, the calm empty panel and the page
// that stands alone (docs/build/DESIGN.md, section 4, lines 2, 3, 5, 18 and 19).
export const layoutCss = String.raw`
/* A small uppercase label, in the accent: a season, a division, the name of a number. */
.ui-eyebrow {
  margin: 0;
  color: var(--color-accent-text);
  font-size: var(--text-12);
  font-weight: 700;
  letter-spacing: var(--label-tracking);
  line-height: 1.5;
  text-transform: uppercase;
}
.ui-badge {
  display: inline-block;
  padding-block: var(--step-1);
  padding-inline: var(--step-3);
  border: 1px solid var(--color-line);
  border-radius: var(--radius-pill);
  color: var(--color-primary-text);
  font-size: var(--text-12);
  font-weight: 700;
  letter-spacing: var(--label-tracking);
  line-height: 1.5;
  text-transform: uppercase;
}

/* The head of a page: one title, a line under it, and what the page lets you do. */
.ui-page-head {
  display: grid;
  /* As wide as the page's column and no wider, whatever the title's longest word. */
  grid-template-columns: minmax(0, 1fr);
  gap: var(--step-2);
  margin-block-end: var(--step-5);
}
.ui-page-head h1 {
  margin: 0;
}
/* A page that wears a team's color (step 2.272): a strong bar over its head, as the league's
   own color is a strong bar over its pages, and the team's name in its color. Both values
   are fitted to the league's design before they reach the page (teamTone): the bar shows
   on the page, the name reads on every surface. A team with none wears the league's. */
.ui-page-head[data-band] {
  border-block-start: var(--step-2) solid var(--band-fill, var(--color-primary));
  padding-block-start: var(--step-4);
}
.ui-page-head[data-band='team'] h1 {
  color: var(--band-ink);
}
/* A page whose title is a phrase under a kicker, with one sentence beneath: a little more
   air, the sentence held to a line a reader takes in at once. */
.ui-page-head[data-phrased='true'] {
  gap: var(--step-3);
  margin-block: var(--step-4) var(--step-6);
}
.ui-page-head[data-phrased='true'] .ui-page-head-text {
  gap: var(--step-3);
}
.ui-page-head[data-phrased='true'] .ui-page-sub {
  max-inline-size: 36rem;
}
.ui-page-sub {
  margin: 0;
  color: var(--color-muted);
}
.ui-page-head-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--step-3) var(--step-4);
}
.ui-page-head-text {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--step-2);
  flex: 1 1 16rem;
  min-inline-size: 0;
}
.ui-page-head[data-size='hero'] {
  justify-items: var(--hero-align);
  gap: var(--step-3);
  padding-block: var(--step-5) var(--step-2);
  text-align: var(--hero-align);
}
.ui-crumbs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--step-1) var(--step-4);
  margin-block: 0 var(--step-3);
  font-size: var(--text-14);
}
.ui-crumbs a {
  display: inline-flex;
  align-items: center;
  min-block-size: var(--tap);
  color: var(--color-pop);
  font-weight: 600;
  text-decoration: none;
}
.ui-crumbs a:hover {
  text-decoration: underline;
}
/* Two ways back side by side are parted by a fine slanted line; one alone has the arrow of
   a way on before it, turned to point back. */
.ui-crumbs a + a::before {
  content: '';
  flex: none;
  inline-size: 1px;
  block-size: var(--step-4);
  margin-inline-end: var(--step-4);
  background: var(--color-line-strong);
  transform: rotate(18deg);
}
.ui-crumbs a:only-child::before {
  content: '';
  flex: none;
  inline-size: var(--step-4);
  block-size: var(--step-4);
  margin-inline-end: var(--step-2);
  background: currentColor;
  -webkit-mask: var(--ui-arrow) center / contain no-repeat;
  mask: var(--ui-arrow) center / contain no-repeat;
  transform: scaleX(-1);
}
[dir='rtl'] .ui-crumbs a + a::before {
  transform: rotate(-18deg);
}
[dir='rtl'] .ui-crumbs a:only-child::before {
  transform: none;
}

/* A section: its title with a short rule, and one way on beside it. The rule is in the
   color the eye lands on, which is the main color wherever that shows on the page. */
.ui-section {
  margin-block-start: var(--space-section);
}
.ui-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--step-1) var(--step-4);
  min-block-size: var(--tap);
  margin-block-end: var(--step-4);
}
.ui-section-head h2,
.ui-section-head h3 {
  margin: 0;
}
.ui-section-head h2::after {
  content: '';
  display: block;
  inline-size: var(--step-7);
  block-size: var(--line-heavy);
  margin-block-start: var(--step-2);
  background: var(--color-pop);
}
.ui-section-note {
  margin-block: 0 var(--step-4);
  color: var(--color-muted);
  font-size: var(--text-14);
}
/* A title with a kicker over it: set larger, with no rule of its own, and the way on
   level with the foot of the title. */
.ui-section-title {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--step-2);
  min-inline-size: 0;
}
.ui-section-head:has(.ui-section-title) {
  align-items: flex-end;
  margin-block-end: var(--step-5);
}
.ui-root .ui-section-title h2 {
  font-size: var(--text-22);
}
.ui-section-title h2::after {
  content: none;
}
@media (min-width: 48rem) {
  .ui-root .ui-section-title h2 {
    font-size: var(--text-28);
  }
}
.ui-more {
  display: inline-flex;
  align-items: center;
  gap: var(--step-2);
  min-block-size: var(--tap);
  color: var(--color-pop);
  font-size: var(--text-14);
  font-weight: 600;
  text-decoration: none;
}
.ui-more:hover {
  text-decoration: underline;
}
.ui-stack {
  display: grid;
  gap: var(--space);
}
.ui-stack > * {
  min-inline-size: 0;
}

/* A panel, and the grid cards are laid out in: one across on a phone, two or three on a
   laptop, never one long column of full-width boxes. */
.ui-panel {
  padding: var(--space);
  background: var(--color-panel);
  border: var(--card-border-width) solid var(--color-line);
  border-radius: var(--radius);
  box-shadow: var(--card-shadow);
}
.ui-card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr));
  gap: var(--step-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
.ui-card-grid > li {
  display: grid;
  min-inline-size: 0;
}

/* A list of things one under another, each as tall as its own content (a game with its
   controls in the admin's list): no bullets, no indent, the card grid's gap between. */
.ui-list {
  display: grid;
  align-content: start;
  gap: var(--step-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
.ui-list > li {
  min-inline-size: 0;
}

/* The strip of big numbers under a home page's hero: four across, open to the page,
   between two fine lines in the league's color of decoration (laid on only as strongly as
   it takes to be seen). The four stand in one row and are read against each other, so
   they are set in lining, even-width figures. */
.ui-stat-strip {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  margin: 0;
  border-block: 1px solid var(--color-ornament-line);
}
.ui-stat {
  display: flex;
  flex-direction: column-reverse;
  align-items: center;
  justify-content: flex-end;
  gap: var(--step-1);
  min-inline-size: 0;
  padding-block: var(--step-4);
  padding-inline: var(--step-1);
  border-inline-start: 1px solid var(--color-line);
  text-align: center;
}
.ui-stat:first-child {
  border-inline-start: 0;
}
/* A label of two words takes two even lines where four cells leave it no room for one; a
   word too long for its cell is broken, never run into the next cell. */
.ui-stat dt {
  max-inline-size: 100%;
  color: var(--color-muted);
  font-size: var(--text-12);
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.35;
  text-transform: uppercase;
  text-wrap: balance;
  overflow-wrap: break-word;
  hyphens: auto;
}
.ui-stat dd {
  margin: 0;
  color: var(--color-pop);
  font-family: var(--font-heading);
  font-size: var(--text-28);
  font-weight: var(--display-weight);
  font-variant-numeric: lining-nums tabular-nums;
  line-height: 1.1;
}
/* On the narrowest phones four cells are too narrow for any label: two rows of two, each
   label on one line. */
@media (max-width: 22.49rem) {
  .ui-stat-strip {
    grid-auto-flow: row;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ui-stat:nth-child(odd) {
    border-inline-start: 0;
  }
  .ui-stat:nth-child(n + 3) {
    border-block-start: 1px solid var(--color-line);
  }
  /* An odd one out (a team's three totals at 320 wide) takes the whole last row, so the
     strip is two even rows and no hole beside it (step 2.190). */
  .ui-stat-strip:not([data-wrap='true']) > .ui-stat:last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
}
/* More than four numbers (a team's totals in a sport that keeps many statistics) wrap onto
   further lines of the same strip: as many across as the piece worked out for a phone, so
   the lines are even. Every cell has a hairline after it and under it, each pushed one
   line's width out of its place: the lines of the last column and of the last row fall
   outside the strip, which cuts them off, and the rest stand between the cells, however
   many there are across. A last line that is one short keeps the lines around its empty
   place. */
.ui-stat-strip[data-wrap='true'] {
  grid-auto-flow: row;
  grid-template-columns: repeat(var(--ui-stat-across), minmax(0, 1fr));
  overflow: hidden;
}
.ui-stat-strip[data-wrap='true'] > .ui-stat {
  margin-block-end: -1px;
  margin-inline-end: -1px;
  border-block-start: 0;
  border-inline-start: 0;
  border-block-end: 1px solid var(--color-line);
  border-inline-end: 1px solid var(--color-line);
}
@media (max-width: 22.49rem) {
  .ui-stat-strip[data-wrap='true'] {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 48rem) {
  .ui-stat-strip[data-wrap='true'] {
    grid-template-columns: repeat(var(--ui-stat-across-wide), minmax(0, 1fr));
  }
  .ui-stat {
    gap: var(--step-2);
    padding-block: var(--step-5);
  }
  .ui-stat dt {
    letter-spacing: 0.18em;
  }
  .ui-stat dd {
    font-size: var(--text-36);
  }
}

/* Nothing to show yet: a calm panel that says what will appear here. */
.ui-empty {
  display: grid;
  justify-items: center;
  gap: var(--step-2);
  padding-block: var(--step-6);
  padding-inline: var(--step-4);
  border: 1px dashed var(--color-line-strong);
  border-radius: var(--radius);
  color: var(--color-muted);
  text-align: center;
}
.ui-empty > * {
  margin: 0;
  max-inline-size: 32rem;
}
.ui-empty-title {
  color: var(--color-text);
  font-family: var(--font-heading);
  font-size: var(--text-18);
  font-weight: var(--heading-weight);
  letter-spacing: var(--heading-tracking);
  text-transform: var(--heading-case);
}
.ui-empty .ui-button {
  margin-block-start: var(--step-2);
}

/* A page that stands by itself: not found, no access, not built yet. Centered, titled,
   with one clear way on. */
.ui-standalone {
  display: grid;
  place-items: center;
  min-block-size: 100vh;
  padding: var(--step-4);
}
.ui-message {
  display: grid;
  justify-items: center;
  gap: var(--step-3);
  inline-size: 100%;
  max-inline-size: 30rem;
  margin-inline: auto;
  padding-block: var(--step-7);
  padding-inline: var(--step-5);
  background: var(--color-panel);
  border: var(--card-border-width) solid var(--color-line);
  border-radius: var(--radius);
  box-shadow: var(--card-shadow);
  text-align: center;
}
.ui-message > * {
  margin: 0;
}
.ui-message h1 {
  font-size: var(--text-28);
}
.ui-message p {
  color: var(--color-muted);
  /* A long word, such as the address someone is signed in with, breaks inside the card
     instead of running out of it (step 2.157). */
  overflow-wrap: anywhere;
}
.ui-message .ui-button {
  margin-block-start: var(--step-3);
}
.ui-message-also {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--step-2);
}
.ui-message .ui-message-also .ui-button {
  margin-block-start: 0;
}
/* A sign-in screen's refusal (record 081, F4): drawn as refused, a warning mark and the
   danger color (DESIGN.md line 22), not like the screen's own words. */
.ui-message .ui-refusal {
  display: flex;
  align-items: flex-start;
  gap: var(--step-2);
  inline-size: 100%;
  padding: var(--step-3);
  border: 1px solid color-mix(in srgb, var(--color-danger) 45%, transparent);
  border-radius: var(--radius-small);
  background: color-mix(in srgb, var(--color-danger) 8%, var(--color-panel));
  color: var(--color-danger);
  font-weight: 600;
  text-align: start;
}
.ui-message .ui-refusal::before {
  content: '!';
  content: '!' / '';
  flex: none;
  display: grid;
  place-items: center;
  inline-size: 1.5em;
  block-size: 1.5em;
  border-radius: 50%;
  background: var(--color-danger);
  color: var(--color-panel);
  font-weight: 700;
  line-height: 1;
}
.ui-message-mark {
  inline-size: var(--step-7);
  block-size: var(--line-heavy);
  background: var(--color-pop);
}
`;

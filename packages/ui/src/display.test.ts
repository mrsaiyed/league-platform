// The shared display pieces: what they show, right-to-left names, structure checks for
// accessibility (T-186), and that styling goes only through the design values (T-90).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BoxScoreTable,
  GameCard,
  LiveMarker,
  RoundPicker,
  Scoreboard,
  SeasonPicker,
  SortableStatsTable,
  StandingsTable,
  displayCss,
  nextSort,
  safeColor,
  sortStatRows,
  winnerOf,
  type StatRow,
} from '../index.ts';

const gameLabels = {
  live: 'Live',
  final: 'Final',
  forfeit: 'Forfeit',
  postponed: 'Postponed',
  cancelled: 'Cancelled',
  versus: 'vs',
  winner: 'Winner',
  viewBoxScore: 'View box score',
};
const arabicName = 'نسور الصحراء';
const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('Live marker', () => {
  it('says Live in words, with the dot hidden from screen readers', () => {
    const html = render(createElement(LiveMarker, { label: 'Live' }));
    expect(html).toContain('Live');
    expect(html).toContain('aria-hidden="true"');
  });
});

describe('game card', () => {
  const base = {
    home: { name: 'Hawks', score: 61, color: '#ff0000' },
    away: { name: arabicName, score: 55 },
    whenText: 'Sat 9:00',
    labels: gameLabels,
  };
  it('marks the winner in words and not only by style', () => {
    const html = render(createElement(GameCard, { ...base, status: 'final' }));
    expect(html).toContain('data-winner="true"');
    expect(html.match(/Winner/g)).toHaveLength(1);
    expect(html).toContain('Final');
    expect(html).toContain('--team-color:#ff0000');
  });
  it('has no winner when level, live or not played', () => {
    expect(winnerOf('final', { name: 'a', score: 5 }, { name: 'b', score: 5 })).toBeNull();
    expect(winnerOf('live', base.home, base.away)).toBeNull();
    expect(winnerOf('final', { name: 'a', score: null }, { name: 'b', score: null })).toBeNull();
    expect(winnerOf('forfeit', base.home, base.away)).toBe('home');
  });
  it('shows the Live marker for a live game and the box score link when given', () => {
    const html = render(
      createElement(GameCard, { ...base, status: 'live', detailsHref: '/x/games/1' }),
    );
    expect(html).toContain('ui-live');
    expect(html).toContain('href="/x/games/1"');
    expect(html).toContain('View box score');
  });
  it('lets each name pick its own direction, so Arabic names read right to left', () => {
    const html = render(createElement(GameCard, { ...base, status: 'scheduled' }));
    expect(html).toContain(`dir="auto">${arabicName}<`);
  });
  it('drops a color that is not #rrggbb', () => {
    expect(safeColor('red; background:url(x)')).toBeUndefined();
    expect(safeColor('#12abEF')).toBe('#12abEF');
    const html = render(
      createElement(GameCard, {
        ...base,
        home: { name: 'A', score: 1, color: 'url(javascript:1)' },
        status: 'final',
      }),
    );
    expect(html).not.toContain('javascript');
  });
});

describe('scoreboard', () => {
  it('is one named region with both scores and the period', () => {
    const html = render(
      createElement(Scoreboard, {
        home: { name: 'Hawks', score: 40 },
        away: { name: arabicName, score: 38 },
        state: 'live',
        periodText: 'Q3 4:12',
        labels: {
          scoreboard: 'Scoreboard',
          home: 'Home',
          away: 'Away',
          live: 'Live',
          final: 'Final',
          winner: 'Winner',
        },
      }),
    );
    expect(html).toContain('aria-label="Scoreboard"');
    expect(html).toContain('Q3 4:12');
    expect(html).toContain('ui-live');
    expect(html).toContain(`dir="auto">${arabicName}<`);
  });
});

describe('standings table', () => {
  const html = render(
    createElement(StandingsTable, {
      caption: 'Mecca',
      idPrefix: 'mecca',
      columns: [
        { key: 'w', label: 'W' },
        { key: 'l', label: 'L' },
      ],
      rows: [
        { id: 'a', seed: 1, team: arabicName, cells: { w: 5, l: 1 }, notes: ['h2h'] },
        { id: 'b', seed: 2, team: 'Hawks', cells: { w: 4, l: 2 } },
      ],
      footnotes: [{ id: 'h2h', text: 'Ahead on head-to-head' }],
      labels: { seed: 'Seed', team: 'Team', note: 'Note', notes: 'Notes' },
    }),
  );
  it('is a real table: caption, column and row headings', () => {
    expect(html).toContain('<caption dir="auto">Mecca</caption>');
    expect(html.match(/scope="col"/g)?.length).toBe(4);
    expect(html.match(/scope="row"/g)?.length).toBe(2);
  });
  it('links a note mark to its footnote', () => {
    expect(html).toContain('href="#mecca-note-h2h"');
    expect(html).toContain('id="mecca-note-h2h"');
    expect(html).toContain('Ahead on head-to-head');
  });
  it('shows an Arabic team name with its own direction', () => {
    // Since step 2.147 part 2 the name's flow also holds a note's mark, after the name, so
    // that on a long name the mark follows the last word. The flow still opens with the
    // name, in an element of its own, and takes its direction from it.
    expect(html).toContain(`<span dir="auto"><span class="ui-team-name">${arabicName}</span>`);
  });
  it('gives the name’s own words an element of their own, so a reader of the name gets the name alone', () => {
    // Every row, marked or not: the element holds the name and nothing else.
    const names = [...html.matchAll(/<span class="ui-team-name">([^<]*)<\/span>/g)].map(
      (m) => m[1],
    );
    expect(names.length).toBeGreaterThan(1);
    expect(html.match(/<th scope="row" class="ui-team-cell">/g)).toHaveLength(names.length);
    for (const name of names) expect(name).not.toMatch(/Note|\d+$/);
    // A mark states a direction of its own: the browser then passes over it, and over its
    // hidden word, when it works out the direction of the name's flow (dir="auto").
    expect(html).toContain('</span><sup class="ui-note-mark" dir="auto"><a href="#');
    expect(html).not.toMatch(/<sup class="ui-note-mark">/);
    // The mark's link opens with a space, so the cell reads "… Note 1" as words of their
    // own and never run into the name; the link's own name is still "Note 1".
    expect(html).toMatch(
      /<a href="#[^"]+"> <span class="ui-visually-hidden">Note<\/span> \d+<\/a>/,
    );
  });
  it('puts a note’s mark after the last word of the name, inside the name’s own flow', () => {
    const marked =
      /<span dir="auto"><span class="ui-team-name">[^<]+<\/span><sup class="ui-note-mark" dir="auto"><a href="#[^"]+">/.exec(
        html,
      );
    expect(marked).not.toBeNull();
    // Nothing of a mark stands outside a name's flow.
    expect(html).not.toMatch(/<\/span><\/span><sup class="ui-note-mark"/);
    // The name keeps room for the mark at its end and the mark hangs in that room, taking
    // none in the line: under a long name it cannot be left on a line of its own.
    expect(displayCss).toMatch(
      /\.ui-team-cell > \[dir\]:has\(> \.ui-note-mark\) \{\s*padding-inline-end: var\(--step-5\);/,
    );
    // The room is added to the name's limit, so its words wrap where they did without it.
    expect(displayCss).toMatch(
      /\.ui-team-cell > \[dir\]:has\(> \.ui-note-mark\) \{[^}]*max-inline-size: calc\(45cqi - var\(--step-6\) \+ var\(--step-5\)\);/,
    );
    expect(displayCss).toMatch(
      /\.ui-standings\[data-emblems='true'\] \.ui-team-cell > \[dir\]:has\(> \.ui-note-mark\) \{\s*max-inline-size: calc\(45cqi - var\(--step-6\) - var\(--step-3\) \+ var\(--step-5\)\);/,
    );
    // The pull-back stands under the same condition as its room: a browser that drops one
    // (no ':has()') drops the other.
    expect(displayCss).toMatch(
      /\.ui-team-cell > \[dir\]:has\(> \.ui-note-mark\) > \.ui-note-mark:last-child a \{\s*margin-inline-end: calc\(-1 \* var\(--step-5\)\);/,
    );
    expect(displayCss).not.toMatch(/\.ui-team-cell > \[dir\] > \.ui-note-mark/);
    // The room is the mark's own width: what a finger needs (1.5rem is step-5).
    expect(displayCss).toMatch(/\.ui-note-mark a \{[^}]*min-inline-size: 1\.5rem;/);
  });
});

describe('box score table', () => {
  const columns = [
    { key: 'pts', label: 'PTS', fullName: 'Points' },
    { key: 'reb', label: 'REB' },
  ];
  const labels = { jersey: 'No.', player: 'Player', total: 'Total' };
  it('lists players, then totals', () => {
    const html = render(
      createElement(BoxScoreTable, {
        teamName: 'Hawks',
        columns,
        players: [{ id: 'p', jersey: '7', name: arabicName, cells: { pts: 12, reb: 3 } }],
        totals: { pts: 61, reb: 30 },
        labels,
      }),
    );
    expect(html).toContain('<tfoot>');
    expect(html).toContain('61');
    expect(html).toContain(`<span dir="auto">${arabicName}</span>`);
    expect(html).toContain('Points');
  });
  it('shows only the total, with the reason, when the players are hidden', () => {
    const html = render(
      createElement(BoxScoreTable, {
        teamName: 'Hawks',
        columns,
        players: null,
        totals: { pts: 61, reb: 30 },
        hiddenNotice: 'Player numbers are not shown.',
        labels,
      }),
    );
    expect(html).not.toContain('<tbody>');
    expect(html).toContain('Player numbers are not shown.');
    expect(html).toContain('61');
  });
  it('says under the table why a Total is not its column added up, one sentence a line', () => {
    const notes = ['The players’ points add to 48.', 'One turnover was the team’s own.'];
    const html = render(
      createElement(BoxScoreTable, {
        teamName: 'Hawks',
        columns,
        players: [{ id: 'p', jersey: '7', name: 'Pia', cells: { pts: 48 } }],
        totals: { pts: 50 },
        notes,
        labels,
      }),
    );
    for (const note of notes) {
      expect(html).toContain(`<p class="ui-table-notice" dir="auto">${note}</p>`);
    }
    // After the table, inside its frame, so it stays put while the table scrolls.
    expect(html.indexOf('</table>')).toBeLessThan(html.indexOf(notes[0] ?? ''));
    const without = render(
      createElement(BoxScoreTable, { teamName: 'Hawks', columns, players: [], totals: {}, labels }),
    );
    expect(without).not.toContain('ui-table-notice');
  });
});

describe('sortable statistics table', () => {
  const rows: StatRow[] = [
    { id: '1', cells: { name: 'Bilal', pts: 10, ast: null } },
    { id: '2', cells: { name: arabicName, pts: 25, ast: 2 } },
    { id: '3', cells: { name: 'Adam', pts: 7, ast: 9 } },
  ];
  const ids = (r: StatRow[]) => r.map((x) => x.id);
  it('sorts numbers as numbers and puts missing values last either way', () => {
    expect(ids(sortStatRows(rows, { key: 'pts', direction: 'descending' }))).toEqual([
      '2',
      '1',
      '3',
    ]);
    expect(ids(sortStatRows(rows, { key: 'ast', direction: 'ascending' }))).toEqual([
      '2',
      '3',
      '1',
    ]);
    expect(ids(sortStatRows(rows, { key: 'ast', direction: 'descending' }))).toEqual([
      '3',
      '2',
      '1',
    ]);
  });
  it('sorts names by the language rules and never changes the rows given', () => {
    const copy = [...rows];
    expect(ids(sortStatRows(rows, { key: 'name', direction: 'ascending' }, 'en'))[0]).toBe('3');
    expect(rows).toEqual(copy);
    expect(ids(sortStatRows(rows, null))).toEqual(['1', '2', '3']);
  });
  it('flips on a second press and starts numbers biggest first', () => {
    expect(nextSort(null, 'pts', true)).toEqual({ key: 'pts', direction: 'descending' });
    expect(nextSort(null, 'name', false)).toEqual({ key: 'name', direction: 'ascending' });
    expect(nextSort({ key: 'pts', direction: 'descending' }, 'pts', true).direction).toBe(
      'ascending',
    );
  });
  it('draws the initial sort, with aria-sort on the sorted heading only', () => {
    const html = render(
      createElement(SortableStatsTable, {
        caption: 'Leaders',
        columns: [
          { key: 'name', label: 'Player' },
          { key: 'pts', label: 'PTS', numeric: true },
        ],
        rows,
        initialSort: { key: 'pts', direction: 'descending' },
        labels: { sortBy: 'Sort by' },
      }),
    );
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('aria-sort="none"');
    expect(html.indexOf(arabicName)).toBeLessThan(html.indexOf('Bilal'));
    expect(html).toContain('type="button"');
  });
  it('sorts a written number by the number behind it, never as text', () => {
    const written = [
      { id: 'a', cells: { name: 'A', pts: '999' }, sortValues: { pts: 999 } },
      { id: 'b', cells: { name: 'B', pts: '1,204' }, sortValues: { pts: 1204 } },
      { id: 'c', cells: { name: 'C', pts: null } },
    ];
    expect(ids(sortStatRows(written, { key: 'pts', direction: 'descending' }))).toEqual([
      'b',
      'a',
      'c',
    ]);
  });
  it('picks out the sorted column, and never leaves a cell blank', () => {
    const html = render(
      createElement(SortableStatsTable, {
        caption: 'Teams',
        columns: [
          { key: 'name', label: 'Team' },
          { key: 'pts', label: 'PTS', numeric: true },
          { key: 'reb', label: 'REB', numeric: true },
        ],
        rows: [
          { id: 'a', cells: { name: 'Owls', pts: '51.7', reb: '19.0' } },
          { id: 'b', cells: { name: 'Bears', pts: null, reb: null } },
        ],
        initialSort: { key: 'pts', direction: 'descending' },
        labels: { sortBy: 'Sort by', noValue: 'Nothing recorded' },
      }),
    );
    expect(html).toContain('<td class="ui-num" data-sorted="true">51.7</td>');
    expect(html).toContain('<td class="ui-num">19.0</td>');
    expect(
      html.match(/aria-hidden="true">–<\/span><span class="ui-visually-hidden">Nothing recorded/g),
    ).toHaveLength(2);
    expect(displayCss).toMatch(/\.ui-stats td\[data-sorted='true'\] \{\s*font-weight: 700;/);
  });
  it('draws a figure a row marks quieter, with its words for screen readers, and no other', () => {
    const html = render(
      createElement(SortableStatsTable, {
        caption: 'All players',
        columns: [
          { key: 'name', label: 'Player' },
          { key: 'games', label: 'GP', numeric: true },
          { key: 'pts', label: 'PTS', numeric: true },
        ],
        rows: [
          { id: 'a', cells: { name: 'Ravi', games: 1, pts: '35.0' }, quiet: { games: 'not yet' } },
          { id: 'b', cells: { name: 'Dana', games: 3, pts: '24.3' } },
        ],
        initialSort: { key: 'pts', direction: 'descending' },
        labels: { sortBy: 'Sort by' },
      }),
    );
    expect(html).toContain(
      '<td class="ui-num" data-quiet="true">1<span class="ui-visually-hidden"> not yet</span></td>',
    );
    expect(html.match(/data-quiet/g)).toHaveLength(1);
    expect(html).toContain('<td class="ui-num">3</td>');
    // Quieter is the quiet text color, which the design holds to AA on a panel, and plain
    // weight even where the column is the sorted one.
    expect(displayCss).toMatch(
      /\.ui-stats td\[data-quiet='true'\] \{\s*color: var\(--color-muted\);\s*font-weight: 400;/,
    );
    expect(displayCss.indexOf("td[data-quiet='true']")).toBeGreaterThan(
      displayCss.indexOf("td[data-sorted='true']"),
    );
  });
  it('folds a team column into the name in a box as narrow as a phone’s', () => {
    const html = render(
      createElement(SortableStatsTable, {
        caption: 'Players',
        columns: [
          { key: 'name', label: 'Player' },
          { key: 'team', label: 'Team' },
          { key: 'pts', label: 'PTS', numeric: true },
        ],
        rows: [
          { id: 'a', cells: { name: 'Ada', team: 'Owls', pts: '9.0' }, chips: { team: '#663399' } },
        ],
        labels: { sortBy: 'Sort by' },
        emblems: true,
        foldTeam: 'team',
      }),
    );
    // The shield before the name and the team's name for screen readers, both kept for the
    // narrow box; the team's own column is marked as the one that goes.
    expect(html).toMatch(
      /<th scope="row" class="ui-team-cell"><span class="ui-fold"><svg class="ui-emblem"/,
    );
    expect(html).toContain('<span class="ui-fold ui-visually-hidden"><bdi>Owls</bdi></span>');
    expect(html.match(/data-folded="true"/g)).toHaveLength(2);
    expect(displayCss).toMatch(/\.ui-stats \.ui-fold \{\s*display: none;/);
    expect(displayCss).toMatch(
      /@container \(max-width: 30rem\) \{\s*\.ui-stats\[data-fold\] \.ui-fold \{\s*display: inline;\s*\}\s*\.ui-stats\[data-fold\] \[data-folded\] \{\s*display: none;/,
    );
  });
});

describe('highlight in the markup', () => {
  const team = (name: string, score: number) => ({ name, score });
  it('marks only the winner score of a game card, and no one when level', () => {
    const card = (h: number, a: number) =>
      render(
        createElement(GameCard, {
          home: team('Home', h),
          away: team('Away', a),
          status: 'final',
          whenText: 'Today',
          labels: gameLabels,
        }),
      );
    expect(card(3, 1).match(/data-winner="true"/g)).toHaveLength(1);
    expect(card(2, 2)).not.toContain('data-winner');
  });
  it('marks only the winning side of a finished scoreboard', () => {
    const labels = {
      scoreboard: 'Scoreboard',
      home: 'Home',
      away: 'Away',
      live: 'Live',
      final: 'Final',
      winner: 'Winner',
    };
    const board = (state: 'live' | 'final', h: number, a: number) =>
      render(createElement(Scoreboard, { home: team('H', h), away: team('A', a), state, labels }));
    expect(board('final', 5, 2).match(/data-winner="true"/g)).toHaveLength(1);
    expect(board('final', 5, 2).match(/Winner<\/span>/g)).toHaveLength(1);
    expect(board('final', 2, 2)).not.toContain('data-winner');
    expect(board('live', 5, 2)).not.toContain('data-winner');
  });
});

describe('pickers', () => {
  const props = {
    label: 'Round',
    options: [
      { value: '1', label: 'Round 1' },
      { value: '2', label: arabicName },
    ],
    value: '2',
    submitLabel: 'Show',
    keep: { team: 't1', round: 'old' },
  };
  it('is a labelled form that works without scripts and keeps other choices', () => {
    const html = render(createElement(RoundPicker, props));
    expect(html).toContain('method="get"');
    const id = /<select id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`for="${id}"`);
    expect(html).toContain('name="round"');
    expect(html).toContain('name="team" value="t1"');
    expect(html).not.toContain('value="old"');
    expect(html).toContain('type="submit"');
  });
  it('gives two pickers on one page different ids, or the id it is given', () => {
    const page = render(
      createElement(
        'div',
        null,
        createElement(RoundPicker, props),
        createElement(RoundPicker, props),
      ),
    );
    const ids = [...page.matchAll(/<select id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(2);
    expect(render(createElement(RoundPicker, { ...props, id: 'mine' }))).toContain('id="mine"');
  });
  it('the season picker asks for season', () => {
    expect(render(createElement(SeasonPicker, props))).toContain('name="season"');
  });
});

describe('review fixes', () => {
  const labels = { jersey: 'No.', player: 'Player', total: 'Total' };
  it('scrollable tables are keyboard reachable named regions', () => {
    const html = render(
      createElement(BoxScoreTable, {
        teamName: 'Hawks',
        regionLabel: 'Hawks box score',
        columns: [{ key: 'pts', label: 'PTS', fullName: 'Points' }],
        players: [],
        totals: { pts: 1 },
        labels,
      }),
    );
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Hawks box score"');
    expect(html).toContain('PTS <span class="ui-visually-hidden">Points</span>');
  });
  it('keeps a space between hidden and visible words', () => {
    const stats = render(
      createElement(SortableStatsTable, {
        caption: 'Leaders',
        columns: [{ key: 'n', label: 'Player' }],
        rows: [],
        labels: { sortBy: 'Sort by' },
      }),
    );
    expect(stats).toContain('Sort by</span> Player');
    const standings = render(
      createElement(StandingsTable, {
        caption: 'D',
        idPrefix: 'd',
        columns: [],
        rows: [{ id: 'a', team: 'A', cells: {}, notes: ['x'] }],
        footnotes: [{ id: 'x', text: 'Why' }],
        labels: { seed: 'Seed', team: 'Team', note: 'Note', notes: 'Notes' },
      }),
    );
    expect(standings).toContain('Note</span> 1');
  });
  it('the box score link names both teams', () => {
    const html = render(
      createElement(GameCard, {
        home: { name: 'Hawks', score: 1 },
        away: { name: 'Owls', score: 2 },
        status: 'final',
        whenText: 'x',
        detailsHref: '/g',
        labels: gameLabels,
      }),
    );
    expect(html).toMatch(/View box score <span[^>]*>Owls vs Hawks<\/span><\/a>/);
  });
  it('sort arrows are silent and tap targets are big enough', () => {
    expect(displayCss).toContain(String.raw`'\25B2' / ''`);
    expect(displayCss).toContain(String.raw`'\25BC' / ''`);
    expect(displayCss).toMatch(/\.ui-sort-button \{[^}]*min-block-size: var\(--tap\)/);
    expect(displayCss).toMatch(/\.ui-note-mark a \{[^}]*min-block-size: 1\.5rem/);
    // A row's linked name is 44 high, its extra height taken back from the cell's padding.
    expect(displayCss).toMatch(
      /\.ui-table tbody th a\[data-row-link\] \{[^}]*padding-block: calc\(var\(--step-3\) - var\(--step-1\) \/ 2\);[^}]*margin-block: calc\(var\(--step-1\) \/ 2 - var\(--step-3\)\);[^}]*min-block-size: var\(--tap\);/,
    );
  });
});

describe('the stylesheet', () => {
  const css = displayCss.replace(/\/\*[\s\S]*?\*\//g, '');
  it('keeps the focus ring on a field a refusal is about (WCAG 2.4.7)', () => {
    // Its danger edge is a border always, and an outline only while it is not focused, so
    // the focus ring (an outline too, with the same weight) is never drawn over.
    const marked = [...css.matchAll(/([^{}]*\[aria-invalid='true'\][^{}]*)\{([^{}]*)\}/g)];
    expect(marked.length).toBeGreaterThan(0);
    for (const [, selector = '', body = ''] of marked) {
      if (/\boutline\b/.test(body)) expect(selector).toContain(':not(:focus-visible)');
    }
    expect(css).toMatch(/\.ui-root \[aria-invalid='true'\] \{\s*border-color: [^;]*--color-danger/);
  });
  it('marks a refused field in the danger color at full strength, 2 wide (step 2.103)', () => {
    // At 40 percent the edge was fainter than an unmarked field's in a dark design: the
    // danger color is never thinned here, and a second line inside the edge makes it 2.
    const marked = [...css.matchAll(/([^{}]*\[aria-invalid='true'\][^{}]*)\{([^{}]*)\}/g)];
    for (const [, , body = ''] of marked) expect(body).not.toContain('color-mix');
    expect(css).toMatch(
      /\.ui-root \[aria-invalid='true'\] \{\s*border-color: var\(--color-danger\);\s*box-shadow: inset 0 0 0 1px var\(--color-danger\);\s*\}/,
    );
  });
  it('holds no color of its own: only the design variables (T-90)', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(|\bhsla?\(/);
    expect(css).not.toMatch(/font-family:(?!\s*var\()/);
  });
  it('uses only logical directions, so right-to-left mirrors (T-188)', () => {
    expect(css).not.toMatch(
      /(^|[\s{;])(margin|padding|border)-(left|right)\b|(^|[\s{;])(left|right)\s*:|text-align:\s*(left|right)|float:/m,
    );
  });
  it('uses the highlight only for the Live marker and the winner score, never for a picker', () => {
    const used = [...css.matchAll(/([^{}]+){([^{}]*)}/g)]
      .filter((m) => (m[2] ?? '').includes('var(--color-highlight)'))
      .map((m) => (m[1] ?? '').trim().replace(/\s+/g, ' '))
      .sort();
    // The big board's scores are no longer in this list: since step 2.147 part 2 they are
    // in the one color the eye lands on (DESIGN.md, section 4, line 16; hero-pieces.test.ts
    // lists everything drawn in it), which is the highlight only where the main color
    // does not read.
    expect(used).toEqual(
      ['.ui-live', ".ui-game-team[data-winner='true'] .ui-game-team-score"].sort(),
    );
    // A picker's chosen value is in the text color it is given with its field.
    expect(css).toMatch(
      /\.ui-picker select,\s*\.ui-picker button \{[^}]*color: var\(--color-text\);/,
    );
  });
  it('lets readers turn movement off', () => {
    expect(css).toContain('prefers-reduced-motion: reduce');
  });
});

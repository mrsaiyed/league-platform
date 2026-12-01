// Admin → Teams draws a player added at the scorer's table with no name as "#12" with the
// "to review" mark, never a blank line (step 2.71; P7 §5.2, S-6).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { t } from '../../server/messages.ts';
import { RosterLineName } from './roster-line-name.tsx';

const draw = (props: Parameters<typeof RosterLineName>[0]) =>
  renderToStaticMarkup(createElement(RosterLineName, props));

const walkUp = { firstName: '', lastName: '', jerseyNumber: '12', needsReview: true };

describe("a roster line's name on Admin → Teams", () => {
  it('draws a nameless walk-up as "#12" with the to-review mark', () => {
    const html = draw({ line: walkUp, href: '/l/admin/people/p' });
    expect(html).toContain('<a href="/l/admin/people/p">#12</a>');
    expect(html).toContain(`<span data-flag="review"> ${t('adminTeams.roster.toReview')}</span>`);
    expect(html).not.toMatch(/<strong[^>]*><\/strong>/);
  });

  it('draws a confirmed player with no mark, and a walk-up with no number by words', () => {
    const confirmed = draw({ line: { ...walkUp, needsReview: false }, href: undefined });
    expect(confirmed).toBe('<strong dir="auto">#12</strong>');
    const nothing = draw({ line: { ...walkUp, jerseyNumber: null }, href: undefined });
    expect(nothing).toContain('No name yet');
    expect(nothing).toContain('data-flag="review"');
  });
});

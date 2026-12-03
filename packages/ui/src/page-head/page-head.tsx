import type { CSSProperties, ReactNode } from 'react';
import { safeColor } from '../team-color.ts';
import { Facts, type Fact } from '../facts/facts.tsx';

export type PageHeadProps = {
  /** The page's one title. */
  readonly title: string;
  /** A small label above the title: the season, say. */
  readonly eyebrow?: string | undefined;
  /**
   * The same small label drawn as a kicker (a short rule, then the label), as over a
   * section's title on the home page: for a page whose title is a phrase ("The
   * standings.") with one sentence under it. Drawn in place of the eyebrow.
   */
  readonly kicker?: string | undefined;
  /** One quiet line under the title. */
  readonly sub?: string | undefined;
  /** A few short facts under the title, each a label and its value: a team's seed and record. */
  readonly facts?: readonly Fact[] | undefined;
  /** A home page opens larger, with the eyebrow as a badge. */
  readonly size?: 'page' | 'hero';
  /** Drawn before the title: a team's emblem, say. */
  readonly lead?: ReactNode;
  /** What the page lets you do, beside the title on a laptop and under it on a phone. */
  readonly children?: ReactNode;
  /**
   * A page that wears a team's color (step 2.272): a strong bar over the head and the
   * title in the team's own color, both already fitted to the league's design (teamTone
   * in packages/site). `null` draws the bar in the league's own color: a team with none.
   */
  readonly band?: { readonly fill: string; readonly ink: string } | null;
  /**
   * The title's heading level: 1 on the page itself, 2 where the head is drawn inside another
   * page that has its own title (Edit site's mirror, step 2.308).
   */
  readonly level?: 1 | 2;
};

/** The head of a page: one title, what it belongs to, and the page's own actions. */
export function PageHead({
  title,
  eyebrow,
  sub,
  kicker,
  facts,
  size = 'page',
  lead,
  children,
  band,
  level = 1,
}: PageHeadProps) {
  const Title = level === 1 ? 'h1' : 'h2';
  if (size === 'hero') {
    return (
      <header className="ui-page-head" data-size="hero">
        {eyebrow ? <p className="ui-badge">{eyebrow}</p> : null}
        <Title dir="auto">{title}</Title>
        {sub ? <p className="ui-page-sub">{sub}</p> : null}
        {children}
      </header>
    );
  }
  return (
    <header
      className="ui-page-head"
      data-phrased={kicker ? 'true' : undefined}
      {...bandMarks(band)}
    >
      <div className="ui-page-head-row">
        {lead}
        <div className="ui-page-head-text">
          {kicker ? (
            <p className="ui-kicker">{kicker}</p>
          ) : eyebrow ? (
            <p className="ui-eyebrow">{eyebrow}</p>
          ) : null}
          <Title dir="auto">{title}</Title>
          {sub ? <p className="ui-page-sub">{sub}</p> : null}
          {facts && facts.length > 0 ? <Facts facts={facts} /> : null}
        </div>
        {children}
      </div>
    </header>
  );
}

/** The marks of a head that wears a color: its two values, each a #rrggbb or dropped. */
function bandMarks(band: PageHeadProps['band']): {
  readonly 'data-band'?: 'team' | 'league';
  readonly style?: CSSProperties;
} {
  if (band === undefined) return {};
  const fill = safeColor(band?.fill);
  const ink = safeColor(band?.ink);
  if (fill === undefined || ink === undefined) return { 'data-band': 'league' };
  return {
    'data-band': 'team',
    style: { '--band-fill': fill, '--band-ink': ink } as CSSProperties,
  };
}

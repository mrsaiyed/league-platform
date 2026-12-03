// An award's mark (step 2.316, S-320): a small drawing beside an award's title, as the old
// site drew a trophy, a star, a chart, a ball or a shield on each award's card. Award names
// are the league's own words, so the mark is chosen from common words in the name, and an
// award no word matches gets a medal; a team's award (the champion's) is the trophy. The
// marks are decoration only: hidden from screen readers, drawn in the design's colors.

export type AwardMarkKind = 'trophy' | 'star' | 'chart' | 'ball' | 'shield' | 'medal';

const paths: Readonly<Record<AwardMarkKind, readonly string[]>> = {
  trophy: [
    'M8 4h8v5a4 4 0 0 1-8 0z',
    'M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4',
    'M12 13v4M8 20h8M10 17h4v3h-4z',
  ],
  star: ['M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
  chart: ['M4 20h16', 'M7 17v-5M12 17V6M17 17v-8'],
  ball: [
    'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z',
    'M4 12h16M12 4v16',
    'M6.5 6.5c3 3 3 8 0 11M17.5 6.5c-3 3-3 8 0 11',
  ],
  shield: ['M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z', 'M12 8v8'],
  medal: ['M9 3l3 6 3-6', 'M12 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10z'],
};

/** The mark of an award by its name; a team's award is the trophy. */
export function awardMarkOf(name: string, teamWinner: boolean): AwardMarkKind {
  const words = name.toLowerCase();
  if (teamWinner || /champion/.test(words)) return 'trophy';
  if (/defen/.test(words)) return 'shield';
  if (/playoff|final/.test(words)) return 'ball';
  if (/scor|point/.test(words)) return 'chart';
  if (/mvp|valuable|player/.test(words)) return 'star';
  return 'medal';
}

export function AwardMark({ kind }: { readonly kind: AwardMarkKind }) {
  return (
    <svg
      className="award-mark"
      data-award-mark={kind}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {paths[kind].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

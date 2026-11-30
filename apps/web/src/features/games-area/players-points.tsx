'use client';
// The total of a team's players' points, beside its score box on the box score grid (step
// 2.186). Drawn by the server from what the page holds (the saved sheet, or what was typed
// when a save was refused), so it is there with scripts off; with scripts on it follows the
// boxes as they are typed. While the score box is empty it says that total is the score the
// save will keep (P7 §5.2), so a score cleared by mistake is seen before the game is final.
// The same reading as the warning (score-mismatch.ts); words from the message files (T-187).
import { useEffect, useRef, useState } from 'react';
import type { BoxScoreFields } from './box-score-form.ts';
import { playersPoints, type ScoreCheckTeam } from './score-mismatch.ts';

export type PlayersPointsProps = {
  readonly id: string;
  readonly team: ScoreCheckTeam;
  /** "Players' points: {points}". */
  readonly line: string;
  /** The same while the score box is empty, saying {points} is the score saved. */
  readonly emptyLine: string;
  /** What the boxes held when the page was drawn. */
  readonly drawn: BoxScoreFields;
};

const said = (props: PlayersPointsProps, fields: BoxScoreFields): string => {
  const { points, scoreEmpty } = playersPoints(props.team, fields);
  return (scoreEmpty ? props.emptyLine : props.line).replaceAll('{points}', String(points));
};

export function PlayersPoints(props: PlayersPointsProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [text, setText] = useState(() => said(props, props.drawn));
  useEffect(() => {
    const form = ref.current?.closest('form');
    if (form === null || form === undefined) return undefined;
    const update = () => {
      const fields: Record<string, string> = {};
      for (const [name, value] of new FormData(form)) {
        if (typeof value === 'string') fields[name] = value;
      }
      setText(said(props, fields));
    };
    update();
    form.addEventListener('input', update);
    return () => form.removeEventListener('input', update);
  }, [props]);
  return (
    <p ref={ref} id={props.id} className="box-score-points" data-points-of={props.team.scoreField}>
      {text}
    </p>
  );
}

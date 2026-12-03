// The season's playoff bracket (step 2.307 part c), drawn by the schedule's own public
// bracket (2.304). A season with no bracket draws nothing: no empty frame.
import type { PublicBracket } from '@srleagues/core';
import { PublicBracketSection } from '../../schedule-pages/index.ts';

export function BracketBlock({ bracket }: { readonly bracket: PublicBracket | undefined }) {
  if (bracket === undefined || bracket.view.layout.length === 0) return null;
  return <PublicBracketSection bracket={bracket} />;
}

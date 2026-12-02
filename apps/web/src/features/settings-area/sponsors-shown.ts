// Whether League settings draws the sponsors (step 2.283, T-935) and with which seasons'
// blocks. The reads themselves refuse whoever lacks `content.edit` over the whole league,
// but a league with no season has no read to refuse: there the person's own right decides,
// so an `access.manage`, `activity.read` or `league.billing` holder, or a program's admin,
// gets no "Sponsors" row that would open an empty panel (2.299 review, Low 2).

/** undefined when the person may not read sponsors; else the blocks read. */
export function sponsorsShown<Block>(answer: {
  readonly seasons: number;
  readonly mayEditLeagueWide: boolean;
  readonly blocks: readonly Block[];
  readonly refused: boolean;
}): readonly Block[] | undefined {
  if (answer.seasons === 0) return answer.mayEditLeagueWide ? [] : undefined;
  return answer.refused && answer.blocks.length === 0 ? undefined : answer.blocks;
}

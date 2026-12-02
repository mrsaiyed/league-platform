// Pages made of blocks (T5 §2 and §3, T-937, step 2.307): the registry, each block's view
// in its own folder, and the drawing of a page from its document.
export { AwardsBlocks, HomeBlocks } from './draw-pages.tsx';
export { awardWeeksShown } from './awards/awards-block.tsx';
export type { AwardsBlockData, FittedLeaders, HomeBlockData } from './block-data.ts';

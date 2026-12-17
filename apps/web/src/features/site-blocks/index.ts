// Pages made of blocks (T5 §2 and §3, T-937, step 2.307): the registry, each block's view
// in its own folder, and the drawing of a page from its document.
export {
  AwardsBlocks,
  FramedBlocks,
  HomeBlocks,
  StandingsBlocks,
  type BlockFrame,
} from './draw-pages.tsx';
export { TeamBlocks } from './team-blocks.tsx';
export { numbersShown } from './headline-numbers/headline-numbers-block.tsx';
export type {
  AwardsBlockData,
  FittedLeaders,
  HomeBlockData,
  StandingsBlockData,
  TeamBlockData,
} from './block-data.ts';

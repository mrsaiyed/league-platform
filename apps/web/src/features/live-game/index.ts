// A game's page (step 2.45) and the viewer's rules it runs on (step 2.6). Used only
// through this file.
export * from './clock.ts';
export * from './viewer-state.ts';
export { followGame, type FollowedGame, type FollowGameOptions } from './follow-game.ts';
export { GamePage } from './game-page.tsx';
export { gamePreview, gamePreviewSentence } from './game-preview.ts';

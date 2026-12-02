// packages/core: every rule of the product (T2 §2–3). Used only through this file.
export * from './src/command/index.ts';
export { callerOnlyCommands, commands } from './src/commands.ts';
export { eventHandlers } from './src/event-handlers.ts';
export * from './src/modules/access/index.ts';
export * from './src/modules/content/index.ts';
export * from './src/email/index.ts';
export * from './src/jobs/index.ts';
export * from './src/modules/games/index.ts';
export * from './src/modules/leagues/index.ts';
export * from './src/modules/imports/index.ts';
export * from './src/modules/exports/index.ts';
export * from './src/modules/scheduling/index.ts';
export * from './src/modules/people/index.ts';
export * from './src/modules/standings/index.ts';
export * from './src/modules/teams/index.ts';

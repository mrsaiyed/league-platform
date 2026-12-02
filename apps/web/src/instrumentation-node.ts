// The app's start on Node.js, called by instrumentation.ts's register() only when Next.js
// runs it on Node.js (step 2.301): kept in a file of its own so the Edge Runtime's build of
// instrumentation.ts never reads it. `next build` calls register() too, and is not a
// server: nothing starts then.
import { isBuildPhase } from './server/config.ts';
import { webPorts } from './server/container.ts';

export async function startOnNode(): Promise<void> {
  if (isBuildPhase()) return;
  try {
    await webPorts();
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'The web app cannot start.');
    process.exit(1);
  }
}

// Next.js calls register() once when the server starts, before it serves anyone.
// The app starts in instrumentation-node.ts (startup.ts): settings checked, and in staging
// and production the database login role checked (T-30, T-60). A problem stops the server.
//
// Next.js builds this file twice, for Node.js and for the Edge Runtime, even though no page
// of ours runs on the Edge (step 2.301). Everything that needs Node.js (the app's start, the
// file system, process.exit) is therefore reached only behind `NEXT_RUNTIME === 'nodejs'`,
// which Next.js writes into each build as a fixed value: the Edge build drops the import
// unread, and prints no "Edge Runtime" warning for it.
import type { Instrumentation } from 'next';

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startOnNode } = await import('./instrumentation-node.ts');
    await startOnNode();
  }
}

// Next.js calls onRequestError for every error a page, a route or an action throws on the
// server (step 2.209): it goes to the app's error reporter, with only the request's method
// and the route's pattern, and nothing personal (error-reports.ts, T-86). Only the Edge build
// leaves it out (nothing of ours runs there); a test calls it with no NEXT_RUNTIME at all.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'edge') {
    const { reportRequestError } = await import('./server/error-reports.ts');
    reportRequestError(error, { method: request.method }, context);
  }
};

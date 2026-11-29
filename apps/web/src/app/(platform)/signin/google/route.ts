// Where Google sends the browser back (T-67). The address holds Google's one-time
// code: the answer is a forward at once, and the address is never passed on
// (next.config.ts: no referrer here).
import { NextResponse, type NextRequest } from 'next/server';
import { getConfig } from '../../../../server/config.ts';
import { finishGoogle, unlessSignInShut } from '../../../../server/sign-in/flows.ts';
import { flowDeps, nextVisit } from '../../../../server/sign-in/next-visit.ts';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const code = request.nextUrl.searchParams.get('code') ?? '';
  const visit = await nextVisit();
  const deps = await flowDeps();
  // Step 2.212: while signing in is shut, said plainly on the sign-in screen.
  const answer = await unlessSignInShut('signin', () =>
    finishGoogle(code.slice(0, 4096), visit, deps),
  );
  const response = NextResponse.redirect(new URL(answer.to, getConfig().PUBLIC_BASE_URL), 303);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

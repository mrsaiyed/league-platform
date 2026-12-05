// What every answer tells the browser about scripts, frames and HTTPS (T-79, T4 §5,
// record 081). One place for the words of both headers: next.config.ts sends the fixed
// ones with every answer, the static files included, and the proxy (src/proxy.ts) puts
// the policy with this request's own nonce on everything it handles, which is every
// page, every API answer, the live feed, every refusal and every error page.
//
// The script policy: a script runs only when it comes from our own address or carries
// the nonce made for this one answer, which only our server knows and writes into the
// scripts it draws itself (Next.js puts the answer's nonce on every script it writes:
// it copies the proxy's answer headers into the request; record 081). So a script that reached a page any other way (a
// name, a post, an address typed into a field that a page drew without escaping) does
// not run: it has no nonce, and inline code and `javascript:` addresses are refused.
// Step 2.235 (T-983, the area 5 lead's review of step 2.98) closes what markup could still do:
// - a form, or a button's `formaction`, sends what was typed only to our own address and to
//   the addresses the sign-in service's Google redirect truly passes through (form-action;
//   Chrome checks every redirect of a form's post as well, which the browser test proves);
// - everything else loads only from our own address (default-src 'self'), pictures also from
//   the browser's own memory (`blob:`, the logo preview; `data:`), and what a page fetches only
//   from us and the bot check (connect-src), and, only where the web app runs on the real
//   service's live updates (step 2.124, T-991), that service's Realtime connection;
// - styles only from our own address and inline. Inline stays allowed (T-984): every league
//   page draws its design as one inline style block, and a nonce on it would not survive the
//   app's in-page navigation (each one is a new answer with a new nonce). So a stylesheet of
//   another site is refused, but a style written into a page is not: that hole is named in
//   record 081 until the design is served as a stylesheet of our own address.
// Frames: no other site may put our pages in a frame (frame-ancestors), and our pages show
// a frame only from the bot check's own origin (Cloudflare Turnstile, in staging and
// production). The embeds of C-9 (YouTube, maps and the rest) are added with the step that
// builds them, each origin by name.

/** How long a browser keeps to HTTPS for our address, and its subdomains: one year. */
export const strictTransportSecurity = 'max-age=31536000; includeSubDomains';

export type PolicyOptions = {
  /** This answer's nonce (newNonce); left out, no inline script runs at all. */
  readonly nonce?: string | undefined;
  /** Where the bot check's script and frame come from, if anywhere but our own address. */
  readonly botCheckOrigin?: string | undefined;
  /**
   * Origins a form's post may be sent on to besides our own (the sign-in service's Google
   * redirect, signInFormOrigins in providers; T-983). Left out, forms post only to us.
   */
  readonly formTargets?: readonly string[] | undefined;
  /**
   * The real service's address, where pages listen to its live updates (WebPorts'
   * liveListening, step 2.124): its WebSocket origin is added to connect-src. Left out, none.
   */
  readonly liveServiceUrl?: string | undefined;
  /**
   * `next dev` only: React rebuilds the server's error stacks with `eval` there. Never in a
   * built server (`next start`), whatever else is set.
   */
  readonly development?: boolean;
};

/** The Content-Security-Policy header's value. */
export function contentSecurityPolicy(options: PolicyOptions = {}): string {
  const bot = options.botCheckOrigin === undefined ? [] : [options.botCheckOrigin];
  const scripts = ["'self'"];
  if (options.nonce !== undefined) scripts.push(`'nonce-${options.nonce}'`);
  scripts.push(...bot);
  if (options.development === true) scripts.push("'unsafe-eval'");
  const frames = bot.length === 0 ? ["'none'"] : bot;
  const forms = ["'self'", ...(options.formTargets ?? [])];
  const live = liveServiceOrigin(options.liveServiceUrl);
  return [
    "default-src 'self'",
    `script-src ${scripts.join(' ')}`,
    `style-src ${["'self'", "'unsafe-inline'", ...bot].join(' ')}`,
    "img-src 'self' blob: data:",
    `connect-src ${["'self'", ...bot, ...live].join(' ')}`,
    `form-action ${forms.join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    `frame-src ${frames.join(' ')}`,
    "frame-ancestors 'none'",
  ].join('; ');
}

/** The WebSocket origin of the real service's Realtime connection; none for anything but https. */
function liveServiceOrigin(url: string | undefined): string[] {
  if (url === undefined) return [];
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? [`wss://${parsed.host}`] : [];
  } catch {
    return [];
  }
}

/**
 * The policy sent with what the proxy does not see (the static files, Next.js's own early
 * answers): no nonce, so nothing inline runs. Those answers draw no page.
 */
export const fixedContentSecurityPolicy = contentSecurityPolicy();

/** A new nonce: 18 random bytes, base64 (CSP's own alphabet), made for one answer. */
export function newNonce(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/**
 * This request's nonce, read from the policy the proxy wrote into the request (never one
 * the browser sent: the proxy replaces that header on every request it handles), for a
 * script a page draws itself (the bot check's). Undefined when there is none.
 */
export function nonceOf(requestPolicy: string | null): string | undefined {
  return /'nonce-([A-Za-z0-9+/]+={0,2})'/.exec(requestPolicy ?? '')?.[1];
}

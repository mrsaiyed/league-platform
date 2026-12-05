// The script policy's words and the nonce (T-79, record 081). That every answer carries them
// is scripts/check-web-shell.mjs, over HTTP; that pages run with them and an injected script
// does not is tests/browser/script-policy-test.mjs.
import { describe, expect, it } from 'vitest';
import {
  contentSecurityPolicy,
  fixedContentSecurityPolicy,
  newNonce,
  nonceOf,
  strictTransportSecurity,
} from './security-headers.ts';

describe('contentSecurityPolicy', () => {
  it('runs scripts only from our address or with the nonce, and nothing inline otherwise', () => {
    expect(contentSecurityPolicy({ nonce: 'bm9uY2Utb2YtdGhpcy1hbnN3ZXI=' })).toBe(
      "default-src 'self'; script-src 'self' 'nonce-bm9uY2Utb2YtdGhpcy1hbnN3ZXI='; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'",
    );
  });

  it('never lets inline code or eval run in a built server', () => {
    for (const policy of [
      fixedContentSecurityPolicy,
      contentSecurityPolicy({ nonce: 'abc' }),
      contentSecurityPolicy({ nonce: 'abc', botCheckOrigin: 'https://challenges.cloudflare.com' }),
    ]) {
      // Written by hand (T-983): only styles may be inline, only pictures from memory.
      const directives = new Map(
        policy.split('; ').map((part) => [part.split(' ')[0], part.split(' ').slice(1)]),
      );
      expect(directives.get('style-src')?.slice(0, 2)).toEqual(["'self'", "'unsafe-inline'"]);
      expect(directives.get('img-src')).toEqual(["'self'", 'blob:', 'data:']);
      directives.delete('style-src');
      directives.delete('img-src');
      expect([...directives.values()].flat().join(' ')).not.toMatch(
        /unsafe-inline|unsafe-eval|unsafe-hashes|\*|data:|blob:|http:/,
      );
      expect(policy).toContain("default-src 'self'");
      expect(policy).toContain("frame-ancestors 'none'");
      expect(policy).toContain("object-src 'none'");
    }
  });

  it('lets the bot check’s one origin draw its script and its frame, and nothing else', () => {
    const policy = contentSecurityPolicy({
      nonce: 'abc',
      botCheckOrigin: 'https://challenges.cloudflare.com',
    });
    expect(policy).toContain("script-src 'self' 'nonce-abc' https://challenges.cloudflare.com;");
    expect(policy).toContain('frame-src https://challenges.cloudflare.com;');
    expect(policy).toContain("style-src 'self' 'unsafe-inline' https://challenges.cloudflare.com;");
    expect(policy).toContain("connect-src 'self' https://challenges.cloudflare.com;");
    expect(policy).toContain("form-action 'self';");
  });

  it('lets a form post go on only to the origins it is given, our own address first', () => {
    const policy = contentSecurityPolicy({
      nonce: 'abc',
      formTargets: ['https://project.supabase.example', 'https://accounts.google.com'],
    });
    expect(policy).toContain(
      "form-action 'self' https://project.supabase.example https://accounts.google.com;",
    );
    expect(contentSecurityPolicy({ nonce: 'abc', formTargets: [] })).toContain(
      "form-action 'self';",
    );
  });

  it('allows eval only for next dev', () => {
    expect(contentSecurityPolicy({ nonce: 'abc', development: true })).toContain(
      "script-src 'self' 'nonce-abc' 'unsafe-eval';",
    );
  });

  it('keeps nothing inline in the fixed policy for what the proxy does not see', () => {
    expect(fixedContentSecurityPolicy).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; form-action 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'; frame-ancestors 'none'",
    );
  });
});

describe('the nonce', () => {
  it('is 24 characters of base64, new each time', () => {
    const made = new Set(Array.from({ length: 200 }, () => newNonce()));
    expect(made.size).toBe(200);
    for (const nonce of made) expect(nonce).toMatch(/^[A-Za-z0-9+/]{24}$/);
  });

  it('is read back from the request’s policy, and nothing else is taken for one', () => {
    const nonce = newNonce();
    expect(nonceOf(contentSecurityPolicy({ nonce }))).toBe(nonce);
    expect(nonceOf(null)).toBeUndefined();
    expect(nonceOf(fixedContentSecurityPolicy)).toBeUndefined();
    expect(nonceOf("script-src 'nonce-\"><script>'")).toBeUndefined();
  });
});

describe('Strict-Transport-Security', () => {
  it('keeps the browser on HTTPS for a year, subdomains too, without the preload list', () => {
    expect(strictTransportSecurity).toBe('max-age=31536000; includeSubDomains');
  });
});

describe('the real service’s live updates in the page policy (step 2.124, T-991)', () => {
  it('lets a page connect to the service’s Realtime only where the app runs on it', () => {
    const on = contentSecurityPolicy({ liveServiceUrl: 'https://made-up.example.test' });
    expect(on).toContain("connect-src 'self' wss://made-up.example.test;");
    expect(contentSecurityPolicy()).toContain("connect-src 'self';");
    expect(contentSecurityPolicy({ liveServiceUrl: 'http://made-up.example.test' })).toContain(
      "connect-src 'self';",
    );
    expect(contentSecurityPolicy({ liveServiceUrl: 'not an address' })).toContain(
      "connect-src 'self';",
    );
  });
});

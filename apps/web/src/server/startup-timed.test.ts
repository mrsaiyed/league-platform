// Step 2.294 fix 1: the whole practice-site start with LOCAL_SIMULATED_ASSOCIATION=on,
// timed end to end (the made-up database with the association, every league's checks, the
// migration level, the login check, the made-up sign-in list), under the start's stated
// limit, "about two minutes". It runs in a vitest group of its own, after every other file
// (vitest.config.ts), so the time measured is the start's.
import { describe, expect, it, vi } from 'vitest';
import type { SignInService } from '@srleagues/providers';
import { loadConfig } from './config-schema.ts';
import { associationStartGuess, startWebApp, type RealSignInWiring } from './startup.ts';

/** The start's stated limit, as `simulate-association.test.ts` holds it. */
const startLimitSeconds = 120;

const env = {
  PUBLIC_BASE_URL: 'http://localhost:3000',
  PLATFORM_DATABASE_URL: 'postgres://app:made-up-password@localhost:5432/league_local',
  SUPABASE_URL: 'https://made-up-project.supabase.example.test',
  SUPABASE_SECRET_KEY: 'made-up-supabase-key',
  TURNSTILE_SITE_KEY: 'made-up-turnstile-site-key',
  TURNSTILE_SECRET_KEY: 'made-up-turnstile-secret-key',
  RESEND_API_KEY: 'made-up-resend-key',
  EMAIL_CALLBACK_SECRET: 'made-up-email-callback-secret-0000',
  EMAIL_FROM: 'hello@example.test',
  TRUSTED_PROXY: 'one',
};

// The start is timed against its 120 s limit; the file stays in vitest's one group so
// GitHub's --shard=k/3 can place it (step 2.294 fix 2, T-931). Its cases run one after the
// other, with a test limit (300 s) longer than the start's, so a slow start fails the
// 120 s check by name instead of timing out.
describe.sequential(
  'the practice site started with the simulated association',
  { timeout: 300_000 },
  () => {
    it('starts whole with the setting on under the stated limit, and says so first', async () => {
      const config = loadConfig({
        ...env,
        APP_ENV: 'test',
        LOCAL_DATA: 'made-up-database',
        LOCAL_SIMULATED_ASSOCIATION: 'on',
      });
      const database = vi.fn(() => import('@srleagues/database'));
      // Local work never asks the real sign-in service.
      const realSignIn = vi.fn((_wiring: RealSignInWiring): SignInService => {
        throw new Error('the real sign-in service was asked');
      });
      const said: string[] = [];
      const started = performance.now();
      const ports = await startWebApp(config, {
        database,
        realSignIn,
        log: () => {},
        say: (line) => said.push(line),
      });
      const seconds = (performance.now() - started) / 1000;
      expect(seconds).toBeLessThan(startLimitSeconds);
      const { associationOn, associationOwner } = await import('@srleagues/database');
      expect(said[0]).toContain(`This takes ${associationStartGuess(associationOn)}.`);
      expect(said[1]).toMatch(/^Simulated association ready: 6 leagues, \d+ games, every league/);
      const listed = (await ports.localTools?.madeUpPeople()) ?? [];
      const owner = listed.find((p) => p.email === associationOwner.email);
      expect(owner?.places).toHaveLength(6);
      expect(realSignIn).not.toHaveBeenCalled();
    }, 400_000);
  },
);

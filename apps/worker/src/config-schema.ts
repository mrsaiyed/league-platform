// T-30: every setting and secret the worker needs, and the one function that checks
// them. It takes the environment as an argument and never reads process.env itself,
// so tests can hand it any set of values; config.ts reads the real environment once.
// Names shared with the web app mean the same thing in both (.env.example).
import {
  databaseCertificateFrom,
  platformDatabaseProblem,
  trackerProjectProblem,
  type CertificateFileReader,
  type TrackerGuardFacts,
} from '@srleagues/providers';
import { errorReportChoices } from '@srleagues/observability';
import { z } from 'zod';

/** Every variable, with whether it is secret. `.env.example` lists the same names. */
export const workerFields = {
  APP_ENV: { secret: false },
  LOG_LEVEL: { secret: false },
  ERROR_REPORTS: { secret: false },
  PLATFORM_DATABASE_URL: { secret: true },
  PLATFORM_DATABASE_CA: { secret: false },
  PUBLIC_BASE_URL: { secret: false },
  EMAIL_FROM: { secret: false },
  RESEND_API_KEY: { secret: true },
  EMAIL_CAPTURE_DIR: { secret: false },
  WORKER_HEALTH_PORT: { secret: false },
  NIGHTLY_RUN_AT: { secret: false },
  SUPABASE_URL: { secret: false },
  SUPABASE_SECRET_KEY: { secret: true },
} as const satisfies Record<string, { secret: boolean }>;

export type WorkerConfigName = keyof typeof workerFields;

/** The port the health check listens on when WORKER_HEALTH_PORT is not set. */
export const defaultHealthPort = 3001;

/**
 * When the nightly timer runs, as HH:MM in UTC (step 2.91, T-568), when NIGHTLY_RUN_AT is
 * not set: a quiet hour for leagues in the Americas and Europe, off the hour.
 */
export const defaultNightlyRunAt = '07:17';

const schema = z.object({
  APP_ENV: z.enum(['local', 'test', 'staging', 'production']),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  // As the web app's (step 2.209, record T-651): off (nothing sent) or log.
  ERROR_REPORTS: z.enum(errorReportChoices).default('off'),
  // The platform's database (R8), named apart from the Al-Hadi tracker's DATABASE_URL
  // so a settings file made for the tracker can never point the worker at it. Local
  // work and tests never open an address: they run on a made-up database in memory
  // (T-201), so it is needed only in staging and production.
  PLATFORM_DATABASE_URL: z
    .string()
    .trim()
    .regex(/^postgres(?:ql)?:\/\//, 'must be a postgres:// address')
    .optional(),
  // The database server's certificate, as the web app takes it (step 2.203, T-299): its
  // PEM text, or the path of a file holding it, read once here and checked by
  // databaseCertificateFrom before this schema sees it; by then it is the PEM text.
  // Left out, the computer's own certificate authorities check the server, as before.
  // The certificate is always checked: the worker has no way to turn that off.
  PLATFORM_DATABASE_CA: z.string().optional(),
  // The web app has no base path (its addresses are built from the origin alone, T-34,
  // and it refuses a PUBLIC_BASE_URL with a path when it builds them), so the worker
  // takes only a scheme and host too, rather than quietly dropping a path from links.
  PUBLIC_BASE_URL: z
    .url()
    .regex(/^https?:\/\//i, 'must be an http or https address')
    .refine(isBareOrigin, 'must be only a scheme and host, like https://site'),
  EMAIL_FROM: z
    .string()
    .trim()
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'must be an email address'),
  // Only production sends email (T-140); elsewhere it is captured.
  RESEND_API_KEY: z.string().trim().min(8, 'must be at least 8 characters').optional(),
  // The sign-in service, as the web app's (T-30): the worker asks it again to remove the
  // user of an erased account (T-695). Left out, those removals wait in the database.
  SUPABASE_URL: z.string().trim().url().optional(),
  SUPABASE_SECRET_KEY: z.string().trim().min(16, 'must be at least 16 characters').optional(),
  EMAIL_CAPTURE_DIR: z.string().trim().min(1).optional(),
  WORKER_HEALTH_PORT: z.coerce
    .number()
    .int('must be a whole number')
    .min(0, 'must be a port from 0 to 65535')
    .max(65535, 'must be a port from 0 to 65535')
    .default(defaultHealthPort),
  NIGHTLY_RUN_AT: z
    .string()
    .trim()
    .regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'must be a time of day as HH:MM, in UTC')
    .default(defaultNightlyRunAt),
});

function isBareOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false; // z.url() has reported it already
  }
  return (
    url.pathname === '/' && url.search === '' && url.hash === '' && !url.username && !url.password
  );
}

export type WorkerConfig = Readonly<z.infer<typeof schema>>;

/** Variables that may be left out: absent or blank means "use the default" or "none". */
const optional: readonly WorkerConfigName[] = [
  'LOG_LEVEL',
  'ERROR_REPORTS',
  'PLATFORM_DATABASE_URL',
  'PLATFORM_DATABASE_CA',
  'RESEND_API_KEY',
  'EMAIL_CAPTURE_DIR',
  'WORKER_HEALTH_PORT',
  'NIGHTLY_RUN_AT',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
];

/** Optional elsewhere, but required in these environments. */
const requiredIn: Readonly<Partial<Record<WorkerConfigName, readonly string[]>>> = {
  PLATFORM_DATABASE_URL: ['staging', 'production'],
  RESEND_API_KEY: ['production'],
};

/** WORKER_HEALTH_PORT 0 (any free port) is for tests only: a host must know the port. */
const anyPortOnlyIn: readonly string[] = ['test'];

export class WorkerConfigError extends Error {
  readonly missing: readonly string[];
  readonly invalid: readonly string[];
  constructor(missing: readonly string[], invalid: readonly string[]) {
    const lines = [
      ...missing.map((name) => `  ${name}: missing`),
      ...invalid.map((line) => `  ${line}`),
    ];
    super(
      `The worker cannot start: ${lines.length} setting(s) are missing or invalid.\n` +
        `${lines.join('\n')}\nSee .env.example for every setting. Values are never printed.`,
    );
    this.name = 'WorkerConfigError';
    this.missing = missing;
    this.invalid = invalid;
  }
}

/** What loadWorkerConfig checks PLATFORM_DATABASE_URL against, beside the environment. */
export type WorkerConfigGuard = {
  /**
   * The tracker's Supabase project reference, from supabase/site.json (config.ts reads
   * it, trackerProjectFor), or null when that file could not be read: then staging and
   * production refuse to start. That project holds real games; the worker never uses it.
   */
  readonly trackerProject: string | null;
  /**
   * Reads the file PLATFORM_DATABASE_CA names, when it names one (config.ts hands the
   * real one). Without it, only the certificate's own text is taken.
   */
  readonly readFile?: CertificateFileReader;
};

/**
 * Checks `env` against the schema. Returns the settings, or throws one
 * WorkerConfigError naming every missing or invalid variable. Only names and fixed
 * reasons are put in the error, never the value that was given.
 *
 * PLATFORM_DATABASE_URL goes through the tracker's database guard (packages/providers,
 * the same as the web app's, record 055): never the tracker's DATABASE_URL, nor an
 * address naming the tracker's Supabase project however it is spelled, so the worker
 * refuses before anything connects. Without a guard (tests of other rules) the project
 * is not compared.
 */
export function loadWorkerConfig(
  env: Readonly<Record<string, string | undefined>>,
  guard?: WorkerConfigGuard,
): WorkerConfig {
  const given: Record<string, string | undefined> = {};
  for (const name of Object.keys(workerFields)) {
    const value = env[name];
    given[name] = value === undefined || value.trim() === '' ? undefined : value;
  }
  const missing = new Set<string>();
  const invalid = new Map<string, string>();
  const appEnv = given['APP_ENV'];
  for (const [name, environments] of Object.entries(requiredIn)) {
    if (given[name] === undefined && appEnv !== undefined && environments.includes(appEnv)) {
      invalid.set(name, `${name}: missing, must be set when APP_ENV is ${appEnv}`);
    }
  }
  const facts: TrackerGuardFacts = { env, appEnv, trackerProject: guard?.trackerProject };
  const database = given['PLATFORM_DATABASE_URL'];
  const databaseProblem =
    database === undefined
      ? undefined
      : platformDatabaseProblem('PLATFORM_DATABASE_URL', database, facts);
  if (databaseProblem !== undefined) invalid.set('PLATFORM_DATABASE_URL', databaseProblem);
  const fileProblem = trackerProjectProblem(['PLATFORM_DATABASE_URL'], facts);
  if (fileProblem !== undefined) invalid.set('supabase/site.json', fileProblem);
  const certificate = given['PLATFORM_DATABASE_CA'];
  if (certificate !== undefined) {
    const read = databaseCertificateFrom('PLATFORM_DATABASE_CA', certificate, guard?.readFile);
    given['PLATFORM_DATABASE_CA'] = read.ok ? read.pem : undefined;
    if (!read.ok) invalid.set('PLATFORM_DATABASE_CA', read.problem);
  }
  const result = schema.safeParse(given);
  if (
    result.success &&
    result.data.WORKER_HEALTH_PORT === 0 &&
    !anyPortOnlyIn.includes(result.data.APP_ENV)
  ) {
    invalid.set(
      'WORKER_HEALTH_PORT',
      'WORKER_HEALTH_PORT: invalid, may be 0 only when APP_ENV is test',
    );
  }
  if (result.success && invalid.size === 0) return Object.freeze(result.data);

  for (const issue of result.success ? [] : result.error.issues) {
    const name = String(issue.path[0]);
    if (given[name] === undefined && !optional.includes(name as WorkerConfigName)) {
      missing.add(name);
    } else if (!invalid.has(name)) invalid.set(name, `${name}: invalid, ${reason(issue)}`);
  }
  throw new WorkerConfigError([...missing], [...invalid.values()]);
}

// Fixed wording only: zod's own messages may echo the value for some checks. Our own
// messages (those starting with "must") are written above and contain no values.
function reason(issue: z.core.$ZodIssue): string {
  if (issue.message.startsWith('must')) return issue.message;
  if (issue.code === 'invalid_value') return `not one of the allowed values (${allowed(issue)})`;
  if (issue.code === 'too_small' || issue.code === 'too_big') return 'out of range';
  return 'wrong format';
}

/** The values an enum allows, which are ours and never secret (step 2.203, L1). */
function allowed(issue: z.core.$ZodIssue): string {
  const values = 'values' in issue && Array.isArray(issue.values) ? issue.values : [];
  return values.map(String).join(', ');
}

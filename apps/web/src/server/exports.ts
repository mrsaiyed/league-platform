// League settings → Export (step 2.132, O-9): asking for an export and collecting it, on
// the exports module's own commands (exports.request, exports.download, exports.list_mine),
// which check `league.export` (the owner and admins) fresh in their transaction (T-75).
// Who asks and which league come from the session and the address (T-23), never the form.
//
// Asking is one of the few dangerous actions that want the password again (T-70, T-559):
// the session must have proved itself in the last hour, else the person is sent to the
// password-again screen first and comes back to the Export page, and nothing is asked for.
// Collecting is a plain GET of the API: only the account that asked gets the zip, within
// its 24 hours (the command's rules); every other answer gives nothing away and nothing is
// kept by a cache. container.ts chooses the adapter; only the database has exports, the
// made-up stand-in none (not-on-the-database-yet.ts).
import {
  downloadExport,
  listMyExports,
  requestExport,
  type CommandDeps,
  type ExportCommandsTx,
} from '@srleagues/core';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import type { ApiRefusal } from './league-api.ts';
import { passwordAgainAddress } from './sign-in/password-again.ts';

export type ExportsPorts = {
  /** The exports commands' transaction: the exports, access, activity, jobs and the clock. */
  readonly deps: CommandDeps<ExportCommandsTx>;
  /**
   * The worker's turn on the made-up database only (made-up-export-build.ts): builds the
   * export just asked for, and only it. Null everywhere else: the worker builds them.
   */
  readonly buildQueued: ((leagueId: string, exportId: string) => Promise<void>) | null;
  /**
   * False on the made-up stand-in (stand-in-exports.ts), which holds no exports: its page
   * lists none, and "Prepare export" answers that exports need the database.
   */
  readonly onTheDatabase: boolean;
};

/** What asking for an export came to: where the person goes next. */
export type PrepareExportAnswer =
  | { readonly kind: 'password-again'; readonly to: string }
  | { readonly kind: 'asked'; readonly exportId: string }
  | { readonly kind: 'refused'; readonly code: string };

/**
 * Asks for an export as the session's account, once its password was typed again within
 * the hour (T-70); `back` is the Export page's address, where the screen returns.
 */
export async function prepareExport(
  context: LeagueRequestContext,
  requestKey: string,
  ports: ExportsPorts,
  now: Date,
  back: string,
): Promise<PrepareExportAnswer> {
  if (context.account === null) return { kind: 'refused', code: 'not-allowed' };
  if (!ports.onTheDatabase) return { kind: 'refused', code: 'needs-database' };
  const again = passwordAgainAddress(context.account, back, now);
  if (again !== null) return { kind: 'password-again', to: again };
  const commandContext = commandContextOf(context);
  const asked = await requestExport(commandContext, { requestKey }, ports.deps);
  if (!asked.ok) return { kind: 'refused', code: asked.error.code };
  await ports.buildQueued?.(commandContext.leagueId, asked.value.exportId);
  return { kind: 'asked', exportId: asked.value.exportId };
}

/**
 * Whether League settings draws the Export row: exactly when the Export page answers, by
 * the exports module's own read (`league.export` for the whole league), so an admin of one
 * program, who would be refused the page, never sees a dead link (S-131).
 */
export async function mayOpenExport(
  context: LeagueRequestContext,
  ports: Pick<ExportsPorts, 'deps'>,
): Promise<boolean> {
  return (await listMyExports(commandContextOf(context), {}, ports.deps)).ok;
}

const kept = { 'Cache-Control': 'no-store' } as const;

const refusal = (status: number, error: string): Response =>
  Response.json({ error }, { status, headers: kept });

/** A file name a browser saves as given: letters, digits, dots, dashes and underscores. */
export function safeFileName(name: string): string {
  const plain = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+/, '');
  return /\.zip$/i.test(plain) && plain.length <= 120 ? plain : 'export.zip';
}

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The answer of GET /api/v1/leagues/{leagueId}/exports/{exportId}: the zip as an
 * attachment for the account that asked, within its 24 hours. Signed out is 401; someone
 * who may not export, another person's export and one that does not exist are the one
 * same 404; an export past its 24 hours is 410. Nothing is ever kept by a cache.
 */
export async function exportDownloadAnswer(
  endpoint:
    | {
        readonly ok: true;
        readonly context: LeagueRequestContext;
        readonly ports: { readonly exports: Pick<ExportsPorts, 'deps'> };
      }
    | { readonly ok: false; readonly refusal: ApiRefusal },
  exportId: string,
): Promise<Response> {
  if (!endpoint.ok) return refusal(endpoint.refusal.status, endpoint.refusal.error);
  if (endpoint.context.account === null) return refusal(401, 'signed-out');
  if (!uuidShape.test(exportId)) return refusal(404, 'not-found');
  const got = await downloadExport(
    commandContextOf(endpoint.context),
    { exportId },
    endpoint.ports.exports.deps,
  );
  if (!got.ok)
    return got.error.code === 'export-expired'
      ? refusal(410, 'expired')
      : refusal(404, 'not-found');
  return new Response(new Blob([new Uint8Array(got.value.file)]), {
    status: 200,
    headers: {
      ...kept,
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${safeFileName(got.value.fileName)}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

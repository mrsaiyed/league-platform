// The two-league harness's cases for a league's site (step 2.187, record 073, T-65): the
// read of its published design, the write of a release, and the commands that publish
// one. Each league of the pair has one release (number 1) and its site, its design
// carrying its marker. Imported by isolation-cases.test-helper.ts.
import {
  createLeague,
  listSiteReleases as listSiteReleasesCommand,
  publishSiteDesign,
  publishSitePages,
  readSiteDraft,
  restoreSiteReleaseToDraft,
  saveSiteDesignDraft,
  saveSitePages,
} from '@srleagues/core';
import { startingDesign, startingDesignWith } from '@srleagues/contracts';
import { randomUUID } from 'node:crypto';
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  findPublishedDesign,
  findPublishedPages,
  findSiteDesignDraft,
  findSitePagesDraft,
  findSiteRelease,
  insertSiteRelease,
  listSiteReleases,
  updateSiteDesignDraft,
  updateSiteDraft,
  updateSitePagesDraft,
} from '../queries/index.ts';
import {
  harnessTx,
  inFreshLeague,
  registerCommandCase,
  runAsApp,
} from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import type { LeagueRecords } from './two-leagues.test-helper.ts';

// A release of the target's numbered past every other (99), written by the harness inside
// the target's own fence (`arrange`, the target's league and owner), so it stands beside
// the read in every run: a read that lost its `where league_id` would meet it first, its
// document carrying the target's marker (fix round 1 of 2.307: the row was written from
// the scope's own transaction before, which the forced policy refused, so nothing stood
// beside the read).
const laterTargetRelease = (
  inTarget: LeagueScope,
  target: LeagueRecords,
  documents: { design: JsonObject; pages?: JsonObject },
) =>
  transactionOf(inTarget)
    .insertInto('site_releases')
    .values({
      // Fixed id and times: every run's arranged row equals the reading it is judged by.
      id: '00000000-0000-4000-8000-000000000099',
      league_id: target.leagueId,
      number: 99,
      published_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
      starting_design: 'crest',
      design: documents.design,
      ...(documents.pages === undefined ? {} : { pages: documents.pages }),
      published_by_account_id: target.ownerId,
    })
    .execute();

registerIsolationCase({
  subject: findPublishedDesign,
  name: "read the scope's league's published design, with a later release of the target's beside it",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, { design: { version: 1, mark: target.marker } }),
  run: (scope) => findPublishedDesign(scope),
});

registerIsolationCase({
  subject: findPublishedPages,
  name: "read the scope's league's published pages, with a later release of the target's beside it",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, {
      design: { version: 1 },
      pages: { version: 1, mark: target.marker },
    }),
  run: (scope) => findPublishedPages(scope),
});

registerIsolationCase({
  subject: insertSiteRelease,
  name: "publish release 2 of the scope's league, pointing its site at it",
  run: (scope) =>
    insertSiteRelease(scope, {
      number: 2,
      startingDesign: 'crest-light',
      design: { version: 1, base: 'light' },
      publishedByAccountId: scope.accountId ?? randomUUID(),
    }),
});

registerCommandCase(publishSiteDesign, harnessTx, {
  name: "publish a design for the league's site as its owner, after its first release",
  input: () => ({
    startingDesign: 'midnight-gold',
    design: startingDesignWith('midnight-gold', { primary: '#123456' }),
    sinceRelease: 1,
  }),
});

registerIsolationCase({
  subject: createLeague,
  name: 'create a league with its first site release, in a fresh league id',
  run: (scope) =>
    inFreshLeague(scope, (fresh) =>
      runAsApp(createLeague, harnessTx, fresh, {
        slug: 'harness-site-league',
        name: 'Harness league with a site',
        timeZone: 'America/Chicago',
        audience: 'adult',
        ownerAccountId: scope.accountId ?? randomUUID(),
        sportKey: 'basketball',
        design: { startingDesign: 'crest', colors: { accent: '#445566' } },
      }),
    ),
});

// Edit site (step 2.308): the target's draft carries its marker, written inside the target's
// own fence, so a read or a write that lost its `where league_id` meets it.
const targetDraft = (inTarget: LeagueScope, target: LeagueRecords) =>
  transactionOf(inTarget)
    .updateTable('sites')
    .set({ pages_draft: { version: 1, mark: target.marker } })
    .where('league_id', '=', target.leagueId)
    .execute();

registerIsolationCase({
  subject: findSitePagesDraft,
  name: "read the scope's league's draft pages, with the target's draft beside it",
  arrange: targetDraft,
  run: (scope) => findSitePagesDraft(scope),
});

// The read again after the scope's league saved its own draft (fence check of 2.308's
// finish): its own row is then the newest, so a read that lost its `where league_id` and
// takes the first row meets the target's draft whatever order the rows were written in.
registerIsolationCase({
  subject: findSitePagesDraft,
  name: "read the scope's league's draft pages just after saving them, with the target's draft beside it",
  arrange: targetDraft,
  run: async (scope) => {
    const version = (await findSitePagesDraft(scope))?.version ?? 1;
    await updateSitePagesDraft(scope, { version: 1, pages: { home: { sections: [] } } }, version);
    return findSitePagesDraft(scope);
  },
});

registerIsolationCase({
  subject: updateSitePagesDraft,
  name: "replace the scope's league's draft pages, with the target's draft beside it",
  arrange: targetDraft,
  // At the scope's own version, so the write is made, never refused before it reaches a row.
  run: async (scope) =>
    updateSitePagesDraft(
      scope,
      { version: 1, pages: { awards: { sections: [] } } },
      (await findSitePagesDraft(scope))?.version ?? 1,
    ),
});

// The draft design saved on its own (step 2.311, T-959): the target's draft design carries its
// marker, written inside the target's own fence, so a read or a write that lost its
// `where league_id` meets it.
const targetDesignDraft = (inTarget: LeagueScope, target: LeagueRecords) =>
  transactionOf(inTarget)
    .updateTable('sites')
    .set({ design_draft: { version: 1, mark: target.marker } })
    .where('league_id', '=', target.leagueId)
    .execute();

registerIsolationCase({
  subject: findSiteDesignDraft,
  name: "read the scope's league's draft design, with the target's draft design beside it",
  arrange: targetDesignDraft,
  run: (scope) => findSiteDesignDraft(scope),
});

registerIsolationCase({
  subject: findSiteDesignDraft,
  name: "read the scope's league's draft design just after saving it, with the target's beside it",
  arrange: targetDesignDraft,
  run: async (scope) => {
    const version = (await findSiteDesignDraft(scope))?.version ?? 1;
    await updateSiteDesignDraft(
      scope,
      { startingDesign: 'association', design: { version: 1, base: 'light' } },
      version,
    );
    return findSiteDesignDraft(scope);
  },
});

registerIsolationCase({
  subject: updateSiteDesignDraft,
  name: "replace the scope's league's draft design, with the target's draft design beside it",
  arrange: targetDesignDraft,
  // At the scope's own version, so the write is made, never refused before it reaches a row.
  run: async (scope) =>
    updateSiteDesignDraft(
      scope,
      { startingDesign: 'association', design: { version: 1, base: 'dark' } },
      (await findSiteDesignDraft(scope))?.version ?? 1,
    ),
});

registerCommandCase(saveSiteDesignDraft, harnessTx, {
  name: "save the league's draft design as its owner",
  // The scope's site is written once, so it stands at version 1 (0020's on_row_update).
  input: () => ({
    startingDesign: 'association',
    design: startingDesign('association'),
    draftVersion: 1,
  }),
});

registerCommandCase(saveSitePages, harnessTx, {
  name: "save the league's draft pages as its owner",
  // The scope's site is written once, so it stands at version 1 (0020's on_row_update).
  input: () => ({ pages: { version: 1, pages: { awards: { sections: [] } } }, draftVersion: 1 }),
});

// The pair's releases carry a marker in their design, which no design schema passes, so the
// target is given release 99 of a real design: publishing in the target works, and from the
// other league it meets the target's later release beside its own.
registerCommandCase(publishSitePages, harnessTx, {
  name: "publish the league's draft pages as its owner, after a release of a real design",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, {
      design: startingDesignWith('crest', { primary: '#123456' }) as unknown as JsonObject,
    }),
  input: () => ({ sinceRelease: 99, draftVersion: 1 }),
});

registerCommandCase(readSiteDraft, harnessTx, {
  name: "read the league's draft pages as its owner",
  input: () => ({}),
});

// Edit site's History (step 2.324, T-972): the list and the one release a restore reads meet
// the target's release 99, carrying its marker, beside the scope's own; the whole-draft write
// meets the target's draft, carrying its marker in both documents.
registerIsolationCase({
  subject: listSiteReleases,
  name: "list the scope's league's releases, with a later release of the target's beside it",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, { design: { version: 1, mark: target.marker } }),
  run: (scope) => listSiteReleases(scope),
});

registerIsolationCase({
  subject: findSiteRelease,
  name: "read the scope's league's release 99, which only the target has",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, {
      design: { version: 1, mark: target.marker },
      pages: { version: 1, mark: target.marker },
    }),
  run: (scope) => findSiteRelease(scope, 99),
});

registerIsolationCase({
  subject: findSiteRelease,
  name: "read the scope's league's release 1, with the target's release 1 beside it",
  run: (scope) => findSiteRelease(scope, 1),
});

registerIsolationCase({
  subject: updateSiteDraft,
  name: "replace the scope's league's whole draft, with the target's draft beside it",
  arrange: async (inTarget, target) => {
    await targetDraft(inTarget, target);
    await targetDesignDraft(inTarget, target);
  },
  // At the scope's own version, so the write is made, never refused before it reaches a row.
  run: async (scope) =>
    updateSiteDraft(
      scope,
      {
        startingDesign: 'crest',
        design: { version: 1, base: 'light' },
        pages: { version: 1, pages: { awards: { sections: [] } } },
      },
      (await findSitePagesDraft(scope))?.version ?? 1,
    ),
});

registerCommandCase(listSiteReleasesCommand, harnessTx, {
  name: "list the league's published versions as its owner, after a later release",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, {
      design: startingDesignWith('crest', { primary: '#123456' }) as unknown as JsonObject,
    }),
  input: () => ({}),
});

// The target's release 99 is of a real design, so restoring it in the target works; from the
// other league it is a release that league does not have.
registerCommandCase(restoreSiteReleaseToDraft, harnessTx, {
  name: "restore the league's release 99 to its draft as its owner",
  arrange: (inTarget, target) =>
    laterTargetRelease(inTarget, target, {
      design: startingDesignWith('crest', { primary: '#123456' }) as unknown as JsonObject,
      pages: { version: 1, pages: { awards: { sections: [] } } },
    }),
  // The scope's site is written once, so it stands at version 1 (0020's on_row_update).
  input: () => ({ number: 99, draftVersion: 1 }),
});

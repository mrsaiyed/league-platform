import { describe, expect, it } from 'vitest';
import {
  adminId,
  grantOf,
  memoryAccess,
  otherProgramId,
  ownerId,
  programId,
  strangerId,
} from '../memory-access.test-helper.ts';
import { invite } from './invite.ts';
import { revokeGrant } from './revoke-grant.ts';

describe('revokeGrant', () => {
  it('ends access at once: the next command already reads it as gone (T-75)', async () => {
    const { db, deps, as } = memoryAccess();
    const adminGrant = db.state.grants[0];
    if (adminGrant === undefined) throw new Error('no admin');
    const input = { email: 'a@example.test', role: 'editor' };
    expect(await invite(as(adminId), input, deps)).toMatchObject({ ok: true });
    expect(await revokeGrant(as(ownerId), { grantId: adminGrant.id }, deps)).toEqual({
      ok: true,
      value: {
        grantId: adminGrant.id,
        cancelledInvitations: 1,
        endedAssignments: 0,
        endedLeases: 0,
      },
    });
    expect(await invite(as(adminId), { ...input, email: 'b@example.test' }, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.activity.at(-1)).toMatchObject({
      actorAccountId: ownerId,
      action: 'access.revoke_grant',
      targetId: adminGrant.id,
      details: { role: 'admin', accountId: adminId },
    });
    expect(await revokeGrant(as(ownerId), { grantId: adminGrant.id }, deps)).toMatchObject({
      error: { code: 'grant-already-revoked' },
    });
  });

  it('lets an admin remove another admin, or themselves', async () => {
    const other = grantOf(strangerId, 'admin');
    const { db, deps, as } = memoryAccess();
    db.state.grants.push(other);
    expect(await revokeGrant(as(adminId), { grantId: other.id }, deps)).toMatchObject({ ok: true });
    const own = db.state.grants[0]?.id ?? '';
    expect(await revokeGrant(as(adminId), { grantId: own }, deps)).toMatchObject({ ok: true });
  });

  it("lets a program's admin remove only that program's roles", async () => {
    const programAdmin = grantOf(strangerId, 'admin', { type: 'program', id: programId });
    const inProgram = grantOf(ownerId, 'editor', { type: 'program', id: programId });
    const { db, deps, as } = memoryAccess();
    db.state.grants.push(programAdmin, inProgram);
    const leagueAdmin = db.state.grants[0]?.id ?? '';
    expect(await revokeGrant(as(strangerId), { grantId: leagueAdmin }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await revokeGrant(as(strangerId), { grantId: inProgram.id }, deps)).toMatchObject({
      ok: true,
    });
  });

  it('says not found only to those who manage access for the whole league', async () => {
    const { deps, as } = memoryAccess();
    const grantId = '01900000-0000-7000-8000-0000000000ff';
    expect(await revokeGrant(as(ownerId), { grantId }, deps)).toMatchObject({
      error: { code: 'grant-not-found' },
    });
    expect(await revokeGrant(as(strangerId), { grantId }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });

  it('ends an open offer of the league to the admin whose access it removes (T-715)', async () => {
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), grantOf(adminId, 'scheduler')],
      offer: { toAccountId: adminId, ownerStaysAdmin: true },
    });
    const [admin, scheduler] = db.state.grants;
    if (admin === undefined || scheduler === undefined) throw new Error('no grants');
    expect(await revokeGrant(as(ownerId), { grantId: scheduler.id }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.offer).not.toBeNull();
    expect(await revokeGrant(as(ownerId), { grantId: admin.id }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.offer).toBeNull();
  });

  // Step 2.63 fix B (T-716, S-271): a removed scorer does not stay on game night.
  it('takes someone who can score nowhere here off their games and leases, as leaving does', async () => {
    const scorer = grantOf(strangerId, 'scorekeeper');
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), scorer],
      assignments: [strangerId, adminId, strangerId],
      leases: [strangerId, adminId],
    });
    expect(await revokeGrant(as(adminId), { grantId: scorer.id }, deps)).toEqual({
      ok: true,
      value: { grantId: scorer.id, cancelledInvitations: 0, endedAssignments: 2, endedLeases: 1 },
    });
    expect(db.state.assignments).toEqual([adminId]);
    expect(db.state.leases).toEqual([adminId]);
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'access.revoke_grant',
      details: { accountId: strangerId, endedAssignments: 2, endedLeases: 1 },
    });
  });

  // Step 2.63 fix D (S-271, per program): what they may still score stays theirs.
  it('ends only the games of programs no role left to them lets them score', async () => {
    const scorer = grantOf(strangerId, 'scorekeeper');
    // A program's admin may score that program's games (games.score), and only those.
    const programAdmin = grantOf(strangerId, 'admin', { type: 'program', id: programId });
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), scorer, programAdmin],
      assignments: [strangerId, [strangerId, otherProgramId], adminId],
      leases: [[strangerId, otherProgramId], strangerId],
    });
    expect(await revokeGrant(as(adminId), { grantId: scorer.id }, deps)).toMatchObject({
      ok: true,
      value: { endedAssignments: 1, endedLeases: 1 },
    });
    expect(db.state.assignments).toEqual([strangerId, adminId]);
    expect(db.state.leases).toEqual([strangerId]);
  });

  it("a scorer of two programs, removed from one, keeps only the other one's games", async () => {
    const here = grantOf(strangerId, 'scorekeeper', { type: 'program', id: programId });
    const there = grantOf(strangerId, 'scorekeeper', { type: 'program', id: otherProgramId });
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), here, there],
      assignments: [strangerId, [strangerId, otherProgramId], [adminId, otherProgramId]],
      leases: [strangerId, [strangerId, otherProgramId]],
    });
    expect(await revokeGrant(as(adminId), { grantId: there.id }, deps)).toMatchObject({
      ok: true,
      value: { endedAssignments: 1, endedLeases: 1 },
    });
    expect(db.state.assignments).toEqual([strangerId, [adminId, otherProgramId]]);
    expect(db.state.leases).toEqual([strangerId]);
  });

  it('ends nothing of scoring while another role lets them score the whole league', async () => {
    const programScorer = grantOf(strangerId, 'scorekeeper', { type: 'program', id: programId });
    const { db, deps, as } = memoryAccess({
      grants: [grantOf(adminId, 'admin'), programScorer, grantOf(strangerId, 'scorekeeper')],
      assignments: [strangerId, [strangerId, otherProgramId]],
      leases: [[strangerId, otherProgramId]],
    });
    expect(await revokeGrant(as(adminId), { grantId: programScorer.id }, deps)).toMatchObject({
      ok: true,
      value: { endedAssignments: 0, endedLeases: 0 },
    });
    expect(db.state.assignments).toEqual([strangerId, [strangerId, otherProgramId]]);
    expect(db.state.leases).toEqual([[strangerId, otherProgramId]]);
  });
});

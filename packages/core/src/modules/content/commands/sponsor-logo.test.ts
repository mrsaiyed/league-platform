import { describe, expect, it } from 'vitest';
import { madeUpPng, madeUpSvg } from '../logo-png.test-helper.ts';
import { removeSponsorLogo } from './remove-sponsor-logo.ts';
import { removeSponsor } from './remove-sponsor.ts';
import { setSponsorLogo } from './set-sponsor-logo.ts';
import { updateSponsor } from './update-sponsor.ts';
import {
  adminId,
  grantOf,
  ownerId,
  scorerId,
  sponsorIds,
  sponsorsWorld,
} from './sponsors.test-helper.ts';

const [first = '', second = ''] = sponsorIds;

describe('content.set_sponsor_logo and content.remove_sponsor_logo (step 2.323, S-328)', () => {
  it('keeps one logo beside the sponsor, a second replacing it, and the read names it', async () => {
    const w = sponsorsWorld();
    const one = await setSponsorLogo(
      w.as(adminId),
      { sponsorId: first, png: madeUpPng(8, 8) },
      w.deps,
    );
    const two = await setSponsorLogo(
      w.as(adminId),
      { sponsorId: first, png: madeUpPng(256, 64) },
      w.deps,
    );
    expect(one.ok && two.ok && one.value.logoId !== two.value.logoId).toBe(true);
    expect(w.logos).toHaveLength(1);
    expect(w.logos[0]).toMatchObject({ sponsorId: first, id: two.ok ? two.value.logoId : '' });
    expect(w.activity).toEqual(['content.set_sponsor_logo', 'content.set_sponsor_logo']);
  });

  it('refuses a file that is not a small PNG, keeping the logo before', async () => {
    const w = sponsorsWorld();
    await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpPng(8, 8) }, w.deps);
    expect(
      await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpSvg }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'logo-not-png' } });
    expect(
      await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpPng(257, 8) }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'logo-wrong-size' } });
    expect(w.logos).toHaveLength(1);
  });

  it('removes the logo; a second remove changes and logs nothing', async () => {
    const w = sponsorsWorld();
    await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpPng(8, 8) }, w.deps);
    expect(await removeSponsorLogo(w.as(adminId), { sponsorId: first }, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(await removeSponsorLogo(w.as(adminId), { sponsorId: first }, w.deps)).toEqual({
      ok: true,
      value: { removed: false },
    });
    expect(w.logos).toEqual([]);
    expect(w.activity).toEqual(['content.set_sponsor_logo', 'content.remove_sponsor_logo']);
  });

  it('removing the sponsor removes its logo, and leaves another sponsor’s', async () => {
    const w = sponsorsWorld();
    await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpPng(8, 8) }, w.deps);
    await setSponsorLogo(w.as(adminId), { sponsorId: second, png: madeUpPng(9, 9) }, w.deps);
    expect(await removeSponsor(w.as(adminId), { sponsorId: first, version: 1 }, w.deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(w.logos.map((l) => l.sponsorId)).toEqual([second]);
    expect(
      await setSponsorLogo(w.as(adminId), { sponsorId: first, png: madeUpPng(8, 8) }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'sponsor-not-found' } });
  });

  it('refuses one without content.edit, and everyone while the league is read-only', async () => {
    const scorer = sponsorsWorld({ grants: [grantOf(scorerId, 'scorekeeper')] });
    const input = { sponsorId: first, png: madeUpPng(8, 8) };
    expect(await setSponsorLogo(scorer.as(scorerId), input, scorer.deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(
      await removeSponsorLogo(scorer.as(scorerId), { sponsorId: first }, scorer.deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    const archived = sponsorsWorld({ status: 'archived' });
    expect(await setSponsorLogo(archived.as(ownerId), input, archived.deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(scorer.logos).toEqual([]);
    expect(archived.logos).toEqual([]);
  });

  // The review of step 2.323: a sponsor's Save keeps its details and its logo in one
  // command, every check first, so a refusal of either keeps neither.
  const save = (png: Uint8Array, version = 1) => ({
    sponsorId: first,
    divisionId: null,
    tier: 'Gold',
    name: 'Made-up Renamed',
    link: '',
    version,
    png,
  });

  it('a Save keeps the details and the logo together', async () => {
    const w = sponsorsWorld();
    expect(await updateSponsor(w.as(adminId), save(madeUpPng(8, 8)), w.deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(w.rows.find((r) => r.id === first)?.name).toBe('Made-up Renamed');
    expect(w.logos.map((l) => l.sponsorId)).toEqual([first]);
    expect(w.activity).toEqual(['content.update_sponsor', 'content.set_sponsor_logo']);
  });

  it('a Save refused for its details (changed since read) keeps no new logo', async () => {
    const w = sponsorsWorld();
    expect(await updateSponsor(w.as(adminId), save(madeUpPng(8, 8), 7), w.deps)).toMatchObject({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(w.logos).toEqual([]);
    expect(w.activity).toEqual([]);
  });

  it('a Save refused for its picture keeps the details as they were', async () => {
    const w = sponsorsWorld();
    expect(await updateSponsor(w.as(adminId), save(madeUpSvg), w.deps)).toMatchObject({
      ok: false,
      error: { code: 'logo-not-png' },
    });
    expect(w.rows.find((r) => r.id === first)).toMatchObject({ name: 'Made-up Co 1', version: 1 });
    expect(w.logos).toEqual([]);
  });

  it('a Save with the details unchanged still keeps the logo chosen', async () => {
    const w = sponsorsWorld();
    const same = { ...save(madeUpPng(8, 8)), tier: 'Title sponsor', name: 'Made-up Co 1' };
    expect(await updateSponsor(w.as(adminId), same, w.deps)).toEqual({
      ok: true,
      value: { version: 1 },
    });
    expect(w.logos.map((l) => l.sponsorId)).toEqual([first]);
  });
});

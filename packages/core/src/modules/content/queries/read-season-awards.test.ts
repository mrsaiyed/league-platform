// Admin → Awards for one season (step 2.305, fix round 1): who may see people (an admin)
// sees names in full and people to choose; an editor, who may edit content but not see
// people, sees each winner as a visitor would and teams only. A youth player's surname
// never reaches an editor. Ids and names are made up.
import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { ContentStore, ContentTx, GivenAwardRecord } from '../ports.ts';
import type { SeasonAwardRow } from '../public-awards.ts';
import { readSeasonAwards } from './read-season-awards.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const seasonId = '01900000-0000-7000-8000-000000000051';
const ownerId = '01900000-0000-7000-8000-0000000000a1';
const adminId = '01900000-0000-7000-8000-0000000000a2';
const editorId = '01900000-0000-7000-8000-0000000000a4';
const teamId = '01900000-0000-7000-8000-000000000081';
const youthId = '01900000-0000-7000-8000-000000000091';
const adultId = '01900000-0000-7000-8000-000000000092';
const youthAward = '01900000-0000-7000-8000-000000000401';
const adultAward = '01900000-0000-7000-8000-000000000402';
const teamAward = '01900000-0000-7000-8000-000000000403';
const noteAward = '01900000-0000-7000-8000-000000000404';

const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

const given = (id: string, over: Partial<GivenAwardRecord>): GivenAwardRecord => ({
  id,
  seasonId,
  awardTypeId: 'type-mvp',
  typeName: 'MVP',
  cadence: 'season',
  roundId: null,
  roundNumber: null,
  personId: null,
  personName: null,
  teamId: null,
  teamName: null,
  note: null,
  version: 1,
  ...over,
});

const publicRow = (awardId: string, over: Partial<SeasonAwardRow>): SeasonAwardRow => ({
  awardId,
  awardTypeId: 'type-mvp',
  typeName: 'MVP',
  typeSort: 0,
  cadence: 'season',
  roundId: null,
  roundNumber: null,
  roundLabel: null,
  sortOrder: 0,
  person: null,
  places: [{ leagueId, teamId, statsVisibility: 'everyone', rosterVisibility: 'shown' }],
  teamName: null,
  teamId: null,
  note: null,
  ...over,
});

function world() {
  const content: Partial<ContentStore> = {
    seasonThere: async (id) => id === seasonId,
    listGivenAwards: async () => [
      given(youthAward, { personId: youthId, personName: 'Yusuf Haddadin' }),
      given(adultAward, { personId: adultId, personName: 'Omar Qasimi' }),
      given(teamAward, { teamId, teamName: 'Owls' }),
      // An old site's name kept as a note (T-921): it may be a child's.
      given(noteAward, { note: 'Zaynab Quddus' }),
    ],
    awardChoices: async () => ({
      rounds: [],
      teams: [{ id: teamId, name: 'Owls' }],
      people: [
        { id: youthId, name: 'Yusuf Haddadin' },
        { id: adultId, name: 'Omar Qasimi' },
      ],
    }),
    seasonAwardRows: async () => [
      publicRow(youthAward, {
        person: { firstName: 'Yusuf', lastName: 'Haddadin', isMinor: true, nameRequest: 'none' },
      }),
      publicRow(adultAward, {
        person: { firstName: 'Omar', lastName: 'Qasimi', isMinor: false, nameRequest: 'none' },
      }),
      publicRow(teamAward, { places: [], teamName: 'Owls', teamId }),
      publicRow(noteAward, { places: [], note: 'Zaynab Quddus' }),
    ],
    // No audience read: youth, the careful reading. No settings stored: the defaults.
    leagueAudience: async () => undefined,
    leagueSettingRows: async () => [],
  };
  const db = memoryDatabase({
    grants: [grantOf(adminId, 'admin'), grantOf(editorId, 'editor')],
  });
  const transaction = memoryTransaction(
    db,
    (s, jobs): ContentTx => ({
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => 'live',
        activeGrantsOf: async (account) => s.grants.filter((g) => g.accountId === account),
      },
      activity: { record: async () => undefined, list: async () => [] },
      content: content as ContentStore,
    }),
  );
  const as = (accountId: string) => ({ leagueId, accountId, requestId: 'r-1' });
  return { deps: testDeps(transaction), as };
}

describe('content.read_season_awards (step 2.305, fix round 1)', () => {
  it('shows an admin every name in full and every person to choose', async () => {
    const w = world();
    const r = await readSeasonAwards(w.as(adminId), { seasonId }, w.deps);
    if (!r.ok) throw new Error('not read');
    expect(r.value.seesPeople).toBe(true);
    expect(r.value.awards.map((a) => a.personName)).toEqual([
      'Yusuf Haddadin',
      'Omar Qasimi',
      null,
      null,
    ]);
    expect(r.value.awards.find((a) => a.id === noteAward)).toMatchObject({
      note: 'Zaynab Quddus',
    });
    expect(r.value.awards.some((a) => a.noteWithheld === true)).toBe(false);
    expect(r.value.choices.people.map((p) => p.id)).toEqual([youthId, adultId]);
  });

  it('shows an editor each winner as a visitor would, and teams only to choose', async () => {
    const w = world();
    const r = await readSeasonAwards(w.as(editorId), { seasonId }, w.deps);
    if (!r.ok) throw new Error('not read');
    expect(r.value.seesPeople).toBe(false);
    // The league's default rules: a child by first name and last initial, an adult in full.
    expect(r.value.awards.map((a) => [a.id, a.personName, a.teamName])).toEqual([
      [youthAward, 'Yusuf H.', null],
      [adultAward, 'Omar Qasimi', null],
      [teamAward, null, 'Owls'],
      [noteAward, null, null],
    ]);
    // A kept note: that one is there, never its words (step 2.329, S-363).
    expect(r.value.awards.find((a) => a.id === noteAward)).toMatchObject({
      note: null,
      noteWithheld: true,
    });
    expect(JSON.stringify(r.value)).not.toContain('Quddus');
    expect(r.value.choices.people).toEqual([]);
    expect(r.value.choices.teams).toEqual([{ id: teamId, name: 'Owls' }]);
    // The youth player's surname is nowhere in what the editor is sent.
    expect(JSON.stringify(r.value)).not.toContain('Haddadin');
  });
});

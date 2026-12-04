// The columns a sponsor is read with and the record they make (step 2.283): shared by the
// sponsor reads so each gives the same shape. Each read joins the sponsor's one logo
// (step 2.323, 0065) (`logos.id as logo_id`), for its id only, never its file.
import type { SponsorRecord } from '@srleagues/core';

export const sponsorColumns = [
  'sponsors.id',
  'sponsors.season_id',
  'sponsors.tier',
  'sponsors.name',
  'sponsors.link',
  'sponsors.division_id',
  'divisions.name as division_name',
  'sponsors.sort_order',
  'sponsors.version',
  'logos.id as logo_id',
] as const;

type SponsorRow = {
  readonly id: string;
  readonly season_id: string;
  readonly tier: string;
  readonly name: string;
  readonly link: string | null;
  readonly division_id: string | null;
  readonly division_name: string | null;
  readonly sort_order: number;
  readonly version: number;
  readonly logo_id: string | null;
};

export const sponsorOf = (row: SponsorRow): SponsorRecord => ({
  id: row.id,
  seasonId: row.season_id,
  tier: row.tier,
  name: row.name,
  link: row.link,
  // A division in the bin is read as none: the sponsor shows as the season's.
  divisionId: row.division_name === null ? null : row.division_id,
  divisionName: row.division_name,
  sortOrder: row.sort_order,
  version: row.version,
  logoId: row.logo_id,
});

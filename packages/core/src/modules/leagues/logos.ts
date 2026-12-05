// What the logo commands need from storage (step 2.274, S-241): a league and each of its
// teams may keep ONE small PNG logo, beside the team or the league (league id on every
// row), and since step 2.323 each sponsor one too, beside the sponsor. packages/database
// supplies it, bound to one transaction for one league, so none
// of these take a league id (T-28). A logo is never changed in place: setting one puts a
// new row with a new id in place of the old, so its address can be kept by a cache for
// good (T-836).
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';

/** A kept logo, without its file. `teamId` is null for the league's own. */
export type LogoRecord = {
  readonly id: string;
  readonly teamId: string | null;
  readonly width: number;
  readonly height: number;
};

/** A logo as it is put: the file already checked (logo-png.ts). */
export type NewLogo = {
  readonly teamId: string | null;
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
};

/** A sponsor's logo as it is put (step 2.323): the file already checked (logo-png.ts). */
export type NewSponsorLogo = {
  readonly sponsorId: string;
  readonly png: Uint8Array;
  readonly width: number;
  readonly height: number;
};

export type LogosStore = {
  /** The team's logo, or the league's own when `teamId` is null. */
  readonly find: (teamId: string | null) => Promise<LogoRecord | undefined>;
  /** Puts the logo in place of the one kept, if any; the new logo's id. */
  readonly put: (logo: NewLogo) => Promise<string>;
  /** Removes the team's (or the league's) logo; whether one was kept. */
  readonly remove: (teamId: string | null) => Promise<boolean>;
  /**
   * Puts a sponsor's logo in place of the one kept, if any (step 2.323, S-328); the new
   * logo's id. Kept beside the sponsor, never read as the league's or a team's.
   */
  readonly putSponsor: (logo: NewSponsorLogo) => Promise<string>;
  /** Removes a sponsor's logo (step 2.323); whether one was kept. */
  readonly removeSponsor: (sponsorId: string) => Promise<boolean>;
};

export type LogosTx = CommandTx & {
  readonly logos: LogosStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};

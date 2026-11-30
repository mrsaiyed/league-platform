// The `{player}` of a player's page address, `/{league}/players/{player}` (step 2.131,
// T-759): the one place it is made and read. No public page carries a person's database id
// (T-462: an id carries when its row was made), so the address carries the id sealed
// instead: the id's 16 bytes as one block of AES-256 under a key of that league's own,
// written as 22 characters of base64url. One block of AES is a keyed one-to-one shuffle of
// all 16-byte values: the same player has the same address in a league for as long as the
// server's secret stays the same, a different one in every other league, and nobody without
// the secret can work it back to the id. Reading an address the server never made gives an
// id no person has, so the page is "not found" like any other.
//
// The league's key is derived (HKDF-SHA-256 under a label of its own and the league's id)
// from the secret the snapshot's player key uses (T-465, player-key.ts), so no setting the
// founder must add by hand is needed. On made-up data with no secret at all the addresses
// change when the server starts again, as the snapshot's keys do.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { leagueUrl, type LeagueAddressee, type PlayerPagesState } from '@srleagues/core';
import { playerKeySecretFrom, type PlayerKeySettings } from './player-key.ts';

const label = 'srleagues/player-address/v1';
const idShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sealedShape = /^[A-Za-z0-9_-]{22}$/;

export type PlayerAddress = {
  /** The address part for this person in this league; undefined for a value that is no id. */
  readonly sealedOf: (leagueId: string, personId: string) => string | undefined;
  /** The person id an address part stands for in this league, or undefined for none. */
  readonly personOf: (leagueId: string, sealed: string) => string | undefined;
};

/** The addresses under one secret: exported for its tests; the app uses `playerAddress`. */
export function playerAddressUnder(secret: string | Uint8Array): PlayerAddress {
  const keyOf = (leagueId: string) =>
    new Uint8Array(hkdfSync('sha256', secret, label, leagueId.toLowerCase(), 32));
  const once = (cipher: ReturnType<typeof createCipheriv>, bytes: Buffer): Buffer => {
    cipher.setAutoPadding(false);
    return Buffer.concat([cipher.update(bytes), cipher.final()]);
  };
  return {
    sealedOf: (leagueId, personId) => {
      if (!idShape.test(personId)) return undefined;
      const bytes = Buffer.from(personId.replaceAll('-', '').toLowerCase(), 'hex');
      return once(createCipheriv('aes-256-ecb', keyOf(leagueId), null), bytes).toString(
        'base64url',
      );
    },
    personOf: (leagueId, sealed) => {
      if (!sealedShape.test(sealed)) return undefined;
      const bytes = Buffer.from(sealed, 'base64url');
      if (bytes.length !== 16 || bytes.toString('base64url') !== sealed) return undefined;
      const hex = once(createDecipheriv('aes-256-ecb', keyOf(leagueId), null), bytes).toString(
        'hex',
      );
      return [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20, 32),
      ].join('-');
    },
  };
}

// Kept on globalThis, as the player key is: Next.js may load this file more than once.
const slot = Symbol.for('srleagues.player-address');
type Holder = { [slot]?: PlayerAddress };
const holder = globalThis as Holder;

/** Sets the server's addresses as the server starts (container.ts), under T-465's secret. */
export function startPlayerAddress(settings: PlayerKeySettings): void {
  holder[slot] = playerAddressUnder(playerKeySecretFrom(settings));
}

/** The server's one way of writing and reading a player's address (T-759). */
export const playerAddress: PlayerAddress = {
  sealedOf: (leagueId, personId) => {
    holder[slot] ??= playerAddressUnder(randomBytes(32));
    return holder[slot].sealedOf(leagueId, personId);
  },
  personOf: (leagueId, sealed) => {
    holder[slot] ??= playerAddressUnder(randomBytes(32));
    return holder[slot].personOf(leagueId, sealed);
  },
};

/** A player's page address for a row: the person and whether they are shown as a child. */
export type PlayerHref = (personId: string, child: boolean) => string | undefined;

/**
 * How the team and statistics pages link a player's name (step 2.131): to the player's
 * page while the league shows player pages, nowhere while it does not. The pages link only
 * the players they show, read as a visitor, so a staff-only team's player is never linked.
 * A person shown as a child (`child`, the name's own mark) is linked only when the admin
 * chose pages `on`, never by the starting setting (S-199), as core's readPlayerPage.
 */
export function playerPageHref(
  league: LeagueAddressee & { readonly id: string },
  pages: PlayerPagesState,
): PlayerHref | undefined {
  if (pages === 'off') return undefined;
  return (personId, child) => {
    if (child && pages !== 'onByChoice') return undefined;
    const sealed = playerAddress.sealedOf(league.id, personId);
    return sealed === undefined ? undefined : leagueUrl(league, 'player', { player: sealed });
  };
}

// Where a public page asks for the numbers it leaves out (step 2.46): the league's own
// endpoint address, built by the one helper (leagueApiUrl, T-34), and the page's question.
// The question names only what the page already shows (its season, team or game): never a
// person, never a number.
import { leagueApiUrl, type SeasonStage } from '@srleagues/core';

/** The address parts of the endpoint, under the league's (server/staff-numbers-endpoint.ts). */
export const staffNumbersParts = ['staff-numbers'] as const;

export type StaffNumbersAsk =
  | {
      readonly page: 'stats';
      readonly season: string;
      readonly by: 'average' | 'total';
      /** The games the page counts (step 2.303). */
      readonly stage: SeasonStage;
    }
  | {
      readonly page: 'team';
      readonly season: string;
      readonly team: string;
      readonly stage: SeasonStage;
    }
  | { readonly page: 'game'; readonly game: string }
  /** A player's page (step 2.176 part 3): its sealed address part and the games counted. */
  | { readonly page: 'player'; readonly player: string; readonly stage: SeasonStage };

export function staffNumbersAddress(league: { readonly id: string }, ask: StaffNumbersAsk): string {
  const query = new URLSearchParams(Object.entries(ask));
  return `${leagueApiUrl(league, staffNumbersParts)}?${query.toString()}`;
}

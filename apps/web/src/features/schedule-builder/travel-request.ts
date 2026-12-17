// The generator's travel (step 2.360; P7 §4.1 "Travel", T-1146): what the Travel card offers
// and what the request carries. The places are the server's (teams.read_season_travel), read
// again when Generate is pressed; the form gives only the two switches.
import type { GenerationInputs, SeasonTravel } from '@srleagues/core';

export type GenerationTravel = NonNullable<GenerationInputs['travel']>;

/** The Travel card's two switches, as the form names them. */
export const travelSwitches = ['shareLongTripsFairly', 'offerGymInBetween'] as const;

export type TravelOffered = {
  /** At least two teams have a place: travel can be weighed, and the card is drawn. */
  readonly shown: boolean;
  /** At least two venues have a place: "Offer a gym in between" is drawn (design §8). */
  readonly gymSwitch: boolean;
};

const placed = (rows: readonly { readonly point: unknown }[]) =>
  rows.filter((row) => row.point !== null).length;

export function travelOffered(travel: SeasonTravel | undefined): TravelOffered {
  if (travel === undefined) return { shown: false, gymSwitch: false };
  const shown = placed(travel.teams) >= 2;
  return { shown, gymSwitch: shown && placed(travel.venues) >= 2 };
}

/** What the request carries: nothing when travel cannot be weighed. */
export function generationTravelOf(
  form: FormData,
  travel: SeasonTravel | undefined,
): GenerationTravel | undefined {
  const offered = travelOffered(travel);
  if (travel === undefined || !offered.shown) return undefined;
  const on = new Set(form.getAll('travel').filter((v) => typeof v === 'string'));
  return {
    teams: travel.teams.map((t) => ({ ...t })),
    venues: travel.venues.map((v) => ({ ...v })),
    longTripMiles: travel.longTripMiles,
    shareLongTripsFairly: on.has('shareLongTripsFairly'),
    schoolNights: [...travel.schoolNights],
    offerGymInBetween: offered.gymSwitch && on.has('offerGymInBetween'),
  };
}

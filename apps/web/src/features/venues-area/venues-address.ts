// The address of Admin → Schedule → Venues, built by the one address helper (T-34):
// `/{league}/admin/schedule/venues`, and a venue's or court's own place on it.
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';

export const addVenueAnchor = 'add-venue';
export const venuesListAnchor = 'venues';
export const venueAnchor = (venueId: string) => `venue-${venueId}`;
// A venue's courts, where "Removed: Court 2." is said: landing here keeps that line on a
// phone's screen however long the venue's own form above it grows (step 2.354).
export const venueCourtsAnchor = (venueId: string) => `venue-${venueId}-courts`;
export const courtAnchor = (courtId: string) => `court-${courtId}`;

export function venuesAddress(league: LeagueAddressee): string {
  return leagueUrl(league, 'admin-area', { area: 'schedule', subpath: ['venues'] });
}

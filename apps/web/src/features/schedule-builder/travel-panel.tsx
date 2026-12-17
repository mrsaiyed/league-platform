// The generator's travel (step 2.360; P7 §4.1 "Travel", §4.2; design §8, picture
// `schedule-travel-390.png`): the Travel card of switches in the form, and on the result each
// team's travel, the line saying where the long trips fell, and "A gym in between?" with
// "Play it there", which moves that one game in the draft. Staff only (S-405): drawn for
// whoever may change the schedule, never on a public page. Miles are rounded (S-406), with a
// rough time by car beside them (S-414). Server-drawn, with no script.
import { roughMinutesByCar, roundedMiles } from '@srleagues/contracts';
import { aboutMiles } from '@srleagues/site';
import type { FairnessReport, GymOffer, SeasonTravel, TravelIssue } from '@srleagues/core';
import type { ReactNode } from 'react';
import { locale, t } from '../../server/messages.ts';
import { saveGameAction } from './actions.ts';
import type { TravelOffered } from './travel-request.ts';

/** Offers drawn open; the rest under "Show N more" (S-445, step 2.363 round 2). */
const offersShown = 5;

/** A game of the draft as the offers need it: where it is now, and whether it can move. */
export type TravelGame = {
  readonly id: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly roundId: string | null;
  readonly date: string;
  readonly time: string | null;
  /** The venue and court as one form value, `venueId|court`. */
  readonly place: string;
  readonly editable: boolean;
  /** "Fri, Jan 15, 6:00 PM". */
  readonly when: string;
};

/** A venue a game can be moved to: its name and its first court. */
export type TravelVenue = {
  readonly id: string;
  readonly name: string;
  readonly court: string | null;
};

const shortDay = (day: number) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2023, 0, 1 + day)),
  );

/** "Mon–Thu" for a run of days, else "Mon, Wed"; "Off" for none (Monday first). */
export function nightsText(nights: readonly number[]): string {
  if (nights.length === 0) return t('schedule.admin.generate.travel.schoolNightsOff');
  const order = [...nights].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const first = order[0] ?? 0;
  const last = order[order.length - 1] ?? 0;
  const run = order.every((day, i) => (first + i) % 7 === day);
  if (run && order.length >= 3) return `${shortDay(first)}–${shortDay(last)}`;
  return new Intl.ListFormat(locale, { style: 'narrow', type: 'unit' }).format(order.map(shortDay));
}

/** A rough time by car in a word or two: "about 35 min", "about 2¼ h" (S-414). */
export function shortTime(miles: number): string {
  const minutes = roughMinutesByCar(miles);
  if (minutes < 60) {
    return t('schedule.admin.generate.travel.time.minutes', { minutes: String(minutes) });
  }
  const quarters = (minutes % 60) / 15;
  const fraction =
    quarters === 1
      ? t('schedule.admin.generate.travel.time.quarter.1')
      : quarters === 2
        ? t('schedule.admin.generate.travel.time.quarter.2')
        : quarters === 3
          ? t('schedule.admin.generate.travel.time.quarter.3')
          : '';
  return t('schedule.admin.generate.travel.time.hours', {
    hours: `${Math.floor(minutes / 60)}${fraction}`,
  });
}

export function TravelSwitches({
  travel,
  offered,
  asked,
  settingsHref,
}: {
  readonly travel: SeasonTravel;
  readonly offered: TravelOffered;
  /** The switches as the last request or the refused form had them; undefined: both on. */
  readonly asked: { readonly share: boolean; readonly gym: boolean } | undefined;
  readonly settingsHref: string;
}) {
  return (
    <fieldset className="travel-card-set" data-travel-card="">
      <legend>{t('schedule.admin.generate.travel.title')}</legend>
      <div className="travel-card">
        <label className="travel-row">
          <span>
            <span className="travel-row-name">{t('schedule.admin.generate.travel.share')}</span>
            <span className="travel-row-help">{t('schedule.admin.generate.travel.shareHelp')}</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="admin-suggest-switch"
            name="travel"
            value="shareLongTripsFairly"
            data-travel-switch="share"
            defaultChecked={asked?.share ?? true}
          />
        </label>
        <a className="travel-row" href={settingsHref} data-travel-school-nights="">
          <span>
            <span className="travel-row-name">
              {t('schedule.admin.generate.travel.schoolNights')}
            </span>
            <span className="travel-row-help">
              {t('schedule.admin.generate.travel.schoolNightsHelp')}
            </span>
          </span>
          <span className="travel-row-value">{nightsText(travel.schoolNights)} ›</span>
        </a>
        {offered.gymSwitch ? (
          <label className="travel-row">
            <span>
              <span className="travel-row-name">{t('schedule.admin.generate.travel.gym')}</span>
              <span className="travel-row-help">{t('schedule.admin.generate.travel.gymHelp')}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="admin-suggest-switch"
              name="travel"
              value="offerGymInBetween"
              data-travel-switch="gym"
              defaultChecked={asked?.gym ?? true}
            />
          </label>
        ) : null}
      </div>
      <p className="ui-field-help">{t('schedule.admin.generate.travel.note')}</p>
    </fieldset>
  );
}

/** A weekday as a plural ("Fridays"), Sunday first, as Date counts them. */
const dayKeys = [
  'schedule.admin.generate.travel.day.0',
  'schedule.admin.generate.travel.day.1',
  'schedule.admin.generate.travel.day.2',
  'schedule.admin.generate.travel.day.3',
  'schedule.admin.generate.travel.day.4',
  'schedule.admin.generate.travel.day.5',
  'schedule.admin.generate.travel.day.6',
] as const;

/** Where a division's long trips fell: "All 3 long trips are on Fridays." */
export function longTripsLine(
  longGames: readonly TravelGame[],
  schoolNights: readonly number[],
): string {
  if (longGames.length === 0) return t('schedule.admin.generate.travel.longNone');
  const dayOf = (game: TravelGame) => new Date(`${game.date}T12:00:00Z`).getUTCDay();
  const onSchoolNights = longGames.filter((game) => schoolNights.includes(dayOf(game))).length;
  if (onSchoolNights > 0) {
    return t.plural('schedule.admin.generate.travel.longOnSchoolNights', onSchoolNights);
  }
  const days = [...new Set(longGames.map(dayOf))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return t.plural('schedule.admin.generate.travel.longAll', longGames.length, {
    days: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      days.map((day) => t(dayKeys[day] ?? dayKeys[0])),
    ),
  });
}

function issueText(issue: TravelIssue, name: (id: string) => string): string | null {
  switch (issue.rule) {
    case 'home-game-at-home-gym':
      return t('schedule.admin.generate.travel.issue.homeGym', { team: name(issue.teamId) });
    case 'share-long-trips-fairly':
      return t('schedule.admin.generate.travel.issue.share', {
        team: name(issue.teamId),
        count: String(issue.longTripsAway),
      });
    // Said by the line of each group of teams.
    case 'no-long-trips-on-school-nights':
      return null;
  }
}

export function TravelResult({
  report,
  groups,
  name,
  games,
  venues,
  schoolNights,
  kept,
  keepHref,
  basisFields,
}: {
  readonly report: NonNullable<FairnessReport['travel']>;
  readonly groups: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly teamIds: readonly string[];
  }[];
  readonly name: (id: string) => string;
  readonly games: readonly TravelGame[];
  readonly venues: readonly TravelVenue[];
  readonly schoolNights: readonly number[];
  /** The offers answered "Keep it", from the page's address. */
  readonly kept: readonly string[];
  readonly keepHref: (gameId: string) => string;
  readonly basisFields: ReactNode;
}) {
  const home = new Map<string, { home: number; away: number }>();
  for (const game of games) {
    const h = home.get(game.homeTeamId) ?? { home: 0, away: 0 };
    home.set(game.homeTeamId, { ...h, home: h.home + 1 });
    const a = home.get(game.awayTeamId) ?? { home: 0, away: 0 };
    home.set(game.awayTeamId, { ...a, away: a.away + 1 });
  }
  const byId = new Map(games.map((game) => [game.id, game]));
  const travelOf = new Map(report.teams.map((row) => [row.teamId, row]));
  const longGames = report.longGameIds.flatMap((id) => byId.get(id) ?? []);
  const venueOf = new Map(venues.map((venue) => [venue.id, venue]));
  const offers = report.offers.filter((offer) => {
    const game = byId.get(offer.gameId);
    return (
      game !== undefined &&
      game.editable &&
      !kept.includes(offer.gameId) &&
      !game.place.startsWith(`${offer.venueId}|`) &&
      venueOf.get(offer.venueId)?.court != null
    );
  });
  const issues = report.issues.flatMap((issue) => issueText(issue, name) ?? []);
  const card = (offer: GymOffer) => (
    <GymOfferCard
      key={offer.gameId}
      offer={offer}
      game={byId.get(offer.gameId)}
      venue={venueOf.get(offer.venueId)}
      name={name}
      keepHref={keepHref(offer.gameId)}
      basisFields={basisFields}
    />
  );
  return (
    <section className="travel-result" data-travel-result="">
      <h3>{t('schedule.admin.generate.travel.report')}</h3>
      {/* One card list (step 2.363, picture schedule-travel-390.png): every group's teams in
          one table, each group under its own name, its long-trips line closing it. */}
      <div className="travel-card">
        <table className="travel-table">
          <thead>
            <tr>
              <th scope="col">{t('schedule.admin.generate.travel.team')}</th>
              <th scope="col">{t('schedule.admin.generate.travel.homeAway')}</th>
              <th scope="col">{t('schedule.admin.generate.travel.longTrips')}</th>
              <th scope="col">{t('schedule.admin.generate.travel.miles')}</th>
            </tr>
          </thead>
          {groups.map((group) => {
            const rows = group.teamIds.flatMap((id) => travelOf.get(id) ?? []);
            if (rows.length === 0) return null;
            const inGroup = new Set(group.teamIds);
            const groupLong = longGames.filter(
              (game) => inGroup.has(game.homeTeamId) || inGroup.has(game.awayTeamId),
            );
            return (
              <tbody key={group.id} className="travel-group" data-travel-group={group.id}>
                {group.name === null ? null : (
                  <tr className="travel-group-name">
                    <th scope="colgroup" colSpan={4}>
                      <h4>{group.name}</h4>
                    </th>
                  </tr>
                )}
                {rows.map((row) => {
                  const played = home.get(row.teamId) ?? { home: 0, away: 0 };
                  const hosted = row.longPairings - row.longTripsAway;
                  return (
                    <tr key={row.teamId} data-travel-team={row.teamId}>
                      <th scope="row">
                        {name(row.teamId)}
                        {row.placed ? null : (
                          <span className="travel-row-help">
                            {t('schedule.admin.generate.travel.noPlace')}
                          </span>
                        )}
                        {row.longPairings >= 2 && hosted > 0 ? (
                          <span className="travel-row-help">
                            {t('schedule.admin.generate.travel.hosts', {
                              hosted: String(hosted),
                              count: String(row.longPairings),
                            })}
                          </span>
                        ) : null}
                      </th>
                      <td className="travel-num">{`${played.home}–${played.away}`}</td>
                      <td className="travel-num" data-travel-long={row.longTripsAway}>
                        {row.longTripsAway}
                      </td>
                      <td className="travel-num" data-travel-miles={Math.round(row.seasonMiles)}>
                        {Math.round(row.seasonMiles)}
                        {row.seasonMiles > 0 ? (
                          <span className="travel-row-help" data-travel-hours="">
                            {shortTime(row.seasonMiles)}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
                <tr className="travel-line-row">
                  <td colSpan={4} className="travel-line" data-travel-long-line="">
                    {longTripsLine(groupLong, schoolNights)}
                  </td>
                </tr>
              </tbody>
            );
          })}
        </table>
      </div>
      <p className="ui-field-help">
        {t('schedule.admin.generate.travel.milesNote', { miles: String(report.longTripMiles) })}{' '}
        {t('travel.roughNote')}
      </p>
      {issues.length === 0 ? null : (
        <ul data-travel-issues={issues.length}>
          {issues.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      )}
      {offers.length === 0 ? null : (
        <>
          <h3>{t('schedule.admin.generate.travel.offers')}</h3>
          {/* At most five, the biggest drop of the long trip first (core's order); the rest
              under "Show N more", which opens with no script (S-445, round 2). */}
          {offers.slice(0, offersShown).map(card)}
          {offers.length > offersShown ? (
            <details
              className="travel-offers-more"
              data-gym-offers-more={offers.length - offersShown}
            >
              <summary>
                {t('schedule.admin.generate.travel.offers.more', {
                  count: String(offers.length - offersShown),
                })}
              </summary>
              {offers.slice(offersShown).map(card)}
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

function GymOfferCard({
  offer,
  game,
  venue,
  name,
  keepHref,
  basisFields,
}: {
  readonly offer: GymOffer;
  readonly game: TravelGame | undefined;
  readonly venue: TravelVenue | undefined;
  readonly name: (id: string) => string;
  readonly keepHref: string;
  readonly basisFields: ReactNode;
}) {
  if (game === undefined || venue === undefined || venue.court === null) return null;
  // The team farther from the offered gym (its trip as placed is offer.longerTeamId's).
  const homeFarther = offer.homeTeamMiles >= offer.awayTeamMiles;
  const far = homeFarther ? game.homeTeamId : game.awayTeamId;
  const near = homeFarther ? game.awayTeamId : game.homeTeamId;
  // The drop (S-445): the long trip as placed, that team's drive there, the other's drive.
  const longerIsHome = offer.longerTeamId === game.homeTeamId;
  const savedFrom = longerIsHome ? offer.homeTeamMiles : offer.awayTeamMiles;
  const other = longerIsHome ? game.awayTeamId : game.homeTeamId;
  const otherMiles = longerIsHome ? offer.awayTeamMiles : offer.homeTeamMiles;
  return (
    <div className="travel-card travel-offer" data-gym-offer={game.id}>
      <p className="travel-row-name">
        {t('schedule.admin.generate.travel.offer.game', {
          home: name(game.homeTeamId),
          away: name(game.awayTeamId),
        })}
      </p>
      <p className="travel-row-help">
        {t('schedule.admin.generate.travel.offer.when', {
          when: game.when,
          miles: aboutMiles(t, offer.longerMiles),
          team: name(offer.longerTeamId),
        })}
      </p>
      <p>
        {t('schedule.admin.generate.travel.offer.body', {
          venue: venue.name,
          far: aboutMiles(t, homeFarther ? offer.homeTeamMiles : offer.awayTeamMiles),
          farTeam: name(far),
          near: aboutMiles(t, homeFarther ? offer.awayTeamMiles : offer.homeTeamMiles),
          nearTeam: name(near),
        })}
      </p>
      <p className="travel-row-help" data-gym-saving="">
        {t('schedule.admin.generate.travel.offer.saving', {
          team: name(offer.longerTeamId),
          from: String(roundedMiles(offer.longerMiles)),
          to: String(roundedMiles(savedFrom)),
          other: name(other),
          miles: aboutMiles(t, otherMiles),
        })}
      </p>
      <form action={saveGameAction} className="staff-buttons">
        {basisFields}
        <input type="hidden" name="gameId" value={game.id} />
        <input type="hidden" name="roundId" value={game.roundId ?? ''} />
        <input type="hidden" name="date" value={game.date} />
        <input type="hidden" name="time" value={game.time ?? ''} />
        <input type="hidden" name="place" value={`${venue.id}|${venue.court}`} />
        <input
          type="hidden"
          name="wasSlot"
          value={[game.roundId ?? '', game.date, game.time ?? '', game.place].join('~')}
        />
        <button type="submit" className="ui-button" data-kind="primary" data-play-there="">
          {t('schedule.admin.generate.travel.offer.play')}
        </button>
        <a className="ui-button" href={keepHref} data-keep-it="">
          {t('schedule.admin.generate.travel.offer.keep')}
        </a>
      </form>
    </div>
  );
}

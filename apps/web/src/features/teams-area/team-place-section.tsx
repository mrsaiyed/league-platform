// "Where the team is (staff only)" on a team's page (step 2.354, P7 §2.1, S-404, S-414;
// picture team-place-390.png): its home gym, a ZIP code or town, its school's place, or no
// place yet; what was found, and its nearest and farthest teams of the season with a rough
// time by car beside the miles. Drawn on the server into the page's one form kind (ListForm),
// so it adds no script of its own to the page; staff only, as the page is (teams.get_team).
import { aboutMiles, roughTimeByCar } from '@srleagues/site';
import { listVenues, type CommandContext, type TeamPlace, type TeamAway } from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import { webPorts } from '../../server/container.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine, type ListField } from '../list-forms/index.ts';
import { Section } from './parts.tsx';
import { saveTeamPlaceAction } from './team-place-action.ts';
import { placeChoiceOf, teamPlaceAnchor, type PlaceChoice } from './team-place-form.ts';

/** What was found, as one line, or why there is no place yet. */
function foundLine(
  place: TeamPlace,
  gymZip: string | null,
): { readonly found: boolean; readonly text: string } {
  if (place.from === 'venue' && place.homeVenueName !== null) {
    return {
      found: true,
      text: t('adminTeams.where.foundGym', { gym: place.homeVenueName, zip: gymZip ?? '' }),
    };
  }
  if (place.from === 'team' && place.own !== null) {
    return { found: true, text: t('adminTeams.where.found', { text: place.own.text }) };
  }
  if (place.from === 'club' && place.clubPlace !== null) {
    return {
      found: true,
      text: t('adminTeams.where.foundSchool', {
        text: place.clubPlace.text,
        school: place.clubName ?? '',
      }),
    };
  }
  return { found: false, text: t('adminTeams.where.noPlace') };
}

function Away({ kind, away }: { readonly kind: 'nearest' | 'farthest'; readonly away: TeamAway }) {
  return (
    <p data-place-away={kind}>
      <strong>{t(`adminTeams.where.${kind}`)}</strong>{' '}
      <span dir="auto">
        {t('adminTeams.where.away', {
          name: away.name,
          miles: aboutMiles(t, away.miles),
          time: roughTimeByCar(t, away.miles),
        })}
      </span>
    </p>
  );
}

export async function TeamPlaceSection({
  context,
  league,
  team,
  place,
  saved,
  permalink,
}: {
  readonly context: CommandContext;
  readonly league: string;
  readonly team: { readonly id: string; readonly name: string; readonly version: number };
  readonly place: TeamPlace;
  /** "Saved" is said beside the form once, after a save (the page's one-time notice). */
  readonly saved: boolean;
  /** The page's part this form is in, the answer's address with scripts off. */
  readonly permalink: string;
}) {
  // The league's venues not in the bin, for its home gym; someone who may not read the
  // schedule is offered none (the choice is still there for a team that has one).
  const listed = await listVenues(context, {}, (await webPorts()).scheduleAdmin.deps);
  const venues = listed.ok ? listed.value.filter((venue) => !venue.binned) : [];
  const choice = placeChoiceOf(place);
  // Each choice a card (picture team-place-390.png): the gym list inside the gym's card, the
  // typed place inside its own, what was found inside the card chosen now.
  const inside = (value: PlaceChoice, own: readonly string[]) =>
    value === choice ? [...own, 'found'] : own;
  const options: {
    readonly value: PlaceChoice;
    readonly label: string;
    readonly help?: string;
    readonly inside: readonly string[];
  }[] = [
    {
      value: 'gym',
      label: t('adminTeams.where.gym'),
      inside: inside('gym', [venues.length === 0 ? 'noGyms' : 'homeVenueId']),
    },
    {
      value: 'place',
      label: t('adminTeams.where.place'),
      help: t('adminTeams.where.placeChoiceHelp'),
      inside: inside('place', ['place']),
    },
    // A team in a school is offered its school's place and "No place yet" too (step 2.364,
    // S-450); a team in no school, "No place yet" only.
    ...(place.clubId === null
      ? []
      : [
          {
            value: 'school' as const,
            label: t('adminTeams.where.school'),
            help: t('adminTeams.where.schoolHelp', { school: place.clubName ?? '' }),
            inside: inside('school', []),
          },
        ]),
    {
      value: 'none',
      label: t('adminTeams.where.none'),
      help: t('adminTeams.where.noneHelp'),
      inside: inside('none', []),
    },
  ];
  const gym = venues.find((venue) => venue.id === place.homeVenueId);
  const found = foundLine(place, gym?.postalCode ?? null);
  // A home gym with no ZIP code yet: the team falls back, and the admin is told where to fix it.
  const gymWithoutPlace =
    place.homeVenueId !== null && !place.homeVenueBinned && place.from !== 'venue'
      ? place.homeVenueName
      : null;
  const fields: ListField[] = [
    {
      kind: 'choice',
      name: 'where',
      label: t('adminTeams.where.choice'),
      value: choice,
      options,
      cards: true,
    },
    venues.length === 0
      ? {
          kind: 'note',
          name: 'noGyms',
          content: <p className="staff-quiet">{t('adminTeams.where.noGyms')}</p>,
        }
      : {
          kind: 'select',
          name: 'homeVenueId',
          label: t('adminTeams.where.gymField'),
          value: place.homeVenueBinned ? '' : (place.homeVenueId ?? ''),
          required: false,
          options: [
            { value: '', label: t('adminTeams.where.gymNone') },
            ...venues.map((venue) => ({ value: venue.id, label: venue.name })),
          ],
        },
    {
      kind: 'text',
      name: 'place',
      label: t('adminTeams.where.placeField'),
      value: place.own?.text ?? '',
      maxLength: 80,
      help: t('adminTeams.where.placeHelp'),
    },
    {
      kind: 'note',
      name: 'found',
      content: (
        <div className="team-place-found">
          <p data-place-kept="" data-found={found.found ? 'yes' : 'no'} dir="auto">
            {found.found ? '✓ ' : ''}
            {found.text}
          </p>
          {gymWithoutPlace === null ? null : (
            <p className="staff-quiet" dir="auto">
              {t('adminTeams.where.gymNoPlace', { gym: gymWithoutPlace })}
            </p>
          )}
        </div>
      ),
    },
    {
      kind: 'note',
      name: 'distances',
      content: (
        <div className="team-place-found" data-team-place={team.id}>
          {!found.found ? null : place.nearest === null || place.farthest === null ? (
            <p className="staff-quiet">{t('adminTeams.where.noOthers')}</p>
          ) : (
            <div className="places-card staff-panel" data-place-distances="">
              <Away kind="nearest" away={place.nearest} />
              <Away kind="farthest" away={place.farthest} />
            </div>
          )}
          <p className="staff-quiet">
            {t('adminTeams.where.about')} {t('travel.straightLine')} {t('travel.roughNote')}
          </p>
        </div>
      ),
    },
  ];
  return (
    <Section title={t('adminTeams.where.title')} id={teamPlaceAnchor}>
      <p>
        <span className="ui-badge">{t('adminTeams.where.staffOnly')}</span>
      </p>
      {saved ? (
        <SaidLine kind="saved">{t('adminTeams.where.saved', { name: team.name })}</SaidLine>
      ) : null}
      <ListForm
        action={saveTeamPlaceAction}
        permalink={`${permalink}#${teamPlaceAnchor}`}
        hidden={{
          league,
          team: team.id,
          version: String(team.version),
          keptPlace: place.own?.text ?? '',
          [requestTokenField]: randomUUID(),
        }}
        fields={fields}
        button={t('adminTeams.where.submit')}
        label={t('adminTeams.where.title')}
        name="team-place"
      />
    </Section>
  );
}

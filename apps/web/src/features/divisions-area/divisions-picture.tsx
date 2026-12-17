// The dot picture on Season → Divisions (step 2.357; design §7, T-1099): plain SVG drawn on
// the server, no map, no outside request. Its label says what it shows, and the same facts
// are in the lists beside it, so a screen reader loses nothing. Staff only (S-405).
import { roughTimeNote, straightLineNote } from '@srleagues/contracts';
import { t } from '../../server/messages.ts';
import type { DotPicture } from './dot-picture.ts';

export function DivisionsPicture({
  picture,
  legend,
}: {
  readonly picture: DotPicture | null;
  /** Each division with its color, in the page's order. */
  readonly legend: readonly {
    readonly id: string;
    readonly name: string;
    readonly color: string;
  }[];
}) {
  return (
    <section className="staff-panel admin-divisions-picture" aria-labelledby="dots-title">
      <h2 id="dots-title">
        {t('adminDivisions.picture.title')}{' '}
        <span className="admin-suggest-staff">{t('adminDivisions.picture.staffOnly')}</span>
      </h2>
      {picture === null ? null : (
        <>
          <svg
            className="admin-dots"
            data-dot-picture=""
            role="img"
            aria-labelledby="dots-label"
            viewBox={`0 0 ${picture.width} ${picture.height}`}
            width="100%"
          >
            <title id="dots-label">
              {t('adminDivisions.picture.label', { count: String(picture.dots.length) })}
            </title>
            {picture.dots.map((dot) => (
              <g key={dot.teamId} data-dot={dot.teamId} data-dot-color={dot.color}>
                <circle cx={dot.x} cy={dot.y} r={picture.radius} fill={dot.color} />
                <text
                  x={dot.x}
                  y={dot.y}
                  dy="0.35em"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="9"
                  fontWeight="700"
                >
                  {dot.initials}
                </text>
              </g>
            ))}
            <g data-dot-bar="">
              <line
                x1={picture.bar.x}
                y1={picture.bar.y}
                x2={picture.bar.x + picture.bar.length}
                y2={picture.bar.y}
                stroke="currentColor"
                strokeWidth="2"
              />
              <text
                x={picture.bar.x + picture.bar.length + 6}
                y={picture.bar.y}
                dy="0.35em"
                fontSize="10"
                fill="currentColor"
              >
                {t('adminDivisions.picture.bar')}
              </text>
            </g>
          </svg>
          <ul className="admin-dots-key">
            {legend.map((division) => (
              <li key={division.id} dir="auto">
                <span
                  className="admin-dots-swatch"
                  style={{ background: division.color }}
                  aria-hidden="true"
                />{' '}
                {division.name}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="staff-quiet" data-travel-note="">
        {straightLineNote} {roughTimeNote}
      </p>
    </section>
  );
}

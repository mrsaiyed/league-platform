// The top of Admin → Schedule: the page's head (its title, one line of what it is for and,
// at the top right, what it lets you do), then the season's name, then what the page puts
// under them (step 2.160; drawn by step 2.103). The season picker above it is the admin
// frame's, on every screen (step 2.129, admin-season-picker.tsx).
import { PageHead } from '@srleagues/ui';
import type { ReactNode } from 'react';
import { t } from '../../server/messages.ts';
import type { ScheduleSeason } from '../../server/schedule-admin.ts';

export function ScheduleHeading({
  season,
  actions,
  children,
}: {
  readonly season: ScheduleSeason;
  /** What the page lets you do, at the top right of its head. */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
}) {
  return (
    <>
      <PageHead title={t('schedule.admin.title')} sub={t('schedule.admin.intro')}>
        {actions}
      </PageHead>
      <div className="admin-schedule-season">
        <p className="staff-quiet">{t('schedule.admin.seasonName', { name: season.name })}</p>
      </div>
      {children}
    </>
  );
}

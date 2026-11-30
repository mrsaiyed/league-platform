// A box score column's name, in full and short (step 2.186). The statistics pages name the
// statistics they show; a grid can also hold 2-pointers made (a tracked game's), which they
// do not, and the admin's legend said "fg2 fg2". Named here from the game page's words.
import { t } from '../../server/messages.ts';
import { statLabel } from '../stats-pages/index.ts';

export function columnLabel(key: string): { readonly full: string; readonly short: string } {
  return key === 'fg2'
    ? { full: t('game.col.fg2'), short: t('game.col.fg2.short') }
    : statLabel(key);
}

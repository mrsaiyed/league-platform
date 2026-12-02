// A problem or a warning of the fixture import with its row (step 2.171): a sentence that
// already begins with its own "Row 2:" is shown as it is, so the row is not said twice.
import { t } from '../../server/messages.ts';

export function rowLine(row: number, message: string): string {
  const prefix = t('admin.import.problemRow', { row, message: '' }).trim();
  return message.startsWith(prefix) ? message : t('admin.import.problemRow', { row, message });
}

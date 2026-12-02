// What every staff action on a league is given (step 2.136): the league's short name as
// typed, compared exactly with the league the action runs in, and our staff's reason
// (S-270, T-77), trimmed, 1 to 1000 characters, as the security log keeps it.
import { z } from 'zod';

export const staffReason = z.string().trim().min(1).max(1000);

export const staffActionInput = z.object({
  typedSlug: z.string().min(1).max(100),
  reason: staffReason,
});

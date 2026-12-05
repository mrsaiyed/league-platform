// The admin's frame is drawn here for a refusal inside an admin that is open to the person
// (forbidden-screen.tsx), so this screen brings the frame's stylesheet with it. Next.js attaches it to
// this screen alone: it is loaded only when the refusal is drawn, never by a public page.
import './[league]/admin/staff.css';
import { ForbiddenScreen } from './forbidden-screen.tsx';

/** "You do not have access" (U-6): forbidden-screen.tsx, with the admin's stylesheet. */
export default ForbiddenScreen;

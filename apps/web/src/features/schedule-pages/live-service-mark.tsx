// The real service's Realtime address and public key, written into a page that shows the
// Live marker (the home and schedule pages) or a live game (its page, step 2.116) only where the web app runs on the real
// service (step 2.124, T-991; read on the device by live-updates' live-service-on-page.ts). Elsewhere it
// draws nothing, and the page listens to the app's own local hub or asks again every 5 s.
import { webPorts } from '../../server/container.ts';
import { liveServiceMarkId } from '../live-updates/index.ts';

/** The mark itself, for the service given; nothing when there is none. */
export function LiveServiceMarkOf({
  service,
}: {
  readonly service: { readonly url: string; readonly publishableKey: string } | null;
}) {
  if (service === null) return null;
  return (
    <div hidden id={liveServiceMarkId} data-url={service.url} data-key={service.publishableKey} />
  );
}

/** The mark as this server's ports say: the real service's, or nothing. */
export async function LiveServiceMark() {
  return <LiveServiceMarkOf service={(await webPorts()).liveListening} />;
}

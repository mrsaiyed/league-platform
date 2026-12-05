'use client';
// The "your team" marks of a league's public pages (step 2.168; U-5, T-95), drawn on this
// device only once the page's one private read has answered (my-team-read.ts). The page as
// it arrives holds no trace of them, so it is the same for everyone. With scripts off there
// are none, and the account menu's "My team" is the way to the team.
import { Emblem } from '@srleagues/ui';
import { useEffect, useState, type ReactNode } from 'react';
import {
  offersDeviceChoice,
  pageMyTeam,
  yoursLine,
  type MyTeamHeard,
  type SharedMyTeam,
} from './my-team-read.ts';

/**
 * What the read said for this page's address: undefined until it answers, null when it
 * failed.
 */
export function useMyTeam(
  address: string,
  shared: SharedMyTeam = pageMyTeam,
): MyTeamHeard | undefined {
  const [reply, setReply] = useState<MyTeamHeard | undefined>(undefined);
  useEffect(() => shared.ask(address, setReply), [address, shared]);
  return reply;
}

/**
 * Under a team's title. To a signed-in member on their own team's page, of the current season: "This is your team.",
 * with "The league opens here for you." where the league opens on it for them. To a member
 * with a team here, no "Make this my team" on any team's page: their own team is where the
 * league opens for them whatever this device chose. To everyone else, the page as it came
 * (`children`: the device's choice, where the league offers it), once the read has answered
 * or failed. Until then the choice is in the page but not shown where scripts run
 * (`.team-mine-wait`), so a coach never sees it flash on their own team's page; with
 * scripts off it is shown as it always was.
 */
export function TeamMine({
  address,
  slug,
  isCurrent,
  children,
  clear,
}: {
  /** The read's address (leagueApiUrl). */
  readonly address: string;
  readonly slug: string;
  /** Whether the page is of the current season: only there is a team said to be theirs. */
  readonly isCurrent: boolean;
  /** The device's choice to make: "Make this my team". */
  readonly children?: ReactNode;
  /**
   * The device's choice to undo, "Stop using this as my team" (step 2.176 part 2, S-348):
   * shown in place of `children` where the read says this device chose this team; with
   * scripts off, or when the read failed, both are shown, since the page reads no cookie.
   */
  readonly clear?: ReactNode;
}) {
  const shows = teamMineShows(useMyTeam(address), slug, isCurrent);
  if (shows === 'waiting') {
    return (
      <div className="team-mine-wait">
        {children}
        {clear}
      </div>
    );
  }
  if (shows === 'choice') return children;
  if (shows === 'undo') return clear;
  if (shows === 'both') {
    return (
      <>
        {children}
        {clear}
      </>
    );
  }
  if (shows === 'nothing') return null;
  return (
    <div className="team-mine" data-yours="">
      <p>{shows.line}</p>
    </div>
  );
}

/**
 * What TeamMine draws for what the read said (undefined while it has not answered, null
 * when it failed): the member's line, the device's choice, the choice kept unseen while
 * the read is out ('waiting'), or nothing.
 */
export function teamMineShows(
  reply: MyTeamHeard | undefined,
  slug: string,
  isCurrent: boolean,
): 'waiting' | 'choice' | 'undo' | 'both' | 'nothing' | { readonly line: string } {
  if (reply === undefined) return 'waiting';
  // A read that failed cannot say which this device chose: both, as with scripts off.
  if (reply === null) return 'both';
  const line = yoursLine(reply, slug, isCurrent);
  if (line !== null) return { line };
  if (!offersDeviceChoice(reply)) return 'nothing';
  // With no team of their own, `marked` holds the team this device chose (my-team-endpoint.ts).
  return reply.marked.some((team) => team.slug === slug) ? 'undo' : 'choice';
}

/** On a team's card in the Teams list: "Your team", on the person's own or the chosen one. */
export function TeamMark({ address, slug }: { readonly address: string; readonly slug: string }) {
  const reply = useMyTeam(address);
  if (reply?.words === undefined || !reply.marked.some((team) => team.slug === slug)) {
    return null;
  }
  return (
    <p data-your-team="">
      <span className="ui-badge">{reply.words.mark}</span>
    </p>
  );
}

/**
 * On the league home, at the top of its column: "Your team" and the way to it, one tap.
 * Where `follow` (the address did not ask to stay on the home, start=league) and the read
 * names where the league opens for this person or device (U-5), it sends them there in
 * place of the home, as the server's redirect did before step 2.176 part 3 (T-997), so the
 * home page is the same for everyone. With scripts off the page's "My team" link is the way.
 */
export function YourTeamLine({
  address,
  follow = false,
}: {
  readonly address: string;
  readonly follow?: boolean;
}) {
  const reply = useMyTeam(address);
  const opensOn = follow ? (reply?.opensOn ?? null) : null;
  useEffect(() => {
    if (opensOn !== null) window.location.replace(opensOn);
  }, [opensOn]);
  if (reply?.words === undefined || reply.marked.length === 0) return null;
  const { mark } = reply.words;
  return (
    <div className="team-mine" data-your-team="">
      <span className="ui-badge">{mark}</span>
      {reply.marked.map((team) => (
        <a key={team.slug} className="team-mine-way" href={team.href} dir="auto">
          <Emblem name={team.name} color={team.color} logo={team.logo ?? null} />
          <span>{team.name}</span>
        </a>
      ))}
    </div>
  );
}

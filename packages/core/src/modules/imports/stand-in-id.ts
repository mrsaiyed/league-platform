// The id a player of the side kept as a team plays under here (step 2.233, T-770): made
// from the platform game's id, the side and the order the player first plays in that
// game's actions, so a rerun of the transfer gives every player the same one, and it says
// nothing of who they are: not the tracker's id, not a name, not a number. It is no
// person's id, and the door takes it only on that side of a game brought in so.
const seeds = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b] as const;

/** FNV-1a over the text from a seed, as 8 hex digits. */
function hash(text: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** The stand-in of the `order`th player (from 0) of a side in a game: a version-8 UUID. */
export function standInId(gameId: string, side: 'home' | 'away', order: number): string {
  const text = `stand-in|${gameId.toLowerCase()}|${side}|${order}`;
  const hex = seeds.map((seed) => hash(text, seed)).join('');
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

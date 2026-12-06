// The made-up Faraj-shaped export (step 2.300 part a): every team and person invented (T-201),
// in the old site's table shape. Shared by shoot.mjs (pictures) and walk.mjs (step 2.337).
// ---- The made-up data, in the old site's table shape -------------------------------------
const D = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const seasons = [
  {
    id: D(1),
    slug: 'practice1',
    label: 'Practice Season 1',
    is_current: false,
    current_week: 6,
    total_weeks: 6,
    created_at: '2025-09-01T00:00:00+00:00',
  },
  {
    id: D(2),
    slug: 'practice2',
    label: 'Practice Season 2',
    is_current: true,
    current_week: 6,
    total_weeks: 6,
    created_at: '2026-09-01T00:00:00+00:00',
  },
];
const teamNames = [
  'Lakeside Owls',
  'Hilltop Foxes',
  'Riverside Hawks',
  'Harbor Lynx',
  'Meadow Bison',
  'Canyon Wolves',
];
const firsts =
  'Ari Bram Cato Dov Eli Fen Gil Hal Ivo Jory Kip Lem Milo Nils Oren Pim Quill Rafe Sol Tam Ulf Vik Wes Xan Yuri Zev Abe Bex Cal Dax'.split(
    ' ',
  );
const lasts = ['Madeup', 'Sample', 'Invented', 'Example', 'Testwell', 'Notreal'];
const people = firsts.map((first, i) => ({
  id: `person-${i + 1}`,
  name: `${first} ${lasts[i % lasts.length]}`,
}));
const franchises = teamNames.map((_, t) => ({ id: D(90 + t) }));
const teams = [];
const players = [];
const rosters = [];
const games = [];
const gameStats = [];
const awards = [];
let next = 100;
const points = {
  id: D(51),
  name: 'Points',
  slug: 'points',
  unit: null,
  sort_order: 1,
  scope: 'game',
};
// Each team: five players; the first is the captain. Seasons share the same people.
for (const season of seasons) {
  const s = season.id === D(1) ? 0 : 1;
  teamNames.forEach((name, t) => {
    const team = {
      id: D(next++),
      season_id: season.id,
      franchise_id: franchises[t].id,
      name,
      conference: t < 3 ? 'North' : 'South',
      captain: people[t * 5].name,
      sort_order: t + 1,
    };
    teams.push(team);
    for (let k = 0; k < 5; k += 1) {
      const person = people[t * 5 + k];
      const player = {
        id: D(next++),
        season_id: season.id,
        name: person.name,
        jersey_number: (t * 7 + k * 3 + s) % 40,
        person_id: person.id,
      };
      players.push(player);
      rosters.push({ player_id: player.id, team_id: team.id, sort_order: k + 1 });
    }
  });
}
const seasonTeams = (sid) => teams.filter((t) => t.season_id === sid);
const teamPlayers = (tid) =>
  rosters.filter((r) => r.team_id === tid).map((r) => players.find((p) => p.id === r.player_id));
// A made-up but steady score: no randomness, so pictures are the same on every run.
const score = (a, b, week, s) => 38 + ((a * 13 + b * 7 + week * 5 + s * 3) % 25);
function addGame(season, week, index, home, away, day) {
  const s = season.id === D(1) ? 0 : 1;
  const hs = score(teamNames.indexOf(home.name), teamNames.indexOf(away.name), week, s);
  let as = score(teamNames.indexOf(away.name), teamNames.indexOf(home.name), week + 1, s);
  if (as === hs) as += 2;
  const game = {
    id: D(next++),
    season_id: season.id,
    week,
    game_index: index,
    home_team_id: home.id,
    away_team_id: away.id,
    scheduled_at: `${day}T${17 + index}:00:00+00:00`,
    forfeit_team_id: null,
    status: 'final',
    clock_running: false,
    home_score: hs,
    away_score: as,
  };
  games.push(game);
  for (const [team, total] of [
    [home, hs],
    [away, as],
  ]) {
    const five = teamPlayers(team.id);
    const shares = [0.3, 0.25, 0.2, 0.15];
    let left = total;
    five.forEach((p, k) => {
      const value = k < 4 ? Math.round(total * shares[k]) : left;
      left -= k < 4 ? value : 0;
      gameStats.push({
        game_id: game.id,
        player_id: p.id,
        stat_definition_id: points.id,
        value,
        team_id: team.id,
      });
    });
  }
  return game;
}
const winner = (g, home, away) => (g.home_score > g.away_score ? home : away);
// Five regular weeks (each team meets the other five once), then the playoff week: two
// semifinals (games 1 and 2) and the final (game 3), as the old site draws its bracket.
const pairings = [
  [
    [0, 5],
    [1, 4],
    [2, 3],
  ],
  [
    [0, 4],
    [5, 3],
    [1, 2],
  ],
  [
    [0, 3],
    [4, 2],
    [5, 1],
  ],
  [
    [0, 2],
    [3, 1],
    [4, 5],
  ],
  [
    [0, 1],
    [2, 5],
    [3, 4],
  ],
];
const seasonWeeks = {};
for (const season of seasons) {
  const list = seasonTeams(season.id);
  const year = season.id === D(1) ? 2025 : 2026;
  const day = (week) => new Date(Date.UTC(year, 9, 3 + (week - 1) * 7)).toISOString().slice(0, 10);
  pairings.forEach((week, w) =>
    week.forEach(([a, b], g) => addGame(season, w + 1, g + 1, list[a], list[b], day(w + 1))),
  );
  // The playoff seeds, from the regular season only.
  const wins = new Map(list.map((t) => [t.id, 0]));
  for (const g of games.filter((x) => x.season_id === season.id)) {
    const w = g.home_score > g.away_score ? g.home_team_id : g.away_team_id;
    wins.set(w, wins.get(w) + 1);
  }
  const seeds = [...list].sort((a, b) => wins.get(b.id) - wins.get(a.id));
  const semi1 = addGame(season, 6, 1, seeds[0], seeds[3], day(6));
  const semi2 = addGame(season, 6, 2, seeds[1], seeds[2], day(6));
  const f1 = winner(semi1, seeds[0], seeds[3]);
  const f2 = winner(semi2, seeds[1], seeds[2]);
  const final = addGame(season, 6, 3, f1, f2, day(6));
  const champion = winner(final, f1, f2);
  seasonWeeks[season.id] = { champion };
  // Weekly awards: three players of the match and a good-character award per week; the
  // champion, the MVP and the scoring leader on the last week's row, as the old site keeps
  // them.
  for (let week = 1; week <= 6; week += 1) {
    const pick = (k) => people[(week * 7 + k * 11 + (season.id === D(1) ? 3 : 0)) % 30].name;
    awards.push({
      id: D(next++),
      season_id: season.id,
      week,
      akhlaq: pick(0),
      motm1: pick(1),
      motm2: pick(2),
      motm3: pick(3),
      ...(week === 6
        ? {
            champ: champion.name,
            mvp: teamPlayers(champion.id)[1].name,
            scoring: teamPlayers(seeds[0].id)[0].name,
          }
        : {}),
    });
  }
}
const current = seasons[1];
const contentBlocks = [
  { key: 'hero_badge', value: 'Practice Season 2 · Made-up data', season_id: current.id },
  {
    key: 'conferences_layout',
    value: JSON.stringify({
      conferences: [
        { id: 'North', name: 'North', sort_order: 0 },
        { id: 'South', name: 'South', sort_order: 1 },
      ],
    }),
    season_id: null,
  },
  ...seasons.flatMap((season) => [
    { key: 'playoffs_by_week', value: JSON.stringify({ 6: true }), season_id: season.id },
    {
      key: 'playoffs_mvp',
      value: teamPlayers(seasonWeeks[season.id].champion.id)[0].name,
      season_id: season.id,
    },
    { key: 'dpoy', value: people[season.id === D(1) ? 12 : 17].name, season_id: season.id },
  ]),
];
const sponsors = [
  {
    id: D(81),
    season_id: current.id,
    type: 'title',
    name: 'Made-up Bakery',
    label: 'Title sponsor',
  },
];
const tables = {
  seasons,
  teams,
  players,
  rosters,
  games,
  game_stat_values: gameStats,
  awards,
  stat_definitions: [points],
  player_stat_values: [],
  sponsors,
  media_items: [],
  media_slots: [],
  content_blocks: contentBlocks,
  game_logs: [],
};

export { tables, people, franchises };

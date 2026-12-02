// English interface text (T-187), one part of `en`, which ../en.ts joins:
// Scheduling's refusals and errors.
// Keys in alphabetical order: a new key goes in its place, never at the end (step 2.188).
// A comment above a key is about that key or, from before the split, about the keys
// that followed it in the one file there was.
export const enErrorScheduling = {
  'error.scheduling.add_draft_game.change-refused':
    'That change cannot be made to the schedule as it stands.',
  // Why a schedule draft edit was refused (T-187).
  'error.scheduling.add_draft_game.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.add_draft_game.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.add_draft_game.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.add_draft_game.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.add_draft_game.season-not-found': 'That season is not there.',
  'error.scheduling.add_draft_game.team-left':
    'One of those teams has left the league, so no new game is made for it.',
  'error.scheduling.add_draft_game.unknown-court': 'That court is not at the chosen venue.',
  'error.scheduling.add_draft_game.unknown-team':
    'One of those teams is not a team of this season.',
  'error.scheduling.add_draft_game.unknown-venue': 'That venue is not there.',
  'error.scheduling.add_draft_round.change-refused':
    'That {word:round} cannot be added to the schedule as it stands.',
  'error.scheduling.add_draft_round.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.add_draft_round.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.add_draft_round.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.add_draft_round.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.add_draft_round.season-not-found': 'That season is not there.',
  'error.scheduling.change_draft_round_date.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.change_draft_round_date.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.change_draft_round_date.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.change_draft_round_date.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.change_draft_round_date.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.change_draft_round_date.season-not-found': 'That season is not there.',
  'error.scheduling.discard_schedule_draft.changed-since-read':
    'Someone else changed the schedule draft since you opened it, so it was not discarded. Reload it to see their changes.',
  'error.scheduling.discard_schedule_draft.draft-not-found':
    'There is no schedule draft to discard.',
  'error.scheduling.discard_schedule_draft.season-not-found': 'That season is not there.',
  'error.scheduling.generate_schedule.change-refused':
    'The generated schedule did not fit the draft. This is our fault, not yours: generate again, or tell us if it keeps happening.',
  'error.scheduling.generate_schedule.draft-changed':
    'The schedule was changed while it was being made: generate again.',
  'error.scheduling.generate_schedule.draft-too-large':
    'The schedule draft has grown too large to hold a new schedule. Publish it or discard it, then generate again.',
  'error.scheduling.generate_schedule.duplicate-team':
    'The same team is listed twice. Take one out and generate again.',
  'error.scheduling.generate_schedule.empty-court-name':
    'A court has no name. Name it in Venues, then generate again.',
  'error.scheduling.generate_schedule.game-played-meanwhile':
    'A game started while the schedule was being made, so it was not changed: generate again.',
  'error.scheduling.generate_schedule.invalid-arrangement':
    'That arrangement number cannot be used. Generate again for a new one.',
  'error.scheduling.generate_schedule.invalid-date':
    'One of the dates is not a real date. Check the first and last dates and the dates to skip.',
  'error.scheduling.generate_schedule.invalid-games-per-team':
    'That many games per team is not possible: choose a whole number from 1 to 200, or fewer games for so few teams.',
  'error.scheduling.generate_schedule.invalid-playing-day':
    'One of the days to play is not a day of the week. Choose the days again.',
  'error.scheduling.generate_schedule.invalid-time':
    'One of the times is not a time of day. Choose the times again.',
  'error.scheduling.generate_schedule.invalid-times-each-pair':
    'Each team can play each other team from 1 to 20 times. Choose a number in that range.',
  'error.scheduling.generate_schedule.no-courts':
    'There is nowhere to play. Add a venue and its courts, then choose at least one court.',
  'error.scheduling.generate_schedule.no-playing-days':
    'Choose at least one day of the week to play on.',
  'error.scheduling.generate_schedule.no-times':
    'Choose at least one time to play at on those days.',
  'error.scheduling.generate_schedule.revision-out-of-date':
    'The schedule was published while it was being generated. Open the draft again and generate again.',
  'error.scheduling.generate_schedule.round-in-use':
    'A {word:round} holds a game with no date yet, so the new schedule cannot replace it. Give that game a date or move it, then generate again.',
  'error.scheduling.generate_schedule.season-ends-before-it-starts':
    'The last date is before the first date. Swap them or choose new dates.',
  'error.scheduling.generate_schedule.season-too-long':
    'The season is longer than two years. Choose a shorter span of dates.',
  'error.scheduling.generate_schedule.too-few-teams':
    'There are not enough teams to make games: each group that plays each other needs at least two teams.',
  'error.scheduling.generate_schedule.unknown-locked-game':
    'A game you locked is no longer in the draft. Unlock it and generate again.',
  'error.scheduling.get_schedule_draft.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.get_schedule_draft.season-not-found': 'That season is not there.',
  'error.scheduling.move_draft_game.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.move_draft_game.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.move_draft_game.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.move_draft_game.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.move_draft_game.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.move_draft_game.season-not-found': 'That season is not there.',
  'error.scheduling.move_draft_game.unknown-court': 'That court is not at the chosen venue.',
  'error.scheduling.move_draft_game.unknown-venue': 'That venue is not there.',
  'error.scheduling.move_draft_games.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.move_draft_games.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.move_draft_games.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before moving more games.',
  'error.scheduling.move_draft_games.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.move_draft_games.game-court-gone':
    'A game ticked was given a court that is not at its venue, so no game was moved.',
  'error.scheduling.move_draft_games.game-not-scheduled':
    'A game ticked is no longer scheduled (it was postponed, cancelled or played since), so no game was moved.',
  'error.scheduling.move_draft_games.game-venue-gone':
    'A game ticked was given a venue that is not there, so no game was moved.',
  'error.scheduling.move_draft_games.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.move_draft_games.season-not-found': 'That season is not there.',
  'error.scheduling.move_draft_games.unknown-court': 'That court is not at the chosen venue.',
  'error.scheduling.move_draft_games.unknown-venue': 'That venue is not there.',
  'error.scheduling.preview_schedule_publish.draft-not-found':
    'There is no schedule draft to publish.',
  'error.scheduling.preview_schedule_publish.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.preview_schedule_publish.season-not-found': 'That season is not there.',
  'error.scheduling.publish_schedule.change-no-longer-fits':
    'Some edits in the draft no longer fit the schedule (a game they name is gone). Fix or discard the draft.',
  'error.scheduling.publish_schedule.changed-since-read':
    'Someone else changed or published the schedule draft since you opened it. Reload it to see the latest.',
  'error.scheduling.publish_schedule.draft-not-found': 'There is no schedule draft to publish.',
  'error.scheduling.publish_schedule.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.publish_schedule.game-already-started':
    'The draft changes a game that is already live or has a final result. Games like that are corrected, not moved or removed.',
  'error.scheduling.publish_schedule.game-cannot-be-removed':
    'The draft removes a game that has been scored, which cannot be removed.',
  'error.scheduling.publish_schedule.game-id-taken':
    'A game the draft adds already exists (it may be in the bin or have no date).',
  'error.scheduling.publish_schedule.game-without-time':
    'A game in the draft has no time yet. Give every added or moved game a time before publishing.',
  'error.scheduling.publish_schedule.nothing-to-publish':
    'The draft changes nothing in the published schedule, so there is nothing to publish.',
  'error.scheduling.publish_schedule.revision-out-of-date':
    'The schedule was published since this draft was started. Discard the draft and start again from the published schedule.',
  'error.scheduling.publish_schedule.round-cannot-be-updated':
    'A {word:round} the draft renames or re-dates is no longer in this season. Discard the draft and start again.',
  // Why publishing the schedule, or previewing it, was refused (P7 §4.4, T-187).
  'error.scheduling.publish_schedule.season-not-found': 'That season is not there.',
  'error.scheduling.publish_schedule.team-left':
    'A game new in the draft is for a team that has left the league, so the draft cannot be published. Remove the game from the draft, or undo “Left the league” on the team’s page.',
  'error.scheduling.publish_schedule.unknown-court':
    'A game in the draft names a court that is not at its venue.',
  'error.scheduling.publish_schedule.unknown-team':
    'A game in the draft names a team that is no longer in this season.',
  'error.scheduling.publish_schedule.unknown-venue':
    'A game in the draft names a venue that is no longer there.',
  'error.scheduling.put_back_draft_game.change-refused':
    'That game is not removed in the draft, so there is nothing to put back.',
  'error.scheduling.put_back_draft_game.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.put_back_draft_game.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.put_back_draft_game.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.put_back_draft_game.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.put_back_draft_game.season-not-found': 'That season is not there.',
  'error.scheduling.put_back_draft_game.team-left':
    'That game is new to the schedule and one of its teams has left the league, so it is not put back.',
  'error.scheduling.put_back_draft_round.change-refused':
    'That {word:round} cannot be put back in the schedule as it stands.',
  'error.scheduling.put_back_draft_round.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.put_back_draft_round.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.put_back_draft_round.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.put_back_draft_round.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.put_back_draft_round.season-not-found': 'That season is not there.',
  'error.scheduling.remove_draft_game.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.remove_draft_game.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.remove_draft_game.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.remove_draft_game.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.remove_draft_game.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.remove_draft_game.season-not-found': 'That season is not there.',
  'error.scheduling.remove_draft_round.change-refused':
    'That {word:round} cannot be removed from the schedule as it stands.',
  'error.scheduling.remove_draft_round.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.remove_draft_round.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.remove_draft_round.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.remove_draft_round.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.remove_draft_round.round-in-use':
    'A game with no date yet is still in this {word:round}, so it cannot be removed.',
  'error.scheduling.remove_draft_round.season-not-found': 'That season is not there.',
  'error.scheduling.rename_draft_round.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.rename_draft_round.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.rename_draft_round.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.rename_draft_round.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.rename_draft_round.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.rename_draft_round.season-not-found': 'That season is not there.',
  'error.scheduling.set_draft_recording.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.set_draft_recording.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.set_draft_recording.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.set_draft_recording.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.set_draft_recording.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.set_draft_recording.season-not-found': 'That season is not there.',
  'error.scheduling.start_schedule_generation.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it, then generate again.',
  'error.scheduling.start_schedule_generation.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it, then generate again.',
  'error.scheduling.start_schedule_generation.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.start_schedule_generation.invalid-time':
    'One of the start times cannot be read. Write each as 6:00 PM or 18:00, then generate again.',
  'error.scheduling.start_schedule_generation.no-account': 'Sign in to generate a schedule.',
  'error.scheduling.start_schedule_generation.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft or open it again, then generate.',
  'error.scheduling.start_schedule_generation.season-not-found': 'That season is not there.',
  'error.scheduling.start_schedule_generation.team-left':
    'A team you chose has left the league. Take it out and generate again.',
  'error.scheduling.start_schedule_generation.too-few-teams':
    'A schedule needs at least two teams in the season. Add teams first, then generate.',
  'error.scheduling.start_schedule_generation.unknown-court':
    'A court you chose is not at its venue any more. Choose the courts again.',
  'error.scheduling.start_schedule_generation.unknown-locked-game':
    'A game you locked is no longer in the draft. Unlock it and generate again.',
  'error.scheduling.start_schedule_generation.unknown-team':
    'A team you chose is not in this season. Choose the teams again.',
  'error.scheduling.start_schedule_generation.unknown-venue':
    'A venue you chose is in the bin or not there. Choose the courts again.',
  'error.scheduling.swap_draft_games.change-refused':
    'That change cannot be made to the schedule as it stands.',
  'error.scheduling.swap_draft_games.changed-since-read':
    'Someone else changed the schedule draft since you opened it. Reload it to see their changes.',
  'error.scheduling.swap_draft_games.draft-too-large':
    'The schedule draft has grown too large. Publish it or discard it before adding more.',
  'error.scheduling.swap_draft_games.draft-unreadable':
    'The saved schedule draft cannot be read. Discard it and start again.',
  'error.scheduling.swap_draft_games.revision-out-of-date':
    'The schedule was published since you opened it. Discard this draft and start again from the published schedule.',
  'error.scheduling.swap_draft_games.season-not-found': 'That season is not there.',
} as const;

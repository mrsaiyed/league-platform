// The two-league harness's cases for a form's one-time answers (step 2.251, T-986): its five
// queries, run in one league against the other's. Each league holds a notice under the
// same holder (the two-league seed), naming its own team; another league must find, take
// and change none of the target's. Imported by isolation-cases.test-helper.ts.
import {
  claimFormAnswer,
  dropFormAnswer,
  finishFormAnswer,
  leaveFormNotice,
  takeFormNotice,
} from '../queries/index.ts';
import { sweepFormAnswers } from '../queries/sweep-form-answers.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

const seeded = 'seed-notice-holder';
const request = 'seed-request';
const claim = '01900000-0000-4000-8000-000000000251';

registerIsolationCase({
  subject: takeFormNotice,
  name: "take the target's notice, said at the target's team",
  run: (scope, target) => takeFormNotice(scope, seeded, 'teams', target.teamId),
});

registerIsolationCase({
  subject: leaveFormNotice,
  name: "leave a notice in place of the target's own",
  run: (scope) =>
    leaveFormNotice(
      scope,
      seeded,
      { version: 1, value: { screen: 'teams', thing: 'x', said: 'x' } },
      60,
    ),
});

registerIsolationCase({
  subject: claimFormAnswer,
  name: "claim the target's kept answer",
  run: (scope) => claimFormAnswer(scope, request, 60),
});

registerIsolationCase({
  subject: finishFormAnswer,
  name: "finish an answer under the target's kept answer and its claim",
  run: (scope, target) =>
    finishFormAnswer(scope, request, claim, { version: 1, value: target.teamId }, 60),
});

registerIsolationCase({
  subject: dropFormAnswer,
  name: "drop an answer under the target's kept answer and its claim",
  run: (scope) => dropFormAnswer(scope, request, claim),
});

registerIsolationCase({
  subject: sweepFormAnswers,
  name: "remove what is past its time (the target's own notice past its time must stay)",
  run: (scope) => sweepFormAnswers(scope),
});

// The two-league harness's cases for email deliveries (step 2.137, 0049, T-65): the two
// queries that touch a league's delivery rows and the store core is given, run in one
// league against the other's job, invitation and message ids. The address's key and the
// two block queries reach no league's rows (isolation-coverage.test.ts gives why).
// Imported by isolation-cases.test-helper.ts.
import {
  insertEmailDelivery,
  listUndeliveredInvitations,
  recordEmailOutcomeRow,
} from '../queries/index.ts';
import { emailDeliveriesStore } from '../stores/index.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

registerIsolationCase({
  subject: insertEmailDelivery,
  name: "record a delivery for the target's job and invitation",
  run: (scope, target) =>
    insertEmailDelivery(scope, {
      jobId: target.deliveryJobId,
      invitationId: target.invitationId,
      address: target.invitationEmail,
      serviceMessageId: `${target.deliveryMessageId}-again`,
    }),
});

registerIsolationCase({
  subject: recordEmailOutcomeRow,
  name: "record a bounce of the target's email",
  run: (scope, target) =>
    recordEmailOutcomeRow(scope, {
      jobId: target.deliveryJobId,
      serviceMessageId: target.deliveryMessageId,
      outcome: 'bounced',
    }),
});

registerIsolationCase({
  subject: listUndeliveredInvitations,
  name: "list the scope's league's invitations that could not be delivered",
  run: (scope) => listUndeliveredInvitations(scope),
});

// The store core's commands are given: its two calls that touch delivery rows.
registerIsolationCase({
  subject: emailDeliveriesStore,
  name: "record a delivery for the target's job through the store",
  run: (scope, target) =>
    emailDeliveriesStore(scope).recordSent({
      jobId: target.deliveryJobId,
      invitationId: target.invitationId,
      address: target.invitationEmail,
      serviceMessageId: null,
    }),
});

registerIsolationCase({
  subject: emailDeliveriesStore,
  name: "record that the target's email was delivered through the store",
  run: (scope, target) =>
    emailDeliveriesStore(scope).recordOutcome({
      jobId: target.deliveryJobId,
      serviceMessageId: target.deliveryMessageId,
      outcome: 'delivered',
    }),
});

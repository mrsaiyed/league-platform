// The email deliveries' store (core's EmailDeliveriesStore, step 2.137), bound to one
// league scope.
import type { EmailDeliveriesStore } from '@srleagues/core';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  emailAddressBlocked,
  insertEmailDelivery,
  recordEmailOutcomeRow,
  unblockEmailAddress,
} from '../queries/index.ts';

export function emailDeliveriesStore(scope: LeagueScope): EmailDeliveriesStore {
  return {
    isBlocked: (address) => emailAddressBlocked(scope, address),
    recordSent: (delivery) => insertEmailDelivery(scope, delivery),
    recordOutcome: (callback) => recordEmailOutcomeRow(scope, callback),
    unblock: (address) => unblockEmailAddress(scope, address),
  };
}

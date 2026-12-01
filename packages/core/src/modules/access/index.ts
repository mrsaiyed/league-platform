// The access module (T2 §3): roles, invitations, permission checks, the activity
// log. Other modules and packages use only what is here.
export {
  acceptInvitation,
  type AcceptedInvitation,
  type AcceptInvitationError,
} from './commands/accept-invitation.ts';
export {
  acceptOwnership,
  type AcceptedOwnership,
  type AcceptOwnershipError,
} from './commands/accept-ownership.ts';
export { declineOwnership, type DeclineOwnershipError } from './commands/decline-ownership.ts';
export { leaveLeague, type LeaveLeagueError, type LeftLeague } from './commands/leave-league.ts';
export { offerOwnership, type OfferOwnershipError } from './commands/offer-ownership.ts';
export {
  withdrawOwnershipOffer,
  type WithdrawOwnershipOfferError,
} from './commands/withdraw-ownership-offer.ts';
export { isLeagueAdmin, mayAnswerOwnershipOffer } from './ownership-rules.ts';
export { cancelInvitation, type CancelInvitationError } from './commands/cancel-invitation.ts';
export {
  erasePerson,
  erasureReasons,
  type ErasePersonError,
  type ErasureReason,
} from './commands/erase-person.ts';
export { invite, type InviteError } from './commands/invite.ts';
export {
  deleteMyAccount,
  type DeleteMyAccountError,
  type DeletedAccount,
} from './commands/delete-my-account.ts';
export type {
  OwnAccountContext,
  OwnAccountDeps,
  OwnAccountErasure,
  OwnAccountStore,
  OwnedLeague,
  OwnedLeagues,
  PasswordAgainAnswer,
} from './own-account.ts';
export { previewMyAccountDeletion } from './queries/preview-my-account-deletion.ts';
export { resendInvitation, type InvitationClosedError } from './commands/resend-invitation.ts';
export { revokeGrant, type RevokeGrantError } from './commands/revoke-grant.ts';
export { listAccess, type AccessList } from './queries/list-access.ts';
export { listActivity } from './queries/list-activity.ts';
export { myAccess, type MyAccess } from './queries/my-access.ts';
export {
  readInvitation,
  type InvitationOffer,
  type ReadInvitationError,
} from './queries/read-invitation.ts';
export { readOwnershipOffer, type OwnershipOfferShown } from './queries/read-ownership-offer.ts';
export { searchActivity, type ActivityPage } from './queries/search-activity.ts';
export {
  activityKindOf,
  activityKinds,
  activityMatchOf,
  pageOfActivity,
  type ActivityKind,
  type ActivityMatch,
  type ActivitySearch,
} from './activity-search.ts';
export {
  activityPageLimit,
  invitationLifetimeDays,
  invitationStatuses,
  readOnlyLeagueStatuses,
  invitationEmailJob,
  type InvitationStatus,
} from './access-values.ts';
export { activitySummaryKey, recordActivity, type ActivityChange } from './activity.ts';
export {
  commandsWithoutRequirement,
  isCommandRequirement,
  nonRoleRequirements,
  type CommandRequirement,
  type NonRoleRequirement,
} from './command-requirements.ts';
export { roleGranted, roleRevoked, type RoleGranted, type RoleRevoked } from './events.ts';
export {
  recordEmailOutcome,
  type EmailCallback,
  type EmailBlock,
  type EmailCallbackChecker,
  type EmailDeliveriesStore,
  type EmailDeliveriesTx,
  type EmailOutcome,
  type EmailOutcomeRecorded,
} from './email-deliveries.ts';
export { issueInvitationLink, type InvitationLink } from './invitation-link.ts';
export { hashInvitationToken } from './invitation-token.ts';
export {
  accessOfAccount,
  allows,
  hasPermission,
  hasPermissionAnywhere,
  isOpenForNewPeople,
  type AccessHolder,
} from './policy.ts';
export type {
  AccessReader,
  AccessStore,
  AccessTx,
  OwnershipNow,
  OwnershipStore,
  OwnershipTx,
  ActivityCursor,
  ActivityEntry,
  ActivityLog,
  ActivityRecord,
  ActivityTx,
  Grant,
  Invitation,
  UndeliveredInvitation,
  NewGrant,
  NewInvitation,
  PermissionsTx,
} from './ports.ts';
export {
  isPermission,
  ownerOnlyPermissions,
  permissions,
  roleHasPermission,
  rolePermissions,
  roles,
  type Permission,
  type Role,
} from './roles.ts';
export {
  availableScopeTypes,
  covers,
  leagueScope,
  roleScopeTypes,
  scopeDetails,
  scopeTypes,
  type Scope,
  type ScopeType,
} from './scopes.ts';

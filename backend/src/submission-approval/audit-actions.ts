export const AUDIT_ACTIONS = {
  review: 'review',
  update: 'update',
  finalize: 'finalize',
  fraudEnqueued: 'fraud_enqueued',
  fraudEnqueueFailed: 'fraud_enqueue_failed',
  fraudReused: 'fraud_reused',
  fraudResolved: 'fraud_resolved',
  // Robert reverted a pass, or opened a case about it, before the ship was
  // paid. The gate is back to undecided (changes.prior holds the old verdict).
  fraudReopened: 'fraud_reopened',
  fraudRequeued: 'fraud_requeued',
  // Our final decision on a ship was recorded as the Robert project's outcome
  // (changes: { joeProjectId, status, reason }). Recorded against SYSTEM_ACTOR_ID.
  fraudOutcomeSent: 'fraud_outcome_sent',
  noteUpdate: 'note_update',
  // A reviewer corrected the project-card details on a submission. `changes`
  // holds per-field previous/next values; both the submission snapshot and the
  // project record are updated together.
  projectDetailsUpdate: 'project_details_update',
  // Reviewer escalated the submission to the admin queue (changes.note holds
  // the required explanation) / admin sent it back to the reviewer queue.
  sendToAdmin: 'send_to_admin',
  returnToQueue: 'return_to_queue',
  permReject: 'perm_reject',
  permRejectCleared: 'perm_reject_cleared',
  // Tier 2, the last check before payout, approved the ship (changes: the
  // payout breakdown, the approved hours and the note) or rejected it
  // (changes: { userFeedback, note }).
  tier2Approve: 'tier2_approve',
  tier2Reject: 'tier2_reject',
  // Superadmin-only out-of-band status flip on an already-finalized submission
  // (approved↔rejected). Bypasses the two-gate state machine entirely.
  superadminOverride: 'superadmin_override',
  // The reverse-sync cron detected a human edit to the Airtable justification
  // cell and pulled it back into Horizons (changes: { from, to, airtableRecId }).
  // Recorded against SYSTEM_ACTOR_ID.
  airtableJustificationPull: 'airtable_justification_pull',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

export const SYSTEM_ACTOR_ID = 0;

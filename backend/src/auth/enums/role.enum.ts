export enum Role {
  User = 'user',
  Admin = 'admin',
  Reviewer = 'reviewer',
  EventViewer = 'event_viewer',
  /** Can edit the FAQ and guides (added from the FAQ page's collaborators box). */
  FaqEditor = 'faq_editor',
  /**
   * Does tier 2: the last check before a ship pays out. Also counts as a
   * reviewer (see hasRole), so it opens the review pages.
   */
  Tier2Reviewer = 'tier2_reviewer',
  Superadmin = 'superadmin',
}

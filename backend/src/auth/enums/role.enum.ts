export enum Role {
  User = 'user',
  Admin = 'admin',
  Reviewer = 'reviewer',
  EventViewer = 'event_viewer',
  /** Can edit the FAQ and guides (added from the FAQ page's collaborators box). */
  FaqEditor = 'faq_editor',
  Superadmin = 'superadmin',
}

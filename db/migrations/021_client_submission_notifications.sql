-- Allow client-portal submissions to create admin notifications.
ALTER TABLE notifications
  DROP CONSTRAINT notifications_kind_check,
  ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_due','invoice_due','task_overdue','invoice_overdue','client_message','client_request'));

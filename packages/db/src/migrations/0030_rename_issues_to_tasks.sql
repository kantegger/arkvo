-- Rename issues → tasks across all tables, columns, and indexes

-- 1. Rename the main issues table
ALTER TABLE "issues" RENAME TO "tasks";

-- 2. Rename columns in tasks (formerly issues)
ALTER TABLE "tasks" RENAME COLUMN "issue_number" TO "task_number";

-- 3. Rename columns in companies
ALTER TABLE "companies" RENAME COLUMN "issue_prefix" TO "task_prefix";
ALTER TABLE "companies" RENAME COLUMN "issue_counter" TO "task_counter";

-- 4. Rename issue_comments → task_comments
ALTER TABLE "issue_comments" RENAME TO "task_comments";
ALTER TABLE "task_comments" RENAME COLUMN "issue_id" TO "task_id";

-- 5. Rename issue_labels → task_labels
ALTER TABLE "issue_labels" RENAME TO "task_labels";
ALTER TABLE "task_labels" RENAME COLUMN "issue_id" TO "task_id";

-- 6. Rename issue_read_states → task_read_states
ALTER TABLE "issue_read_states" RENAME TO "task_read_states";
ALTER TABLE "task_read_states" RENAME COLUMN "issue_id" TO "task_id";

-- 7. Rename issue_approvals → task_approvals
ALTER TABLE "issue_approvals" RENAME TO "task_approvals";
ALTER TABLE "task_approvals" RENAME COLUMN "issue_id" TO "task_id";

-- 8. Rename issue_attachments → task_attachments
ALTER TABLE "issue_attachments" RENAME TO "task_attachments";
ALTER TABLE "task_attachments" RENAME COLUMN "issue_id" TO "task_id";
ALTER TABLE "task_attachments" RENAME COLUMN "issue_comment_id" TO "task_comment_id";

-- 9. Rename issue_dependencies → task_dependencies
ALTER TABLE "issue_dependencies" RENAME TO "task_dependencies";
ALTER TABLE "task_dependencies" RENAME COLUMN "issue_id" TO "task_id";
ALTER TABLE "task_dependencies" RENAME COLUMN "blocked_by_issue_id" TO "blocked_by_task_id";

-- 10. Rename indexes on tasks (formerly issues)
ALTER INDEX "issues_company_status_idx" RENAME TO "tasks_company_status_idx";
ALTER INDEX "issues_company_assignee_status_idx" RENAME TO "tasks_company_assignee_status_idx";
ALTER INDEX "issues_company_assignee_user_status_idx" RENAME TO "tasks_company_assignee_user_status_idx";
ALTER INDEX "issues_company_parent_idx" RENAME TO "tasks_company_parent_idx";
ALTER INDEX "issues_company_project_idx" RENAME TO "tasks_company_project_idx";
ALTER INDEX "issues_identifier_idx" RENAME TO "tasks_identifier_idx";

-- 11. Rename indexes on companies
ALTER INDEX "companies_issue_prefix_idx" RENAME TO "companies_task_prefix_idx";

-- 12. Rename indexes on task_comments (formerly issue_comments)
ALTER INDEX "issue_comments_issue_idx" RENAME TO "task_comments_task_idx";
ALTER INDEX "issue_comments_company_idx" RENAME TO "task_comments_company_idx";
ALTER INDEX "issue_comments_company_issue_created_at_idx" RENAME TO "task_comments_company_task_created_at_idx";
ALTER INDEX "issue_comments_company_author_issue_created_at_idx" RENAME TO "task_comments_company_author_task_created_at_idx";

-- 13. Rename indexes on task_labels (formerly issue_labels)
ALTER INDEX "issue_labels_pk" RENAME TO "task_labels_pk";
ALTER INDEX "issue_labels_issue_idx" RENAME TO "task_labels_task_idx";
ALTER INDEX "issue_labels_label_idx" RENAME TO "task_labels_label_idx";
ALTER INDEX "issue_labels_company_idx" RENAME TO "task_labels_company_idx";

-- 14. Rename indexes on task_read_states (formerly issue_read_states)
ALTER INDEX "issue_read_states_company_issue_idx" RENAME TO "task_read_states_company_task_idx";
ALTER INDEX "issue_read_states_company_user_idx" RENAME TO "task_read_states_company_user_idx";
ALTER INDEX "issue_read_states_company_issue_user_idx" RENAME TO "task_read_states_company_task_user_idx";

-- 15. Rename indexes on task_approvals (formerly issue_approvals)
ALTER INDEX "issue_approvals_pk" RENAME TO "task_approvals_pk";
ALTER INDEX "issue_approvals_issue_idx" RENAME TO "task_approvals_task_idx";
ALTER INDEX "issue_approvals_approval_idx" RENAME TO "task_approvals_approval_idx";
ALTER INDEX "issue_approvals_company_idx" RENAME TO "task_approvals_company_idx";

-- 16. Rename indexes on task_attachments (formerly issue_attachments)
ALTER INDEX "issue_attachments_company_issue_idx" RENAME TO "task_attachments_company_task_idx";
ALTER INDEX "issue_attachments_issue_comment_idx" RENAME TO "task_attachments_task_comment_idx";
ALTER INDEX "issue_attachments_asset_uq" RENAME TO "task_attachments_asset_uq";

-- 17. Rename indexes on task_dependencies (formerly issue_dependencies)
ALTER INDEX "issue_dependencies_pk" RENAME TO "task_dependencies_pk";
ALTER INDEX "issue_dependencies_issue_idx" RENAME TO "task_dependencies_task_idx";
ALTER INDEX "issue_dependencies_blocked_by_idx" RENAME TO "task_dependencies_blocked_by_idx";
ALTER INDEX "issue_dependencies_company_idx" RENAME TO "task_dependencies_company_idx";

-- 18. Rename column in cost_events
ALTER TABLE "cost_events" RENAME COLUMN "issue_id" TO "task_id";

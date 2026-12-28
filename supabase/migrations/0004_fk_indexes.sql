CREATE INDEX IF NOT EXISTS idx_custom_databases_created_by ON public.custom_databases(created_by);
CREATE INDEX IF NOT EXISTS idx_daily_log_comments_author ON public.daily_log_comments(author_id);
CREATE INDEX IF NOT EXISTS idx_database_rows_created_by ON public.database_rows(created_by);
CREATE INDEX IF NOT EXISTS idx_deliverables_created_by ON public.deliverables(created_by);
CREATE INDEX IF NOT EXISTS idx_pages_updated_by ON public.pages(updated_by);
CREATE INDEX IF NOT EXISTS idx_project_members_assigned_by ON public.project_members(assigned_by);
CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON public.tasks(created_by);

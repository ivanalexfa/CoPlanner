-- Sanear rangos de fechas invertidos existentes antes de aplicar restricciones
UPDATE public.projects
SET due_date = start_date
WHERE start_date IS NOT NULL
  AND due_date IS NOT NULL
  AND due_date < start_date;

UPDATE public.tasks
SET due_date = start_date
WHERE start_date IS NOT NULL
  AND due_date IS NOT NULL
  AND due_date < start_date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'projects_dates_order_check'
  ) THEN
    ALTER TABLE public.projects
      ADD CONSTRAINT projects_dates_order_check
      CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tasks_dates_order_check'
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_dates_order_check
      CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date);
  END IF;
END $$;

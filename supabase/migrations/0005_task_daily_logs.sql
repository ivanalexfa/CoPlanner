-- CoPlanner — 0005_task_daily_logs.sql
-- Permite registrar entradas de bitácora directamente sobre tareas principales (deliverable_id NULL)
-- además de sub-tareas/entregables diarios.

ALTER TABLE public.daily_logs
  ALTER COLUMN deliverable_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS daily_logs_task_user_date_uniq
  ON public.daily_logs(task_id, user_id, log_date)
  WHERE deliverable_id IS NULL;

CREATE OR REPLACE FUNCTION private.sync_deliverable_status_from_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_latest_outcome text;
  v_task_status text;
BEGIN
  IF NEW.deliverable_id IS NOT NULL THEN
    SELECT dl.outcome
    INTO v_latest_outcome
    FROM public.daily_logs dl
    WHERE dl.deliverable_id = NEW.deliverable_id
    ORDER BY dl.log_date DESC, dl.updated_at DESC
    LIMIT 1;

    IF v_latest_outcome IS NOT NULL THEN
      UPDATE public.deliverables
      SET status = v_latest_outcome,
          updated_at = now()
      WHERE id = NEW.deliverable_id;
    END IF;
  ELSE
    SELECT dl.outcome
    INTO v_latest_outcome
    FROM public.daily_logs dl
    WHERE dl.task_id = NEW.task_id
      AND dl.deliverable_id IS NULL
    ORDER BY dl.log_date DESC, dl.updated_at DESC
    LIMIT 1;

    IF v_latest_outcome IS NOT NULL THEN
      v_task_status := CASE v_latest_outcome
        WHEN 'cumplido' THEN 'completada'
        WHEN 'parcial' THEN 'en_progreso'
        WHEN 'no_cumplido' THEN 'bloqueada'
        ELSE NULL
      END;

      IF v_task_status IS NOT NULL THEN
        UPDATE public.tasks
        SET status = v_task_status,
            updated_at = now()
        WHERE id = NEW.task_id;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_deliverable_status_from_log() FROM PUBLIC;

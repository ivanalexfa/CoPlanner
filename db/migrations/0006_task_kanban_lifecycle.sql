-- CoPlanner — Ciclo automático de tareas en Kanban
-- Migración 0006_task_kanban_lifecycle.sql (idempotente)

-- 1. Las nuevas tareas inician automáticamente en 'en_progreso'
ALTER TABLE public.tasks
  ALTER COLUMN status SET DEFAULT 'en_progreso';

-- 2. Al enviar/registrar bitácoras de entregables, sincronizar también el estado de la tarea padre:
--    - Si todos los entregables están 'cumplido' -> tarea pasa a 'completada'.
--    - Si aún faltan entregables y se registró 'parcial' o 'cumplido' -> tarea en 'en_progreso'.
--    - Las bitácoras extra (is_extra = true o task_id IS NULL) nunca alteran tareas programadas.
CREATE OR REPLACE FUNCTION public.sync_deliverable_status_from_log()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_latest_outcome text;
  v_task_status text;
  v_total_delivs integer;
  v_done_delivs integer;
BEGIN
  IF NEW.is_extra = true OR NEW.task_id IS NULL THEN
    RETURN NEW;
  END IF;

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

    SELECT
      count(*),
      count(*) FILTER (WHERE status = 'cumplido')
    INTO v_total_delivs, v_done_delivs
    FROM public.deliverables
    WHERE task_id = NEW.task_id;

    IF v_total_delivs > 0 AND v_done_delivs = v_total_delivs THEN
      UPDATE public.tasks
      SET status = 'completada',
          updated_at = now()
      WHERE id = NEW.task_id;
    ELSIF v_latest_outcome IN ('parcial', 'cumplido') THEN
      UPDATE public.tasks
      SET status = 'en_progreso',
          updated_at = now()
      WHERE id = NEW.task_id
        AND status IN ('por_hacer', 'completada');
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

-- CoPlanner — Bitácoras extra (trabajo no programado / apoyo a otros colaboradores)
-- Migración 0003_extra_daily_logs.sql (idempotente)

-- 1. Permitir project_id y task_id nulos para bitácoras extra generales
ALTER TABLE public.daily_logs
  ALTER COLUMN project_id DROP NOT NULL;

ALTER TABLE public.daily_logs
  ALTER COLUMN task_id DROP NOT NULL;

-- 2. Campos de bitácora extra
ALTER TABLE public.daily_logs
  ADD COLUMN IF NOT EXISTS is_extra boolean NOT NULL DEFAULT false;

ALTER TABLE public.daily_logs
  ADD COLUMN IF NOT EXISTS extra_task_title text NOT NULL DEFAULT '';

ALTER TABLE public.daily_logs
  ADD COLUMN IF NOT EXISTS affected_file text NOT NULL DEFAULT '';

-- 3. Consistencia: bitácora normal requiere proyecto+tarea; bitácora extra requiere título de tarea/actividad
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'daily_logs_extra_or_task_check'
  ) THEN
    ALTER TABLE public.daily_logs
      ADD CONSTRAINT daily_logs_extra_or_task_check CHECK (
        (is_extra = false AND project_id IS NOT NULL AND task_id IS NOT NULL)
        OR
        (is_extra = true AND length(trim(coalesce(extra_task_title, ''))) > 0)
      );
  END IF;
END;
$$;

-- 4. Ajustar índice único parcial para permitir múltiples bitácoras extra por día
DROP INDEX IF EXISTS public.daily_logs_task_user_date_uniq;
CREATE UNIQUE INDEX IF NOT EXISTS daily_logs_task_user_date_uniq
  ON public.daily_logs(task_id, user_id, log_date)
  WHERE deliverable_id IS NULL AND task_id IS NOT NULL;

-- 5. Índice para consultas rápidas por fecha en Calendario de Colaboradores
CREATE INDEX IF NOT EXISTS idx_daily_logs_log_date
  ON public.daily_logs(log_date DESC, user_id);

-- 6. Actualizar trigger de auditoría para incluir is_extra, extra_task_title y affected_file
CREATE OR REPLACE FUNCTION public.guard_daily_log_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.log_date IS DISTINCT FROM OLD.log_date THEN
    RAISE EXCEPTION 'No se puede cambiar la fecha de una entrada de bitácora.';
  END IF;
  IF NEW.is_extra IS DISTINCT FROM OLD.is_extra
     OR NEW.deliverable_id IS DISTINCT FROM OLD.deliverable_id
     OR NEW.task_id IS DISTINCT FROM OLD.task_id
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'No se puede reasignar una entrada de bitácora.';
  END IF;

  IF NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.outcome IS DISTINCT FROM OLD.outcome
     OR NEW.blocker_category IS DISTINCT FROM OLD.blocker_category
     OR NEW.extra_task_title IS DISTINCT FROM OLD.extra_task_title
     OR NEW.affected_file IS DISTINCT FROM OLD.affected_file
     OR NEW.evidence_links IS DISTINCT FROM OLD.evidence_links
     OR NEW.evidence_files IS DISTINCT FROM OLD.evidence_files THEN
    NEW.edited_at := now();
  END IF;

  RETURN NEW;
END;
$$;

-- 7. Las bitácoras extra NO deben alterar el estado de tareas ni entregables programados
CREATE OR REPLACE FUNCTION public.sync_deliverable_status_from_log()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_latest_outcome text;
  v_task_status text;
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

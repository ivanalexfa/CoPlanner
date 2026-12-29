-- CoPlanner — Permitir asignar o cambiar el proyecto en bitácoras extra
-- Migración 0004_extra_log_project_reassign.sql (idempotente)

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
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'No se puede reasignar una entrada de bitácora.';
  END IF;

  -- Solo las bitácoras extra pueden vincularse o reasignarse a un proyecto
  IF (NOT OLD.is_extra) AND NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'No se puede cambiar el proyecto de una entrada de bitácora programada.';
  END IF;

  IF NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.reason IS DISTINCT FROM OLD.reason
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

-- CoPlanner — Mejoras de flujo basadas en Excel de referencia
-- Migración 0002_excel_workflow.sql (idempotente)

-- 1. Área / Departamento en perfiles de usuario
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT '';

-- 2. Campos adicionales de Proyecto (Cliente, Fase, Plataforma, Actividad, Nota de estado)
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_name text NOT NULL DEFAULT '';

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS phase text NOT NULL DEFAULT 'diseno';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'projects_phase_check'
  ) THEN
    ALTER TABLE public.projects
      ADD CONSTRAINT projects_phase_check CHECK (phase IN ('diseno', 'ejecucion'));
  END IF;
END;
$$;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS platform text NOT NULL DEFAULT 'revit';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'projects_platform_check'
  ) THEN
    ALTER TABLE public.projects
      ADD CONSTRAINT projects_platform_check CHECK (platform IN ('revit', 'cad', 'revit_cad', 'otro'));
  END IF;
END;
$$;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS activity text NOT NULL DEFAULT '';

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS status_note text NOT NULL DEFAULT '';

-- 3. Campos adicionales de Tarea (Fecha inicio, Revisor/Coordinador, Observaciones)
ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS start_date date;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS observations text NOT NULL DEFAULT '';

-- 4. Eventos de calendario (Reuniones, Visitas, Hitos y Ausencias)
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id uuid NULL REFERENCES public.projects(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN ('reunion', 'visita', 'hito', 'vacaciones', 'permiso', 'asueto', 'isss', 'libre')
  ),
  title text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  event_time text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

-- 5. Índices de rendimiento
CREATE INDEX IF NOT EXISTS idx_projects_phase_platform ON public.projects(phase, platform);
CREATE INDEX IF NOT EXISTS idx_tasks_reviewer ON public.tasks(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_tasks_dates ON public.tasks(start_date, due_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_dates ON public.calendar_events(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_user ON public.calendar_events(user_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_project ON public.calendar_events(project_id);

-- 6. Trigger updated_at en calendar_events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_calendar_events_updated_at'
  ) THEN
    CREATE TRIGGER trg_calendar_events_updated_at
      BEFORE UPDATE ON public.calendar_events
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_updated_at();
  END IF;
END;
$$;

-- 7. Roles reales del equipo (BIM / Ingeniería / Dibujo)
INSERT INTO public.project_roles (name, color, description) VALUES
  ('Ingeniería 1', '#0F5C4D', 'Ingeniero líder responsable del diseño y coordinación principal.'),
  ('Ingeniería 2', '#047857', 'Ingeniero de apoyo en cálculos, diseño y revisión técnica.'),
  ('Modelador', '#10B981', 'Modelado BIM/Revit, rutas, interferencias y actualización de modelos.'),
  ('Dibujo', '#334155', 'Elaboración y ajuste de planos CAD, PCC y planos taller.'),
  ('Revisor / Coordinador', '#B45309', 'Revisión de calidad, seguimiento de observaciones y compromisos.')
ON CONFLICT (name) DO NOTHING;

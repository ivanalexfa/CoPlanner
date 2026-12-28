-- CoPlanner — PostgreSQL nativo (sin Supabase)
-- Migración inicial 0001_initial_schema.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Control de migraciones (también asegurado por scripts/db-migrate.mjs)
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Perfiles de usuario (auth local con scrypt)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  system_role text NOT NULL DEFAULT 'member' CHECK (system_role IN ('admin', 'member')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Sesiones persistentes (token guardado como SHA-256)
CREATE TABLE IF NOT EXISTS public.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Catálogo de roles por proyecto (administrable por Admin)
CREATE TABLE IF NOT EXISTS public.project_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#0F5C4D',
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.project_roles (name, color, description) VALUES
  ('Líder de Proyecto', '#0F5C4D', 'Coordina alcance, seguimiento y entregas del proyecto.'),
  ('Desarrollador', '#10B981', 'Implementación técnica, arquitectura y mantenimiento.'),
  ('Diseñador', '#6D28D9', 'Diseño UI/UX, prototipos y activos visuales.'),
  ('QA / Pruebas', '#047857', 'Validación funcional, pruebas y control de calidad.'),
  ('Analista', '#B45309', 'Análisis de requerimientos, datos y documentación.'),
  ('Operaciones', '#334155', 'Gestión operativa, soporte y seguimiento diario.')
ON CONFLICT (name) DO NOTHING;

-- 5. Páginas unificadas tipo Notion (anidamiento infinito)
CREATE TABLE IF NOT EXISTS public.pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_page_id uuid REFERENCES public.pages(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'private' CHECK (scope IN ('private', 'workspace', 'project')),
  project_id uuid NULL,
  entity_type text NOT NULL DEFAULT 'document' CHECK (entity_type IN ('document', 'project', 'task', 'database_row')),
  title text NOT NULL DEFAULT 'Sin título',
  icon text NOT NULL DEFAULT 'description',
  cover_url text,
  blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  position double precision NOT NULL DEFAULT 1000,
  is_archived boolean NOT NULL DEFAULT false,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Proyectos
CREATE TABLE IF NOT EXISTS public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid UNIQUE NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planificacion' CHECK (status IN ('planificacion', 'en_progreso', 'en_pausa', 'completado', 'cancelado')),
  importance text NOT NULL DEFAULT 'media' CHECK (importance IN ('baja', 'media', 'alta', 'critica')),
  start_date date,
  due_date date,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'pages_project_id_fkey'
  ) THEN
    ALTER TABLE public.pages
      ADD CONSTRAINT pages_project_id_fkey
      FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;
  END IF;
END;
$$;

-- 7. Miembros del proyecto y su rol asignado
CREATE TABLE IF NOT EXISTS public.project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid REFERENCES public.project_roles(id) ON DELETE SET NULL,
  custom_role_label text NOT NULL DEFAULT '',
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, user_id)
);

-- 8. Tareas principales del proyecto
CREATE TABLE IF NOT EXISTS public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  page_id uuid UNIQUE NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'por_hacer' CHECK (status IN ('por_hacer', 'en_progreso', 'en_revision', 'bloqueada', 'completada')),
  importance text NOT NULL DEFAULT 'media' CHECK (importance IN ('baja', 'media', 'alta', 'critica')),
  due_date date,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  position double precision NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.task_assignees (
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);

-- 9. Sub-tareas / Entregables cortos / diarios
CREATE TABLE IF NOT EXISTS public.deliverables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  target_date date NOT NULL,
  importance text NOT NULL DEFAULT 'media' CHECK (importance IN ('baja', 'media', 'alta', 'critica')),
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente', 'cumplido', 'parcial', 'no_cumplido')),
  is_deadline_locked boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  position double precision NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Bitácora diaria (soporta entregables y tareas principales directamente)
CREATE TABLE IF NOT EXISTS public.daily_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  deliverable_id uuid NULL REFERENCES public.deliverables(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('cumplido', 'parcial', 'no_cumplido')),
  reason text NOT NULL DEFAULT '',
  blocker_category text NOT NULL DEFAULT 'ninguno' CHECK (
    blocker_category IN (
      'ninguno',
      'dependencia_externa',
      'falta_informacion',
      'problema_tecnico',
      'sobrecarga',
      'cambio_alcance',
      'otro'
    )
  ),
  notes text NOT NULL DEFAULT '',
  evidence_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_files jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz NULL,
  CONSTRAINT daily_logs_reason_required_when_not_done
    CHECK (outcome = 'cumplido' OR length(trim(coalesce(reason, ''))) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS daily_logs_deliverable_user_date_uniq
  ON public.daily_logs(deliverable_id, user_id, log_date)
  WHERE deliverable_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS daily_logs_task_user_date_uniq
  ON public.daily_logs(task_id, user_id, log_date)
  WHERE deliverable_id IS NULL;

-- 11. Comentarios del Admin / seguimiento sobre bitácoras
CREATE TABLE IF NOT EXISTS public.daily_log_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_log_id uuid NOT NULL REFERENCES public.daily_logs(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 12. Motor de Bases de Datos Personalizables (5 vistas)
CREATE TABLE IF NOT EXISTS public.custom_databases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Base de datos sin título',
  description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.database_properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  database_id uuid NOT NULL REFERENCES public.custom_databases(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('text', 'number', 'select', 'multi_select', 'date', 'checkbox', 'person', 'url')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  position double precision NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.database_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  database_id uuid NOT NULL REFERENCES public.custom_databases(id) ON DELETE CASCADE,
  name text NOT NULL,
  type text NOT NULL CHECK (type IN ('table', 'kanban', 'list', 'calendar', 'gallery')),
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  position double precision NOT NULL DEFAULT 1000,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.database_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  database_id uuid NOT NULL REFERENCES public.custom_databases(id) ON DELETE CASCADE,
  page_id uuid UNIQUE NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Nuevo registro',
  values jsonb NOT NULL DEFAULT '{}'::jsonb,
  cover_url text,
  position double precision NOT NULL DEFAULT 1000,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 13. Notificaciones in-app
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link_url text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- ÍNDICES
-- =====================================================================
CREATE INDEX IF NOT EXISTS idx_sessions_user ON public.sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON public.sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_pages_parent ON public.pages(parent_page_id);
CREATE INDEX IF NOT EXISTS idx_pages_project ON public.pages(project_id);
CREATE INDEX IF NOT EXISTS idx_pages_owner ON public.pages(owner_id);
CREATE INDEX IF NOT EXISTS idx_pages_scope ON public.pages(scope);
CREATE INDEX IF NOT EXISTS idx_pages_updated_by ON public.pages(updated_by);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_created_by ON public.projects(created_by);
CREATE INDEX IF NOT EXISTS idx_project_members_project ON public.project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON public.project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_role ON public.project_members(role_id);
CREATE INDEX IF NOT EXISTS idx_project_members_assigned_by ON public.project_members(assigned_by);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON public.tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_created_by ON public.tasks(created_by);
CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON public.task_assignees(user_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_task ON public.deliverables(task_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_project ON public.deliverables(project_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_assignee ON public.deliverables(assignee_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_target_date ON public.deliverables(target_date);
CREATE INDEX IF NOT EXISTS idx_deliverables_created_by ON public.deliverables(created_by);
CREATE INDEX IF NOT EXISTS idx_daily_logs_project ON public.daily_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_task ON public.daily_logs(task_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_deliverable ON public.daily_logs(deliverable_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON public.daily_logs(user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_log_comments_log ON public.daily_log_comments(daily_log_id);
CREATE INDEX IF NOT EXISTS idx_daily_log_comments_author ON public.daily_log_comments(author_id);
CREATE INDEX IF NOT EXISTS idx_custom_databases_page ON public.custom_databases(page_id);
CREATE INDEX IF NOT EXISTS idx_custom_databases_created_by ON public.custom_databases(created_by);
CREATE INDEX IF NOT EXISTS idx_database_properties_db ON public.database_properties(database_id);
CREATE INDEX IF NOT EXISTS idx_database_views_db ON public.database_views(database_id);
CREATE INDEX IF NOT EXISTS idx_database_rows_db ON public.database_rows(database_id);
CREATE INDEX IF NOT EXISTS idx_database_rows_created_by ON public.database_rows(created_by);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);

-- =====================================================================
-- TRIGGERS NATIVOS
-- =====================================================================
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'project_roles',
    'pages',
    'projects',
    'tasks',
    'deliverables',
    'daily_logs',
    'daily_log_comments',
    'custom_databases',
    'database_views',
    'database_rows'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = 'set_updated_at'
        AND tgrelid = format('public.%I', t)::regclass
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();',
        t
      );
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_daily_log_audit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.log_date IS DISTINCT FROM OLD.log_date THEN
    RAISE EXCEPTION 'No se puede cambiar la fecha de una entrada de bitácora.';
  END IF;
  IF NEW.deliverable_id IS DISTINCT FROM OLD.deliverable_id
     OR NEW.task_id IS DISTINCT FROM OLD.task_id
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'No se puede reasignar una entrada de bitácora.';
  END IF;

  IF NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.notes IS DISTINCT FROM OLD.notes
     OR NEW.outcome IS DISTINCT FROM OLD.outcome
     OR NEW.blocker_category IS DISTINCT FROM OLD.blocker_category
     OR NEW.evidence_links IS DISTINCT FROM OLD.evidence_links
     OR NEW.evidence_files IS DISTINCT FROM OLD.evidence_files THEN
    NEW.edited_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'guard_daily_log_audit'
      AND tgrelid = 'public.daily_logs'::regclass
  ) THEN
    CREATE TRIGGER guard_daily_log_audit
      BEFORE UPDATE ON public.daily_logs
      FOR EACH ROW EXECUTE FUNCTION public.guard_daily_log_audit();
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_deliverable_status_from_log()
RETURNS trigger
LANGUAGE plpgsql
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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'sync_deliverable_status_from_log'
      AND tgrelid = 'public.daily_logs'::regclass
  ) THEN
    CREATE TRIGGER sync_deliverable_status_from_log
      AFTER INSERT OR UPDATE ON public.daily_logs
      FOR EACH ROW EXECUTE FUNCTION public.sync_deliverable_status_from_log();
  END IF;
END;
$$;

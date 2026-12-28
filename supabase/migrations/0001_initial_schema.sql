-- CoPlanner — 0001_initial_schema.sql
-- Esquema inicial híbrido: workspace tipo Notion + proyectos, tareas, entregables y bitácora diaria.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 1. Perfiles (1:1 con auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  avatar_url text,
  system_role text NOT NULL DEFAULT 'member' CHECK (system_role IN ('admin', 'member')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Catálogo de roles por proyecto (administrable por Admin)
CREATE TABLE IF NOT EXISTS public.project_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#016092',
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.project_roles (name, color, description) VALUES
  ('Líder de Proyecto', '#016092', 'Coordina alcance, seguimiento y entregas del proyecto.'),
  ('Desarrollador', '#0284c7', 'Implementación técnica, arquitectura y mantenimiento.'),
  ('Diseñador', '#6d28d9', 'Diseño UI/UX, prototipos y activos visuales.'),
  ('QA / Pruebas', '#047857', 'Validación funcional, pruebas y control de calidad.'),
  ('Analista', '#b45309', 'Análisis de requerimientos, datos y documentación.'),
  ('Operaciones', '#374151', 'Gestión operativa, soporte y seguimiento diario.')
ON CONFLICT (name) DO NOTHING;

-- 3. Páginas unificadas tipo Notion (anidamiento infinito)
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

-- 4. Proyectos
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

ALTER TABLE public.pages
  ADD CONSTRAINT pages_project_id_fkey
  FOREIGN KEY (project_id) REFERENCES public.projects(id) ON DELETE CASCADE;

-- 5. Miembros del proyecto y su rol asignado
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

-- 6. Tareas principales del proyecto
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

-- 7. Sub-tareas / Entregables cortos / diarios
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

-- 8. Bitácora diaria por entregable
CREATE TABLE IF NOT EXISTS public.daily_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  deliverable_id uuid NOT NULL REFERENCES public.deliverables(id) ON DELETE CASCADE,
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
  UNIQUE (deliverable_id, user_id, log_date),
  CONSTRAINT daily_logs_reason_required_when_not_done
    CHECK (outcome = 'cumplido' OR length(trim(coalesce(reason, ''))) > 0)
);

-- 9. Comentarios del Admin / seguimiento sobre bitácoras
CREATE TABLE IF NOT EXISTS public.daily_log_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  daily_log_id uuid NOT NULL REFERENCES public.daily_logs(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 10. Motor de Bases de Datos Personalizables (5 vistas)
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

-- 11. Notificaciones in-app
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

-- Índices para rendimiento en joins, filtros y RLS
CREATE INDEX IF NOT EXISTS idx_pages_parent ON public.pages(parent_page_id);
CREATE INDEX IF NOT EXISTS idx_pages_project ON public.pages(project_id);
CREATE INDEX IF NOT EXISTS idx_pages_owner ON public.pages(owner_id);
CREATE INDEX IF NOT EXISTS idx_pages_scope ON public.pages(scope);
CREATE INDEX IF NOT EXISTS idx_projects_status ON public.projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_created_by ON public.projects(created_by);
CREATE INDEX IF NOT EXISTS idx_project_members_project ON public.project_members(project_id);
CREATE INDEX IF NOT EXISTS idx_project_members_user ON public.project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_project_members_role ON public.project_members(role_id);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON public.tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON public.tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_task_assignees_user ON public.task_assignees(user_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_task ON public.deliverables(task_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_project ON public.deliverables(project_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_assignee ON public.deliverables(assignee_id);
CREATE INDEX IF NOT EXISTS idx_deliverables_target_date ON public.deliverables(target_date);
CREATE INDEX IF NOT EXISTS idx_daily_logs_project ON public.daily_logs(project_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_task ON public.daily_logs(task_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_deliverable ON public.daily_logs(deliverable_id);
CREATE INDEX IF NOT EXISTS idx_daily_logs_user_date ON public.daily_logs(user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_daily_log_comments_log ON public.daily_log_comments(daily_log_id);
CREATE INDEX IF NOT EXISTS idx_custom_databases_page ON public.custom_databases(page_id);
CREATE INDEX IF NOT EXISTS idx_database_properties_db ON public.database_properties(database_id);
CREATE INDEX IF NOT EXISTS idx_database_views_db ON public.database_views(database_id);
CREATE INDEX IF NOT EXISTS idx_database_rows_db ON public.database_rows(database_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);

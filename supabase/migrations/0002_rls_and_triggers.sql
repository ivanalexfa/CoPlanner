-- CoPlanner — 0002_rls_and_triggers.sql
-- Funciones privadas SECURITY DEFINER, triggers de negocio y políticas RLS estrictas.

-- =====================================================================
-- 1. FUNCIONES HELPER PRIVADAS (NO expuestas al API público)
-- =====================================================================

CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.system_role = 'admin'
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_project_member(p_project_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_admin() OR EXISTS (
    SELECT 1
    FROM public.project_members pm
    JOIN public.profiles p ON p.id = pm.user_id
    WHERE pm.project_id = p_project_id
      AND pm.user_id = (SELECT auth.uid())
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_page(p_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.pages pg
    WHERE pg.id = p_page_id
      AND private.is_active_user()
      AND (
        private.is_admin()
        OR pg.scope = 'workspace'
        OR (pg.scope = 'private' AND pg.owner_id = (SELECT auth.uid()))
        OR (pg.scope = 'project' AND pg.project_id IS NOT NULL AND private.is_project_member(pg.project_id))
      )
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_database(p_database_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.custom_databases db
    WHERE db.id = p_database_id
      AND private.can_access_page(db.page_id)
  );
$$;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_active_user() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.is_project_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_access_page(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_access_database(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_active_user() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_project_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_page(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_access_database(uuid) TO authenticated, service_role;

-- =====================================================================
-- 2. TRIGGERS DE AUDITORÍA Y REGLAS DE NEGOCIO
-- =====================================================================

CREATE OR REPLACE FUNCTION private.handle_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_updated_at() FROM PUBLIC;

CREATE OR REPLACE FUNCTION private.handle_auth_user_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, system_role, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    coalesce(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    'member',
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_auth_user_created() FROM PUBLIC;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.handle_auth_user_created();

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
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION private.handle_updated_at();',
      t
    );
  END LOOP;
END;
$$;

-- Protección de campos privilegiados en profiles (no-admins no cambian system_role ni is_active)
CREATE OR REPLACE FUNCTION private.guard_profile_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR private.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.system_role IS DISTINCT FROM OLD.system_role THEN
    RAISE EXCEPTION 'Solo los administradores pueden cambiar el rol del sistema.';
  END IF;

  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    RAISE EXCEPTION 'Solo los administradores pueden activar o desactivar cuentas.';
  END IF;

  IF NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'No puedes modificar el correo de acceso desde el perfil.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_profile_self_update() FROM PUBLIC;

CREATE TRIGGER guard_profile_self_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_profile_self_update();

-- Protección de fechas límite en tasks (miembros no pueden cambiar due_date ni borrar tareas)
CREATE OR REPLACE FUNCTION private.guard_task_admin_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF private.is_admin() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Solo los administradores pueden eliminar tareas.';
  END IF;

  IF NEW.due_date IS DISTINCT FROM OLD.due_date THEN
    RAISE EXCEPTION 'Solo los administradores pueden modificar la fecha límite de una tarea.';
  END IF;

  IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
    RAISE EXCEPTION 'No se puede mover una tarea a otro proyecto.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_task_admin_fields() FROM PUBLIC;

CREATE TRIGGER guard_task_admin_fields
  BEFORE UPDATE OR DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.guard_task_admin_fields();

-- Protección de entregables: los creados por Admin tienen is_deadline_locked = true
CREATE OR REPLACE FUNCTION private.set_deliverable_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.is_admin() THEN
    NEW.is_deadline_locked := true;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.set_deliverable_lock() FROM PUBLIC;

CREATE TRIGGER set_deliverable_lock
  BEFORE INSERT ON public.deliverables
  FOR EACH ROW EXECUTE FUNCTION private.set_deliverable_lock();

CREATE OR REPLACE FUNCTION private.guard_deliverable_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF private.is_admin() THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.is_deadline_locked OR OLD.created_by <> (SELECT auth.uid()) THEN
      RAISE EXCEPTION 'No puedes eliminar un entregable asignado o bloqueado por administración.';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW.is_deadline_locked IS DISTINCT FROM OLD.is_deadline_locked THEN
    RAISE EXCEPTION 'No puedes modificar el bloqueo de fecha límite.';
  END IF;

  IF (OLD.is_deadline_locked OR OLD.created_by <> (SELECT auth.uid()))
     AND NEW.target_date IS DISTINCT FROM OLD.target_date THEN
    RAISE EXCEPTION 'No puedes reprogramar la fecha objetivo de un entregable asignado por administración.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_deliverable_deadline() FROM PUBLIC;

CREATE TRIGGER guard_deliverable_deadline
  BEFORE UPDATE OR DELETE ON public.deliverables
  FOR EACH ROW EXECUTE FUNCTION private.guard_deliverable_deadline();

-- Auditoría de bitácora diaria: no reprogramar log_date ni reasignar FKs; marcar edited_at
CREATE OR REPLACE FUNCTION private.guard_daily_log_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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

REVOKE ALL ON FUNCTION private.guard_daily_log_audit() FROM PUBLIC;

CREATE TRIGGER guard_daily_log_audit
  BEFORE UPDATE ON public.daily_logs
  FOR EACH ROW EXECUTE FUNCTION private.guard_daily_log_audit();

-- Sincronizar estado del entregable con el último reporte de bitácora
CREATE OR REPLACE FUNCTION private.sync_deliverable_status_from_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_latest_outcome text;
BEGIN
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

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.sync_deliverable_status_from_log() FROM PUBLIC;

CREATE TRIGGER sync_deliverable_status_from_log
  AFTER INSERT OR UPDATE ON public.daily_logs
  FOR EACH ROW EXECUTE FUNCTION private.sync_deliverable_status_from_log();

-- =====================================================================
-- 3. HABILITAR RLS EN TODAS LAS TABLAS DE public
-- =====================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_log_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_databases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.database_properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.database_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.database_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- =====================================================================
-- 4. POLÍTICAS RLS (TO authenticated + (select auth.uid()))
-- =====================================================================

CREATE POLICY "profiles_select_authenticated"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (private.is_active_user() OR id = (SELECT auth.uid()));

CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (private.is_admin() OR id = (SELECT auth.uid()))
  WITH CHECK (private.is_admin() OR id = (SELECT auth.uid()));

CREATE POLICY "project_roles_select"
  ON public.project_roles FOR SELECT
  TO authenticated
  USING (private.is_active_user());

CREATE POLICY "project_roles_insert_admin"
  ON public.project_roles FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "project_roles_update_admin"
  ON public.project_roles FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "project_roles_delete_admin"
  ON public.project_roles FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "pages_select"
  ON public.pages FOR SELECT
  TO authenticated
  USING (
    private.is_active_user()
    AND (
      private.is_admin()
      OR scope = 'workspace'
      OR (scope = 'private' AND owner_id = (SELECT auth.uid()))
      OR (scope = 'project' AND project_id IS NOT NULL AND private.is_project_member(project_id))
    )
  );

CREATE POLICY "pages_insert"
  ON public.pages FOR INSERT
  TO authenticated
  WITH CHECK (
    private.is_active_user()
    AND owner_id = (SELECT auth.uid())
    AND (
      private.is_admin()
      OR scope IN ('private', 'workspace')
      OR (scope = 'project' AND project_id IS NOT NULL AND private.is_project_member(project_id))
    )
  );

CREATE POLICY "pages_update"
  ON public.pages FOR UPDATE
  TO authenticated
  USING (
    private.is_active_user()
    AND (
      private.is_admin()
      OR scope = 'workspace'
      OR (scope = 'private' AND owner_id = (SELECT auth.uid()))
      OR (scope = 'project' AND project_id IS NOT NULL AND private.is_project_member(project_id))
    )
  )
  WITH CHECK (
    private.is_active_user()
    AND (
      private.is_admin()
      OR scope = 'workspace'
      OR (scope = 'private' AND owner_id = (SELECT auth.uid()))
      OR (scope = 'project' AND project_id IS NOT NULL AND private.is_project_member(project_id))
    )
  );

CREATE POLICY "pages_delete"
  ON public.pages FOR DELETE
  TO authenticated
  USING (
    private.is_active_user()
    AND (
      private.is_admin()
      OR (scope = 'private' AND owner_id = (SELECT auth.uid()))
      OR (scope = 'workspace' AND owner_id = (SELECT auth.uid()))
      OR (scope = 'project' AND entity_type = 'document' AND project_id IS NOT NULL AND private.is_project_member(project_id) AND owner_id = (SELECT auth.uid()))
    )
  );

CREATE POLICY "projects_select"
  ON public.projects FOR SELECT
  TO authenticated
  USING (private.is_project_member(id));

CREATE POLICY "projects_insert_admin"
  ON public.projects FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin() AND created_by = (SELECT auth.uid()));

CREATE POLICY "projects_update_admin"
  ON public.projects FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "projects_delete_admin"
  ON public.projects FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "project_members_select"
  ON public.project_members FOR SELECT
  TO authenticated
  USING (private.is_project_member(project_id));

CREATE POLICY "project_members_insert_admin"
  ON public.project_members FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "project_members_update_admin"
  ON public.project_members FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "project_members_delete_admin"
  ON public.project_members FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "tasks_select"
  ON public.tasks FOR SELECT
  TO authenticated
  USING (private.is_project_member(project_id));

CREATE POLICY "tasks_insert_admin"
  ON public.tasks FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin() AND created_by = (SELECT auth.uid()));

CREATE POLICY "tasks_update"
  ON public.tasks FOR UPDATE
  TO authenticated
  USING (private.is_project_member(project_id))
  WITH CHECK (private.is_project_member(project_id));

CREATE POLICY "tasks_delete_admin"
  ON public.tasks FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "task_assignees_select"
  ON public.task_assignees FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND private.is_project_member(t.project_id)
    )
  );

CREATE POLICY "task_assignees_insert_admin"
  ON public.task_assignees FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "task_assignees_delete_admin"
  ON public.task_assignees FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "deliverables_select"
  ON public.deliverables FOR SELECT
  TO authenticated
  USING (private.is_project_member(project_id));

CREATE POLICY "deliverables_insert"
  ON public.deliverables FOR INSERT
  TO authenticated
  WITH CHECK (
    private.is_active_user()
    AND created_by = (SELECT auth.uid())
    AND (
      private.is_admin()
      OR (
        private.is_project_member(project_id)
        AND EXISTS (
          SELECT 1 FROM public.task_assignees ta
          WHERE ta.task_id = deliverables.task_id
            AND ta.user_id = (SELECT auth.uid())
        )
      )
    )
  );

CREATE POLICY "deliverables_update"
  ON public.deliverables FOR UPDATE
  TO authenticated
  USING (private.is_project_member(project_id))
  WITH CHECK (private.is_project_member(project_id));

CREATE POLICY "deliverables_delete"
  ON public.deliverables FOR DELETE
  TO authenticated
  USING (
    private.is_admin()
    OR (
      private.is_project_member(project_id)
      AND NOT is_deadline_locked
      AND created_by = (SELECT auth.uid())
    )
  );

CREATE POLICY "daily_logs_select"
  ON public.daily_logs FOR SELECT
  TO authenticated
  USING (private.is_project_member(project_id));

CREATE POLICY "daily_logs_insert"
  ON public.daily_logs FOR INSERT
  TO authenticated
  WITH CHECK (
    private.is_active_user()
    AND private.is_project_member(project_id)
    AND (user_id = (SELECT auth.uid()) OR private.is_admin())
  );

CREATE POLICY "daily_logs_update"
  ON public.daily_logs FOR UPDATE
  TO authenticated
  USING (
    private.is_admin()
    OR (user_id = (SELECT auth.uid()) AND private.is_project_member(project_id))
  )
  WITH CHECK (
    private.is_admin()
    OR (user_id = (SELECT auth.uid()) AND private.is_project_member(project_id))
  );

CREATE POLICY "daily_logs_delete_admin"
  ON public.daily_logs FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "daily_log_comments_select"
  ON public.daily_log_comments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.daily_logs dl
      WHERE dl.id = daily_log_id AND private.is_project_member(dl.project_id)
    )
  );

CREATE POLICY "daily_log_comments_insert"
  ON public.daily_log_comments FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = (SELECT auth.uid())
    AND private.is_admin()
  );

CREATE POLICY "daily_log_comments_update"
  ON public.daily_log_comments FOR UPDATE
  TO authenticated
  USING (private.is_admin() AND author_id = (SELECT auth.uid()))
  WITH CHECK (private.is_admin() AND author_id = (SELECT auth.uid()));

CREATE POLICY "daily_log_comments_delete"
  ON public.daily_log_comments FOR DELETE
  TO authenticated
  USING (private.is_admin());

CREATE POLICY "custom_databases_select"
  ON public.custom_databases FOR SELECT
  TO authenticated
  USING (private.can_access_page(page_id));

CREATE POLICY "custom_databases_insert"
  ON public.custom_databases FOR INSERT
  TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND private.can_access_page(page_id));

CREATE POLICY "custom_databases_update"
  ON public.custom_databases FOR UPDATE
  TO authenticated
  USING (private.can_access_page(page_id))
  WITH CHECK (private.can_access_page(page_id));

CREATE POLICY "custom_databases_delete"
  ON public.custom_databases FOR DELETE
  TO authenticated
  USING (private.can_access_page(page_id));

CREATE POLICY "database_properties_select"
  ON public.database_properties FOR SELECT
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "database_properties_insert"
  ON public.database_properties FOR INSERT
  TO authenticated
  WITH CHECK (private.can_access_database(database_id));

CREATE POLICY "database_properties_update"
  ON public.database_properties FOR UPDATE
  TO authenticated
  USING (private.can_access_database(database_id))
  WITH CHECK (private.can_access_database(database_id));

CREATE POLICY "database_properties_delete"
  ON public.database_properties FOR DELETE
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "database_views_select"
  ON public.database_views FOR SELECT
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "database_views_insert"
  ON public.database_views FOR INSERT
  TO authenticated
  WITH CHECK (private.can_access_database(database_id));

CREATE POLICY "database_views_update"
  ON public.database_views FOR UPDATE
  TO authenticated
  USING (private.can_access_database(database_id))
  WITH CHECK (private.can_access_database(database_id));

CREATE POLICY "database_views_delete"
  ON public.database_views FOR DELETE
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "database_rows_select"
  ON public.database_rows FOR SELECT
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "database_rows_insert"
  ON public.database_rows FOR INSERT
  TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND private.can_access_database(database_id));

CREATE POLICY "database_rows_update"
  ON public.database_rows FOR UPDATE
  TO authenticated
  USING (private.can_access_database(database_id))
  WITH CHECK (private.can_access_database(database_id));

CREATE POLICY "database_rows_delete"
  ON public.database_rows FOR DELETE
  TO authenticated
  USING (private.can_access_database(database_id));

CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.is_admin());

CREATE POLICY "notifications_insert_active"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (
    private.is_admin()
    OR user_id = (SELECT auth.uid())
  );

CREATE POLICY "notifications_update_own"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "notifications_delete_own"
  ON public.notifications FOR DELETE
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR private.is_admin());

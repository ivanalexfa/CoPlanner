-- CoPlanner — 0003_storage_and_realtime.sql
-- Buckets de Storage (covers, block-media, log-evidences) y publicación Realtime.

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('covers', 'covers', true, 10485760),
  ('block-media', 'block-media', true, 26214400),
  ('log-evidences', 'log-evidences', false, 26214400)
ON CONFLICT (id) DO NOTHING;

-- Políticas para bucket covers (SELECT + INSERT + UPDATE + DELETE para upsert limpio)
CREATE POLICY "covers_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'covers');

CREATE POLICY "covers_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'covers' AND private.is_active_user());

CREATE POLICY "covers_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'covers' AND private.is_active_user())
  WITH CHECK (bucket_id = 'covers' AND private.is_active_user());

CREATE POLICY "covers_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'covers' AND (private.is_admin() OR owner_id = (SELECT auth.uid())::text));

-- Políticas para bucket block-media
CREATE POLICY "block_media_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'block-media');

CREATE POLICY "block_media_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'block-media' AND private.is_active_user());

CREATE POLICY "block_media_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'block-media' AND private.is_active_user())
  WITH CHECK (bucket_id = 'block-media' AND private.is_active_user());

CREATE POLICY "block_media_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'block-media' AND (private.is_admin() OR owner_id = (SELECT auth.uid())::text));

-- Políticas para bucket privado log-evidences (ruta: {project_id}/{user_id}/{filename})
CREATE POLICY "log_evidences_select"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'log-evidences'
    AND (
      private.is_admin()
      OR (
        (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
        AND private.is_project_member(((storage.foldername(name))[1])::uuid)
      )
    )
  );

CREATE POLICY "log_evidences_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'log-evidences'
    AND private.is_active_user()
    AND (
      private.is_admin()
      OR (
        (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
        AND private.is_project_member(((storage.foldername(name))[1])::uuid)
      )
    )
  );

CREATE POLICY "log_evidences_update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'log-evidences'
    AND (
      private.is_admin()
      OR owner_id = (SELECT auth.uid())::text
    )
  )
  WITH CHECK (
    bucket_id = 'log-evidences'
    AND (
      private.is_admin()
      OR owner_id = (SELECT auth.uid())::text
    )
  );

CREATE POLICY "log_evidences_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'log-evidences'
    AND (
      private.is_admin()
      OR owner_id = (SELECT auth.uid())::text
    )
  );

-- Publicación Realtime
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'pages',
    'projects',
    'project_members',
    'tasks',
    'deliverables',
    'daily_logs',
    'daily_log_comments',
    'custom_databases',
    'database_properties',
    'database_views',
    'database_rows',
    'notifications'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END;
$$;

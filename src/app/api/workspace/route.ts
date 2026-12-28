import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { PUBLIC_PROFILE_COLUMNS, requireUser } from "@/lib/auth";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;
  const isAdmin = user.system_role === "admin";

  const [projectsRes, pagesRes, profilesRes] = await Promise.all([
    isAdmin
      ? query("SELECT * FROM public.projects ORDER BY created_at DESC")
      : query(
          `SELECT p.*
           FROM public.projects p
           JOIN public.project_members pm ON pm.project_id = p.id
           WHERE pm.user_id = $1
           ORDER BY p.created_at DESC`,
          [user.id]
        ),
    isAdmin
      ? query(
          `SELECT id, parent_page_id, scope, project_id, entity_type, title, icon, position, is_archived, owner_id, updated_by, created_at, updated_at
           FROM public.pages
           WHERE is_archived = false
           ORDER BY position ASC, created_at ASC`
        )
      : query(
          `WITH RECURSIVE task_subtree AS (
             SELECT pg.id, pg.entity_type, pg.id AS root_task_page_id
             FROM public.pages pg
             WHERE pg.entity_type = 'task' AND pg.is_archived = false
             UNION ALL
             SELECT child.id, child.entity_type, ts.root_task_page_id
             FROM public.pages child
             JOIN task_subtree ts ON child.parent_page_id = ts.id
             WHERE child.is_archived = false
           )
           SELECT pg.id, pg.parent_page_id, pg.scope, pg.project_id, pg.entity_type, pg.title, pg.icon, pg.position, pg.is_archived, pg.owner_id, pg.updated_by, pg.created_at, pg.updated_at
           FROM public.pages pg
           LEFT JOIN task_subtree ts ON ts.id = pg.id
           WHERE pg.is_archived = false
             AND (
               pg.scope = 'workspace'
               OR (pg.scope = 'private' AND pg.owner_id = $1)
               OR (
                 pg.scope = 'project'
                 AND ts.root_task_page_id IS NULL
                 AND pg.project_id IN (
                   SELECT project_id FROM public.project_members WHERE user_id = $1
                 )
               )
               OR (
                 pg.scope = 'project'
                 AND ts.root_task_page_id IS NOT NULL
                 AND EXISTS (
                   SELECT 1 FROM public.tasks t
                   WHERE t.page_id = ts.root_task_page_id
                     AND (
                       t.reviewer_id = $1
                       OR EXISTS (
                         SELECT 1 FROM public.task_assignees ta
                         WHERE ta.task_id = t.id AND ta.user_id = $1
                       )
                     )
                 )
               )
             )
           ORDER BY pg.position ASC, pg.created_at ASC`,
          [user.id]
        ),
    query(
      `SELECT ${PUBLIC_PROFILE_COLUMNS} FROM public.profiles ORDER BY full_name ASC`
    ),
  ]);

  return NextResponse.json({
    projects: projectsRes.rows,
    pages: pagesRes.rows.map((p) => ({ ...p, cover_url: null, blocks: [] })),
    profiles: profilesRes.rows,
  });
}

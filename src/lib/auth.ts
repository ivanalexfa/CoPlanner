import { cache } from "react";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { generateSessionToken, hashSessionToken } from "@/lib/password";
import type { Profile } from "@/types/database";

export const SESSION_COOKIE_NAME = "coplanner_session";
const SESSION_DAYS = 14;

export function isCookieSecure(): boolean {
  return process.env.COOKIE_SECURE === "true";
}

export const PUBLIC_PROFILE_COLUMNS =
  "id, email, full_name, avatar_url, system_role, department, is_active, created_at, updated_at";

export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await query(
    `INSERT INTO public.sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [userId, tokenHash, expiresAt.toISOString()]
  );

  return { token, expiresAt };
}

export function attachSessionCookie(
  response: NextResponse,
  token: string,
  expiresAt: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    path: "/",
    maxAge: 0,
  });
}

export async function deleteSessionByToken(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await query("DELETE FROM public.sessions WHERE token_hash = $1", [tokenHash]);
}

export async function revokeUserSessions(userId: string): Promise<void> {
  await query("DELETE FROM public.sessions WHERE user_id = $1", [userId]);
}

export const getVerifiedSessionProfile = cache(async (): Promise<{
  userId: string;
  profile: Profile;
} | null> => {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const tokenHash = hashSessionToken(token);
  const res = await query<Profile>(
    `SELECT p.id, p.email, p.full_name, p.avatar_url, p.system_role, p.department, p.is_active, p.created_at, p.updated_at
     FROM public.sessions s
     JOIN public.profiles p ON p.id = s.user_id
     WHERE s.token_hash = $1
       AND s.expires_at > now()
       AND p.is_active = true
     LIMIT 1`,
    [tokenHash]
  );

  const profile = res.rows[0];
  if (!profile) return null;

  return { userId: profile.id, profile };
});

export async function requireUser(): Promise<
  { user: Profile; response?: never } | { user?: never; response: NextResponse }
> {
  const session = await getVerifiedSessionProfile();
  if (!session) {
    return {
      response: NextResponse.json({ error: "No autorizado." }, { status: 401 }),
    };
  }
  return { user: session.profile };
}

export async function requireAdmin(): Promise<
  { user: Profile; response?: never } | { user?: never; response: NextResponse }
> {
  const res = await requireUser();
  if (res.response) return res;
  if (res.user.system_role !== "admin") {
    return {
      response: NextResponse.json(
        { error: "Solo los administradores pueden realizar esta acción." },
        { status: 403 }
      ),
    };
  }
  return res;
}

export async function isProjectMember(
  user: Profile,
  projectId: string
): Promise<boolean> {
  if (user.system_role === "admin") return true;
  const res = await query(
    `SELECT 1 FROM public.project_members WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
    [projectId, user.id]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function canAccessTask(
  user: Profile,
  taskId: string
): Promise<boolean> {
  if (user.system_role === "admin") return true;
  const res = await query(
    `SELECT 1
     FROM public.tasks t
     WHERE t.id = $1
       AND (
         t.reviewer_id = $2
         OR EXISTS (
           SELECT 1 FROM public.task_assignees ta
           WHERE ta.task_id = t.id AND ta.user_id = $2
         )
       )
     LIMIT 1`,
    [taskId, user.id]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function canAccessDeliverable(
  user: Profile,
  deliverable: { task_id: string; assignee_id: string | null; created_by: string }
): Promise<boolean> {
  if (user.system_role === "admin") return true;
  if (deliverable.assignee_id === user.id || deliverable.created_by === user.id) {
    return true;
  }
  if (deliverable.assignee_id === null) {
    return canAccessTask(user, deliverable.task_id);
  }
  return false;
}

export async function canAccessPage(
  user: Profile,
  pageId: string
): Promise<boolean> {
  const res = await query<{
    scope: string;
    owner_id: string;
    project_id: string | null;
    entity_type: string;
  }>(
    `SELECT scope, owner_id, project_id, entity_type FROM public.pages WHERE id = $1 LIMIT 1`,
    [pageId]
  );
  const page = res.rows[0];
  if (!page) return false;
  if (user.system_role === "admin") return true;
  if (page.scope === "workspace") return true;
  if (page.scope === "private") return page.owner_id === user.id;
  if (page.scope === "project" && page.project_id) {
    const taskAncestor = await query<{ id: string }>(
      `WITH RECURSIVE ancestors AS (
         SELECT id, parent_page_id, entity_type
         FROM public.pages
         WHERE id = $1
         UNION ALL
         SELECT p.id, p.parent_page_id, p.entity_type
         FROM public.pages p
         JOIN ancestors a ON p.id = a.parent_page_id
       )
       SELECT id FROM ancestors WHERE entity_type = 'task' LIMIT 1`,
      [pageId]
    );
    const taskPageId = taskAncestor.rows[0]?.id;
    if (taskPageId) {
      const taskRes = await query(
        `SELECT 1
         FROM public.tasks t
         WHERE t.page_id = $1
           AND (
             t.reviewer_id = $2
             OR EXISTS (
               SELECT 1 FROM public.task_assignees ta
               WHERE ta.task_id = t.id AND ta.user_id = $2
             )
           )
         LIMIT 1`,
        [taskPageId, user.id]
      );
      return (taskRes.rowCount ?? 0) > 0;
    }
    return isProjectMember(user, page.project_id);
  }
  return false;
}

export async function canAccessDatabase(
  user: Profile,
  databaseId: string
): Promise<boolean> {
  const res = await query<{ page_id: string }>(
    `SELECT page_id FROM public.custom_databases WHERE id = $1 LIMIT 1`,
    [databaseId]
  );
  const db = res.rows[0];
  if (!db) return false;
  return canAccessPage(user, db.page_id);
}

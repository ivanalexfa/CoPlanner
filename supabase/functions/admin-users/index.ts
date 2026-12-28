import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, PATCH, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Configuración del servidor incompleta." }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return jsonResponse({ error: "No autorizado." }, 401);
  }

  const token = authHeader.replace("Bearer ", "").trim();
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user: caller },
    error: callerError,
  } = await adminClient.auth.getUser(token);

  if (callerError || !caller) {
    return jsonResponse({ error: "Sesión inválida o expirada." }, 401);
  }

  const { data: callerProfile, error: profileErr } = await adminClient
    .from("profiles")
    .select("id, system_role, is_active")
    .eq("id", caller.id)
    .single();

  if (profileErr || !callerProfile || !callerProfile.is_active || callerProfile.system_role !== "admin") {
    return jsonResponse({ error: "Solo los administradores pueden gestionar usuarios." }, 403);
  }

  if (req.method === "POST") {
    let payload: { email?: string; password?: string; full_name?: string; system_role?: string };
    try {
      payload = await req.json();
    } catch {
      return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
    }

    const email = payload.email?.trim().toLowerCase() ?? "";
    const password = payload.password ?? "";
    const fullName = payload.full_name?.trim() || email.split("@")[0];
    const systemRole = payload.system_role === "admin" ? "admin" : "member";

    if (!email || !email.includes("@")) {
      return jsonResponse({ error: "Correo electrónico inválido." }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: "La contraseña temporal debe tener al menos 8 caracteres." }, 400);
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (createError || !created.user) {
      return jsonResponse({ error: createError?.message ?? "No se pudo crear el usuario." }, 400);
    }

    const { data: profile, error: upsertError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName,
          system_role: systemRole,
          is_active: true,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (upsertError) {
      return jsonResponse({ error: upsertError.message }, 500);
    }

    return jsonResponse({ user: profile }, 201);
  }

  if (req.method === "PATCH") {
    let payload: {
      userId?: string;
      full_name?: string;
      system_role?: string;
      is_active?: boolean;
      new_password?: string;
    };
    try {
      payload = await req.json();
    } catch {
      return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
    }

    const userId = payload.userId?.trim();
    if (!userId) {
      return jsonResponse({ error: "Falta el identificador del usuario." }, 400);
    }

    if (userId === caller.id && payload.is_active === false) {
      return jsonResponse({ error: "No puedes desactivar tu propia cuenta administradora." }, 400);
    }

    if (userId === caller.id && payload.system_role === "member") {
      return jsonResponse({ error: "No puedes quitarte el rol de administrador a ti mismo." }, 400);
    }

    const profileUpdates: Record<string, unknown> = {};
    if (typeof payload.full_name === "string") {
      profileUpdates.full_name = payload.full_name.trim();
    }
    if (payload.system_role === "admin" || payload.system_role === "member") {
      profileUpdates.system_role = payload.system_role;
    }
    if (typeof payload.is_active === "boolean") {
      profileUpdates.is_active = payload.is_active;
    }

    if (typeof payload.new_password === "string" && payload.new_password.length > 0) {
      if (payload.new_password.length < 8) {
        return jsonResponse({ error: "La nueva contraseña debe tener al menos 8 caracteres." }, 400);
      }
      const { error: pwError } = await adminClient.auth.admin.updateUserById(userId, {
        password: payload.new_password,
      });
      if (pwError) {
        return jsonResponse({ error: pwError.message }, 400);
      }
    }

    if (payload.is_active === false) {
      await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: "876000h",
      });
    } else if (payload.is_active === true) {
      await adminClient.auth.admin.updateUserById(userId, {
        ban_duration: "none",
      });
    }

    let updatedProfile = null;
    if (Object.keys(profileUpdates).length > 0) {
      const { data, error: updErr } = await adminClient
        .from("profiles")
        .update(profileUpdates)
        .eq("id", userId)
        .select("*")
        .single();

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400);
      }
      updatedProfile = data;
    } else {
      const { data } = await adminClient.from("profiles").select("*").eq("id", userId).single();
      updatedProfile = data;
    }

    return jsonResponse({ user: updatedProfile });
  }

  return jsonResponse({ error: "Método no permitido." }, 405);
});

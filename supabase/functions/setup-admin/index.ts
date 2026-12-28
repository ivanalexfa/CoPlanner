import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  if (req.method === "GET") {
    const { count, error } = await adminClient
      .from("profiles")
      .select("id", { count: "exact", head: true });

    if (error) {
      return jsonResponse({ error: error.message }, 500);
    }

    return jsonResponse({ needsSetup: (count ?? 0) === 0 });
  }

  if (req.method === "POST") {
    const { count, error: countError } = await adminClient
      .from("profiles")
      .select("id", { count: "exact", head: true });

    if (countError) {
      return jsonResponse({ error: countError.message }, 500);
    }

    if ((count ?? 0) > 0) {
      return jsonResponse(
        { error: "El workspace ya tiene una cuenta administradora configurada." },
        409
      );
    }

    let payload: { email?: string; password?: string; full_name?: string };
    try {
      payload = await req.json();
    } catch {
      return jsonResponse({ error: "Cuerpo JSON inválido." }, 400);
    }

    const email = payload.email?.trim().toLowerCase() ?? "";
    const password = payload.password ?? "";
    const fullName = payload.full_name?.trim() ?? "";

    if (!email || !email.includes("@")) {
      return jsonResponse({ error: "Ingresa un correo electrónico válido." }, 400);
    }
    if (password.length < 8) {
      return jsonResponse({ error: "La contraseña debe tener al menos 8 caracteres." }, 400);
    }
    if (fullName.length < 2) {
      return jsonResponse({ error: "Ingresa el nombre completo del administrador." }, 400);
    }

    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (createError || !created.user) {
      return jsonResponse({ error: createError?.message ?? "No se pudo crear el administrador." }, 400);
    }

    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert(
        {
          id: created.user.id,
          email,
          full_name: fullName,
          system_role: "admin",
          is_active: true,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      return jsonResponse({ error: profileError.message }, 500);
    }

    return jsonResponse({ ok: true, userId: created.user.id }, 201);
  }

  return jsonResponse({ error: "Método no permitido." }, 405);
});

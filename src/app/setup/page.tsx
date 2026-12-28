"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CoPlannerLogo from "@/components/brand/CoPlannerLogo";

export default function SetupPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/setup")
      .then((r) => r.json())
      .then((data) => {
        if (data?.error) setError(data.error);
        setNeedsSetup(Boolean(data?.needsSetup));
      })
      .catch(() => setError("No se pudo comprobar el estado inicial."))
      .finally(() => setChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "No se pudo completar la configuración.");
        return;
      }

      // /api/setup ya crea la cookie HTTP-only de sesión
      router.replace("/admin/dashboard");
      router.refresh();
    } catch {
      setError("Error de red al crear la cuenta administradora.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[#FAFBF9] dark:bg-[#0E1715]">
      <div className="w-full max-w-md space-y-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <CoPlannerLogo height={34} />
          <div className="space-y-1">
            <h1 className="text-xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
              Configuración inicial
            </h1>
            <p className="text-xs text-neutral-500">
              Crea la primera cuenta de Administrador para tu workspace local de CoPlanner.
            </p>
          </div>
        </div>

        {checking ? (
          <div className="card-flat p-6 text-center text-xs text-neutral-500 font-mono-tech uppercase tracking-wider">
            Verificando estado del workspace…
          </div>
        ) : !needsSetup ? (
          <div className="card-flat p-6 space-y-4 text-center">
            {error && (
              <p className="text-xs text-[#B91C1C] dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2">
                {error}
              </p>
            )}
            <p className="text-sm text-neutral-700 dark:text-neutral-200">
              {error
                ? "Revisa la conexión a PostgreSQL e inténtalo de nuevo."
                : "Este workspace ya tiene un administrador registrado."}
            </p>
            <Link href="/login" className="btn-primary w-full">
              Ir a iniciar sesión
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="card-flat p-6 space-y-5">
            <div>
              <label htmlFor="full-name" className="label-tech">
                Nombre completo
              </label>
              <input
                id="full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Laura Méndez"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="setup-email" className="label-tech">
                Correo del administrador
              </label>
              <input
                id="setup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@tuempresa.com"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="setup-password" className="label-tech">
                Contraseña (mínimo 8 caracteres)
              </label>
              <div className="relative">
                <input
                  id="setup-password"
                  type={showPass ? "text" : "password"}
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                  aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPass ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2"
              >
                {error}
              </p>
            )}

            <button type="submit" disabled={saving} className="btn-primary w-full py-2.5">
              {saving ? "Creando cuenta…" : "Crear administrador y entrar"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

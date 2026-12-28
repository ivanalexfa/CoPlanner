"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import CoPlannerLogo from "@/components/brand/CoPlannerLogo";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/setup")
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.needsSetup) {
          setNeedsSetup(true);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError((err as Error).message || "Correo o contraseña incorrectos.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[#FAFBF9] dark:bg-[#0E1715]">
      <div className="w-full max-w-sm space-y-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <CoPlannerLogo height={34} />
          <div className="space-y-1">
            <h1 className="text-xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
              Iniciar sesión
            </h1>
            <p className="text-[11px] text-neutral-500 font-mono-tech uppercase tracking-[0.18em]">
              Proyectos · Bitácora · Workspace
            </p>
          </div>
        </div>

        {!checkingSetup && needsSetup && (
          <div className="card-flat border border-[#0F5C4D]/40 bg-[#0F5C4D]/[0.03] p-4 space-y-2">
            <p className="text-xs font-semibold text-neutral-900 dark:text-white">
              Configuración inicial pendiente
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Aún no existe una cuenta administradora en este workspace.
            </p>
            <Link
              href="/setup"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C4D] dark:text-emerald-400 hover:underline"
            >
              <span>Crear primer administrador</span>
              <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
            </Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="card-flat p-6 space-y-5">
          <div>
            <label htmlFor="email" className="label-tech">
              Correo electrónico
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@tuempresa.com"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="password" className="label-tech">
              Contraseña
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPass ? "text" : "password"}
                autoComplete="current-password"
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

          <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
            {loading ? "Entrando…" : "Entrar"}
          </button>
        </form>

        <p className="text-center text-[11px] text-neutral-400 leading-relaxed">
          ¿No tienes cuenta? Solicita el acceso al administrador del sistema.
        </p>
      </div>
    </div>
  );
}

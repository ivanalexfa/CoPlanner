"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { DEPARTMENT_PRESETS } from "@/lib/domain";
import { formatShortDate, getInitials } from "@/lib/utils";
import type { Profile, ProjectRole, SystemRole } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import {
  ActiveIndicator,
  CollapseSection,
  StaggerItem,
  StaggerList,
  TabPanelSlide,
  TactilePop,
} from "@/lib/motion/primitives";
import {
  EASE_OUT,
  REDUCED_FADE,
  SPRING_LAYOUT,
  SPRING_PANEL,
} from "@/lib/motion/transitions";

const ROLE_COLORS = [
  "#0F5C4D",
  "#10B981",
  "#334155",
  "#047857",
  "#6D28D9",
  "#B45309",
  "#B91C1C",
];

export default function AdminUsersPage() {
  const { profile: currentProfile, refreshWorkspace } = useWorkspace();
  const reduced = useReducedMotion();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState<"usuarios" | "roles">("usuarios");
  const [users, setUsers] = useState<Profile[]>([]);
  const [roles, setRoles] = useState<ProjectRole[]>([]);
  const [loading, setLoading] = useState(true);

  // Crear usuario
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [formEmail, setFormEmail] = useState("");
  const [formName, setFormName] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<SystemRole>("member");
  const [formDepartment, setFormDepartment] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);

  // Restablecer contraseña
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [lastResetEmail, setLastResetEmail] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    if (resetTarget?.email) setLastResetEmail(resetTarget.email);
  }, [resetTarget]);

  // Roles por proyecto
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleDesc, setNewRoleDesc] = useState("");
  const [newRoleColor, setNewRoleColor] = useState("#0F5C4D");
  const [savingRole, setSavingRole] = useState(false);

  // Edición de rol existente
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleName, setEditRoleName] = useState("");
  const [editRoleDesc, setEditRoleDesc] = useState("");
  const [editRoleColor, setEditRoleColor] = useState("#0F5C4D");
  const [updatingRole, setUpdatingRole] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, rRes] = await Promise.all([
        apiFetch<{ users: Profile[] }>("/api/admin/users"),
        apiFetch<{ roles: ProjectRole[] }>("/api/roles"),
      ]);
      setUsers(uRes.users || []);
      setRoles(rRes.roles || []);
    } catch (err) {
      toast.error("Error al cargar datos", (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: formEmail.trim().toLowerCase(),
          full_name: formName.trim(),
          password: formPassword,
          system_role: formRole,
          department: formDepartment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error("No se pudo crear el usuario", data?.error);
        return;
      }
      toast.success(
        "Usuario creado",
        `${formEmail} puede ingresar con su contraseña temporal.`
      );
      setFormEmail("");
      setFormName("");
      setFormPassword("");
      setFormRole("member");
      setFormDepartment("");
      setShowCreateUser(false);
      await Promise.all([loadData(), refreshWorkspace()]);
    } finally {
      setCreatingUser(false);
    }
  };

  const patchUser = async (userId: string, body: Record<string, unknown>, okMsg: string) => {
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error("No se pudo actualizar", data?.error);
      return false;
    }
    toast.success("Actualizado", okMsg);
    await Promise.all([loadData(), refreshWorkspace()]);
    return true;
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    const ok = await patchUser(
      resetTarget.id,
      { new_password: resetPassword },
      `Contraseña restablecida para ${resetTarget.email}.`
    );
    setResetting(false);
    if (ok) {
      setResetTarget(null);
      setResetPassword("");
    }
  };

  const handleAddRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setSavingRole(true);
    try {
      await apiFetch("/api/roles", {
        method: "POST",
        body: JSON.stringify({
          name: newRoleName.trim(),
          description: newRoleDesc.trim(),
          color: newRoleColor,
        }),
      });
      toast.success("Rol creado", newRoleName.trim());
      setNewRoleName("");
      setNewRoleDesc("");
      loadData();
    } catch (err) {
      toast.error("No se pudo crear el rol", (err as Error).message);
    } finally {
      setSavingRole(false);
    }
  };

  const startEditRole = (role: ProjectRole) => {
    setEditingRoleId(role.id);
    setEditRoleName(role.name);
    setEditRoleDesc(role.description || "");
    setEditRoleColor(role.color || "#0F5C4D");
  };

  const cancelEditRole = () => {
    setEditingRoleId(null);
    setEditRoleName("");
    setEditRoleDesc("");
    setEditRoleColor("#0F5C4D");
  };

  const handleUpdateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoleId || !editRoleName.trim()) return;
    setUpdatingRole(true);
    try {
      await apiFetch(`/api/roles/${editingRoleId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editRoleName.trim(),
          description: editRoleDesc.trim(),
          color: editRoleColor,
        }),
      });
      toast.success("Rol actualizado", editRoleName.trim());
      cancelEditRole();
      loadData();
    } catch (err) {
      toast.error("No se pudo actualizar el rol", (err as Error).message);
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleDeleteRole = async (role: ProjectRole) => {
    const ok = await confirm({
      title: "Eliminar rol",
      description: `Se eliminará el rol "${role.name}". Los miembros conservarán su acceso al proyecto.`,
      confirmLabel: "Eliminar rol",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/roles/${role.id}`, { method: "DELETE" });
      toast.success("Rol eliminado", role.name);
      if (editingRoleId === role.id) cancelEditRole();
      loadData();
    } catch (err) {
      toast.error("No se pudo eliminar", (err as Error).message);
    }
  };

  const tabClass = (key: "usuarios" | "roles") =>
    `relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide whitespace-nowrap transition-[color] duration-150 ${
      tab === key
        ? "text-neutral-950 dark:text-white"
        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
    }`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="space-y-2">
          <div className="kicker-line">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            Administración
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
            Usuarios y Roles
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Administra las cuentas del workspace y el catálogo de roles asignables por proyecto.
          </p>
        </div>

        <AnimatePresence initial={false}>
          {tab === "usuarios" && (
            <m.div
              key="new-user-cta"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
              animate={
                reduced
                  ? { opacity: 1, transition: REDUCED_FADE }
                  : { opacity: 1, scale: 1, transition: { duration: 0.16, ease: EASE_OUT } }
              }
              exit={
                reduced
                  ? { opacity: 0, transition: REDUCED_FADE }
                  : { opacity: 0, scale: 0.96, transition: { duration: 0.12, ease: "easeIn" } }
              }
              className="shrink-0"
            >
              <button
                type="button"
                onClick={() => setShowCreateUser((v) => !v)}
                className="btn-primary shrink-0"
              >
                <AppIcon name={showCreateUser ? "close" : "person_add"} size={16} />
                {showCreateUser ? "Cancelar" : "Nuevo usuario"}
              </button>
            </m.div>
          )}
        </AnimatePresence>
      </header>

      <div className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-neutral-200 dark:border-[#263D37]" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "usuarios"} onClick={() => setTab("usuarios")} className={tabClass("usuarios")}>
          <AppIcon name="group" size={16} className={`${tab === "usuarios" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Cuentas ({users.length})
          {tab === "usuarios" && (
            <ActiveIndicator id="admin-users-tab" variant="underline" />
          )}
        </button>
        <button type="button" role="tab" aria-selected={tab === "roles"} onClick={() => setTab("roles")} className={tabClass("roles")}>
          <AppIcon name="badge" size={16} className={`${tab === "roles" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Roles por proyecto ({roles.length})
          {tab === "roles" && (
            <ActiveIndicator id="admin-users-tab" variant="underline" />
          )}
        </button>
      </div>

      <TabPanelSlide panelKey={tab} direction={tab === "usuarios" ? -1 : 1}>
      {tab === "usuarios" ? (
        <div className="space-y-6">
          <CollapseSection open={showCreateUser}>
            <form onSubmit={handleCreateUser} className="card-flat p-5 sm:p-6 space-y-5">
              <div className="flex items-center gap-2">
                <AppIcon name="person_add" size={20} className="text-[#0F5C4D] dark:text-emerald-400" />
                <h2 className="text-sm font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
                  Crear nueva cuenta
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="u-email" className="label-tech">
                    Correo electrónico
                  </label>
                  <input
                    id="u-email"
                    type="email"
                    required
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="miembro@empresa.com"
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="u-name" className="label-tech">
                    Nombre completo
                  </label>
                  <input
                    id="u-name"
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ej. Carlos Rivera"
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="u-dept" className="label-tech">
                    Área / Departamento
                  </label>
                  <input
                    id="u-dept"
                    type="text"
                    list="dept-presets"
                    value={formDepartment}
                    onChange={(e) => setFormDepartment(e.target.value)}
                    placeholder="Ej. Modelado, Dibujo, Diseño"
                    className="input-field"
                  />
                  <datalist id="dept-presets">
                    {DEPARTMENT_PRESETS.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label htmlFor="u-pass" className="label-tech">
                    Contraseña temporal
                  </label>
                  <div className="relative">
                    <input
                      id="u-pass"
                      type={showPass ? "text" : "password"}
                      minLength={8}
                      required
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      className="input-field pr-10 font-mono-tech"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute inset-y-0 right-0 px-3 text-neutral-400 hover:text-neutral-800 dark:hover:text-white"
                      aria-label={showPass ? "Ocultar contraseña" : "Mostrar contraseña"}
                    >
                      <AppIcon name={showPass ? "visibility_off" : "visibility"} size={18} />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <span className="label-tech">Rol de sistema</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    {
                      value: "member" as const,
                      label: "Miembro",
                      icon: "badge",
                      desc: "Solo ve proyectos asignados, desglosa entregables propios y llena su bitácora diaria.",
                    },
                    {
                      value: "admin" as const,
                      label: "Administrador",
                      icon: "admin_panel_settings",
                      desc: "Control total: proyectos, fechas límite, usuarios, roles y comentarios en bitácoras.",
                    },
                  ].map((item) => {
                    const active = formRole === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        onClick={() => setFormRole(item.value)}
                        className={`text-left p-3.5 rounded-sm border transition-[background-color,border-color,box-shadow] duration-150 ${
                          active
                            ? "border-[#0F5C4D] bg-[#0F5C4D]/5 ring-1 ring-[#0F5C4D]"
                            : "border-neutral-200 dark:border-[#263D37] hover:border-neutral-400"
                        }`}
                      >
                        <span className="flex items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-white">
                          <TactilePop active={active}>
                            <AppIcon name={item.icon} size={18} className={`${ active ? "text-[#0F5C4D] dark:text-emerald-400" : "text-neutral-400" }`} />
                          </TactilePop>
                          {item.label}
                        </span>
                        <span className="block mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                          {item.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateUser(false)}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
                <button type="submit" disabled={creatingUser} className="btn-primary">
                  {creatingUser ? "Creando…" : "Crear usuario"}
                </button>
              </div>
            </form>
          </CollapseSection>

          <CollapseSection open={Boolean(resetTarget)}>
            <form onSubmit={handleResetPassword} className="card-flat border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-amber-950/20 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white">
                  Restablecer contraseña · {resetTarget?.email || lastResetEmail}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setResetTarget(null);
                    setResetPassword("");
                  }}
                  className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                >
                  <AppIcon name="close" size={18} />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  minLength={8}
                  required
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Nueva contraseña temporal (mín. 8 caracteres)"
                  className="input-field font-mono-tech"
                />
                <button type="submit" disabled={resetting} className="btn-primary shrink-0">
                  {resetting ? "Guardando…" : "Guardar contraseña"}
                </button>
              </div>
            </form>
          </CollapseSection>

          <div className="card-flat overflow-x-auto">
            {loading ? (
              <div className="p-8 text-center text-xs text-neutral-400 font-mono-tech uppercase">
                Cargando usuarios…
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-[#1C2E29] border-b border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500">
                  <tr>
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Área</th>
                    <th className="px-4 py-3">Rol sistema</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Alta</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-[#263D37]">
                  {users.map((u) => {
                    const isMe = u.id === currentProfile?.id;
                    return (
                      <tr key={u.id} className="hover:bg-neutral-50/70 dark:hover:bg-[#1C2E29]/40">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-none bg-[#0F5C4D] text-white flex items-center justify-center text-[11px] font-semibold font-mono-tech shrink-0">
                              {getInitials(u.full_name, u.email)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-semibold text-neutral-900 dark:text-white truncate">
                                {u.full_name || "Sin nombre"}
                                {isMe && (
                                  <span className="ml-1.5 text-[10px] font-mono-tech uppercase text-[#0F5C4D] dark:text-emerald-400">
                                    (tú)
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-neutral-500 truncate">{u.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Área de ${u.email}`}
                            value={u.department || ""}
                            onChange={(e) =>
                              patchUser(
                                u.id,
                                { department: e.target.value },
                                `Área de ${u.full_name || u.email} actualizada.`
                              )
                            }
                            className="input-field py-1.5 text-xs max-w-[150px]"
                          >
                            <option value="">Sin asignar</option>
                            {DEPARTMENT_PRESETS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                            {u.department &&
                              !DEPARTMENT_PRESETS.includes(
                                u.department as (typeof DEPARTMENT_PRESETS)[number]
                              ) && <option value={u.department}>{u.department}</option>}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Rol de ${u.email}`}
                            disabled={isMe}
                            value={u.system_role}
                            onChange={(e) =>
                              patchUser(
                                u.id,
                                { system_role: e.target.value },
                                `Rol de ${u.full_name || u.email} actualizado.`
                              )
                            }
                            className="input-field py-1.5 text-xs max-w-[140px]"
                          >
                            <option value="member">Miembro</option>
                            <option value="admin">Administrador</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase tracking-wider ${
                              u.is_active
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                                : "bg-neutral-100 text-neutral-500 border-neutral-300 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                            }`}
                          >
                            {u.is_active ? "Activo" : "Desactivado"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono-tech text-neutral-500">
                          {formatShortDate(u.created_at)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setResetTarget(u)}
                              className="btn-secondary py-1.5 px-2.5 text-[11px]"
                            >
                              Restablecer clave
                            </button>
                            {!isMe && (
                              <button
                                type="button"
                                onClick={() =>
                                  patchUser(
                                    u.id,
                                    { is_active: !u.is_active },
                                    u.is_active ? "Cuenta desactivada." : "Cuenta reactivada."
                                  )
                                }
                                className="btn-secondary py-1.5 px-2.5 text-[11px]"
                              >
                                {u.is_active ? "Desactivar" : "Activar"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleAddRole} className="card-flat p-5 space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
              Agregar rol de proyecto
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label htmlFor="role-name" className="label-tech">
                  Nombre del rol
                </label>
                <input
                  id="role-name"
                  required
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  placeholder="Ej. Arquitecto Frontend"
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="role-desc" className="label-tech">
                  Descripción
                </label>
                <input
                  id="role-desc"
                  value={newRoleDesc}
                  onChange={(e) => setNewRoleDesc(e.target.value)}
                  placeholder="Responsabilidades principales"
                  className="input-field"
                />
              </div>
              <div>
                <span className="label-tech">Color identificador</span>
                <div className="flex items-center gap-2 pt-1.5">
                  {ROLE_COLORS.map((hex) => {
                    const active = newRoleColor === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setNewRoleColor(hex)}
                        style={{ backgroundColor: hex }}
                        className="relative w-6 h-6 rounded-sm"
                        aria-label={`Color ${hex}`}
                        aria-pressed={active}
                      >
                        {active && (
                          <m.span
                            layoutId="new-role-color-ring"
                            aria-hidden="true"
                            transition={reduced ? REDUCED_FADE : SPRING_LAYOUT}
                            className="pointer-events-none absolute -inset-[3px] border-2 border-neutral-900 dark:border-white"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={savingRole} className="btn-primary">
                {savingRole ? "Guardando…" : "Crear rol"}
              </button>
            </div>
          </form>

          <StaggerList className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {roles.map((r, idx) => {
              const isEditing = editingRoleId === r.id;
              return (
                <StaggerItem key={r.id} index={idx} className="flex">
                <m.div
                  layout
                  transition={reduced ? REDUCED_FADE : SPRING_PANEL}
                  className="card-flat w-full p-4 flex flex-col justify-between gap-3 overflow-hidden"
                >
                  <AnimatePresence mode="wait" initial={false}>
                  {isEditing ? (
                    <m.form
                      key="edit"
                      onSubmit={handleUpdateRole}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={
                        reduced
                          ? { opacity: 1, transition: REDUCED_FADE }
                          : { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT } }
                      }
                      exit={
                        reduced
                          ? { opacity: 0, transition: REDUCED_FADE }
                          : { opacity: 0, y: -4, transition: { duration: 0.12, ease: "easeIn" } }
                      }
                      className="space-y-3"
                    >
                      <div>
                        <label htmlFor={`edit-role-name-${r.id}`} className="label-tech">
                          Nombre del rol
                        </label>
                        <input
                          id={`edit-role-name-${r.id}`}
                          required
                          value={editRoleName}
                          onChange={(e) => setEditRoleName(e.target.value)}
                          className="input-field py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-role-desc-${r.id}`} className="label-tech">
                          Descripción
                        </label>
                        <input
                          id={`edit-role-desc-${r.id}`}
                          value={editRoleDesc}
                          onChange={(e) => setEditRoleDesc(e.target.value)}
                          placeholder="Responsabilidades principales"
                          className="input-field py-1.5 text-xs"
                        />
                      </div>
                      <div>
                        <span className="label-tech">Color identificador</span>
                        <div className="flex items-center gap-2 pt-0.5">
                          {ROLE_COLORS.map((hex) => {
                            const active = editRoleColor === hex;
                            return (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setEditRoleColor(hex)}
                                style={{ backgroundColor: hex }}
                                className="relative w-5 h-5 rounded-sm"
                                aria-label={`Color ${hex}`}
                                aria-pressed={active}
                              >
                                {active && (
                                  <m.span
                                    layoutId={`edit-role-color-ring-${r.id}`}
                                    aria-hidden="true"
                                    transition={reduced ? REDUCED_FADE : SPRING_LAYOUT}
                                    className="pointer-events-none absolute -inset-[3px] border-2 border-neutral-900 dark:border-white"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={cancelEditRole}
                          className="btn-secondary py-1 px-2.5 text-[11px]"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={updatingRole}
                          className="btn-primary py-1 px-2.5 text-[11px]"
                        >
                          {updatingRole ? "Guardando…" : "Guardar"}
                        </button>
                      </div>
                    </m.form>
                  ) : (
                    <m.div
                      key="view"
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={
                        reduced
                          ? { opacity: 1, transition: REDUCED_FADE }
                          : { opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE_OUT } }
                      }
                      exit={
                        reduced
                          ? { opacity: 0, transition: REDUCED_FADE }
                          : { opacity: 0, y: -4, transition: { duration: 0.12, ease: "easeIn" } }
                      }
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-900 dark:text-white min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: r.color }}
                          />
                          <span className="truncate">{r.name}</span>
                        </span>
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditRole(r)}
                            className="p-1 text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 transition-[color] duration-150"
                            aria-label={`Editar rol ${r.name}`}
                            title="Editar rol"
                          >
                            <AppIcon name="edit" size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(r)}
                            className="p-1 text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400 transition-[color] duration-150"
                            aria-label={`Eliminar rol ${r.name}`}
                            title="Eliminar rol"
                          >
                            <AppIcon name="delete" size={16} />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-snug">
                        {r.description || "Sin descripción"}
                      </p>
                    </m.div>
                  )}
                  </AnimatePresence>
                </m.div>
                </StaggerItem>
              );
            })}
          </StaggerList>
        </div>
      )}
      </TabPanelSlide>
    </div>
  );
}

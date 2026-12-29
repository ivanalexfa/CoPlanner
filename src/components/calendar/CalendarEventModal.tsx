"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import Modal from "@/components/ui/Modal";
import { CALENDAR_EVENT_META } from "@/lib/domain";
import { getTodayISO } from "@/lib/utils";
import type { CalendarEvent, CalendarEventType, Profile } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

interface CalendarEventModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (event: CalendarEvent) => void;
  profiles: Profile[];
  projects: { id: string; title: string }[];
  defaultUserId?: string;
  defaultDate?: string;
}

export default function CalendarEventModal({
  open,
  onClose,
  onCreated,
  profiles,
  projects,
  defaultUserId = "",
  defaultDate,
}: CalendarEventModalProps) {
  const toast = useToast();
  const [eventType, setEventType] = useState<CalendarEventType>("reunion");
  const [title, setTitle] = useState("");
  const [userId, setUserId] = useState(defaultUserId);
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState(defaultDate || getTodayISO());
  const [endDate, setEndDate] = useState(defaultDate || getTodayISO());
  const [eventTime, setEventTime] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const baseDate = defaultDate || getTodayISO();
    setEventType("reunion");
    setTitle("");
    setUserId(defaultUserId || "");
    setProjectId("");
    setStartDate(baseDate);
    setEndDate(baseDate);
    setEventTime("");
    setNotes("");
  }, [open, defaultUserId, defaultDate]);

  if (!open) return null;

  const isAbsence = CALENDAR_EVENT_META[eventType].isAbsence;

  const handleTypeChange = (nextType: CalendarEventType) => {
    setEventType(nextType);
    if (!title.trim() && CALENDAR_EVENT_META[nextType].isAbsence) {
      setTitle(CALENDAR_EVENT_META[nextType].label);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const { event } = await apiFetch<{ event: CalendarEvent }>(
        "/api/admin/calendar/events",
        {
          method: "POST",
          body: JSON.stringify({
            event_type: eventType,
            title: title.trim(),
            user_id: userId || null,
            project_id: projectId || null,
            start_date: startDate,
            end_date: endDate || startDate,
            event_time: eventTime.trim(),
            notes: notes.trim(),
          }),
        }
      );
      toast.success("Evento agregado", event.title);
      onCreated(event);
      onClose();
    } catch (err) {
      toast.error("No se pudo crear el evento", (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const isDirty = Boolean(title.trim() || notes.trim() || eventTime.trim());

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={saving}
      hasUnsavedChanges={isDirty}
      ariaLabelledBy="calendar-event-modal-title"
      panelClassName="w-full max-w-lg max-h-[90vh] overflow-y-auto card-flat shadow-xl"
    >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400">
              Programación
            </p>
            <h2
              id="calendar-event-modal-title"
              className="text-base font-bold uppercase tracking-tight text-neutral-950 dark:text-white"
            >
              Nuevo evento / ausencia
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
            aria-label="Cerrar modal"
          >
            <AppIcon name="close" size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ev-type" className="label-tech">
                Tipo
              </label>
              <select
                id="ev-type"
                value={eventType}
                onChange={(e) => handleTypeChange(e.target.value as CalendarEventType)}
                className="input-field text-xs"
              >
                <optgroup label="Actividades">
                  <option value="reunion">Reunión</option>
                  <option value="visita">Visita técnica</option>
                  <option value="hito">Hito / Entrega</option>
                </optgroup>
                <optgroup label="Disponibilidad / Ausencias">
                  <option value="vacaciones">Vacaciones</option>
                  <option value="permiso">Permiso</option>
                  <option value="asueto">Asueto</option>
                  <option value="isss">ISSS / Incapacidad</option>
                  <option value="libre">Día libre</option>
                </optgroup>
              </select>
            </div>
            <div>
              <label htmlFor="ev-time" className="label-tech">
                Hora (opcional)
              </label>
              <input
                id="ev-time"
                type="text"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                placeholder={isAbsence ? "Todo el día" : "Ej. 11:00 am"}
                className="input-field text-xs font-mono-tech"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ev-title" className="label-tech">
              Título
            </label>
            <input
              id="ev-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Reunión Irlanda / Visita Siemens / Vacaciones"
              className="input-field text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ev-user" className="label-tech">
                Colaborador
              </label>
              <select
                id="ev-user"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">Todo el equipo</option>
                {profiles.filter((u) => u.is_active).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email}
                    {u.department ? ` · ${u.department}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ev-proj" className="label-tech">
                Proyecto (opcional)
              </label>
              <select
                id="ev-proj"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="input-field text-xs"
              >
                <option value="">Sin proyecto vinculado</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ev-start" className="label-tech">
                Fecha inicio
              </label>
              <input
                id="ev-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartDate(v);
                  if (endDate < v) setEndDate(v);
                }}
                className="input-field text-xs font-mono-tech"
              />
            </div>
            <div>
              <label htmlFor="ev-end" className="label-tech">
                Fecha fin
              </label>
              <input
                id="ev-end"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-field text-xs font-mono-tech"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ev-notes" className="label-tech">
              Notas (opcional)
            </label>
            <textarea
              id="ev-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalles, enlaces o persona de contacto…"
              className="input-field text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Guardando…" : "Guardar evento"}
            </button>
          </div>
        </form>
    </Modal>
  );
}

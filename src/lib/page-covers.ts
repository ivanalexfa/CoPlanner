import type { CSSProperties } from "react";
import { safeUrl } from "@/lib/utils";

export interface PageCoverPreset {
  id: string;
  label: string;
  group: "solid" | "pattern";
  style: CSSProperties;
  previewStyle?: CSSProperties;
}

export const PAGE_COVER_PRESETS: PageCoverPreset[] = [
  {
    id: "preset:solid-forest",
    label: "Bosque",
    group: "solid",
    style: { backgroundColor: "#0F5C4D" },
  },
  {
    id: "preset:solid-pine",
    label: "Pino profundo",
    group: "solid",
    style: { backgroundColor: "#142A25" },
  },
  {
    id: "preset:solid-sage",
    label: "Salvia",
    group: "solid",
    style: { backgroundColor: "#3F6B60" },
  },
  {
    id: "preset:solid-slate",
    label: "Pizarra",
    group: "solid",
    style: { backgroundColor: "#27353C" },
  },
  {
    id: "preset:pattern-grid",
    label: "Retícula bosque",
    group: "pattern",
    style: {
      backgroundColor: "#0F5C4D",
      backgroundImage:
        "linear-gradient(to right, rgba(255, 255, 255, 0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.09) 1px, transparent 1px)",
      backgroundSize: "24px 24px",
    },
    previewStyle: {
      backgroundColor: "#0F5C4D",
      backgroundImage:
        "linear-gradient(to right, rgba(255, 255, 255, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.14) 1px, transparent 1px)",
      backgroundSize: "10px 10px",
    },
  },
  {
    id: "preset:pattern-dots",
    label: "Matriz pino",
    group: "pattern",
    style: {
      backgroundColor: "#142A25",
      backgroundImage:
        "radial-gradient(circle, rgba(52, 211, 153, 0.24) 1px, transparent 1px)",
      backgroundSize: "16px 16px",
    },
    previewStyle: {
      backgroundColor: "#142A25",
      backgroundImage:
        "radial-gradient(circle, rgba(52, 211, 153, 0.32) 1px, transparent 1px)",
      backgroundSize: "8px 8px",
    },
  },
  {
    id: "preset:pattern-hatch",
    label: "Trama pizarra",
    group: "pattern",
    style: {
      backgroundColor: "#27353C",
      backgroundImage:
        "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.08) 0 1px, transparent 1px 14px)",
    },
    previewStyle: {
      backgroundColor: "#27353C",
      backgroundImage:
        "repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.14) 0 1px, transparent 1px 8px)",
    },
  },
  {
    id: "preset:pattern-light-grid",
    label: "Plano claro",
    group: "pattern",
    style: {
      backgroundColor: "#EEF3F0",
      backgroundImage:
        "linear-gradient(to right, rgba(15, 92, 77, 0.11) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 92, 77, 0.11) 1px, transparent 1px)",
      backgroundSize: "24px 24px",
    },
    previewStyle: {
      backgroundColor: "#EEF3F0",
      backgroundImage:
        "linear-gradient(to right, rgba(15, 92, 77, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(15, 92, 77, 0.16) 1px, transparent 1px)",
      backgroundSize: "10px 10px",
    },
  },
];

export type ResolvedPageCover =
  | { kind: "image"; src: string }
  | { kind: "style"; style: CSSProperties }
  | null;

export function resolvePageCover(coverUrl?: string | null): ResolvedPageCover {
  if (!coverUrl) return null;

  const preset = PAGE_COVER_PRESETS.find((p) => p.id === coverUrl);
  if (preset) {
    return { kind: "style", style: preset.style };
  }

  if (coverUrl.startsWith("linear-gradient(")) {
    return { kind: "style", style: { background: coverUrl } };
  }

  if (coverUrl.startsWith("/api/files/")) {
    return { kind: "image", src: coverUrl };
  }

  const safe = safeUrl(coverUrl);
  if (safe) {
    return { kind: "image", src: safe };
  }

  return null;
}

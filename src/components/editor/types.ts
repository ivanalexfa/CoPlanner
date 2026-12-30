import type { BlockType, PageBlock } from "@/types/database";
import { generateId } from "@/lib/utils";

export interface SlashCommandOption {
  type: BlockType;
  label: string;
  description: string;
  icon: string;
  keywords: string[];
}

export const SLASH_COMMANDS: SlashCommandOption[] = [
  { type: "paragraph", label: "Texto", description: "Párrafo simple con formato inline", icon: "notes", keywords: ["texto", "parrafo", "p", "text"] },
  { type: "heading_1", label: "Encabezado 1", description: "Título principal de sección", icon: "format_h1", keywords: ["h1", "titulo", "encabezado"] },
  { type: "heading_2", label: "Encabezado 2", description: "Subtítulo mediano", icon: "format_h2", keywords: ["h2", "subtitulo", "encabezado"] },
  { type: "heading_3", label: "Encabezado 3", description: "Subtítulo compacto", icon: "format_h3", keywords: ["h3", "subtitulo", "encabezado"] },
  { type: "bullet_list", label: "Lista con viñetas", description: "Elemento de lista simple", icon: "format_list_bulleted", keywords: ["lista", "viñetas", "bullet", "ul"] },
  { type: "numbered_list", label: "Lista numerada", description: "Elemento ordenado", icon: "format_list_numbered", keywords: ["numero", "numerada", "ol"] },
  { type: "todo", label: "Lista de tareas", description: "Casilla de verificación interactiva", icon: "check_box", keywords: ["todo", "check", "tarea", "casilla"] },
  { type: "toggle", label: "Desplegable", description: "Bloque colapsable con contenido anidado", icon: "arrow_drop_down_circle", keywords: ["toggle", "desplegable", "acordeon"] },
  { type: "callout", label: "Aviso destacado", description: "Nota visual con ícono y color", icon: "campaign", keywords: ["callout", "aviso", "nota", "alerta"] },
  { type: "quote", label: "Cita", description: "Texto destacado con borde lateral", icon: "format_quote", keywords: ["cita", "quote"] },
  { type: "code", label: "Bloque de código", description: "Código con fuente técnica y lenguaje", icon: "code", keywords: ["codigo", "code", "snippet"] },
  { type: "divider", label: "Divisor", description: "Línea separadora horizontal", icon: "horizontal_rule", keywords: ["divisor", "linea", "hr", "separador"] },
  { type: "image", label: "Imagen", description: "Subir imagen o pegar URL", icon: "image", keywords: ["imagen", "foto", "image", "png"] },
  { type: "file", label: "Archivo adjunto", description: "Subir documento o archivo descargable", icon: "attach_file", keywords: ["archivo", "pdf", "file", "adjunto"] },
  { type: "subpage", label: "Subpágina", description: "Crear y enlazar una página hija infinita", icon: "note_add", keywords: ["pagina", "subpagina", "page", "doc"] },
  { type: "database", label: "Base de datos inline", description: "Tabla, Kanban, Lista, Calendario y Galería", icon: "table_chart", keywords: ["base", "datos", "tabla", "kanban", "db", "database"] },
];

export function createEmptyBlock(type: BlockType = "paragraph"): PageBlock {
  const base: PageBlock = {
    id: generateId(),
    type,
    content: "",
  };
  if (type === "todo") base.checked = false;
  if (type === "toggle") {
    base.open = true;
    base.children = [createEmptyBlock("paragraph")];
  }
  if (type === "callout") {
    base.icon = "info";
    base.color = "forest";
  }
  if (type === "code") {
    base.language = "typescript";
  }
  return base;
}

export function isListBlockType(type: BlockType): boolean {
  return type === "bullet_list" || type === "numbered_list" || type === "todo";
}

export function getNumberedListIndex(
  blocks: Pick<PageBlock, "type">[],
  index: number
): number {
  let count = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (blocks[i]?.type === "numbered_list") {
      count += 1;
    } else {
      break;
    }
  }
  return count + 1;
}

export function isBlockContentEmpty(html?: string | null): boolean {
  if (!html) return true;
  const plain = html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
  return plain.length === 0;
}

export interface SlashMenuAnchor {
  top: number;
  bottom?: number;
  left: number;
}

export interface SlashMenuPosition {
  top: number;
  left: number;
  placement: "bottom" | "top";
  maxHeight: number;
}

export function computeSlashMenuPosition(
  anchor: SlashMenuAnchor,
  viewport: { width: number; height: number },
  menuSize: { width?: number; height?: number; gap?: number; margin?: number } = {}
): SlashMenuPosition {
  const width = menuSize.width ?? 288;
  const maxAllowedHeight = menuSize.height ?? 320;
  const gap = menuSize.gap ?? 6;
  const margin = menuSize.margin ?? 12;

  const vw = Math.max(viewport.width, 0);
  const vh = Math.max(viewport.height, 0);
  const anchorTop = Number.isFinite(anchor.top) ? anchor.top : margin;
  const anchorBottom = Number.isFinite(anchor.bottom)
    ? Math.max(anchor.bottom as number, anchorTop)
    : anchorTop;
  const anchorLeft = Number.isFinite(anchor.left) ? anchor.left : margin;

  const spaceBelow = vh - anchorBottom - gap - margin;
  const spaceAbove = anchorTop - gap - margin;

  const placement: "bottom" | "top" =
    spaceBelow >= maxAllowedHeight || spaceBelow >= spaceAbove ? "bottom" : "top";

  const availableHeight = placement === "bottom" ? spaceBelow : spaceAbove;
  const viewportCap = Math.max(0, vh - margin * 2);
  const desiredHeight = Math.min(maxAllowedHeight, viewportCap);
  const maxHeight = Math.max(
    Math.min(160, viewportCap),
    Math.min(maxAllowedHeight, Math.floor(Math.max(0, availableHeight)))
  );

  const rawTop =
    placement === "bottom" ? anchorBottom + gap : anchorTop - gap - maxHeight;
  const maxTop = Math.max(margin, vh - Math.min(maxHeight, desiredHeight) - margin);
  const top = Math.min(Math.max(margin, rawTop), maxTop);

  const maxLeft = Math.max(margin, vw - width - margin);
  const left = Math.min(Math.max(margin, anchorLeft), maxLeft);

  return { top, left, placement, maxHeight };
}

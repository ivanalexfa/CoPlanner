export type SystemRole = "admin" | "member";

export type PageScope = "private" | "workspace" | "project";
export type PageEntityType = "document" | "project" | "task" | "database_row";

export type ProjectStatus =
  | "planificacion"
  | "en_progreso"
  | "en_pausa"
  | "completado"
  | "cancelado";

export type ProjectPhase = "diseno" | "ejecucion";
export type ProjectPlatform = "revit" | "cad" | "revit_cad" | "otro";

export type CalendarEventType =
  | "reunion"
  | "visita"
  | "hito"
  | "vacaciones"
  | "permiso"
  | "asueto"
  | "isss"
  | "libre";

export type ImportanceLevel = "baja" | "media" | "alta" | "critica";

export type TaskStatus =
  | "por_hacer"
  | "en_progreso"
  | "en_revision"
  | "bloqueada"
  | "completada";

export type DeliverableStatus =
  | "pendiente"
  | "cumplido"
  | "parcial"
  | "no_cumplido";

export type DailyLogOutcome = "cumplido" | "parcial" | "no_cumplido";

export type BlockerCategory =
  | "ninguno"
  | "dependencia_externa"
  | "falta_informacion"
  | "problema_tecnico"
  | "sobrecarga"
  | "cambio_alcance"
  | "otro";

export type PropertyType =
  | "text"
  | "number"
  | "select"
  | "multi_select"
  | "date"
  | "checkbox"
  | "person"
  | "url";

export type DatabaseViewType =
  | "table"
  | "kanban"
  | "list"
  | "calendar"
  | "gallery";

export type BlockType =
  | "paragraph"
  | "heading_1"
  | "heading_2"
  | "heading_3"
  | "bullet_list"
  | "numbered_list"
  | "todo"
  | "toggle"
  | "callout"
  | "quote"
  | "code"
  | "divider"
  | "image"
  | "file"
  | "subpage"
  | "database";

export interface PageBlock {
  id: string;
  type: BlockType;
  content: string; // HTML inline para bloques de texto o texto plano para code
  checked?: boolean; // todo
  open?: boolean; // toggle
  children?: PageBlock[]; // toggle nested blocks
  color?: string; // callout
  icon?: string; // callout
  language?: string; // code
  url?: string; // image / file
  caption?: string; // image / file
  fileName?: string; // file
  fileSize?: number; // file
  pageId?: string; // subpage
  pageTitle?: string; // subpage
  databaseId?: string; // database
}

export interface EvidenceLink {
  label: string;
  url: string;
}

export interface EvidenceFile {
  name: string;
  path: string;
  size: number;
  mimeType: string;
}

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  system_role: SystemRole;
  department: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProjectRole {
  id: string;
  name: string;
  color: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface PageRecord {
  id: string;
  parent_page_id: string | null;
  scope: PageScope;
  project_id: string | null;
  entity_type: PageEntityType;
  title: string;
  icon: string;
  cover_url: string | null;
  blocks: PageBlock[];
  position: number;
  is_archived: boolean;
  owner_id: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Project {
  id: string;
  page_id: string;
  title: string;
  description: string;
  client_name: string;
  phase: ProjectPhase;
  platform: ProjectPlatform;
  activity: string;
  status_note: string;
  status: ProjectStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  role_id: string | null;
  custom_role_label: string;
  assigned_by: string | null;
  assigned_at: string;
  profile?: Profile;
  role?: ProjectRole | null;
}

export interface Task {
  id: string;
  project_id: string;
  page_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
  reviewer_id: string | null;
  observations: string;
  created_by: string;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface CalendarEvent {
  id: string;
  user_id: string | null;
  project_id: string | null;
  event_type: CalendarEventType;
  title: string;
  start_date: string;
  end_date: string;
  event_time: string;
  notes: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface TaskAssignee {
  task_id: string;
  user_id: string;
  assigned_at: string;
  profile?: Profile;
}

export interface Deliverable {
  id: string;
  task_id: string;
  project_id: string;
  title: string;
  description: string;
  target_date: string;
  importance: ImportanceLevel;
  assignee_id: string | null;
  status: DeliverableStatus;
  is_deadline_locked: boolean;
  created_by: string;
  position: number;
  created_at: string;
  updated_at: string;
  assignee?: Profile | null;
}

export interface DailyLog {
  id: string;
  project_id: string | null;
  task_id: string | null;
  deliverable_id: string | null;
  user_id: string;
  log_date: string;
  outcome: DailyLogOutcome;
  reason: string;
  blocker_category: BlockerCategory;
  notes: string;
  evidence_links: EvidenceLink[];
  evidence_files: EvidenceFile[];
  is_extra?: boolean;
  extra_task_title?: string;
  affected_file?: string;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
  user?: Profile;
  comments?: DailyLogComment[];
}

export interface DailyLogComment {
  id: string;
  daily_log_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  author?: Profile;
}

export interface SelectOption {
  id: string;
  label: string;
  color: string;
}

export interface DatabaseProperty {
  id: string;
  database_id: string;
  name: string;
  type: PropertyType;
  config: {
    options?: SelectOption[];
  };
  position: number;
  created_at: string;
}

export interface DatabaseFilterRule {
  id: string;
  propertyId: string; // "_title" o uuid de database_properties
  operator:
    | "contains"
    | "equals"
    | "not_equals"
    | "is_empty"
    | "is_not_empty"
    | "gt"
    | "lt";
  value: string;
}

export interface DatabaseSortRule {
  propertyId: string; // "_title" o uuid
  direction: "asc" | "desc";
}

export interface DatabaseViewConfig {
  filters?: DatabaseFilterRule[];
  sorts?: DatabaseSortRule[];
  groupByPropertyId?: string | null;
  datePropertyId?: string | null;
  visiblePropertyIds?: string[];
  coverMode?: "cover" | "none";
}

export interface DatabaseView {
  id: string;
  database_id: string;
  name: string;
  type: DatabaseViewType;
  config: DatabaseViewConfig;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface DatabaseRow {
  id: string;
  database_id: string;
  page_id: string;
  title: string;
  values: Record<string, unknown>;
  cover_url: string | null;
  position: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CustomDatabase {
  id: string;
  page_id: string;
  title: string;
  description: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

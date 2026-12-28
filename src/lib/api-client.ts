export interface ClientRealtimeEvent {
  channel:
    | "workspace"
    | "projects"
    | "pages"
    | "project"
    | "database"
    | "notifications";
  eventType: "INSERT" | "UPDATE" | "DELETE";
  projectId?: string | null;
  pageId?: string | null;
  databaseId?: string | null;
  userId?: string | null;
  actorId?: string | null;
  payload?: Record<string, unknown>;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "same-origin",
  });

  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const data = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const message =
      (data as { error?: string } | null)?.error ||
      `Error HTTP ${res.status}`;
    throw new ApiError(message, res.status);
  }

  return data as T;
}

type RealtimeListener = (event: ClientRealtimeEvent) => void;

let sharedSource: EventSource | null = null;
const listeners = new Set<RealtimeListener>();

function ensureSource() {
  if (typeof window === "undefined" || sharedSource) return;
  sharedSource = new EventSource("/api/events");
  sharedSource.onmessage = (msg) => {
    try {
      const event = JSON.parse(msg.data) as ClientRealtimeEvent;
      listeners.forEach((fn) => fn(event));
    } catch {
      // ignore keep-alive or malformed lines
    }
  };
  sharedSource.onerror = () => {
    // EventSource reconecta automáticamente
  };
}

export function subscribeRealtime(listener: RealtimeListener): () => void {
  if (typeof window === "undefined") return () => undefined;
  listeners.add(listener);
  ensureSource();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && sharedSource) {
      sharedSource.close();
      sharedSource = null;
    }
  };
}

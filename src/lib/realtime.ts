export interface RealtimeEvent {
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

type Subscriber = (event: RealtimeEvent) => void;

const globalForRt = globalThis as unknown as {
  __coplannerRtSubscribers?: Set<Subscriber>;
};

function getSubscribers(): Set<Subscriber> {
  if (!globalForRt.__coplannerRtSubscribers) {
    globalForRt.__coplannerRtSubscribers = new Set<Subscriber>();
  }
  return globalForRt.__coplannerRtSubscribers;
}

export function addRealtimeSubscriber(fn: Subscriber): () => void {
  const subs = getSubscribers();
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function publishEvent(event: RealtimeEvent): void {
  const subs = getSubscribers();
  subs.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // Ignorar errores de clientes desconectados
    }
  });
}

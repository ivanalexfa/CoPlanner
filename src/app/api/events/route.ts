import { canAccessPage, getVerifiedSessionProfile } from "@/lib/auth";
import { addRealtimeSubscriber } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getVerifiedSessionProfile();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const encoder = new TextEncoder();
  let cleanup = () => undefined;
  let closed = false;

  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(": connected\n\n"));

      const send = (event: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // ignore closed stream
        }
      };

      const unsubscribe = addRealtimeSubscriber((event) => {
        if (event.channel === "notifications" && event.userId !== session.userId) {
          return;
        }
        if (event.channel === "pages" && event.pageId && session.profile.system_role !== "admin") {
          if (event.eventType === "DELETE") {
            send({
              channel: "pages",
              eventType: "DELETE",
              pageId: event.pageId,
            });
            return;
          }
          canAccessPage(session.profile, event.pageId)
            .then((allowed) => {
              if (allowed) send(event);
            })
            .catch(() => undefined);
          return;
        }
        send(event);
      });

      const keepAlive = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          // ignore
        }
      }, 25000);

      cleanup = () => {
        closed = true;
        clearInterval(keepAlive);
        unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

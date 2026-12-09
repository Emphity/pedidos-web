import { subscribe } from "@/lib/events";
import { getStockCached, startHoldSweeper } from "@/lib/stock";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Mensajes: "connected", "changed" (algún pedido cambió) y, con ?stock=1,
// "s:[[id,stock,disponible],...]" con lo que queda libre de cada producto.
export async function GET(request: Request): Promise<Response> {
  const encoder = new TextEncoder();
  const wantsStock = new URL(request.url).searchParams.get("stock") === "1";
  if (wantsStock) startHoldSweeper();
  let unsubscribe: (() => void) | undefined;
  let unsubscribeStock: (() => void) | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (data: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
        } catch {
          closed = true;
        }
      };
      send("connected");
      unsubscribe = subscribe(() => send("changed"));
      if (wantsStock) {
        unsubscribeStock = subscribe(() => {
          if (closed) return;
          getStockCached()
            .then((items) =>
              send(`s:${JSON.stringify(items.map((i) => [i.id, i.stock, i.available ? 1 : 0]))}`),
            )
            .catch(() => {
              // el celular se pone al día solo al próximo aviso o al volver a la pestaña
            });
        }, "stock");
      }
      heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(": ping\n\n"));
        } catch {
          closed = true;
        }
      }, 30_000);
      request.signal.addEventListener("abort", () => {
        closed = true;
        unsubscribe?.();
        unsubscribeStock?.();
        if (heartbeat) clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      });
    },
    cancel() {
      unsubscribe?.();
      unsubscribeStock?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      "Content-Encoding": "identity",
    },
  });
}

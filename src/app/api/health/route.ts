import { checkDatabase } from "@/lib/orders";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Estado del sistema para el panel de admin y para monitorear desde afuera
// (por ejemplo, un celular con la página abierta o un ping cada minuto).
// No expone datos de pedidos ni de la conexión.
export async function GET(): Promise<Response> {
  const db = await checkDatabase();
  const body = {
    ok: db.ok,
    db: { ok: db.ok, latencyMs: db.latencyMs },
    time: new Date().toISOString(),
  };
  return Response.json(body, {
    status: db.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}


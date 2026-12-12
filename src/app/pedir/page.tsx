import { connection } from "next/server";
import { listCatalog } from "@/lib/orders";
import { PedirApp } from "@/components/cliente/pedir-app";
import { BuffetGate } from "@/components/cliente/buffet-gate";
import type { CatalogItem } from "@/lib/types";

export default async function PedirPage({ searchParams }: PageProps<"/pedir">) {
  await connection(); // la carta y el stock cambian: nunca prerenderizar
  const sp = await searchParams;
  const rawMesa = Array.isArray(sp.mesa) ? sp.mesa[0] : sp.mesa;
  const mesa = (rawMesa ?? "").trim().slice(0, 20);

  let catalog: CatalogItem[] = [];
  let loadError = false;
  try {
    catalog = await listCatalog();
  } catch {
    loadError = true;
  }

  return (
    <BuffetGate mode="page" serverNow={Date.now()}>
      <PedirApp catalog={catalog} mesa={mesa} loadError={loadError} />
    </BuffetGate>
  );
}

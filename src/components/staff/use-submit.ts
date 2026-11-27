"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/types";
import { useToasts, type ToastInput } from "./toast";

// Para formularios dentro de un modal: el error del servidor se muestra
// adentro del modal (no se pierde en un toast) y al terminar bien se
// avisa, se actualiza la pantalla y se ejecuta onDone (cerrar el modal).
export function useSubmit() {
  const router = useRouter();
  const { push } = useToasts();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function submit(
    action: () => Promise<ActionResult>,
    opts: { success?: ToastInput; onDone?: () => void } = {},
  ) {
    setError(null);
    start(async () => {
      let result: ActionResult;
      try {
        result = await action();
      } catch {
        result = {
          ok: false,
          error:
            "No pudimos conectar con el servidor. Revisá la red y probá de nuevo.",
        };
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (opts.success) push(opts.success);
      opts.onDone?.();
      router.refresh();
    });
  }

  return { submit, pending, error, setError };
}

// Deja solo los dígitos ("1.500" -> "1500") y lo pasa a número.
export function digitsToInt(raw: string): number {
  const d = raw.replace(/\D/g, "");
  return d ? Number.parseInt(d, 10) : 0;
}

"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/types";
import { useToasts, type ToastInput } from "./toast";

type RunOptions = {
  // actualización optimista (se revierte sola si la acción falla)
  optimistic?: () => void;
  action: () => Promise<ActionResult>;
  success?: ToastInput;
};

// Ejecuta una acción de staff: optimista, toast de error accesible y
// router.refresh() al final. `pending` deshabilita los botones mientras tanto.
export function useRun() {
  const router = useRouter();
  const { push } = useToasts();
  const [pending, start] = useTransition();

  function run({ optimistic, action, success }: RunOptions) {
    start(async () => {
      optimistic?.();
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
      if (!result.ok) push({ kind: "error", message: result.error });
      else if (success) push(success);
      router.refresh();
    });
  }

  return { run, pending };
}

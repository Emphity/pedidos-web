"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { loginAction, type LoginState } from "@/app/actions";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;
const MAX = 12;

export function StaffLogin({ next }: { next: string }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pin, setPin] = useState("");
  const [state, formAction, pending] = useActionState<LoginState, FormData>(
    loginAction,
    {},
  );

  useEffect(() => {
    if (state.redirectTo) {
      router.replace(state.redirectTo);
      router.refresh();
    }
  }, [state.redirectTo, router]);

  // Teclado físico: dígitos, Borrar y Enter.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^\d$/.test(e.key)) {
        setPin((p) => (p.length < MAX ? p + e.key : p));
      } else if (e.key === "Backspace") {
        setPin((p) => p.slice(0, -1));
      } else if (
        e.key === "Enter" &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        formRef.current?.requestSubmit();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const keyClass =
    "min-h-20 rounded-2xl border border-line bg-card text-4xl font-semibold tabular-nums hover:bg-soft active:bg-navy disabled:opacity-40";

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <Image
          src="/logo-512.png"
          alt="Escudo del Batallón 11"
          width={72}
          height={72}
          priority
          className="rounded-full bg-navy p-1"
        />
        <h1 className="font-display text-4xl uppercase tracking-wide">
          Ingreso de staff
        </h1>
        <p className="text-muted">Ingresá tu PIN para abrir tu pantalla.</p>
      </div>

      <form
        ref={formRef}
        action={(fd) => {
          formAction(fd);
          setPin("");
        }}
        className="flex flex-col gap-3"
      >
        <input type="hidden" name="pin" value={pin} />
        <input type="hidden" name="next" value={next} />

        <div
          role="status"
          aria-label={`${pin.length} dígitos ingresados`}
          className="flex min-h-16 items-center justify-center gap-3 rounded-2xl border border-line bg-background px-4"
        >
          {pin.length === 0 ? (
            <span className="text-muted">PIN</span>
          ) : (
            Array.from(pin).map((_, i) => (
              <span key={i} className="size-4 rounded-full bg-gold" />
            ))
          )}
        </div>

        <p
          role="alert"
          className="min-h-6 text-center text-base font-medium text-flag"
        >
          {state.error ?? ""}
        </p>

        <div className="grid grid-cols-3 gap-3">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              disabled={pending}
              onClick={() => setPin((p) => (p.length < MAX ? p + k : p))}
              className={keyClass}
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            disabled={pending || pin.length === 0}
            onClick={() => setPin((p) => p.slice(0, -1))}
            aria-label="Borrar último dígito"
            className={`${keyClass} text-2xl text-muted`}
          >
            Borrar
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setPin((p) => (p.length < MAX ? p + "0" : p))}
            className={keyClass}
          >
            0
          </button>
          <button
            type="submit"
            disabled={pending || pin.length === 0}
            className="min-h-20 rounded-2xl bg-gold text-2xl font-bold text-background disabled:opacity-40"
          >
            {pending ? "Validando…" : "Entrar"}
          </button>
        </div>
      </form>
    </main>
  );
}

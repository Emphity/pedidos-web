"use client";

import { useActionState } from "react";
import { loginAction, type LoginState } from "@/app/actions";

export function PinLogin({ showHint }: { showHint: boolean }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(
    loginAction,
    {},
  );

  return (
    <div className="mx-auto w-full max-w-xs px-4 py-16">
      <form action={formAction} className="flex flex-col gap-3">
        <h1 className="text-center text-xl font-bold text-ink">
          Panel de mozos
        </h1>
        <p className="text-center text-sm text-muted">
          Ingresá el PIN compartido del evento.
        </p>
        <input
          type="password"
          name="pin"
          inputMode="numeric"
          autoComplete="current-password"
          required
          maxLength={20}
          placeholder="PIN del evento"
          className="rounded-lg border border-line bg-card px-3 py-2 text-center text-lg tracking-widest outline-none focus:border-brand"
        />
        {state.error && (
          <p role="alert" className="text-center text-sm font-medium text-flag">
            {state.error}
          </p>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand px-4 py-3 text-base font-semibold text-white disabled:opacity-40"
        >
          {pending ? "Validando..." : "Entrar"}
        </button>
        {showHint && (
          <p className="text-center text-xs text-muted">
            Demo: el PIN por defecto es 2468
          </p>
        )}
      </form>
    </div>
  );
}

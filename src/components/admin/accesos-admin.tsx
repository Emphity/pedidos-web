"use client";

import { useState } from "react";
import {
  createStaffUserAction,
  updateStaffUserAction,
} from "@/app/actions";
import type { StaffUserView } from "@/lib/admin";
import type { StaffRole } from "@/lib/types";
import { Modal } from "@/components/staff/modal";
import { ToastProvider } from "@/components/staff/toast";
import { useSubmit } from "@/components/staff/use-submit";

const ROLES: { id: StaffRole; label: string }[] = [
  { id: "admin", label: "Administración" },
  { id: "finanzas", label: "Finanzas" },
  { id: "cocina", label: "Cocina" },
  { id: "mostrador", label: "Mostrador" },
];

// PIN de 4 dígitos al azar, sin repetidos ni escaleras (1111, 1234).
function randomPin(): string {
  for (;;) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const pin = String(1000 + (buf[0] % 9000));
    const d = [...pin].map(Number);
    const allSame = d.every((x) => x === d[0]);
    const stairs = d.every((x, i) => i === 0 || x - d[i - 1] === 1) ||
      d.every((x, i) => i === 0 || d[i - 1] - x === 1);
    if (!allSame && !stairs) return pin;
  }
}

type Dialog =
  | { type: "nuevo" }
  | { type: "pin"; user: StaffUserView }
  | { type: "estado"; user: StaffUserView };

export function AccesosAdmin({ users }: { users: StaffUserView[] }) {
  return (
    <ToastProvider>
      <Accesos users={users} />
    </ToastProvider>
  );
}

function Accesos({ users }: { users: StaffUserView[] }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = () => setDialog(null);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => setDialog({ type: "nuevo" })}
          className="min-h-12 rounded-xl bg-gold px-6 text-lg font-bold text-background hover:brightness-110"
        >
          Agregar persona
        </button>
        <p className="min-w-0 flex-1 text-muted">
          Cada persona entra con su PIN. Si alguien deja de colaborar,
          desactivalo.
        </p>
      </div>

      {ROLES.map((r) => {
        const list = users.filter((u) => u.role === r.id);
        if (list.length === 0) return null;
        return (
          <section key={r.id} aria-label={r.label}>
            <h2 className="mb-3 font-display text-2xl uppercase tracking-wide">
              {r.label}
            </h2>
            <ul className="grid gap-2 xl:grid-cols-2">
              {list.map((u) => (
                <li
                  key={u.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card px-4 py-3"
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block truncate text-lg font-semibold ${
                        u.active ? "" : "text-muted line-through"
                      }`}
                    >
                      {u.name}
                    </span>
                    <span
                      className={`text-sm font-semibold ${
                        u.active ? "text-emerald-300" : "text-muted"
                      }`}
                    >
                      {u.active ? "Activo" : "Desactivado"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setDialog({ type: "pin", user: u })}
                    className="min-h-12 rounded-lg border border-line px-4 font-semibold hover:border-gold"
                  >
                    Cambiar PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialog({ type: "estado", user: u })}
                    className={`min-h-12 rounded-lg border px-4 font-semibold ${
                      u.active
                        ? "border-line text-flag hover:border-flag"
                        : "border-emerald-400 text-emerald-300"
                    }`}
                  >
                    {u.active ? "Desactivar" : "Activar"}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <Modal
        open={dialog?.type === "nuevo"}
        onClose={close}
        title="Agregar persona"
      >
        {dialog?.type === "nuevo" && <NewUserForm onClose={close} />}
      </Modal>
      <Modal
        open={dialog?.type === "pin"}
        onClose={close}
        title={dialog?.type === "pin" ? `Nuevo PIN de ${dialog.user.name}` : "Cambiar PIN"}
      >
        {dialog?.type === "pin" && (
          <PinForm user={dialog.user} onClose={close} />
        )}
      </Modal>
      <Modal
        open={dialog?.type === "estado"}
        onClose={close}
        title={
          dialog?.type === "estado"
            ? `${dialog.user.active ? "Desactivar" : "Activar"} a ${dialog.user.name}`
            : "Cambiar estado"
        }
      >
        {dialog?.type === "estado" && (
          <StateForm user={dialog.user} onClose={close} />
        )}
      </Modal>
    </div>
  );
}

function PinField({
  pin,
  setPin,
  withGenerate,
}: {
  pin: string;
  setPin: (v: string) => void;
  withGenerate?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="campo-pin" className="font-semibold">
        PIN <span className="font-normal text-muted">(de 4 a 8 números)</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="campo-pin"
          type={show ? "text" : "password"}
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          className="min-h-14 w-44 rounded-xl border border-line bg-background px-4 font-mono text-3xl tracking-widest tabular-nums outline-none focus:border-gold"
        />
        <button
          type="button"
          aria-pressed={show}
          onClick={() => setShow((v) => !v)}
          className="min-h-12 rounded-lg border border-line px-4 font-semibold hover:border-gold"
        >
          {show ? "Ocultar" : "Mostrar"}
        </button>
        {withGenerate && (
          <button
            type="button"
            onClick={() => {
              setPin(randomPin());
              setShow(true);
            }}
            className="min-h-12 rounded-lg border border-gold px-4 font-semibold text-gold hover:bg-gold hover:text-background"
          >
            Generar
          </button>
        )}
      </div>
    </div>
  );
}

function ErrorBox({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="rounded-lg bg-flag/15 px-3 py-2 text-flag">
      {error}
    </p>
  ) : null;
}

function NewUserForm({ onClose }: { onClose: () => void }) {
  const { submit, pending, error } = useSubmit();
  const [name, setName] = useState("");
  const [role, setRole] = useState<StaffRole>("cocina");
  const [pin, setPin] = useState("");
  const ready = name.trim().length > 0 && pin.length >= 4;

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        submit(
          () => createStaffUserAction({ name: name.trim(), role, pin }),
          {
            success: {
              message: `${name.trim()} ya puede entrar con su PIN`,
            },
            onDone: onClose,
          },
        );
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Nombre</span>
        <input
          autoFocus
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          className="min-h-12 rounded-lg border border-line bg-background px-3 text-lg outline-none focus:border-gold"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">Puesto</span>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRole)}
          className="min-h-12 rounded-lg border border-line bg-background px-3 text-lg outline-none focus:border-gold"
        >
          {ROLES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <PinField pin={pin} setPin={setPin} withGenerate />
      <ErrorBox error={error} />
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={pending || !ready}
          className="min-h-12 rounded-lg bg-gold px-6 text-lg font-bold text-background disabled:opacity-40"
        >
          Agregar
        </button>
      </div>
    </form>
  );
}

function PinForm({
  user,
  onClose,
}: {
  user: StaffUserView;
  onClose: () => void;
}) {
  const { submit, pending, error } = useSubmit();
  const [pin, setPin] = useState("");

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (pin.length < 4) return;
        submit(() => updateStaffUserAction(user.id, { pin }), {
          success: { message: `PIN de ${user.name} cambiado` },
          onDone: onClose,
        });
      }}
    >
      <p className="text-lg text-muted">
        El PIN anterior de <b className="text-foreground">{user.name}</b> deja
        de funcionar.
      </p>
      <PinField pin={pin} setPin={setPin} withGenerate />
      <ErrorBox error={error} />
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="submit"
          disabled={pending || pin.length < 4}
          className="min-h-12 rounded-lg bg-gold px-6 text-lg font-bold text-background disabled:opacity-40"
        >
          Guardar PIN
        </button>
      </div>
    </form>
  );
}

function StateForm({
  user,
  onClose,
}: {
  user: StaffUserView;
  onClose: () => void;
}) {
  const { submit, pending, error } = useSubmit();
  const next = !user.active;

  return (
    <div className="flex flex-col gap-5">
      <p className="text-lg">
        {next
          ? `${user.name} va a poder entrar de nuevo con su PIN.`
          : `${user.name} no va a poder entrar más con su PIN. Lo podés volver a activar cuando quieras.`}
      </p>
      <ErrorBox error={error} />
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-12 rounded-lg border border-line px-5 font-semibold"
        >
          Volver
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            submit(() => updateStaffUserAction(user.id, { active: next }), {
              success: {
                message: `${user.name} ${next ? "activado" : "desactivado"}`,
              },
              onDone: onClose,
            })
          }
          className={`min-h-12 rounded-lg px-6 text-lg font-bold disabled:opacity-40 ${
            next ? "bg-gold text-background" : "bg-flag text-white"
          }`}
        >
          {next ? "Sí, activar" : "Sí, desactivar"}
        </button>
      </div>
    </div>
  );
}

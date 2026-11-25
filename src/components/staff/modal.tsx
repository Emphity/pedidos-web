"use client";

import { useEffect, useId, useRef } from "react";

// Diálogo modal nativo (<dialog>): foco atrapado y Esc de regalo.
// El contenido se monta solo mientras está abierto, así el estado se reinicia.
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="m-auto w-[min(34rem,94vw)] rounded-2xl border border-line bg-card p-0 text-foreground backdrop:bg-black/70"
    >
      {open && (
        <div className="p-6">
          <h2
            id={titleId}
            className="mb-4 font-display text-3xl uppercase tracking-wide"
          >
            {title}
          </h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

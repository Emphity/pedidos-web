"use client";

export function ImprimirBoton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="min-h-12 rounded-xl bg-gold px-6 text-lg font-bold text-background print:hidden"
    >
      Imprimir
    </button>
  );
}

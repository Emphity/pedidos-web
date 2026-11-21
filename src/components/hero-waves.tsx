// Ondas de bandera compartidas por el hero y los headers de página.
// El patrón se repite cada 360 unidades y sobra un período extra
// (hasta 1800) para que el drift infinito no deje huecos.
export function HeroWaves({ className = "h-16 sm:h-20" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      className={`pointer-events-none absolute inset-x-0 bottom-0 w-full ${className}`}
      viewBox="0 0 1440 120"
      preserveAspectRatio="none"
    >
      <path
        d="M0 58 C120 22 240 94 360 58 C480 22 600 94 720 58 C840 22 960 94 1080 58 C1200 22 1320 94 1440 58 C1560 22 1680 94 1800 58 L1800 120 L0 120 Z"
        fill="#ffffff"
        opacity="0.07"
      />
      <path
        className="wave-drift-slow"
        d="M0 70 C120 30 240 110 360 70 C480 30 600 110 720 70 C840 30 960 110 1080 70 C1200 30 1320 110 1440 70 C1560 30 1680 110 1800 70 L1800 120 L0 120 Z"
        fill="#e8112d"
        opacity="0.85"
      />
      <path
        className="wave-drift"
        d="M0 88 C120 56 240 120 360 88 C480 56 600 120 720 88 C840 56 960 120 1080 88 C1200 56 1320 120 1440 88 C1560 56 1680 120 1800 88 L1800 120 L0 120 Z"
        fill="#ffc61a"
      />
    </svg>
  );
}

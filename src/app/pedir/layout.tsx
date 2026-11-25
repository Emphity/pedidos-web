import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Hacer pedido — Fiesta de Promesas",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0b1220",
  width: "device-width",
  initialScale: 1,
};

export default function PedirLayout({ children }: { children: React.ReactNode }) {
  return children;
}

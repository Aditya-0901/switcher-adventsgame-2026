/**
 * POST /auth/profile – speichert das Willkommensformular (Spielername, Teilnahmebedingungen, Newsletter-Wunsch) im
 * Shopify-Kunden-Metafeld custom.switcher_advent_profile. Nur POST (JSON) von der eigenen Seite; GET wird abgelehnt.
 * Nur Server-Handler; Logik in src/lib/auth/handlers.server.ts (handleProfileSave).
 */
import { createFileRoute } from "@tanstack/react-router";

const handle = async ({ request }: { request: Request }) => {
  const { defaultDeps, handleProfileSave } = await import("@/lib/auth/handlers.server");
  return handleProfileSave(request, defaultDeps());
};

export const Route = createFileRoute("/auth/profile")({
  server: { handlers: { POST: handle, GET: handle } },
});

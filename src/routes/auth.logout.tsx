/**
 * POST /auth/logout – löscht das Sitzungs-Cookie und meldet auch bei Shopify ab (end_session_endpoint mit id_token_hint).
 * Nur POST von der eigenen Seite; GET wird abgelehnt. Nur Server-Handler.
 */
import { createFileRoute } from "@tanstack/react-router";

const handle = async ({ request }: { request: Request }) => {
  const { defaultDeps, handleLogout } = await import("@/lib/auth/handlers.server");
  return handleLogout(request, defaultDeps());
};

export const Route = createFileRoute("/auth/logout")({
  server: { handlers: { POST: handle, GET: handle } },
});

/**
 * GET /auth/callback – Rücksprung von Shopify: prüft state, tauscht den Code (mit Client-Secret und PKCE-Verifier) auf dem
 * Server, prüft das id_token und setzt das verschlüsselte Sitzungs-Cookie. Nur Server-Handler.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { defaultDeps, handleCallback } = await import("@/lib/auth/handlers.server");
        return handleCallback(request, defaultDeps());
      },
    },
  },
});

/**
 * GET /auth/login?returnTo=… – startet die Shopify-Kundenanmeldung (state, nonce, PKCE; Weiterleitung zu Shopify).
 * Nur Server-Handler; Logik in src/lib/auth/handlers.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { defaultDeps, handleLogin } = await import("@/lib/auth/handlers.server");
        return handleLogin(request, defaultDeps());
      },
    },
  },
});

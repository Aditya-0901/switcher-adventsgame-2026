/**
 * Server-Funktion: ob der Switcher-Passwortbildschirm vorübergehend ausgeschaltet ist
 * (TEMP_DEPLOY_DISABLE_PASSWORD_GATE, siehe password-gate-config.server.ts). Der Browser erhält nur { disabled } –
 * nie den Namen oder Wert der Variablen. Verwendet vom loader der Wurzelroute (src/routes/__root.tsx).
 */
import { createServerFn } from "@tanstack/react-start";

export interface PasswordGateConfig {
  disabled: boolean;
}

export const getPasswordGateConfig = createServerFn({ method: "GET" }).handler(
  async (): Promise<PasswordGateConfig> => {
    const { passwordGateDisabled } = await import("./password-gate-config.server");
    return { disabled: passwordGateDisabled() };
  },
);

/** Für den loader: jeder Fehler zeigt den Passwortbildschirm (fail closed). */
export async function loadPasswordGateConfig(
  load: () => Promise<PasswordGateConfig> = getPasswordGateConfig,
): Promise<PasswordGateConfig> {
  try {
    const c = await load();
    return { disabled: c?.disabled === true };
  } catch {
    return { disabled: false };
  }
}

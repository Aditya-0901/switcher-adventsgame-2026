import { useEffect, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { localGateBypass } from "@/lib/local-gate-bypass";

// Simple prototype gate (not real security): only the SHA-256 hash is stored.
const HASH = "c460dc8e8c75497dff00b039b8b1e6a4c8734b892ab29793cb92f11663282843";
const KEY = "sw-gate-until";
const DAYS = 30;

async function sha256(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * @param disabled vorübergehend ausgeschaltet per Server-Variable TEMP_DEPLOY_DISABLE_PASSWORD_GATE (vom loader der
 *   Wurzelroute). Speichert keine Freischaltung: ohne die Variable ist der Bildschirm sofort wieder da.
 */
export function PasswordGate({
  children,
  disabled = false,
}: {
  children: ReactNode;
  disabled?: boolean | undefined;
}) {
  const [state, setState] = useState<"checking" | "locked" | "open">("checking");
  const [pw, setPw] = useState("");
  const [error, setError] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    // Vorübergehend ausgeschaltet (Server-Variable) oder lokaler Testmodus (nur Dev-Server + VITE_LOCAL_GAME_BYPASS=true
    // + lokaler Host; im Produktions-Build immer false).
    if (disabled || localGateBypass()) {
      setState("open");
      return;
    }
    const until = Number(localStorage.getItem(KEY) || 0);
    setState(until > Date.now() ? "open" : "locked");
  }, [disabled]);

  if (state === "open") return <>{children}</>;
  if (state === "checking") return <div className="min-h-screen bg-sw-green" />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if ((await sha256(pw)) === HASH) {
      localStorage.setItem(KEY, String(Date.now() + DAYS * 864e5));
      setState("open");
    } else {
      setError(true);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sw-green px-6">
      <form onSubmit={submit} className="w-full max-w-sm text-center">
        <div className="mx-auto mb-8 w-fit rounded-xl bg-sw-white px-4 py-2">
          <img src="/assets/00_Gemeinsam/logo_switcher.png" alt="Switcher" className="h-12 w-auto" />
        </div>
        <h1 className="mb-6 text-xl font-extrabold text-sw-white">Switcher Adventsgame – Prototyp</h1>
        <div className="relative">
        <input
          type={show ? "text" : "password"}
          aria-label="Passwort"
          placeholder="Passwort"
          autoFocus
          value={pw}
          onChange={(e) => { setPw(e.target.value); setError(false); }}
          className="w-full rounded-md border border-sw-gray-light bg-sw-white px-4 py-3 text-foreground outline-none focus:border-sw-green pr-12"
        />
        <button
          type="button"
          aria-label={show ? "Passwort verbergen" : "Passwort anzeigen"}
          onClick={() => setShow(!show)}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-sw-gray"
        >
          {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
        </div>
        {error && <p className="mt-2 text-sm font-bold text-sw-yellow">Passwort falsch.</p>}
        <button type="submit" className="mt-4 w-full rounded-md bg-sw-yellow px-4 py-3 font-extrabold text-sw-black">
          Öffnen
        </button>
      </form>
    </div>
  );
}

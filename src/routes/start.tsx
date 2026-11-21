import { createFileRoute, Link } from "@tanstack/react-router";
import { unlockAudio } from "@/game/sound";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowRight, LogOut, Ticket } from "lucide-react";
import { LogoFallback, Sprite, WhaleFallback } from "@/components/game/Sprite";
import { GameCard } from "@/components/home/GameCard";
import { GameDialog, type DialogAction } from "@/components/home/GameDialog";
import { HeroDecor } from "@/components/home/HeroDecor";
import { PageBackdrop } from "@/components/home/PageBackdrop";
import { Leaderboard } from "@/components/home/Leaderboard";
import { ASSETS } from "@/game/assets";
import { clearAccountData, ensureLocalOwner, watchAccount } from "@/lib/account/local-cache";
import { getAuthStatus, type AuthStatus } from "@/lib/auth/auth-fns";
import type { ProfileSaveError } from "@/lib/auth/profile";
import { saveProfile } from "@/lib/auth/profile-client";
import { DEFAULT_RETURN_TO, safeReturnTo } from "@/lib/auth/return-to";
import { loadPage, replacePage } from "@/lib/browser-nav";
import { HOME_GAMES, homeGame } from "@/lib/home/games-content";
import { NO_LEADERBOARD, type LeaderboardState } from "@/lib/leaderboard";
import { leaderboardPreview } from "@/lib/leaderboard-preview";
import { currentGame, getGame, SHOP_URL, totalRankPoints, type GameSlug } from "@/game/games";
import {
  getBests,
  getLast,
  getPlayer,
  getVouchers,
  logout,
  setPlayer,
  type Player,
  type Voucher,
} from "@/game/storage";
import homeCss from "@/styles/home.css?url";

export const Route = createFileRoute("/start")({
  head: () => ({
    meta: [
      { title: "Switcher Adventsgame – Spielen & gewinnen" },
      {
        name: "description",
        content: "Spiele jeden Advent ein neues Mini-Game und sichere dir Switcher-Gutscheine.",
      },
      { property: "og:title", content: "Switcher Adventsgame – Spielen & gewinnen" },
      {
        property: "og:description",
        content: "Spiele jeden Advent ein neues Mini-Game und sichere dir Switcher-Gutscheine.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "stylesheet", href: homeCss }],
  }),
  component: StartPage,
});

// Hinweise zur Shopify-Anmeldung (Codes aus /start?auth=… bzw. ?auth_error=…, gesetzt vom Server)
const AUTH_NOTICES: Record<string, string> = {
  required: "Bitte melde dich mit deinem Switcher-Konto an, um zu spielen.",
  expired: "Deine Anmeldung ist abgelaufen. Bitte melde dich erneut an.",
  logged_out: "Du bist abgemeldet.",
  cancelled: "Die Anmeldung wurde abgebrochen.",
  invalid: "Die Anmeldung ist abgelaufen oder ungültig. Bitte versuche es noch einmal.",
  failed: "Die Anmeldung hat nicht geklappt. Bitte versuche es noch einmal.",
  unavailable: "Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es später noch einmal.",
  not_configured: "Die Anmeldung ist noch nicht eingerichtet.",
  profile:
    "Dein Spielerprofil konnte gerade nicht geladen werden. Bitte versuche es später noch einmal.",
};

// Fehler beim Speichern des Willkommensformulars (Codes von POST /auth/profile)
const SAVE_ERRORS: Partial<Record<ProfileSaveError, string>> = {
  invalid: "Bitte prüfe deinen Spielernamen (2–20 Zeichen) und die Teilnahmebedingungen.",
  unavailable: "Die Anmeldung ist gerade nicht erreichbar. Bitte versuche es gleich noch einmal.",
};
const SAVE_FAILED = "Dein Profil konnte nicht gespeichert werden. Bitte versuche es noch einmal.";
const NO_SCORE_YET = "Noch keine Runde gespielt – deine Punkte erscheinen nach dem ersten Spiel.";
const NOT_CONFIGURED = "Die Anmeldung ist noch nicht eingerichtet.";

/**
 * Abmelden: zuerst alle kontobezogenen Spieldaten auf diesem Gerät löschen (Profil, Bestleistungen, Gutscheine;
 * die Ton-Einstellung bleibt), dann POST an den Server (er löscht das Sitzungs-Cookie und meldet bei Shopify ab).
 */
function postLogout() {
  clearAccountData();
  const form = document.createElement("form");
  form.method = "post";
  form.action = "/auth/logout";
  document.body.appendChild(form);
  form.submit();
}

/**
 * Startseite: Switcher-Kopfzeile, weihnachtlicher Hero mit Begrüssung/Anmeldung, vier Spielkarten mit Detail-Dialog,
 * Gesamtrangliste und (angemeldet) Gutscheine. Ablauf der Anmeldung unverändert: nicht angemeldet → Anmeldung bei
 * Shopify → beim ersten Mal Willkommensformular → Bereich mit allen Spielen; wiederkehrende Kunden mit Profil gehen
 * direkt zum angefragten Spiel.
 */
function StartPage() {
  const [player, setP] = useState<Player | null>(null);
  const [ready, setReady] = useState(false);
  const [login, setLogin] = useState(false);
  const [bests, setBests] = useState<Record<string, number>>({});
  const [lasts, setLasts] = useState<Partial<Record<GameSlug, number>>>({});
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [auth, setAuth] = useState<AuthStatus | null>(null);
  const [leaving, setLeaving] = useState(false); // Weiterleitung zum angefragten Spiel läuft
  const [saving, setSaving] = useState(false); // Profil wird in Shopify gespeichert
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dialogSlug, setDialogSlug] = useState<GameSlug | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const dialogTrigger = useRef<HTMLElement | null>(null); // Fokus kehrt nach dem Schliessen hierhin zurück
  // nur Entwicklung, lokal, mit ?rangliste=vorschau: Design-Vorschau mit Beispieldaten (sonst immer null)
  const [lbPreview, setLbPreview] = useState<LeaderboardState | null>(null);
  useEffect(() => setLbPreview(leaderboardPreview()), []);
  const [query, setQuery] = useState<{ notice: string | null; returnTo: string }>({
    notice: null,
    returnTo: "/start",
  });

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const code = q.get("auth_error") ?? q.get("auth");
    const returnTo = safeReturnTo(q.get("returnTo")); // nur Ziele aus der festen Liste, sonst /start
    setQuery({ notice: (code && AUTH_NOTICES[code]) || null, returnTo });
    let active = true;
    let unwatch = () => {};
    getAuthStatus()
      .then((st) => {
        if (!active) return;
        setAuth(st);
        if (!st.loggedIn) return; // ohne Anmeldung werden keine Spieldaten gelesen
        // Kontotrennung vor dem ersten Lesen: Daten eines anderen Kontos werden zuerst gelöscht.
        ensureLocalOwner(st.accountTag);
        unwatch = watchAccount(st.accountTag);
        // Profil kommt aus dem Shopify-Kundenkonto (Server); nur der lokale Testmodus nutzt das lokale Profil
        const existing = st.bypass ? getPlayer() : st.profile;
        if (existing && returnTo !== DEFAULT_RETURN_TO) {
          // Profil besteht schon (wiederkehrender Kunde): direkt weiter zum angefragten Spiel
          setLeaving(true);
          replacePage(returnTo);
          return;
        }
        setP(existing);
        setBests(getBests());
        const last: Partial<Record<GameSlug, number>> = {};
        for (const { game } of HOME_GAMES) {
          const v = getLast(game.slug);
          if (v !== null) last[game.slug] = v;
        }
        setLasts(last);
        setVouchers(getVouchers());
      })
      .catch(() => {
        if (!active) return;
        setAuth({
          configured: true,
          loggedIn: false,
          firstName: null,
          bypass: false,
          reason: null,
          accountTag: null,
          profile: null,
        });
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      unwatch();
    };
  }, []);

  const loggedIn = !!auth?.loggedIn;
  const simulated = !!auth?.bypass; // nur lokaler Testmodus: bisherige simulierte Anmeldung
  const showHub = ready && !leaving && loggedIn && !!player;
  const showForm = ready && !leaving && loggedIn && !player && (!simulated || login);
  const showWelcome = ready && !leaving && !showHub && !showForm;
  const notConfigured = !!auth && !auth.configured;
  const notice = query.notice ?? (notConfigured ? (AUTH_NOTICES["not_configured"] ?? null) : null);
  const startLogin = () => {
    if (simulated) setLogin(true);
    else loadPage(`/auth/login?returnTo=${encodeURIComponent(query.returnTo)}`);
  };
  /** Anmeldung mit Rücksprung direkt zum gewählten Spiel bzw. Punktescreen (Server prüft das Ziel erneut). */
  const loginTo = (target: string) => {
    unlockAudio();
    setDialogOpen(false);
    if (simulated) setLogin(true);
    else loadPage(`/auth/login?returnTo=${encodeURIComponent(safeReturnTo(target))}`);
  };
  // Erstbesuch abgeschlossen (Name + Teilnahmebedingungen): weiter zum angefragten Spiel
  const finishWelcome = (p: Player) => {
    setP(p);
    if (query.returnTo !== DEFAULT_RETURN_TO) {
      setLeaving(true);
      replacePage(query.returnTo);
    }
  };
  const submitWelcome = async (p: Player) => {
    if (simulated) {
      setPlayer(p); // lokaler Testmodus: wie bisher nur auf diesem Gerät
      finishWelcome(p);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await saveProfile({ ...p, terms: true });
    if (res.ok) {
      finishWelcome(res.profile); // gespeichert in Shopify – lokal wird nichts abgelegt
      return;
    }
    setSaving(false);
    if (res.error === "session" || res.error === "onboarding_expired") {
      // Anmeldung bzw. Speicherfenster abgelaufen: neu anmelden, danach erscheint das Formular wieder
      setLeaving(true);
      startLogin();
      return;
    }
    setSaveError(SAVE_ERRORS[res.error] ?? SAVE_FAILED);
  };
  const doLogout = () => {
    setDialogOpen(false);
    logout(); // storage.ts: Spielername, auch aus dessen Arbeitsspeicher
    setP(null);
    setBests({});
    setLasts({});
    setVouchers([]);
    setLogin(false);
    if (!simulated) postLogout();
    else {
      // lokaler Testmodus: gleiche Löschung, die simulierte Anmeldung bleibt bestehen
      clearAccountData();
      ensureLocalOwner(auth?.accountTag);
    }
  };
  const openGame = (slug: GameSlug, trigger: HTMLElement) => {
    unlockAudio();
    dialogTrigger.current = trigger;
    setDialogSlug(slug);
    setDialogOpen(true);
  };

  // Was die Knöpfe im Dialog tun – nie erfundene Punkte: ohne gespielte Runde gibt es keinen Punktescreen-Link
  const canPlay = showHub || (simulated && showWelcome);
  const dialog = dialogSlug ? (homeGame(dialogSlug) ?? null) : null;
  const WAIT: DialogAction = { kind: "unavailable", reason: "" }; // Anmeldestatus noch unbekannt (erste Sekundenbruchteile)
  const playAction: DialogAction = !ready
    ? WAIT
    : canPlay
      ? { kind: "link" }
      : notConfigured
        ? { kind: "unavailable", reason: NOT_CONFIGURED }
        : { kind: "login", onClick: () => dialog && loginTo(dialog.game.path) };
  const scoreAction: DialogAction = !ready
    ? WAIT
    : canPlay
      ? dialogSlug && lasts[dialogSlug] !== undefined
        ? { kind: "link" }
        : { kind: "unavailable", reason: NO_SCORE_YET }
      : notConfigured
        ? { kind: "unavailable", reason: NOT_CONFIGURED }
        : { kind: "login", onClick: () => dialog && loginTo(`/ergebnis/${dialog.game.slug}`) };
  const best = canPlay && dialogSlug ? (bests[dialogSlug] ?? null) : null;
  const cur = ready ? currentGame() : null; // nur im Browser (Datum), vermeidet Abweichung zum Server-HTML

  return (
    <div className="home">
      <PageBackdrop />
      <div className="mx-auto max-w-6xl px-4 pb-14 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between gap-4 py-5">
          <div className="home-logo px-4 py-2">
            <Sprite asset={ASSETS.common.logo} width={128} fallback={<LogoFallback />} />
          </div>
          {showHub && player && <AccountControls name={player.name} onLogout={doLogout} />}
          {showWelcome && (
            <button
              type="button"
              disabled={notConfigured}
              onClick={() => {
                unlockAudio();
                startLogin();
              }}
              className="home-btn rounded-full bg-sw-white px-5 py-2.5 text-sm font-extrabold text-sw-black disabled:opacity-40"
            >
              Anmelden
            </button>
          )}
        </header>

        <main>
          <section className="home-hero" aria-labelledby="hero-title">
            <HeroDecor />
            <div className="relative z-10 grid items-center gap-8 px-6 py-10 sm:px-10 sm:py-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:px-14 lg:py-16">
              <div className="flex min-h-[18rem] flex-col justify-center sm:min-h-[20rem] lg:min-h-[24rem]">
                {/* Eigene Schlüssel je Zustand: React tauscht die Elemente aus, statt im selben <h1> lose Textknoten
                    zu entfernen – die hat eine Browser-Übersetzung (Chrome) schon ersetzt → NotFoundError (D1). */}
                {showHub && player ? (
                  <Fragment key="hub">
                    <p className="text-sm font-bold text-sw-white/75">Hallo</p>
                    <h1
                      id="hero-title"
                      className="mt-1 text-4xl font-black leading-tight sm:text-5xl"
                    >
                      {player.name}
                    </h1>
                    {cur && (
                      <p className="mt-3 max-w-md text-base text-sw-white/85">
                        {`Aktuell: ${cur.name} · ${cur.advent}. Advent`}
                      </p>
                    )}
                    {cur && (
                      <button
                        type="button"
                        onClick={(e) => openGame(cur.slug, e.currentTarget)}
                        className="home-btn btn-yellow mt-7 inline-flex items-center gap-2 self-start px-7 py-4 text-base"
                      >
                        <span>Aktuelles Spiel öffnen</span>
                        <ArrowRight aria-hidden="true" className="h-5 w-5" />
                      </button>
                    )}
                  </Fragment>
                ) : (
                  <Fragment key="welcome">
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-sw-yellow">
                      Adventsgame 2026
                    </p>
                    <h1
                      id="hero-title"
                      className="mt-3 text-4xl font-black leading-[1.05] sm:text-5xl lg:text-6xl"
                    >
                      Vier Advente,
                      <br />
                      vier Spiele.
                    </h1>
                    <p className="mt-4 max-w-md text-base text-sw-white/85 sm:text-lg">
                      Spiel mit dem Switcher-Wal und sichere dir bis zu 30&nbsp;% Rabatt.
                    </p>
                  </Fragment>
                )}

                {!showHub && !showForm && (
                  // vor der Antwort des Servers unsichtbar reserviert (kein Springen), danach Anmeldung
                  <div
                    className={`mt-7 max-w-md ${showWelcome ? "" : "invisible"}`}
                    aria-hidden={!showWelcome}
                  >
                    {notice && (
                      <p
                        role="status"
                        className="mb-4 rounded-xl bg-sw-white/15 px-4 py-3 text-sm font-bold text-sw-white"
                      >
                        {notice}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={notConfigured || !showWelcome}
                      onClick={() => {
                        unlockAudio();
                        startLogin();
                      }}
                      className="home-btn btn-yellow w-full px-7 py-4 text-base disabled:opacity-40 sm:w-auto"
                    >
                      Mit Switcher-Konto anmelden
                    </button>
                    <p className="mt-3 text-xs text-sw-white/75">
                      Noch kein Konto? Es wird bei der Anmeldung erstellt.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex justify-center lg:justify-end">
                {showForm ? (
                  <LoginForm
                    simulated={simulated}
                    initialName={auth?.firstName ?? ""}
                    busy={saving}
                    error={saveError}
                    onDone={(p) => void submitWelcome(p)}
                    onCancel={() => (simulated ? setLogin(false) : postLogout())}
                  />
                ) : (
                  <HeroWhale />
                )}
              </div>
            </div>
          </section>

          {!showForm && (
            <>
              <section aria-labelledby="games-title" className="mt-12 sm:mt-16">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 id="games-title" className="text-3xl font-black text-sw-white">
                      Die vier Adventsspiele
                    </h2>
                    <p className="mt-2 text-sw-white/80">
                      Jeden Advent ein neues Spiel. Wähle eine Karte für alle Details.
                    </p>
                  </div>
                </div>
                <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {HOME_GAMES.map((c) => (
                    <li key={c.game.slug}>
                      <GameCard
                        content={c}
                        current={cur?.slug === c.game.slug}
                        onOpen={(el) => openGame(c.game.slug, el)}
                      />
                    </li>
                  ))}
                </ul>
              </section>

              <div className="mt-12 grid gap-5 sm:mt-16 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
                <Leaderboard
                  state={lbPreview ?? NO_LEADERBOARD}
                  preview={lbPreview !== null}
                  myPoints={
                    showHub ? totalRankPoints(bests as Partial<Record<GameSlug, number>>) : null
                  }
                />
                {showHub ? <Vouchers vouchers={vouchers} /> : <HowItWorks />}
              </div>
            </>
          )}
        </main>

        <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 text-sm text-sw-white/75">
          <span>Switcher Adventsgame 2026</span>
          <a
            href={SHOP_URL}
            className="font-bold underline-offset-4 hover:text-sw-white hover:underline"
          >
            switcher.ch
          </a>
        </footer>
      </div>

      <GameDialog
        content={dialog}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        play={playAction}
        score={scoreAction}
        best={best}
        returnFocus={() => dialogTrigger.current?.focus()}
      />
    </div>
  );
}

function HeroWhale() {
  return (
    <div className="relative w-[260px] sm:w-[320px]" aria-hidden="true">
      <div className="home-whale">
        <Sprite
          asset={ASSETS.common.wal}
          width={320}
          className="h-auto w-full"
          fallback={<WhaleFallback width={300} />}
        />
      </div>
      <div className="home-gift absolute -bottom-2 left-2 w-12 sm:w-14">
        <Sprite asset={ASSETS.bescherung.geschenk} width={56} className="h-auto w-full" />
      </div>
      <div
        className="home-gift absolute -bottom-4 right-6 w-16 sm:w-20"
        style={{ animationDelay: "-2.4s" }}
      >
        <Sprite asset={ASSETS.geschenkturm.paket} width={80} className="h-auto w-full" />
      </div>
    </div>
  );
}

function AccountControls({ name, onLogout }: { name: string; onLogout: () => void }) {
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "?";
  return (
    <div className="flex items-center gap-2 rounded-full bg-sw-white/95 py-1.5 pl-1.5 pr-2 shadow-sm">
      <span
        aria-hidden="true"
        className="grid h-8 w-8 place-items-center rounded-full bg-sw-green text-sm font-black text-sw-white"
      >
        {initial}
      </span>
      <span className="hidden text-xs font-bold text-sw-black/60 sm:inline">Angemeldet</span>
      <button
        type="button"
        onClick={onLogout}
        className="home-btn inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-extrabold text-sw-black hover:bg-sw-black/5"
      >
        <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
        <span>Abmelden</span>
      </button>
    </div>
  );
}

function HowItWorks() {
  const steps = [
    "Mit deinem Switcher-Konto anmelden – ein neues Konto entsteht dabei automatisch.",
    "Jeden Advent das neue Spiel spielen, so oft du willst.",
    "Punkte sammeln und Switcher-Gutscheine sichern.",
  ];
  return (
    <section
      aria-labelledby="how-title"
      className="rounded-[28px] bg-sw-white p-6 shadow-[var(--home-shadow)] sm:p-8"
    >
      <h2 id="how-title" className="text-2xl font-black">
        So machst du mit
      </h2>
      <ol className="mt-5 space-y-4">
        {steps.map((s, i) => (
          <li key={s} className="flex gap-3 text-sm leading-relaxed">
            <span
              aria-hidden="true"
              className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sw-yellow text-xs font-black"
            >
              {String(i + 1)}
            </span>
            <span className="pt-1">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Vouchers({ vouchers }: { vouchers: Voucher[] }) {
  return (
    <section
      aria-labelledby="vouchers-title"
      className="rounded-[28px] bg-sw-white p-6 shadow-[var(--home-shadow)] sm:p-8"
    >
      <h2 id="vouchers-title" className="text-2xl font-black">
        Meine Gutscheine
      </h2>
      {vouchers.length === 0 ? (
        <p className="mt-3 text-sm text-sw-black/60">
          Noch keine Gutscheine. Ab 300 Punkten sicherst du dir 5 %.
        </p>
      ) : (
        <ul className="mt-4 space-y-2">
          {vouchers.map((v) => (
            <li key={v.code} className="flex items-center gap-3 rounded-xl bg-muted px-3 py-2.5">
              <Ticket aria-hidden="true" className="h-5 w-5 text-sw-green" />
              <div className="flex-1">
                <p className="text-sm font-extrabold">{`${v.pct} % · ${getGame(v.slug)?.name ?? ""}`}</p>
                <p className="font-mono text-xs text-sw-black/60">
                  {v.revealed ? v.code : "Noch nicht eingelöst"}
                </p>
              </div>
              {!v.revealed && (
                <Link
                  to="/ergebnis/$spiel"
                  params={{ spiel: v.slug }}
                  className="text-xs font-bold underline"
                >
                  Anzeigen
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LoginForm({
  onDone,
  onCancel,
  simulated,
  initialName,
  busy,
  error,
}: {
  onDone: (p: Player) => void;
  onCancel: () => void;
  simulated: boolean;
  initialName: string;
  busy: boolean;
  error: string | null;
}) {
  const [name, setName] = useState(initialName.slice(0, 20));
  const [terms, setTerms] = useState(false);
  const [news, setNews] = useState(false);
  const ok = name.trim().length >= 2 && terms;
  return (
    <form
      className="w-full max-w-md rounded-3xl bg-card p-6 text-sw-black shadow-[0_30px_60px_-30px_oklch(0_0_0/0.6)] sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) onDone({ name: name.trim(), newsletter: news });
      }}
    >
      <p className="text-xs font-bold uppercase tracking-widest text-sw-gray">
        {simulated ? "Simulierte Anmeldung" : "Switcher-Konto verbunden"}
      </p>
      <h2 className="mt-1 text-2xl font-black">Willkommen!</h2>
      <label htmlFor="player-name" className="mt-5 block text-sm font-bold">
        Spielername
      </label>
      <input
        id="player-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={20}
        placeholder="z. B. Walfänger"
        className="mt-1 w-full rounded-xl border-2 border-input bg-background px-4 py-3 outline-none focus:border-sw-green"
      />
      <label className="mt-5 flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={terms}
          onChange={(e) => setTerms(e.target.checked)}
          className="mt-0.5 h-5 w-5 accent-sw-green"
        />
        <span>Ich akzeptiere die Teilnahmebedingungen.</span>
      </label>
      <label className="mt-3 flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={news}
          onChange={(e) => setNews(e.target.checked)}
          className="mt-0.5 h-5 w-5 accent-sw-green"
        />
        <span>Newsletter abonnieren (optional)</span>
      </label>
      {error && (
        <p
          role="alert"
          className="mt-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm font-bold text-destructive"
        >
          {error}
        </p>
      )}
      <button
        disabled={!ok || busy}
        className="home-btn btn-yellow mt-6 w-full py-4 disabled:opacity-40"
      >
        Los geht's
      </button>
      <button
        type="button"
        onClick={onCancel}
        className="mt-3 w-full py-2 text-sm font-bold text-sw-gray"
      >
        Abbrechen
      </button>
    </form>
  );
}

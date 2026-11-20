import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PasswordGate } from "@/components/PasswordGate";
import { isLocalHost, localGateBypass } from "@/lib/local-gate-bypass";

const GATE_KEY = "sw-gate-until";

/** Umgebung wie im jeweiligen Modus: DEV = Dev-Server, sonst Produktions-Build. */
const env = (mode: "dev" | "prod", flag?: string) => {
  vi.stubEnv("DEV", mode === "dev");
  vi.stubEnv("PROD", mode === "prod");
  vi.stubEnv("VITE_LOCAL_GAME_BYPASS", flag);
};

const renderGate = () =>
  render(
    <PasswordGate>
      <p>Spielinhalt</p>
    </PasswordGate>,
  );
const gateShown = () => screen.queryByLabelText("Passwort") !== null;
const gameShown = () => screen.queryByText("Spielinhalt") !== null;

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe("localGateBypass", () => {
  it("nur im Dev-Server mit VITE_LOCAL_GAME_BYPASS=true auf lokalem Host", () => {
    env("dev", "true");
    expect(localGateBypass("localhost")).toBe(true);
    expect(localGateBypass("127.0.0.1")).toBe(true);
    expect(localGateBypass("192.168.1.23")).toBe(true); // Handy im eigenen WLAN
  });

  it("Dev-Server ohne Flag oder mit anderem Wert: kein Bypass", () => {
    for (const flag of [undefined, "", "false", "1", "TRUE", "yes", " true"]) {
      env("dev", flag);
      expect(localGateBypass("localhost"), `Flag ${JSON.stringify(flag)}`).toBe(false);
    }
  });

  it("Produktion: nie, auch nicht mit gesetztem Flag", () => {
    env("prod", "true");
    expect(localGateBypass("localhost")).toBe(false);
    expect(localGateBypass("127.0.0.1")).toBe(false);
  });

  it("gehostete Vorschau im Dev-Modus (öffentlicher Host): kein Bypass, auch mit Flag", () => {
    env("dev", "true");
    for (const host of [
      "example.lovable.app",
      "preview.example.com",
      "8.8.8.8",
      "172.32.0.1",
      "localhost.evil.com",
      "",
    ]) {
      expect(localGateBypass(host), host).toBe(false);
    }
  });

  it("lokale Hosts", () => {
    for (const h of [
      "localhost",
      "127.0.0.1",
      "::1",
      "[::1]",
      "10.0.0.5",
      "172.16.4.2",
      "172.31.255.1",
      "192.168.0.10",
    ])
      expect(isLocalHost(h), h).toBe(true);
  });
});

describe("PasswordGate", () => {
  it("lokale Entwicklung mit Flag: Spiel ohne Passwort, keine 30-Tage-Freischaltung gespeichert", async () => {
    env("dev", "true");
    renderGate();
    expect(await screen.findByText("Spielinhalt")).toBeTruthy();
    expect(gateShown()).toBe(false);
    expect(localStorage.getItem(GATE_KEY)).toBeNull();
  });

  it("Entwicklung ohne Flag: Passwort erforderlich", async () => {
    env("dev");
    renderGate();
    expect(await screen.findByLabelText("Passwort")).toBeTruthy();
    expect(gameShown()).toBe(false);
  });

  it("Produktion mit gesetztem Flag: Passwort erforderlich", async () => {
    env("prod", "true");
    renderGate();
    expect(await screen.findByLabelText("Passwort")).toBeTruthy();
    expect(gameShown()).toBe(false);
  });

  it("bestehende Freischaltung (richtiges Passwort, 30 Tage) funktioniert unverändert", async () => {
    env("prod");
    localStorage.setItem(GATE_KEY, String(Date.now() + 864e5));
    renderGate();
    expect(await screen.findByText("Spielinhalt")).toBeTruthy();
  });

  it("abgelaufene Freischaltung: wieder gesperrt", async () => {
    env("prod");
    localStorage.setItem(GATE_KEY, String(Date.now() - 1));
    renderGate();
    expect(await screen.findByLabelText("Passwort")).toBeTruthy();
  });
});

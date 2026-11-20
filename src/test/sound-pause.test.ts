/**
 * Verzögerte Effekte rund um die Spielpause: Attrappe eines AudioContext mit echtem Verbindungsgraphen.
 * «Hörbar» = gestartete Quelle mit durchgehender Verbindung bis destination.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class Param {
  value = 0;
  setTargetAtTime() {}
  setValueAtTime() {}
  cancelScheduledValues() {}
  exponentialRampToValueAtTime() {}
}
class FakeNode {
  targets: FakeNode[] = [];
  started = false;
  loop = false;
  buffer: unknown = null;
  gain = new Param();
  frequency = new Param();
  Q = new Param();
  playbackRate = new Param();
  type = "";
  constructor(public kind: string) {
    nodes.push(this);
  }
  connect(n: FakeNode) {
    this.targets.push(n);
    return n;
  }
  disconnect() {
    this.targets = [];
  }
  start() {
    this.started = true;
  }
  stop() {}
}
let nodes: FakeNode[] = [];
let destination: FakeNode;
class FakeAudioContext {
  state: "running" | "suspended" = "running";
  currentTime = 0;
  sampleRate = 48000;
  destination = (destination = new FakeNode("destination"));
  createGain = () => new FakeNode("gain");
  createAnalyser = () => new FakeNode("analyser");
  createOscillator = () => new FakeNode("osc");
  createBiquadFilter = () => new FakeNode("filter");
  createBufferSource = () => new FakeNode("src");
  createBuffer = () => ({ getChannelData: () => new Float32Array(4) });
  decodeAudioData = () => Promise.resolve({ decoded: true });
  resume = () => {
    this.state = "running";
    return Promise.resolve();
  };
  suspend = () => {
    this.state = "suspended";
    return Promise.resolve();
  };
}

const reaches = (n: FakeNode, seen = new Set<FakeNode>()): boolean =>
  n === destination || (!seen.has(n) && (seen.add(n), n.targets.some((t) => reaches(t, seen))));
const audible = (kind: "osc" | "src", filter: (n: FakeNode) => boolean = () => true) =>
  nodes.filter((n) => n.kind === kind && n.started && filter(n) && reaches(n)).length;
const oscStarted = () => nodes.filter((n) => n.kind === "osc" && n.started).length;

/** fetch-Attrappe: Dateien laden erst, wenn release() aufgerufen wird (oder sofort). */
let release: () => void = () => {};
const stubFetch = (immediate: boolean) => {
  let open: () => void = () => {};
  const gate = new Promise<void>((r) => (open = r));
  release = open;
  if (immediate) open();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      await gate;
      return {
        ok: true,
        headers: { get: () => "audio/mpeg" },
        arrayBuffer: async () => new ArrayBuffer(8),
      };
    }),
  );
};

const load = async (immediateFiles = true) => {
  vi.resetModules();
  nodes = [];
  vi.stubGlobal("AudioContext", FakeAudioContext);
  stubFetch(immediateFiles);
  const sound = await import("@/game/sound");
  // Gefälschte Uhr beginnt bei 0; der Spam-Schutz (40 ms) soll wie auf einer echten Seite nicht greifen.
  await vi.advanceTimersByTimeAsync(1000);
  sound.unlockAudio();
  return sound;
};
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sound: normales Abspielen bleibt unverändert", () => {
  it("sfx und sfxAfter spielen wie bisher", async () => {
    const sound = await load();
    sound.sfx("point");
    expect(audible("osc")).toBe(1);
    sound.sfxAfter("combo", 120); // 3 Töne
    await vi.advanceTimersByTimeAsync(119);
    expect(oscStarted()).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(audible("osc")).toBe(4);
  });

  it("Effekt-Datei (Wal beim Start) spielt nach dem Laden genau einmal", async () => {
    const sound = await load(false);
    sound.preloadSfx();
    sound.sfxWhenReady("start");
    release();
    await flush();
    await flush();
    expect(audible("src", (n) => !n.loop)).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(audible("src", (n) => !n.loop)).toBe(1);
  });
});

describe("sound: verzögerte Effekte von vor der Pause verfallen", () => {
  it("Timer läuft erst nach dem Fortsetzen ab (z. B. iOS friert Timer im Hintergrund ein)", async () => {
    const sound = await load();
    sound.sfxAfter("splash", 450);
    sound.holdAudio(true);
    sound.holdAudio(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(nodes.filter((n) => n.kind === "src" && n.started)).toHaveLength(0);
  });

  it("Timer läuft während der Pause ab", async () => {
    const sound = await load();
    sound.sfxAfter("combo", 120);
    sound.holdAudio(true);
    await vi.advanceTimersByTimeAsync(500);
    sound.holdAudio(false);
    await vi.advanceTimersByTimeAsync(500);
    expect(oscStarted()).toBe(0);
  });

  it("bereits geplante Töne (Verzögerung auf der Audio-Zeitachse) verstummen mit der Pause", async () => {
    const sound = await load();
    sound.sfx("gameOver"); // 4 Töne, gestaffelt bis 0.42 s
    expect(audible("osc")).toBe(4);
    sound.holdAudio(true);
    expect(audible("osc")).toBe(0);
    sound.holdAudio(false);
    expect(audible("osc")).toBe(0); // bleiben stumm
    await vi.advanceTimersByTimeAsync(50);
    sound.sfx("point"); // neue Effekte laufen über den neuen Bus
    expect(audible("osc")).toBe(1);
  });

  it("Effekte während der Pause entfallen und blockieren danach nichts", async () => {
    const sound = await load();
    sound.holdAudio(true);
    sound.sfx("point");
    expect(oscStarted()).toBe(0);
    sound.holdAudio(false);
    sound.sfx("point"); // Spam-Schutz darf nicht vom verworfenen Aufruf ausgelöst sein
    expect(audible("osc")).toBe(1);
  });

  it("Start-Sound, dessen Datei erst nach Pause und Fortsetzen geladen ist, entfällt", async () => {
    const sound = await load(false);
    sound.sfxWhenReady("start");
    sound.holdAudio(true);
    sound.holdAudio(false);
    release();
    await flush();
    await vi.advanceTimersByTimeAsync(2000);
    expect(nodes.filter((n) => n.kind === "src" && !n.loop && n.started)).toHaveLength(0);
    expect(oscStarted()).toBe(0);
  });
});

describe("sound: Musik und Ambience sind von der Pause-Bereinigung nicht betroffen", () => {
  it("laufen nach Pause/Fortsetzen weiter (gleiche Quelle, nicht doppelt)", async () => {
    const sound = await load();
    sound.prepareMusic("tauchgang");
    sound.startMusic();
    sound.startAmbience("tauchgang");
    await flush();
    await flush();
    expect(audible("src", (n) => n.loop)).toBe(2);

    sound.holdAudio(true);
    sound.holdAudio(false);
    sound.unlockAudio();
    await flush();
    expect(audible("src", (n) => n.loop)).toBe(2);
    expect(nodes.filter((n) => n.kind === "src" && n.loop && n.started)).toHaveLength(2);
  });
});

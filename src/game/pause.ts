/**
 * Gemeinsamer Pausenzustand: GameShell pausiert, wenn der Tab verdeckt wird bzw. die App wechselt,
 * und setzt erst nach einem Tipp fort. Spiele überspringen währenddessen ihr update() (Spielstand
 * bleibt unverändert) und lassen gehaltene Eingaben los, damit nach dem Fortsetzen nichts ungewollt passiert.
 */
let paused = false;

export const isPaused = () => paused;
export const setPaused = (p: boolean) => {
  paused = p;
};

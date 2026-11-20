/**
 * Spielszene (echte Bildschirmaufnahme) als zugeschnittenes Bild. Fehlt die Datei, erscheint eine ruhige Fläche in
 * der Spielfarbe mit dem Wal – fehlende Grafik bricht die Seite nie (wie Sprite/assets.ts).
 */
import { useEffect, useRef, useState } from "react";
import { WhaleFallback } from "@/components/game/Sprite";
import type { Asset } from "@/game/assets";

export function GameArt({
  art,
  focus,
  alt,
  className = "",
  eager = false,
}: {
  art: Asset;
  focus: string;
  alt: string;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // Fehler vor der Hydrierung (Server-HTML) lösen kein onError mehr aus
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed)
    return (
      <div
        // ohne Beschreibung (Karte: der Knopf nennt das Spiel schon) rein dekorativ – kein Bild ohne Namen
        {...(alt ? { role: "img", "aria-label": alt } : { "aria-hidden": true })}
        className={`${className} flex items-center justify-center`}
        style={{ background: art.color }}
      >
        <WhaleFallback width={120} />
      </div>
    );
  return (
    <img
      ref={ref}
      src={art.src}
      alt={alt}
      width={art.w}
      height={art.h}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className={className}
      style={{ objectFit: "cover", objectPosition: focus, background: art.color }}
    />
  );
}

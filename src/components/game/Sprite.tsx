import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Asset } from "@/game/assets";

/** Bild aus assets.ts mit logischer Grösse; fehlt die Datei, erscheint ein Platzhalter. */
export function Sprite({
  asset,
  width: widthProp,
  className,
  fallback,
}: {
  asset: Asset;
  width?: number;
  className?: string;
  fallback?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const baseW = nat?.w ?? asset.w;
  const baseH = nat?.h ?? asset.h;
  const width = widthProp ?? baseW;
  const height = (width / baseW) * baseH;
  const ref = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete) {
      if (img.naturalWidth === 0) setFailed(true);
      else setNat({ w: img.naturalWidth / 2, h: img.naturalHeight / 2 });
    }
  }, []);

  if (failed) {
    return (
      <div
        className={className}
        style={{ width, height, display: "flex", alignItems: "center", justifyContent: "center" }}
        title={asset.label}
      >
        {fallback ?? (
          <div
            style={{ width: "100%", height: "100%", background: asset.color, borderRadius: 12 }}
          />
        )}
      </div>
    );
  }
  return (
    <img
      ref={ref}
      src={asset.src}
      alt=""
      width={width}
      height={height}
      className={className}
      onError={() => setFailed(true)}
      onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth / 2, h: e.currentTarget.naturalHeight / 2 })}
      draggable={false}
    />
  );
}

export function WhaleFallback({ width = 300 }: { width?: number }) {
  return (
    <svg viewBox="0 0 300 183" width={width} height={(width / 300) * 183} aria-hidden>
      <path d="M50 100 L0 50 L10 150 Z" className="fill-sw-green-light" />
      <ellipse cx="165" cy="108" rx="126" ry="66" className="fill-sw-green-light" />
      <ellipse cx="180" cy="140" rx="90" ry="22" className="fill-sw-white" opacity="0.85" />
      <path d="M160 48 L255 56 L185 4 Z" className="fill-destructive" />
      <circle cx="185" cy="8" r="12" className="fill-sw-white" />
      <circle cx="245" cy="92" r="7" className="fill-sw-black" />
    </svg>
  );
}

export function HeartFallback({ full }: { full: boolean }) {
  return (
    <svg viewBox="0 0 24 22" width={24} height={22} aria-hidden>
      <path
        d="M12 21 C-6 9 4 -4 12 5 C20 -4 30 9 12 21Z"
        className={full ? "fill-destructive" : "fill-sw-gray-light"}
      />
    </svg>
  );
}

export function LogoFallback() {
  return <span className="text-lg font-black tracking-[0.18em] text-sw-black">SWITCHER</span>;
}

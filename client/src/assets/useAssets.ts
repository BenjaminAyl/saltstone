import { useEffect, useState, useSyncExternalStore } from "react";

import { assets } from "./AssetManager";
import { type CardFace, faceSignature } from "./sunwellRenderer";

/** Re-renders when the pack is imported or cleared. */
export function useAssetState() {
  const manifest = useSyncExternalStore(
    (cb) => assets.subscribe(cb),
    () => assets.manifest,
  );
  return { manifest, hasPack: manifest !== null };
}

/** Composited card image URL for a face, or null while loading / unavailable. */
export function useCardImage(face: CardFace | null): string | null {
  const { manifest } = useAssetState();
  // start from the cache so already-rendered cards never flash the text fallback
  const [url, setUrl] = useState<string | null>(() => (face && assets.peekCardImage(face)) || null);
  const sig = face ? faceSignature(face) : "";
  useEffect(() => {
    let live = true;
    if (!face || !manifest) {
      setUrl(null);
      return;
    }
    const hit = assets.peekCardImage(face);
    if (hit !== undefined) {
      setUrl(hit);
      return;
    }
    setUrl(null);
    void assets.cardImage(face).then((u) => live && setUrl(u));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, manifest]);
  return url;
}

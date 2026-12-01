import { useEffect, useState, useSyncExternalStore } from "react";

import { assets } from "./AssetManager";
import type { CardFace } from "./sunwellRenderer";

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
  const [url, setUrl] = useState<string | null>(null);
  const sig = face ? `${face.cardId}_${face.cost}_${face.atk}_${face.hp}_${face.silenced}_${face.damaged}` : "";
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (face && manifest) void assets.cardImage(face).then((u) => live && setUrl(u));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, manifest]);
  return url;
}

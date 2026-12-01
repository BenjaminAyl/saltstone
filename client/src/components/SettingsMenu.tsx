import { useState } from "react";

import { assets } from "../assets/AssetManager";
import { useAssetState } from "../assets/useAssets";

export function SettingsMenu({ onImport }: { onImport: () => void }) {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(assets.muted);
  const [volume, setVolume] = useState(assets.volume);
  const { manifest } = useAssetState();
  return (
    <div className="fixed top-3 right-3 z-30">
      <button onClick={() => setOpen((o) => !o)} aria-label="Settings" data-testid="settings"
        className="w-9 h-9 rounded-full bg-stone-800 border border-stone-600">⚙</button>
      {open && (
        <div className="mt-2 w-64 bg-stone-900 border border-stone-600 rounded-lg p-3 text-sm space-y-3">
          <div className="text-stone-400">
            {manifest
              ? `Pack: ${manifest.counts.cards} cards, ${manifest.counts.art} art, ${manifest.counts.audio} audio`
              : "No asset pack loaded"}
          </div>
          <button onClick={() => { setOpen(false); onImport(); }} className="w-full px-2 py-1 rounded bg-stone-700">
            {manifest ? "Re-import pack" : "Import pack"}
          </button>
          <button disabled={!manifest} onClick={() => void assets.clear()} className="w-full px-2 py-1 rounded bg-red-800 disabled:opacity-40">
            Clear cache
          </button>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={muted} onChange={(e) => { assets.muted = e.target.checked; setMuted(e.target.checked); }} /> Mute
          </label>
          <label className="flex items-center gap-2">
            Volume
            <input type="range" min={0} max={1} step={0.05} value={volume}
              onChange={(e) => { assets.volume = +e.target.value; setVolume(+e.target.value); }} />
          </label>
        </div>
      )}
    </div>
  );
}

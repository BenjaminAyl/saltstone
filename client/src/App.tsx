import { useEffect, useState } from "react";

import { assets } from "./assets/AssetManager";
import { useAssetState } from "./assets/useAssets";
import { AssetImportModal } from "./components/AssetImportModal";
import { DeckBuilder } from "./decks/DeckBuilder";
import { GameView } from "./components/GameView";
import { Lobby } from "./components/Lobby";
import { SettingsMenu } from "./components/SettingsMenu";
import { useGameSocket } from "./net/useGameSocket";
import { useGameFlow } from "./playback/useGameFlow";

export default function App() {
  const [ready, setReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState<"lobby" | "builder">("lobby");
  const [presetCode, setPresetCode] = useState<string | undefined>();
  const { hasPack } = useAssetState();
  const flow = useGameFlow();
  const sock = useGameSocket(flow.handlers);

  useEffect(() => {
    void assets.init().then(() => {
      setReady(true);
      if (!assets.hasPack) setImporting(true);
    });
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.code === "Space" && flow.skip();
    const vis = () => document.hidden && flow.skip();
    window.addEventListener("keydown", key);
    document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("visibilitychange", vis); };
  }, [flow.skip]);

  if (!ready) return null;
  const inGame = flow.display !== null;

  return (
    <>
      <SettingsMenu onImport={() => setImporting(true)} />
      {importing && <AssetImportModal onClose={() => setImporting(false)} />}
      {inGame ? (
        <GameView state={flow.display!.state} legal={flow.display!.legal} busy={flow.busy} send={sock.send}
          error={sock.error} clearError={sock.clearError} />
      ) : view === "builder" ? (
        <DeckBuilder onClose={() => setView("lobby")} onUse={(code) => { setPresetCode(code); setView("lobby"); }} />
      ) : (
        <Lobby status={sock.status} room={sock.room} error={sock.error} onJoin={sock.connect}
          onOpenBuilder={() => setView("builder")} presetCode={presetCode} />
      )}
      {!hasPack && !importing && !inGame && (
        <p className="text-center text-xs text-stone-500 mt-4">Playing with text cards. Import a pack in settings for art.</p>
      )}
    </>
  );
}

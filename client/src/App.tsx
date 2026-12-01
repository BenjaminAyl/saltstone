import { useEffect, useState } from "react";

import { assets } from "./assets/AssetManager";
import { useAssetState } from "./assets/useAssets";
import { AssetImportModal } from "./components/AssetImportModal";
import { GameView } from "./components/GameView";
import { Lobby } from "./components/Lobby";
import { SettingsMenu } from "./components/SettingsMenu";
import { useGameSocket } from "./net/useGameSocket";

export default function App() {
  const [ready, setReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const { hasPack } = useAssetState();
  const sock = useGameSocket();

  useEffect(() => {
    void assets.init().then(() => {
      setReady(true);
      if (!assets.hasPack) setImporting(true);
    });
  }, []);

  if (!ready) return null;
  const inGame = sock.serverState !== null && sock.legal !== null;

  return (
    <>
      <SettingsMenu onImport={() => setImporting(true)} />
      {importing && <AssetImportModal onClose={() => setImporting(false)} />}
      {inGame ? (
        <GameView state={sock.serverState!} legal={sock.legal!} send={sock.send}
          error={sock.error} clearError={sock.clearError} />
      ) : (
        <Lobby status={sock.status} room={sock.room} error={sock.error} onJoin={sock.connect} />
      )}
      {!hasPack && !importing && !inGame && (
        <p className="text-center text-xs text-stone-500 mt-4">Playing with text cards. Import a pack in settings for art.</p>
      )}
    </>
  );
}

import { useRef, useState } from "react";

import { assets } from "../assets/AssetManager";

interface Props { onClose: () => void }

export function AssetImportModal({ onClose }: Props) {
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy({ done: 0, total: 1 });
    try {
      const report = await assets.importPack(file, (done, total) => setBusy({ done, total }));
      setWarnings(report.warnings);
      if (report.warnings.length === 0) onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 grid place-items-center z-50" data-testid="import-modal">
      <div className="bg-stone-900 border border-stone-600 rounded-xl p-6 w-[28rem] max-w-[92vw]">
        <h2 className="text-xl font-semibold mb-1">Load your asset pack</h2>
        <p className="text-sm text-stone-400 mb-4">
          Drop the <code>.zip</code> you built with <code>tools/build_pack.py</code>. It stays in this browser.
          You can also play now with plain text cards.
        </p>
        <div
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}
          onClick={() => input.current?.click()}
          className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer ${over ? "border-amber-300 bg-stone-800" : "border-stone-600"}`}>
          {busy ? `Importing… ${busy.done}/${busy.total}` : "Drag a .zip here or click to choose"}
        </div>
        <input ref={input} type="file" accept=".zip" className="hidden" data-testid="pack-input"
          onChange={(e) => void load(e.target.files?.[0])} />
        {error && <p className="text-red-400 text-sm mt-3" role="alert">{error}</p>}
        {warnings && warnings.length > 0 && (
          <ul className="text-amber-300 text-sm mt-3 list-disc pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        )}
        <div className="flex justify-end mt-4">
          <button onClick={onClose} className="px-3 py-2 rounded bg-stone-700 text-sm" data-testid="skip-import">
            {warnings ? "Done" : "Play without assets"}
          </button>
        </div>
      </div>
    </div>
  );
}

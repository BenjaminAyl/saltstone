import { AnimatePresence, motion } from "framer-motion";
import { useLayoutEffect, useState } from "react";

import { assets } from "../assets/AssetManager";
import { type Floater, useFx } from "../playback/fx";

function FloatingNumber({ f }: { f: Floater }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const r = document.querySelector(`[data-entity="${f.entityId}"]`)?.getBoundingClientRect();
    if (r) setPos({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }, [f.entityId]);
  if (!pos) return null;
  return (
    <motion.div initial={{ opacity: 1, y: 0, scale: 0.6 }} animate={{ opacity: 0, y: -60, scale: 1.4 }}
      transition={{ duration: 0.9, ease: "easeOut" }} data-testid="floater"
      style={{ left: pos.x, top: pos.y }}
      className={`fixed -translate-x-1/2 -translate-y-1/2 text-3xl font-black pointer-events-none z-50 drop-shadow-[0_2px_2px_rgba(0,0,0,.9)] ${f.kind === "damage" ? "text-red-400" : "text-emerald-300"}`}>
      {f.text}
    </motion.div>
  );
}

/** Floating damage/heal numbers, the played-card flash and the turn banner. */
export function FxLayer() {
  const { floaters, flash, banner } = useFx();
  const meta = flash ? assets.cardMeta(flash.cardId) : null;
  return (
    <>
      {floaters.map((f) => <FloatingNumber key={f.id} f={f} />)}
      <AnimatePresence>
        {flash && (
          <motion.div key="flash" initial={{ opacity: 0, scale: 0.7, y: flash.mine ? 80 : -80 }}
            animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}
            transition={{ type: "spring", stiffness: 300, damping: 24 }} data-testid="played-flash"
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-40 pointer-events-none px-6 py-4 rounded-xl bg-stone-900/90 border border-amber-300 text-center">
            <div className="text-xs uppercase text-stone-400">{flash.mine ? "You play" : "Opponent plays"}</div>
            <div className="text-xl font-semibold">{meta?.name ?? flash.cardId}</div>
          </motion.div>
        )}
        {banner && (
          <motion.div key="banner" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="fixed left-1/2 top-24 -translate-x-1/2 z-40 pointer-events-none text-3xl font-bold text-amber-200 drop-shadow">
            {banner}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";
import { assets } from "./assets/AssetManager";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Handy for poking at the cache from the browser console and for browser tests.
if (import.meta.env.DEV) (window as unknown as { __saltAssets: typeof assets }).__saltAssets = assets;

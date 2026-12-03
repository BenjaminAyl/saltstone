import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

import { inlineLinebreakTrie } from "./build/inlineLinebreak";

const require = createRequire(import.meta.url);

const LINEBREAKER = /linebreak[\\/]src[\\/]linebreaker\.js$/;
const trie = () =>
  readFileSync(join(dirname(require.resolve("linebreak/package.json")), "src", "classes.trie")).toString("base64");

function sunwellBrowserShims(): Plugin {
  return {
    name: "saltstone-sunwell-browser-shims",
    enforce: "pre",
    transform(code, id) {
      return LINEBREAKER.test(id) ? { code: inlineLinebreakTrie(code, trie()), map: null } : null;
    },
  };
}

export default defineConfig({
  plugins: [react(), sunwellBrowserShims()],
  // `assert` is only used by general-category for sanity checks; a no-op is fine in the browser.
  resolve: { alias: { assert: join(__dirname, "src/shims/assert.ts") } },
  optimizeDeps: {
    esbuildOptions: {
      plugins: [
        {
          name: "inline-linebreak-trie",
          setup(build) {
            build.onLoad({ filter: LINEBREAKER }, (args) => ({
              contents: inlineLinebreakTrie(readFileSync(args.path, "utf8"), trie()),
              loader: "js",
            }));
          },
        },
      ],
    },
  },
  server: {
    port: 5173,
    proxy: { "/ws": { target: "ws://localhost:8000", ws: true }, "/api": "http://localhost:8000" },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    exclude: ["e2e/**", "node_modules/**"],
  },
});

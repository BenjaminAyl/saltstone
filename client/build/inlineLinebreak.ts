/**
 * Sunwell's `linebreak` dependency is written for browserify + brfs: it calls
 * fs.readFileSync(__dirname + "/classes.trie", "base64") at load time. Vite has no
 * equivalent, so inline that file as a string at build time instead.
 */
export function inlineLinebreakTrie(code: string, trieBase64: string): string {
  return code
    .replace(/fs = require\('fs'\);/, "fs = null;")
    .replace(/fs\.readFileSync\(__dirname \+ '\/classes\.trie', 'base64'\)/, JSON.stringify(trieBase64));
}

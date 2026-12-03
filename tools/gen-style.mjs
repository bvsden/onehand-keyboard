// 把 src/style.css 生成 src/style.js（字符串），这样不用打包器也能直接 import。
// Generates src/style.js (a string) from src/style.css so the package works without a bundler.
import { readFileSync, writeFileSync } from "node:fs";
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
const out = `// 由 tools/gen-style.mjs 从 style.css 生成，不要手改 / generated from style.css by tools/gen-style.mjs — do not edit\nexport default ${JSON.stringify(css)};\n`;
const target = new URL("../src/style.js", import.meta.url);
if (process.argv.includes("--check")) { if (readFileSync(target, "utf8") !== out) { console.error("src/style.js is stale: run npm run style"); process.exit(1); } }
else writeFileSync(target, out);

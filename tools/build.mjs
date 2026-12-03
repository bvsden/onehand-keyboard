// 打一个可以直接 <script src> 的单文件：dist/onehand-keyboard.js（全局变量 OneHandKeyboard）。
// Builds a single file for <script src>: dist/onehand-keyboard.js (global OneHandKeyboard).
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
await build({
  entryPoints: [fileURLToPath(new URL("../src/index.js", import.meta.url))],
  outfile: fileURLToPath(new URL("../dist/onehand-keyboard.js", import.meta.url)),
  bundle: true, format: "iife", globalName: "OneHandKeyboard", target: "es2020", minify: true, legalComments: "inline",
  // IIFE 里没有 import.meta：用脚本自己的地址找词库 / no import.meta in an IIFE: resolve the dictionary from the script's own URL
  define: { "import.meta.url": "__ohScriptUrl" },
  banner: { js: "/*! onehand-keyboard · AGPL-3.0-or-later · dictionary from jieba & pypinyin (MIT) */\nvar __ohScriptUrl=(document.currentScript&&document.currentScript.src)||location.href;" },
});
console.log("dist/onehand-keyboard.js");

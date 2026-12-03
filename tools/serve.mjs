// 本地看示例：node tools/serve.mjs 然后打开 http://localhost:5178/demo/
// Local demo server: node tools/serve.mjs, then open http://localhost:5178/demo/
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".json": "application/json" };
export function serve(port = Number(process.env.PORT) || 5178, host = "127.0.0.1") {
  const server = createServer(async (req, res) => {
    try {
      let path = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname)));
      if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
      if ((await stat(path)).isDirectory()) path = join(path, "index.html");
      res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(await readFile(path));
    } catch { res.writeHead(404).end("not found"); }
  });
  return new Promise(ok => server.listen(port, host, () => ok(server)));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await serve(); const { port } = s.address(); console.log(`http://localhost:${port}/demo/`);
}

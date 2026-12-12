import { build } from "esbuild";
import { copyFile, mkdir, writeFile } from "node:fs/promises";

await mkdir("dist/occt", { recursive: true });
const occt = "node_modules/occt-import-js/dist";
await Promise.all([
  copyFile(occt + "/occt-import-js.js", "dist/occt/occt-import-js.cjs"),
  copyFile(occt + "/occt-import-js.wasm", "dist/occt/occt-import-js.wasm"),
  copyFile(occt + "/license.occt.txt", "dist/occt/license.occt.txt"),
  copyFile(occt + "/license.occt-import-js.txt", "dist/occt/license.occt-import-js.txt"),
]);
const builds = await Promise.all([
  build({ entryPoints: { main: "src/desktop/main.ts", preload: "src/desktop/preload.ts",
    "slice-worker": "src/desktop/slice-worker.ts" }, outdir: "dist", outExtension: { ".js": ".cjs" },
    bundle: true, metafile: true, platform: "node", format: "cjs", external: ["electron"], target: "node24" }),
  build({ entryPoints: { "archive-worker": "src/desktop/archive-worker.ts" }, outdir: "dist", outExtension: { ".js": ".cjs" },
    bundle: true, metafile: true, platform: "node", format: "cjs", loader: { ".wasm": "binary", ".woff": "binary" },
    define: { "import.meta.url": "__studioModuleUrl" },
    banner: { js: 'const __studioModuleUrl = require("node:url").pathToFileURL(__filename).href;' }, target: "node24" }),
  build({ entryPoints: { renderer: "src/ui/main.tsx", "geometry-worker": "src/geometry/worker.ts" },
    outdir: "dist", bundle: true, metafile: true, platform: "browser", minify: true, format: "esm", jsx: "automatic",
    target: "chrome130", external: ["node:*"], loader: { ".wasm": "binary", ".woff": "binary" }, define: { "process.env.NODE_ENV": '"production"' } }),
  copyFile("src/ui/index.html", "dist/index.html"),
]);

const packages = new Set();
for (const result of builds) {
  for (const input of Object.keys(result?.metafile?.inputs ?? {})) {
    const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
    if (match) packages.add(match[1]);
  }
}
await writeFile("dist/dependency-packages.json", JSON.stringify([...packages].sort()));

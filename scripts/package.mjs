import { packager } from "@electron/packager";
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const project = JSON.parse(await readFile("package.json", "utf8"));
const scratch = await mkdtemp(resolve(".package-"));
const staging = join(scratch, "app");
await mkdir(staging);
const targetPlatform = process.env.STUDIO_PLATFORM ?? process.platform;
const targetArch = process.env.STUDIO_ARCH ?? process.arch;
try {
  await copyFile("LICENSE", join(staging, "LICENSE"));
  for (const notice of ["dabblecad-2.0.0.NOTICE", "occt-d2abb6d-LGPL-EXCEPTION.txt", "SOURCE-REFERENCES.md"]) {
    await copyFile(join("licenses", notice), join(staging, notice));
  }
  await cp("dist", join(staging, "dist"), { recursive: true });
  const notices = [];
  const packages = JSON.parse(await readFile("dist/dependency-packages.json", "utf8"));
  for (const directory of packages) {
    const name = directory.slice(directory.lastIndexOf("node_modules/") + "node_modules/".length);
    const dependency = JSON.parse(await readFile(join(directory, "package.json"), "utf8"));
    const files = (await readdir(directory)).filter(file => /^licen[sc]e(.|$)/i.test(file));
    // saxes 6.0.0 omits its ISC license from the npm tarball.
    const locations = files.length ? files.map(file => join(directory, file)) :
      name === "saxes" && dependency.version === "6.0.0" ? ["licenses/saxes-6.0.0.txt"] : [];
    if (!locations.length) throw new Error(`No license file found for ${name}.`);
    notices.push(`${name} ${dependency.version} (${dependency.license})\n\n` +
      (await Promise.all(locations.map(file => readFile(file, "utf8")))).join("\n"));
  }
  notices.push("STEP import uses the separately loaded occt-import-js 0.0.23 and Open CASCADE WebAssembly. " +
    "See dist/occt for both license texts. Source and build instructions are available at " +
    "https://github.com/kovacsv/occt-import-js/tree/0.0.23 (including the pinned Open CASCADE source submodule). " +
    "Set STUDIO_OCCT_MODULE to an absolute path to a compatible CommonJS module with the matching WASM alongside it.");
  notices.push("DabbleCAD v2.0.0 primitive, generator, and edge treatment algorithms (Apache-2.0)\n" +
    "Copyright 2026 DJMcNewgent. Adapted for the Design Studio geometry kernel.\n" +
    "https://github.com/DJMcNewgent/DabbleCAD/tree/v2.0.0\n\n" +
    await readFile("licenses/dabblecad-2.0.0.txt", "utf8"));
  notices.push("ELEGOO .goo file layout and printer screens, adapted from df-plugin-elegoo\n" +
    "https://github.com/Open-Resin-Alliance/df-plugin-elegoo\n\n" + await readFile("licenses/df-plugin-elegoo.txt", "utf8"));
  notices.push("Helvetiker Bold font (Magenta Ltd.)\n\n" +
    await readFile("node_modules/three/examples/fonts/LICENSE", "utf8"));
  await writeFile(join(staging, "THIRD_PARTY_NOTICES.txt"), notices.join("\n\n"));
  await writeFile(join(staging, "package.json"), JSON.stringify({
    name: project.name, productName: project.productName, description: "Design, AI help and 3D printing in one app",
    version: project.version, main: project.main, license: project.license,
  }));
  const output = resolve(process.env.STUDIO_RELEASE_DIR ?? "release");
  await mkdir(output, { recursive: true });
  const paths = await packager({
    dir: staging, out: output, name: project.productName, tmpdir: scratch,
    appBundleId: "org.threedstudio.desktop.local", executableName: "3D Studio",
    electronVersion: project.devDependencies.electron, overwrite: true,
    platform: targetPlatform, arch: targetArch, prune: false,
    ...(process.env.STUDIO_ELECTRON_ZIPS ? { electronZipDir: process.env.STUDIO_ELECTRON_ZIPS } : {}),
  });
  for (const path of paths) {
    if (process.platform === "darwin" && targetPlatform === "darwin") {
      const bundle = join(path, `${project.productName}.app`);
      // Keep the runtime notices with the app when the .app is archived on its own.
      const runtimeNotices = join(bundle, "Contents", "Resources", "runtime-notices");
      await mkdir(runtimeNotices);
      await copyFile(join(path, "LICENSE"), join(runtimeNotices, "Electron-LICENSE.txt"));
      await copyFile(join(path, "LICENSES.chromium.html"), join(runtimeNotices, "Chromium-LICENSES.html"));
      execFileSync("codesign", ["--force", "--deep", "--sign", "-", bundle], { stdio: "inherit" });
      execFileSync("codesign", ["--verify", "--deep", "--strict", bundle], { stdio: "inherit" });
    }
    console.log(path);
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}

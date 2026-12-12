import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { isDabbleRecipe, isDabbleSystemFontName } from "../create/dabble-recipe";
import { buildDabbleRecipe } from "../geometry/dabble-recipe";

const maxFontBytes = 16 * 1024 * 1024;

function fontDirectories() {
  const home = homedir();
  if (process.platform === "darwin") {
    return ["/System/Library/Fonts/Supplemental", "/Library/Fonts", join(home, "Library/Fonts"), "/System/Library/Fonts"];
  }
  if (process.platform === "win32") {
    const { WINDIR, LOCALAPPDATA } = process.env;
    return [join(WINDIR || "C:\\Windows", "Fonts"),
      ...(LOCALAPPDATA ? [join(LOCALAPPDATA, "Microsoft", "Windows", "Fonts")] : [])];
  }
  const dataHome = process.env.XDG_DATA_HOME || join(home, ".local/share");
  return ["/usr/share/fonts", "/usr/local/share/fonts", join(home, ".fonts"), join(dataHome, "fonts")];
}

async function* fontFiles(directory: string, name: string, level = 0): AsyncGenerator<string> {
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && level < 3) yield* fontFiles(path, name, level + 1);
    else if (entry.isFile() && /\.(ttf|otf)$/i.test(entry.name) && entry.name.slice(0, -4) === name) yield path;
  }
}

async function readFont(path: string) {
  const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 12 || stat.size > maxFontBytes) return;
    const bytes = new Uint8Array(stat.size);
    let total = 0;
    while (total < bytes.length) {
      const { bytesRead } = await file.read(bytes, total, bytes.length - total, total);
      if (!bytesRead) return;
      total += bytesRead;
    }
    const after = await file.stat();
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) return;
    const signature = new DataView(bytes.buffer).getUint32(0);
    if (signature === 0x00010000 || signature === 0x4f54544f || signature === 0x74727565) return bytes;
  } finally {
    await file.close();
  }
}

export async function resolveDabbleFont(name: unknown, expected?: string) {
  if (!isDabbleSystemFontName(name)) throw new Error("The DabbleCAD system font name is invalid.");
  for (const directory of fontDirectories()) {
    for await (const path of fontFiles(directory, name)) {
      const bytes = await readFont(path).catch(() => undefined);
      if (!bytes) continue;
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (!expected || sha256 === expected) return { bytes, sha256 };
    }
  }
  throw new Error(expected
    ? `Install the original “${name}” font to edit this text. Its saved geometry is still available.`
    : `Install the “${name}” TrueType or OpenType font used by DabbleCAD, then import this project again.`);
}

export async function regenerateDabbleFontText(recipe: unknown) {
  if (!isDabbleRecipe(recipe) || !recipe.systemFontSha256 || recipe.kind !== "text") throw new Error("Choose text imported with a system font.");
  const font = await resolveDabbleFont(recipe.params.font, recipe.systemFontSha256);
  return buildDabbleRecipe(recipe, { fontBytes: font.bytes });
}

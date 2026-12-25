import type { DabbleRecipe } from "../create/dabble-recipe";
import type { buildDabbleRecipe } from "../geometry/dabble-recipe";
import type { NetworkPrinterBridge } from "../printer/network";
import type { ResinBridge } from "../print/resin";
import type { PrintBridge } from "../print/api";
import type { ModelAsset, Project } from "../create/design";
import type { ExportFileFormat, MeshFormat } from "../interchange/formats";
import type { RasterFormat } from "../interchange/raster";
import type { PartBundle } from "../create/part-bundle";
import type { ImportedMesh } from "../interchange/mesh-part";

import type { LocalPrinterBridge } from "../printer/local";
import type { AiBridge, RecoveryBridge } from "../ai/api";

export interface StudioBridge extends PrintBridge, ResinBridge, LocalPrinterBridge, NetworkPrinterBridge, AiBridge, RecoveryBridge {
  importModel(format?: MeshFormat): Promise<{ format: "stl"; asset: ModelAsset } |
    ({ format: Exclude<MeshFormat, "stl"> } & ImportedMesh) | null>;
  importRaster(format: RasterFormat): Promise<{ name: string; bytes: Uint8Array } | null>;
  importPartBundle(): Promise<{ name: string; bundle: PartBundle } | null>;
  exportPartBundle(bundle: PartBundle): Promise<string | null>;
  importSvg(): Promise<{ name: string; text: string } | null>;
  openProject(dabbleOnly?: boolean): Promise<{ project: Project; name: string; token?: string; warnings?: string[] } | null>;
  regenerateDabbleText(recipe: DabbleRecipe): ReturnType<typeof buildDabbleRecipe>;
  saveProject(project: Project, token?: string, copy?: boolean): Promise<{ name: string; token: string; revision: number } | null>;
  exportModel(format: ExportFileFormat, bytes: Uint8Array, name: string): Promise<string | null>;
  setDirty(value: boolean): void;
}

declare global {
  interface Window { studio: StudioBridge }
}

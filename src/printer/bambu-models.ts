export const localBambuModels = {
  p1s: { modelId: "C12", serialPrefix: "01P", camera: "jpeg", feeder: "AMS", storage: "root" },
  p1p: { modelId: "C11", serialPrefix: "01S", camera: "jpeg", feeder: "AMS", storage: "root" },
  a1: { modelId: "N2S", serialPrefix: "039", camera: "jpeg", feeder: "AMS Lite", storage: "model" },
  a1mini: { modelId: "N1", serialPrefix: "030", camera: "jpeg", feeder: "AMS Lite", storage: "model" },
  a2l: { modelId: "N9", serialPrefix: "26A", camera: "jpeg", feeder: "AMS", storage: "ftp-root" },
  x1: { modelId: "BL-P002", serialPrefix: "00W", camera: "rtsp", feeder: "AMS", storage: "root" },
  x1e: { modelId: "C13", serialPrefix: "03W", camera: "rtsp", feeder: "AMS", storage: "root" },
  x1c: { modelId: "BL-P001", serialPrefix: "00M", camera: "rtsp", feeder: "AMS", storage: "root" },
  p2s: { modelId: "N7", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "single" },
  x2d: { modelId: "N6", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "dual" },
  h2d: { modelId: "O1D", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "dual" },
  h2dpro: { modelId: "O1E", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "dual" },
  h2s: { modelId: "O1S", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "single" },
  h2c: { modelId: "O1C2", serialPrefix: "", camera: "rtsp", feeder: "AMS 2 Pro", storage: "ftp-root", tool: "rack" },
} as const;
export type LocalBambuModel = keyof typeof localBambuModels;

export const isLocalBambuModel = (value: unknown): value is LocalBambuModel =>
  typeof value === "string" && Object.hasOwn(localBambuModels, value);

export function bambuModelFromSerial(serial: string): LocalBambuModel | undefined {
  if (!/^[A-Z0-9]{15}$/.test(serial)) return;
  return (Object.keys(localBambuModels) as LocalBambuModel[])
    .find(model => !!localBambuModels[model].serialPrefix && serial.startsWith(localBambuModels[model].serialPrefix));
}

export function extendedBambuModel(value: unknown) {
  if (!isLocalBambuModel(value)) return;
  const model = localBambuModels[value];
  return "tool" in model ? model : undefined;
}

export const a2lLiteUnit = 16;
export const a2lLiteMaskOffset = 24;
export const feederLabel = (model: LocalBambuModel, unit: number | null) =>
  model === "a2l" && unit === a2lLiteUnit ? "AMS Lite" : localBambuModels[model].feeder;

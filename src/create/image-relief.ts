export const reliefSampleLimit = 97;
export type ReliefTone = "dark" | "light";
export type ReliefImage = {
  imageWidth: number; imageHeight: number; columns: number; rows: number; pixels: Uint8ClampedArray;
};
export type ReliefSettings = { longestMm: number; baseMm: number; heightMm: number };
export type ReliefMap = { columns: number; rows: number; levels: Float32Array };

export function reliefFootprint(image: Pick<ReliefImage, "imageWidth" | "imageHeight">, longestMm: number) {
  const scale = longestMm / Math.max(image.imageWidth, image.imageHeight);
  return [image.imageWidth * scale, image.imageHeight * scale] as const;
}

export function sampleRelief(image: ReliefImage, tone: ReliefTone): ReliefMap | undefined {
  const { columns, rows, pixels } = image;
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || Math.min(columns, rows) < 2 ||
      Math.max(columns, rows) > reliefSampleLimit || pixels.length !== columns * rows * 4) {
    throw new Error("The image does not have a usable relief grid.");
  }
  const levels = new Float32Array(columns * rows);
  let low = 1, high = 0;
  for (let i = 0; i < levels.length; i++) {
    const offset = i * 4;
    const light = (0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2]) / 255;
    const level = (tone === "dark" ? 1 - light : light) * pixels[offset + 3] / 255;
    levels[i] = level;
    low = Math.min(low, levels[i]);
    high = Math.max(high, levels[i]);
  }
  if (high - low < 1 / 255) return undefined;
  for (let i = 0; i < levels.length; i++) levels[i] = (levels[i] - low) / (high - low);
  return { columns, rows, levels };
}

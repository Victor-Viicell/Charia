/** Largest raw file we will accept before resizing. */
const MAX_RAW_BYTES = 10 * 1024 * 1024;

export function isUploadableImage(file: File): boolean {
  return file.type.startsWith("image/") && file.size <= MAX_RAW_BYTES;
}

/**
 * Resize an image to fit within `maxSize` and re-encode it as WebP. Besides
 * shrinking uploads, re-encoding strips EXIF metadata (including GPS).
 */
export async function toWebpFile(
  file: File,
  maxSize = 512,
  quality = 0.82,
): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process the image.");
    context.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({ type: "image/webp", quality });
    const base = file.name.replace(/\.[^.]+$/, "") || "avatar";
    return new File([blob], `${base}.webp`, { type: "image/webp" });
  } finally {
    bitmap.close();
  }
}

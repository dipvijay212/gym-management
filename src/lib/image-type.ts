export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** Looks at the first bytes instead of trusting the file name or the browser. */
export function sniffImage(b: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  const text = String.fromCharCode(...b.slice(0, 12));
  return text.startsWith("RIFF") && text.slice(8) === "WEBP" ? "webp" : null;
}

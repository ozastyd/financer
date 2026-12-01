// Checks for uploaded files (scan, iPhone shortcut). Files are never stored.

const startsWith = (b: Uint8Array, at: number, sig: string | number[]) => {
  const bytes = typeof sig === "string" ? [...sig].map((c) => c.charCodeAt(0)) : sig;
  return b.length >= at + bytes.length && bytes.every((x, i) => b[at + i] === x);
};

/** What the file really is, from its first bytes: an image we can read, a PDF, or neither. */
export function sniffType(b: Uint8Array): "image" | "pdf" | null {
  if (startsWith(b, 0, [0xff, 0xd8, 0xff])) return "image"; // JPEG
  if (startsWith(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image"; // PNG
  if (startsWith(b, 0, "RIFF") && startsWith(b, 8, "WEBP")) return "image";
  if (startsWith(b, 0, "GIF8")) return "image";
  if (startsWith(b, 4, "ftyp") && ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1", "avif"].some((brand) => startsWith(b, 8, brand))) return "image";
  if (startsWith(b, 0, "%PDF-")) return "pdf";
  return null;
}

// A multipart form adds a little around the file itself.
const FORM_OVERHEAD = 64 * 1024;

/** True when the request says up front that its body is bigger than allowed, so it is refused unread. */
export function bodyTooLarge(req: Request, maxBytes: number): boolean {
  const len = Number(req.headers.get("content-length") ?? "");
  return Number.isFinite(len) && len > maxBytes + FORM_OVERHEAD;
}

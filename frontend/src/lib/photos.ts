/**
 * A photo's caption, or "" when its title is only a file name from a phone or camera
 * ("IMG_2031.jpg", "WhatsApp Image 2025-01-02 at 10.11"): families see the picture instead (UX audit B3).
 */
export function photoCaption(title: string | null | undefined, filename?: string | null): string {
  const text = (title ?? "").trim();
  if (!text) return "";
  if (/\.(jpe?g|png|heic|heif|webp|gif|tiff?)$/i.test(text)) return "";
  if (filename && filename.replace(/\.[^.]+$/, "").trim().toLowerCase() === text.toLowerCase()) return "";
  if (/^(img|image|dsc[nf]?|pxl|photo|picture|screenshot|scan|whatsapp image)?[\s_-]*\d[\d\s_:.()-]*(at[\s\d.:]*)?(am|pm)?$/i.test(text)) return "";
  return text;
}

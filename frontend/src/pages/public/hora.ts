/**
 * Link to Hora (Jyotish Kundali), the companion chart-casting web app, from the build-time
 * `VITE_HORA_URL`. Only a plain HTTPS address without credentials is accepted; anything else is
 * ignored and the Jyotish page shows "coming soon" instead of a link. Nothing from Vanshavali is
 * added to the URL: the visitor types whatever birth details they choose into Hora themselves.
 */
export function horaAppUrl(configured: string | undefined = import.meta.env.VITE_HORA_URL): string | null {
  const value = configured?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

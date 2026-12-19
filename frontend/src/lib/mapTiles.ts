/**
 * Street-map tiles for pinpointing a place (ADR-0038 §4): one provider, set at build time, loaded
 * only after the user has agreed in this browser. No geocoder: nothing but tile requests leaves.
 */

export const DEFAULT_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const DEFAULT_TILE_ATTRIBUTION = "© OpenStreetMap contributors";
const CONSENT_KEY = "vsh.mapTilesConsent";

export interface TileConfig {
  url: string;
  attribution: string;
  /** the provider's origin, as the consent text and the CSP name it */
  origin: string;
  host: string;
}

/** The configured provider, or null when the street map is switched off or misconfigured. */
export function tileConfig(url: string | undefined = import.meta.env.VITE_MAP_TILE_URL, attribution: string | undefined = import.meta.env.VITE_MAP_TILE_ATTRIBUTION): TileConfig | null {
  const raw = (url ?? "").trim() || DEFAULT_TILE_URL;
  if (raw.toLowerCase() === "off") return null;
  if (!["{z}", "{x}", "{y}"].every((p) => raw.includes(p))) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.replace(/\{[a-z]+\}/g, "0"));
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  return { url: raw, attribution: (attribution ?? "").trim() || DEFAULT_TILE_ATTRIBUTION, origin: parsed.origin, host: parsed.host };
}

/** Has the user agreed to load map images from this provider in this browser? */
export function hasMapConsent(cfg: TileConfig): boolean {
  try {
    return window.localStorage.getItem(CONSENT_KEY) === cfg.origin;
  } catch {
    return false;
  }
}

export function setMapConsent(cfg: TileConfig | null): void {
  try {
    if (cfg) window.localStorage.setItem(CONSENT_KEY, cfg.origin);
    else window.localStorage.removeItem(CONSENT_KEY);
  } catch {
    /* storage blocked: the notice simply shows again next time */
  }
}

/** A street-level view means the user could see the building they chose (ADR-0038 §3). */
export const EXACT_ZOOM = 17;
export function precisionForZoom(zoom: number): "exact" | "approximate" {
  return zoom >= EXACT_ZOOM ? "exact" : "approximate";
}

/** "Rampur B.O" → "Rampur"; "Cuttack G.P.O." → "Cuttack". India Post's office-type suffixes only. */
export function officeLocality(officeName: string): string {
  return officeName.replace(/\s+(?:G\.?\s?P\.?\s?O|E\.?\s?D\.?\s?B\.?\s?O|B\.?\s?O|S\.?\s?O|H\.?\s?O|P\.?\s?O)\.?\s*$/i, "").trim() || officeName.trim();
}

/** "CUTTACK" → "Cuttack", "24 PARAGANAS NORTH" → "24 Paraganas North" (India Post writes in capitals). */
export function postalTitle(name: string): string {
  return name.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());
}

/** Where the map opens when the place has no point of its own. */
export const INDIA_VIEW = { lat: 22.5, lng: 79.0, zoom: 5 } as const;

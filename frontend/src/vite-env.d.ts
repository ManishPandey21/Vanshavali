/// <reference types="vite/client" />

/** Build-time settings read by the SPA. Every value is public: never put a secret here. */
interface ImportMetaEnv {
  /** Hosted fixed-amount checkout pages for the landing-page support presets (Razorpay only). */
  readonly VITE_DONATION_LINK_10?: string;
  readonly VITE_DONATION_LINK_50?: string;
  readonly VITE_DONATION_LINK_100?: string;
  readonly VITE_DONATION_LINK_1000?: string;
  readonly VITE_DONATION_LINK_10000?: string;
  /** Hosted page on which the donor enters and confirms their own amount. */
  readonly VITE_DONATION_LINK_CUSTOM?: string;
  /** Address shown on the public privacy notice (/privacy) for privacy questions and requests. */
  readonly VITE_PRIVACY_CONTACT_EMAIL?: string;
  /** Who runs the site and how to reach them (src/lib/siteInfo.ts); shown on /contact and /terms. */
  readonly VITE_SUPPORT_EMAIL?: string;
  /** WhatsApp help number with its country code, e.g. +91…; shown on /contact. */
  readonly VITE_SUPPORT_WHATSAPP?: string;
  readonly VITE_GRIEVANCE_EMAIL?: string;
  readonly VITE_GRIEVANCE_OFFICER_NAME?: string;
  readonly VITE_OPERATOR_NAME?: string;
  readonly VITE_OPERATOR_ADDRESS?: string;
  /** HTTPS address of Hora (Jyotish Kundali), the companion chart-casting app linked from /jyotish. */
  readonly VITE_HORA_URL?: string;
  /** Street-map tiles for pinpointing a place (ADR-0038): an https URL with {z}/{x}/{y}, or "off".
   *  Default: OpenStreetMap's standard tiles. Its origin must also be in the CSP's img-src. */
  readonly VITE_MAP_TILE_URL?: string;
  /** Attribution the provider's licence requires; default "© OpenStreetMap contributors". */
  readonly VITE_MAP_TILE_ATTRIBUTION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

import { buttonClass } from "../../components/ui/Button";

/*
 * Actions on the public pages are the app's own buttons (ADR-0050: one shape, one accent), a size
 * larger. On a dark ground the filled button is cream, because rust on cocoa or on a night sky does
 * not stand out as the thing to press.
 */
const LARGE = "min-h-12 px-6 text-lg text-center sm:whitespace-nowrap";
const DARK = `inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors ${LARGE}`;

export const PRIMARY = buttonClass("primary", "md", LARGE);
export const SECONDARY = buttonClass("secondary", "md", LARGE);
export const ON_DARK = `${DARK} bg-cream text-cocoa shadow-sm hover:bg-white`;
export const ON_DARK_OUTLINE = `${DARK} border border-cream/60 text-cream hover:bg-cream/10`;

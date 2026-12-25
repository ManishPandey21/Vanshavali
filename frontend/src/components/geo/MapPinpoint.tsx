import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Crosshair, MapPin } from "lucide-react";
import { Button } from "../ui/Button";
import { hasMapConsent, INDIA_VIEW, precisionForZoom, setMapConsent, tileConfig, type TileConfig } from "../../lib/mapTiles";
import type { MapView, OfficePoint } from "./PinpointMap";

const PinpointMap = lazy(() => import("./PinpointMap"));

/** A post office chosen from a PIN, offered as the map's starting point (ADR-0038 §1). */
export interface PostOfficeStart extends OfficePoint {
  pincode: string;
}

export interface PinResult {
  latitude: string;
  longitude: string;
  precision: "exact" | "approximate";
  /** set when the point is India Post's, taken unchanged */
  source?: string;
}

const fmt = (n: number) => n.toFixed(6);

/**
 * "Find on map": open a street map at the place's own point, the chosen post office, or India,
 * and take the point under the centre cross. Nothing is saved until the form is saved; the street
 * map loads only after the user agrees to load images from the provider (ADR-0038 §4).
 */
export function MapPinpoint({
  current,
  office,
  onUse,
  tiles = tileConfig(),
}: {
  current: { lat: number; lng: number } | null;
  office: PostOfficeStart | null;
  onUse: (r: PinResult) => void;
  tiles?: TileConfig | null;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(() => (tiles ? hasMapConsent(tiles) : false));
  const [centre, setCentre] = useState<MapView | null>(null);
  const start = useMemo<MapView>(
    () => (current ? { ...current, zoom: EXACT_START } : office ? { lat: office.lat, lng: office.lng, zoom: OFFICE_START } : { ...INDIA_VIEW }),
    // the start is fixed while the map is open: a typed coordinate does not yank the map
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, office?.lat, office?.lng],
  );

  const useOffice = () =>
    office &&
    onUse({
      latitude: fmt(office.lat),
      longitude: fmt(office.lng),
      precision: "approximate",
      source: t("geo.pin.officeSource", { office: office.name, pin: office.pincode }),
    });

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {tiles && (
          <Button size="sm" variant="secondary" icon={<MapPin className="size-3.5" aria-hidden />} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t("geo.pin.close") : t("geo.pin.open")}
          </Button>
        )}
        {office && (
          <Button size="sm" variant="ghost" onClick={useOffice}>
            {t("geo.pin.useOffice", { office: office.name })}
          </Button>
        )}
      </div>
      {office && <p className="hint">{t("geo.pin.officeHint", { office: office.name, pin: office.pincode })}</p>}
      {open && tiles && !consent && (
        <div role="region" aria-label={t("geo.pin.consentTitle")} className="space-y-2 rounded-lg border border-haldi-300 bg-haldi-100/40 p-3 text-sm">
          <p className="font-semibold">{t("geo.pin.consentTitle")}</p>
          <p>{t("geo.pin.consentBody", { provider: tiles.host })}</p>
          <Button
            size="sm"
            onClick={() => {
              setMapConsent(tiles);
              setConsent(true);
            }}
          >
            {t("geo.pin.consentAgree")}
          </Button>
        </div>
      )}
      {open && tiles && consent && (
        <div className="space-y-2">
          <p className="hint">{t("geo.pin.howTo")}</p>
          <Suspense fallback={<p role="status" className="text-sm">{t("geo.pin.loading")}</p>}>
            <PinpointMap tiles={tiles} start={start} office={office} onCentre={setCentre} />
          </Suspense>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              icon={<Crosshair className="size-3.5" aria-hidden />}
              disabled={!centre}
              onClick={() => {
                if (!centre) return;
                onUse({ latitude: fmt(centre.lat), longitude: fmt(centre.lng), precision: precisionForZoom(centre.zoom) });
                setOpen(false);
              }}
            >
              {t("geo.pin.use")}
            </Button>
            <span className="text-xs text-ink-muted" aria-live="polite">
              {centre && t("geo.pin.centre", { lat: fmt(centre.lat), lon: fmt(centre.lng) })}
              {centre && " · "}
              {centre && t(precisionForZoom(centre.zoom) === "exact" ? "geo.pin.zoomExact" : "geo.pin.zoomCloser")}
            </span>
            <button
              type="button"
              className="ms-auto text-xs text-kumkum-800 underline"
              onClick={() => {
                setMapConsent(null);
                setConsent(false);
              }}
            >
              {t("geo.pin.withdraw")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const EXACT_START = 17;
const OFFICE_START = 15;

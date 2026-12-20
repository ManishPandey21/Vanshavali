import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { TileConfig } from "../../lib/mapTiles";

export interface MapView {
  lat: number;
  lng: number;
  zoom: number;
}

export interface OfficePoint {
  lat: number;
  lng: number;
  name: string;
}

/**
 * A street map with a fixed centre cross (ADR-0038 §3). The user moves the map under the cross
 * (drag, pinch, arrow keys, +/−, or a tap that brings that spot to the centre) and the centre is
 * the point. Loaded on demand: Leaflet is in its own chunk.
 */
export default function PinpointMap({ tiles, start, office, onCentre }: { tiles: TileConfig; start: MapView; office?: OfficePoint | null; onCentre: (v: MapView) => void }) {
  const { t } = useTranslation();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const officeLayer = useRef<L.CircleMarker | null>(null);
  const [failed, setFailed] = useState(false);
  const onCentreRef = useRef(onCentre);
  onCentreRef.current = onCentre;

  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, keyboard: true, tapHold: false }).setView([start.lat, start.lng], start.zoom);
    m.attributionControl.setPrefix(false); // no extra outbound link; the provider's credit stays
    const layer = L.tileLayer(tiles.url, {
      maxZoom: 19,
      attribution: tiles.attribution,
      // OpenStreetMap refuses tile requests without a referrer; send the site's origin only
      referrerPolicy: "strict-origin",
    });
    let errors = 0;
    layer.on("tileerror", () => {
      errors += 1;
      if (errors >= 4) setFailed(true);
    });
    layer.on("tileload", () => setFailed(false));
    layer.addTo(m);
    const report = () => {
      const c = m.getCenter();
      // the settled zoom, for tests and for anyone inspecting the page (set once a move ends)
      el.current?.setAttribute("data-zoom", String(m.getZoom()));
      onCentreRef.current({ lat: c.lat, lng: c.lng, zoom: m.getZoom() });
    };
    m.on("moveend", report);
    // a tap brings that spot under the cross, so the cross is always the point
    m.on("click", (e: L.LeafletMouseEvent) => m.panTo(e.latlng));
    map.current = m;
    report();
    return () => {
      m.remove();
      map.current = null;
      officeLayer.current = null;
    };
    // the map is created once; later starts move it (below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tiles.url, tiles.attribution]);

  useEffect(() => {
    map.current?.setView([start.lat, start.lng], start.zoom);
  }, [start.lat, start.lng, start.zoom]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    officeLayer.current?.remove();
    officeLayer.current = null;
    if (office) {
      const label = document.createElement("span");
      label.textContent = t("geo.pin.officeMarker", { office: office.name });
      officeLayer.current = L.circleMarker([office.lat, office.lng], { radius: 7, color: "#4b5563", weight: 2, fillColor: "#9ca3af", fillOpacity: 0.8 })
        .bindTooltip(label, { direction: "top" })
        .addTo(m);
    }
  }, [office, t]);

  return (
    <div className="relative overflow-hidden rounded-lg border border-parchment-deep">
      <div ref={el} className="h-72 w-full sm:h-96" role="application" aria-label={t("geo.pin.mapLabel")} aria-describedby="vsh-pin-keys" />
      <p id="vsh-pin-keys" className="sr-only">
        {t("geo.pin.keys")}
      </p>
      {/* the fixed centre cross: what "Use this point" takes */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center">
        <svg width="44" height="44" viewBox="0 0 44 44" className="drop-shadow">
          <circle cx="22" cy="22" r="9" fill="none" stroke="#fff" strokeWidth="5" />
          <circle cx="22" cy="22" r="9" fill="none" stroke="#b91c1c" strokeWidth="2.5" />
          <path d="M22 0v13M22 31v13M0 22h13M31 22h13" stroke="#fff" strokeWidth="5" />
          <path d="M22 0v13M22 31v13M0 22h13M31 22h13" stroke="#b91c1c" strokeWidth="2" />
          <circle cx="22" cy="22" r="1.8" fill="#b91c1c" />
        </svg>
      </div>
      {failed && (
        <p role="status" className="absolute inset-x-2 top-2 z-[600] rounded-md bg-white/95 p-2 text-sm shadow">
          {t("geo.pin.tilesFailed")}
        </p>
      )}
    </div>
  );
}

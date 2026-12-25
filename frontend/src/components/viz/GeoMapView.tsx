import { useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { FileDown, Image as ImageIcon, Printer } from "lucide-react";
import type { MapOut } from "../../api/types";
import { useGeoMap } from "../../api/hooks/viz";
import { useTreeCtx } from "../../lib/tree-context";
import { downloadPng, downloadSvg, printChart } from "../../lib/exportChart";
import { MapPreview, type MapPin, type MapRoute } from "../geo/MapPreview";
import { Button } from "../ui/Button";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { Checkbox, Fieldset } from "../ui/form";

const LAYERS = ["events", "migrations", "heritage", "places", "properties"] as const;

export function mapPins(m: MapOut): MapPin[] {
  return m.points.map((p) => ({
    id: p.id,
    label: p.label,
    place: p.place_label ?? null,
    kind: p.kind,
    latitude: p.geo.latitude,
    longitude: p.geo.longitude,
    precision: p.geo.precision,
    coarsened: p.geo.coarsened,
    year: p.year,
    category: p.category,
  }));
}

export function mapRoutes(m: MapOut): MapRoute[] {
  return m.paths.map((p) => ({
    id: p.event_id,
    label: p.label,
    from: p.origin,
    to: p.destination,
    fromLabel: p.origin_label,
    toLabel: p.destination_label,
    year: p.year,
  }));
}

/** Ancestral villages, houses, temples, event places, properties and migration routes. */
export function GeoMapView({ personId, branchId }: { personId?: string; branchId?: string }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [layers, setLayers] = useState<string[]>([...LAYERS]);
  const svgRef = useRef<SVGSVGElement>(null);
  const map = useGeoMap(treeId, { person_id: personId || undefined, branch_id: branchId || undefined, layer: layers });
  return (
    <div className="space-y-3">
      <Fieldset legend={t("geo.layers")} className="no-print">
        <div className="flex flex-wrap gap-4">
          {LAYERS.map((l) => (
            <Checkbox key={l} label={t(`geo.layer.${l}`)} checked={layers.includes(l)} onChange={(v) => setLayers(v ? [...layers, l] : layers.filter((x) => x !== l))} />
          ))}
        </div>
      </Fieldset>
      {map.isLoading && <Spinner />}
      <ErrorAlert error={map.error} />
      {map.data && (
        <>
          <MapPreview title={t("geo.familyMapTitle")} pins={mapPins(map.data)} routes={mapRoutes(map.data)} height={460} svgRef={svgRef} />
          {(map.data.points.length > 0 || map.data.paths.length > 0) && <MapDownloads svgRef={svgRef} />}
          {(map.data.not_geotagged ?? 0) > 0 && <p className="text-sm text-ink-muted">{t("geo.notGeotaggedCount", { count: map.data.not_geotagged })}</p>}
        </>
      )}
    </div>
  );
}

function MapDownloads({ svgRef }: { svgRef: RefObject<SVGSVGElement> }) {
  const { t } = useTranslation();
  const save = (how: (svg: SVGSVGElement, name: string) => unknown) => () => {
    if (svgRef.current) void how(svgRef.current, "family-map");
  };
  return (
    <div className="no-print flex flex-wrap gap-2">
      <Button variant="secondary" icon={<ImageIcon className="size-4" aria-hidden />} onClick={save(downloadPng)}>
        {t("viz.export.png")}
      </Button>
      <Button variant="secondary" icon={<FileDown className="size-4" aria-hidden />} onClick={save(downloadSvg)}>
        {t("viz.export.svg")}
      </Button>
      <Button variant="secondary" icon={<Printer className="size-4" aria-hidden />} onClick={printChart}>
        {t("viz.export.print")}
      </Button>
    </div>
  );
}

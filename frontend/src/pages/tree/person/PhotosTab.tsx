import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus } from "lucide-react";
import type { EventMediaOut, PersonOut } from "../../../api/types";
import { useDocuments } from "../../../api/hooks/documents";
import { useSetPortrait } from "../../../api/hooks/home";
import { usePersonPhotos } from "../../../api/hooks/lifeevents";
import { Perm } from "../../../lib/permissions";
import { photoCaption } from "../../../lib/photos";
import { useTreeCtx } from "../../../lib/tree-context";
import { AddPhotosDialog } from "../../../components/photos/AddPhotosDialog";
import { PhotoGallery, type GalleryPhoto } from "../../../components/photos/PhotoGallery";
import { Button } from "../../../components/ui/Button";
import { EmptyState, ErrorAlert, LiveRegion, Spinner } from "../../../components/ui/feedback";

/** Photos of this person: event albums plus photos tagged with them. */
export function PhotosTab({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const albums = usePersonPhotos(treeId, person.id);
  const tagged = useDocuments(treeId, { category: "photo", target_type: "person", target_id: person.id });
  const portrait = useSetPortrait(treeId, person.id);
  const [adding, setAdding] = useState(false);
  const inAlbums = new Set((albums.data ?? []).map((m) => m.document_id));
  const others = (tagged.data?.items ?? []).filter((d) => !inAlbums.has(d.id) && d.can_access_content && d.mime_type.startsWith("image/"));
  const byEvent = new Map<string, EventMediaOut[]>();
  for (const m of albums.data ?? []) byEvent.set(m.event_id, [...(byEvent.get(m.event_id) ?? []), m]);
  if (albums.isLoading || tagged.isLoading) return <Spinner />;
  const empty = byEvent.size === 0 && others.length === 0;
  const add = can(Perm.DOCUMENT_UPLOAD) && (
    <Button icon={<ImagePlus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
      {t("photos.addTitle")}
    </Button>
  );
  const actions = (p: GalleryPhoto) =>
    person.can_edit &&
    (p.id === person.portrait_document_id ? (
      <span className="text-base text-leaf-700">{t("portrait.current")}</span>
    ) : (
      <Button variant="secondary" loading={portrait.isPending} onClick={() => portrait.mutate(p.id)}>
        {t("portrait.use")}
      </Button>
    ));
  return (
    <section aria-labelledby="photos-title" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="photos-title" className="font-display text-xl font-semibold">
          {t("photos.title")}
        </h2>
        {!empty && add}
      </div>
      <ErrorAlert error={albums.error || tagged.error || portrait.error} />
      {empty && (
        <EmptyState title={t("photos.none")} action={add}>
          {t("photos.personHint")}
        </EmptyState>
      )}
      {others.length > 0 && <PhotoGallery label={t("photos.title")} actions={actions} photos={others.map((d) => ({ id: d.id, caption: photoCaption(d.title, d.original_filename) }))} />}
      {[...byEvent.values()].map((list) => (
        <div key={list[0].event_id}>
          <h3 className="mb-2 text-base font-semibold">{t("photos.fromEvent")}</h3>
          <PhotoGallery label={t("photos.fromEvent")} actions={actions} photos={list.map((m) => ({ id: m.document_id, caption: m.caption || photoCaption(m.document.title) }))} />
        </div>
      ))}
      {adding && <AddPhotosDialog person={{ id: person.id, name: person.display_name }} onClose={() => setAdding(false)} />}
      <LiveRegion message={portrait.isSuccess ? t("portrait.saved") : ""} />
    </section>
  );
}

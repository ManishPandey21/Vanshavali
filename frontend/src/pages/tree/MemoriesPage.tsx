import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ImagePlus, Images, NotebookPen, Printer, ScanLine } from "lucide-react";
import { useCollections } from "../../api/hooks/collections";
import { useDocuments } from "../../api/hooks/documents";
import { Perm } from "../../lib/permissions";
import { photoCaption } from "../../lib/photos";
import { useTreeCtx } from "../../lib/tree-context";
import { AddPhotosDialog } from "../../components/photos/AddPhotosDialog";
import { PhotoGallery, Thumb } from "../../components/photos/PhotoGallery";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, PageHeader } from "../../components/ui/feedback";

/** The family's photos, albums and stories in one place. */
export function MemoriesPage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const photos = useDocuments(treeId, { category: "photo" });
  const albums = useCollections(treeId);
  const [adding, setAdding] = useState(false);
  const canAdd = can(Perm.DOCUMENT_UPLOAD);
  const items = (photos.data?.items ?? []).filter((d) => d.can_access_content && d.mime_type.startsWith("image/"));
  const waiting = photos.isLoading || albums.isLoading; // shown together, so nothing jumps (item 63)
  const add = (
    <Button icon={<ImagePlus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
      {t("photos.addTitle")}
    </Button>
  );
  return (
    <div className="space-y-8">
      <PageHeader title={t("shell.memories")} subtitle={t("memories.subtitle")} actions={canAdd && items.length > 0 && add} />
      <section aria-labelledby="mem-photos">
        <h2 id="mem-photos" className="mb-3 font-display text-xl font-semibold">
          {t("photos.title")}
        </h2>
        {waiting && <PhotosSkeleton />}
        <ErrorAlert error={photos.error || albums.error} />
        {!waiting && photos.data && items.length === 0 && (
          <EmptyState icon={<Images className="size-10" aria-hidden />} title={t(canAdd ? "memories.noPhotos" : "hm.memories.none")} action={canAdd && add}>
            {canAdd ? t("memories.noPhotosHint") : t("hm.viewerEmpty")}
          </EmptyState>
        )}
        {!waiting && items.length > 0 && <PhotoGallery label={t("photos.title")} photos={items.map((d) => ({ id: d.id, caption: photoCaption(d.title, d.original_filename) }))} />}
      </section>
      {!waiting && (
        <>
          {items.length > 0 && !albums.error && (
            <section aria-labelledby="mem-albums">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 id="mem-albums" className="font-display text-xl font-semibold">
                  {t("memories.albums")}
                </h2>
                <Link to={`/t/${treeId}/collections`} className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline">
                  {albums.data?.length || !canAdd ? t("memories.allAlbums") : t("memories.makeAlbum")}
                </Link>
              </div>
              {!!albums.data?.length && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {albums.data.slice(0, 4).map((c) => (
                    <li key={c.id}>
                      <Link to={`/t/${treeId}/collections/${c.id}`} className="group block">
                        {c.cover_document_id ? <Thumb documentId={c.cover_document_id} /> : <span className="grid aspect-square w-full place-items-center rounded-lg bg-parchment-deep text-ink-muted" aria-hidden><Images className="size-8" /></span>}
                        <span className="mt-1 block text-base font-medium">{c.title}</span>
                        <span className="block text-base text-ink-muted">{t("collections.photoCount", { count: c.item_count })}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          {canAdd && (
            <Link to={`/t/${treeId}/album-scan`} className="card flex min-h-16 items-center gap-4 p-4 hover:bg-parchment">
              <ScanLine className="size-7 shrink-0 text-kumkum-700" aria-hidden />
              <span>
                <span className="block text-base font-semibold">{t("memories.scan")}</span>
                <span className="block text-base text-ink-muted">{t("memories.scanHint")}</span>
              </span>
            </Link>
          )}
          <Link to={`/t/${treeId}/keepsake`} className="card flex min-h-16 items-center gap-4 p-4 hover:bg-parchment">
            <Printer className="size-7 shrink-0 text-kumkum-700" aria-hidden />
            <span>
              <span className="block text-base font-semibold">{t("nav.keepsake")}</span>
              <span className="block text-base text-ink-muted">{t("shell.hint.keepsake")}</span>
            </span>
          </Link>
          <Link to={`/t/${treeId}/traditions`} className="card flex min-h-16 items-center gap-4 p-4 hover:bg-parchment">
            <NotebookPen className="size-7 shrink-0 text-kumkum-700" aria-hidden />
            <span>
              <span className="block text-base font-semibold">{t("nav.traditions")}</span>
              <span className="block text-base text-ink-muted">{t("shell.hint.traditions")}</span>
            </span>
          </Link>
        </>
      )}
      {adding && <AddPhotosDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function PhotosSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      <span className="sr-only">{t("common.loading")}</span>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} aria-hidden className="skeleton aspect-square" />
      ))}
    </div>
  );
}

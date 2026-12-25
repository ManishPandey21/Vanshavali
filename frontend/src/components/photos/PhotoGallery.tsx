import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, ImageOff } from "lucide-react";
import { useThumbnail } from "../../api/hooks/home";
import { useTreeCtx } from "../../lib/tree-context";
import { TaggedPhoto } from "../memories/TaggedPhoto";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

export interface GalleryPhoto {
  id: string;
  /** "" when nobody has written one */
  caption: string;
}

/** Thumbnails in a grid; a tap opens the photo large, with who is in it, and previous and next. */
export function PhotoGallery({ photos, label, actions }: { photos: GalleryPhoto[]; label: string; actions?: (photo: GalleryPhoto) => ReactNode }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [openId, setOpenId] = useState<string | null>(null);
  const index = photos.findIndex((p) => p.id === openId);
  const open = photos[index];
  const name = (p: GalleryPhoto, i: number) => p.caption || t("photos.numbered", { n: i + 1 });
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5" aria-label={label}>
        {photos.map((p, i) => (
          <li key={p.id}>
            <button type="button" className="group block w-full text-left" onClick={() => setOpenId(p.id)} aria-label={t("photos.open", { name: name(p, i) })}>
              <Thumb documentId={p.id} />
              {p.caption && <span className="mt-1 line-clamp-2 text-sm leading-snug">{p.caption}</span>}
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Dialog
          open
          onClose={() => setOpenId(null)}
          size="lg"
          title={name(open, index)}
          footer={
            photos.length > 1 && (
            <>
              <Button variant="secondary" icon={<ChevronLeft className="size-5" aria-hidden />} disabled={index === 0} onClick={() => setOpenId(photos[index - 1].id)}>
                {t("everyday.previousPhoto")}
              </Button>
              <Button variant="secondary" disabled={index === photos.length - 1} onClick={() => setOpenId(photos[index + 1].id)}>
                {t("everyday.nextPhoto")} <ChevronRight className="size-5" aria-hidden />
              </Button>
            </>
            )
          }
        >
          {photos.length > 1 && (
            <p role="status" className="mb-2 text-center text-base text-ink-muted">
              {t("everyday.photoPosition", { current: index + 1, total: photos.length })}
            </p>
          )}
          {/* a new photo starts afresh: a half-placed mark never moves to the next picture */}
          <TaggedPhoto key={open.id} treeId={treeId} documentId={open.id} alt={name(open, index)} imageClass="max-h-[45vh]" />
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-200 pt-2">
            {actions?.(open)}
            <Link className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline" to={`/t/${treeId}/documents/${open.id}`}>
              {t("photos.details")}
            </Link>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Decorative: the button around it carries the name. */
export function Thumb({ documentId, className = "" }: { documentId: string; className?: string }) {
  const { treeId } = useTreeCtx();
  const thumb = useThumbnail(treeId, documentId);
  const box = `aspect-square w-full rounded-lg bg-parchment-deep ${className}`;
  if (thumb.data) return <img src={thumb.data} alt="" loading="lazy" className={`${box} object-cover transition group-hover:opacity-90`} />;
  return (
    <span className={`${box} grid place-items-center text-ink-muted`} aria-hidden>
      {thumb.isLoading ? <span className="size-5 animate-pulse rounded-full bg-stone-300" /> : <ImageOff className="size-6" />}
    </span>
  );
}

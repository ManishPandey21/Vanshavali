import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus } from "lucide-react";
import type { DocumentOut, PersonOut } from "../../api/types";
import { useDocuments } from "../../api/hooks/documents";
import { useSetPortrait } from "../../api/hooks/home";
import { Perm } from "../../lib/permissions";
import { photoCaption } from "../../lib/photos";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert, Spinner } from "../ui/feedback";
import { AddPhotosDialog } from "./AddPhotosDialog";
import { Thumb } from "./PhotoGallery";
import { PortraitCrop, canCrop } from "./PortraitCrop";

/** Choose the picture shown beside a person's name: a photo already tagged with them, or a new one. */
export function PortraitDialog({ person, onClose }: { person: PersonOut; onClose: () => void }) {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const photos = useDocuments(treeId, { category: "photo", target_type: "person", target_id: person.id });
  const set = useSetPortrait(treeId, person.id);
  const usable = (photos.data?.items ?? []).filter((d) => d.can_access_content && d.mime_type.startsWith("image/"));
  const [adding, setAdding] = useState(false);
  const added = useRef(false); // the add dialog closes itself once done; the frame comes next
  const [cropping, setCropping] = useState<DocumentOut | null>(null);
  const canUpload = can(Perm.DOCUMENT_UPLOAD);
  if (cropping) return <PortraitCrop doc={cropping} name={person.display_name} onChoose={(id) => set.mutateAsync(id)} onClose={onClose} />;
  if (photos.isLoading) return null;
  if (canUpload && (adding || (photos.data && !usable.length)))
    return (
      <AddPhotosDialog
        single
        title={t("portrait.title", { name: person.display_name })}
        person={{ id: person.id, name: person.display_name }}
        onClose={() => (added.current ? undefined : onClose())}
        onAdded={async ([d]) => {
          await set.mutateAsync(d.id); // it is the profile photo already; the next step only frames it
          added.current = true;
          setCropping(d);
        }}
      />
    );
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("portrait.title", { name: person.display_name })}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      <div className="space-y-4">
        {photos.isFetching && !photos.data && <Spinner />}
        <ErrorAlert error={photos.error || set.error} />
        {usable.length > 0 ? (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label={t("portrait.choose")}>
            {usable.map((d, i) => (
              <li key={d.id}>
                <button
                  type="button"
                  aria-pressed={d.id === person.portrait_document_id}
                  aria-label={photoCaption(d.title, d.original_filename) || t("photos.numbered", { n: i + 1 })}
                  className="group block w-full rounded-lg border-4 border-transparent aria-pressed:border-kumkum-700"
                  onClick={() => (canUpload && canCrop(d) ? setCropping(d) : set.mutate(d.id, { onSuccess: onClose }))}
                >
                  <Thumb documentId={d.id} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base">{t("portrait.none")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {canUpload && (
            <Button icon={<ImagePlus className="size-5" aria-hidden />} onClick={() => setAdding(true)}>
              {t("portrait.addNew")}
            </Button>
          )}
          {person.portrait_document_id && (
            <Button variant="ghost" loading={set.isPending} onClick={() => set.mutate(null, { onSuccess: onClose })}>
              {t("portrait.remove")}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

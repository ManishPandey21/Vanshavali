import { useMemo } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePerson } from "../../../api/hooks/people";
import { AlbumScanner, VoiceMemories } from "../../../components/memories";
import { ErrorAlert, PageHeader, Spinner } from "../../../components/ui/feedback";
import { Perm } from "../../../lib/permissions";
import { useTreeCtx } from "../../../lib/tree-context";

/** `/t/:treeId/people/:personId/memories`: voice memories about one person. */
export function PersonMemoriesPage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const { personId = "" } = useParams();
  const person = usePerson(treeId, personId);
  if (person.error) return <ErrorAlert error={person.error} />;
  if (!person.data) return <Spinner />;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={person.data.display_name}
        eyebrow={
          <Link className="underline" to={`/t/${treeId}/people/${personId}`}>
            {t("memories.pages.backToProfile")}
          </Link>
        }
      />
      <VoiceMemories personId={personId} canAdd={can(Perm.DOCUMENT_UPLOAD)} />
    </div>
  );
}

/** `/t/:treeId/album-scan?person=<id>`: photograph an album page and save its prints. */
export function AlbumScanPage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const person = params.get("person");
  const people = useMemo(() => (person ? [person] : []), [person]);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t("memories.pages.photos")} />
      {can(Perm.DOCUMENT_UPLOAD) ? (
        <AlbumScanner treeId={treeId} defaultPersonIds={people} onDone={() => navigate(person ? `/t/${treeId}/people/${person}` : `/t/${treeId}/documents`)} />
      ) : (
        <p className="text-base">{t("memories.pages.cannotAdd")}</p>
      )}
    </div>
  );
}

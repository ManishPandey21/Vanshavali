import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eraser } from "lucide-react";
import type { PersonOut, PersonSummary } from "../../../api/types";
import { useErasePerson } from "../../../api/hooks/people";
import { useTreeCtx } from "../../../lib/tree-context";
import { forgetPerson } from "../../../lib/recent";
import { Perm } from "../../../lib/permissions";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { ErrorAlert } from "../../../components/ui/feedback";
import { Field, TextArea, TextInput } from "../../../components/ui/form";

/** The erase gate: the exact display name must be typed and a reason of ≥ 3 characters given. */
export function eraseAllowed(displayName: string, typed: string, reason: string): boolean {
  return typed.trim() === displayName.trim() && reason.trim().length >= 3;
}

/**
 * The permanent-delete confirmation (ADR-0034 §3), used by the Removed people page and, for a
 * person's own deletion request, by the Privacy section.
 * Deliberately harder than "Remove from tree": the exact name must be typed and a reason given.
 */
export function DeletePersonDialog({ person, onClose, onDone }: { person: Pick<PersonSummary, "id" | "display_name">; onClose: () => void; /** stay where you are instead of opening the people list */ onDone?: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const erase = useErasePerson(treeId);
  const navigate = useNavigate();
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const ok = eraseAllowed(person.display_name, typed, reason);
  return (
    <Dialog
      open
      onClose={() => {
        if (!erase.isPending) onClose();
      }}
      title={t("erase.confirmTitle")}
      description={t("erase.confirmDescription")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={erase.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            variant="danger"
            disabled={!ok}
            loading={erase.isPending}
            onClick={() => {
              // Awaited here, not in a per-call onSuccess: the profile underneath refetches, finds
              // the person gone and unmounts this dialog, and an unmounted observer's callback
              // never runs, which would strand the reader on "Not found".
              void erase
                .mutateAsync({ id: person.id, reason: reason.trim() })
                .then(() => {
                  forgetPerson(treeId, person.id);
                  if (onDone) onDone();
                  else navigate(`/t/${treeId}/people`);
                })
                .catch(() => undefined); // shown by ErrorAlert below
            }}
          >
            {t("erase.submit")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-base font-medium [overflow-wrap:anywhere]">{person.display_name}</p>
        <ul className="list-outside list-disc space-y-1 pl-5 text-base">
          <li>{t("erase.point1")}</li>
          <li>{t("erase.point2")}</li>
          <li>{t("erase.point3")}</li>
        </ul>
        <Field label={t("erase.reason")} hint={t("erase.reasonHint")}>
          {(p) => <TextArea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <Field label={t("erase.typeName", { name: person.display_name })}>
          {(p) => <TextInput {...p} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}
        </Field>
        <ErrorAlert error={erase.error} />
      </div>
    </Dialog>
  );
}

/**
 * A deletion request from the person or their family (the right to erasure, docs/security/privacy-model.md).
 * Everyday removal is "Remove from tree"; this stays reachable here because the law asks for it.
 */
export function ErasePanel({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { can } = useTreeCtx();
  const [open, setOpen] = useState(false);
  if (!can(Perm.TREE_MANAGE)) return null;
  return (
    <section className="card space-y-2 border-red-300 p-4" aria-labelledby="erase-title">
      <h2 id="erase-title" className="flex items-center gap-2 font-display text-lg font-semibold text-red-900">
        <Eraser className="size-5" aria-hidden /> {t("erase.title")}
      </h2>
      <p className="max-w-[70ch] text-base">{t("erase.intro")}</p>
      <Button variant="danger" onClick={() => setOpen(true)}>
        {t("erase.open")}
      </Button>
      {open && <DeletePersonDialog person={person} onClose={() => setOpen(false)} />}
    </section>
  );
}

import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";
import { peopleKeys, useAddRelative } from "../../api/hooks/people";
import type { FamilyOut, PersonSummary } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { PersonAvatar } from "../person/PersonAvatar";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert } from "../ui/feedback";

/** The other recorded, visible parents of this person's children: people already in the tree who may be the spouse. */
export function useCoParents(treeId: string, family: FamilyOut | undefined, enabled: boolean): { people: PersonSummary[]; loading: boolean } {
  const children = enabled ? (family?.other_children ?? []).flatMap((c) => (c.person ? [c.person.id] : [])).slice(0, 12) : [];
  return useQueries({
    queries: children.map((id) => ({ queryKey: peopleKeys.family(treeId, id, ""), queryFn: () => api.get<FamilyOut>(`/trees/${treeId}/people/${id}/family`, { lineage: [] }) })),
    combine: (results) => {
      const found = new Map<string, PersonSummary>();
      for (const r of results) for (const p of r.data?.parents ?? []) if (p.person && p.person.id !== family?.person.id) found.set(p.person.id, p.person);
      return { people: [...found.values()], loading: results.some((r) => r.isLoading) };
    },
  });
}

/**
 * "Add spouse" when the children's other parent is already in the tree (UX audit item 3): ask about that
 * person first, so nobody is typed twice. A marriage is recorded only on "yes"; it is never assumed.
 */
export function CoParentOffer({ person, others, onClose, onSomeoneElse, onAdded }: { person: PersonSummary; others: PersonSummary[]; onClose: () => void; onSomeoneElse: () => void; onAdded: () => void }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const add = useAddRelative(treeId, person.id);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t("join.coParent.title")}
      description={t("join.coParent.body", { name: person.display_name })}
      footer={
        <Button variant="secondary" onClick={onSomeoneElse}>
          {t("join.coParent.someoneElse")}
        </Button>
      }
    >
      <ul className="space-y-3">
        {others.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 p-4">
            <PersonAvatar name={o.display_name} sex={o.sex_at_birth} photoId={o.portrait_document_id} size="lg" />
            <span className="min-w-0 flex-1 basis-40 text-lg font-semibold">{o.display_name}</span>
            <Button
              loading={add.isPending && add.variables?.existing_person_id === o.id}
              disabled={add.isPending}
              onClick={() =>
                add.mutate(
                  { relation: "spouse", existing_person_id: o.id, relationship_type: "spouse" },
                  {
                    onSuccess: () => {
                      onAdded();
                      onClose();
                    },
                  },
                )
              }
            >
              {t("join.coParent.yes")}
            </Button>
          </li>
        ))}
      </ul>
      <ErrorAlert error={add.error} />
    </Dialog>
  );
}

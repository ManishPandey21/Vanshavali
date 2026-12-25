import { useTranslation } from "react-i18next";
import { Baby, ChevronRight, HeartHandshake, Link2, Network, UserRound, Users } from "lucide-react";
import { Dialog } from "../../../components/ui/Dialog";
import type { RelationKind } from "./AddRelativeDialog";

/** "Who would you like to add?": the four closest relations, then the wider family and people already here. */
export function AddRelativeChooser({ name, onClose, onRelation, onExisting, onOther }: { name: string; onClose: () => void; onRelation: (r: RelationKind) => void; onExisting: () => void; onOther: () => void }) {
  const { t } = useTranslation();
  const rows: { id: string; label: string; hint?: string; icon: typeof Users; go: () => void }[] = [
    { id: "parent", label: t("relatives.choose.parent"), icon: UserRound, go: () => onRelation("parent") },
    { id: "spouse", label: t("relatives.choose.spouse"), icon: HeartHandshake, go: () => onRelation("spouse") },
    { id: "child", label: t("relatives.choose.child"), icon: Baby, go: () => onRelation("child") },
    { id: "sibling", label: t("relatives.choose.sibling"), icon: Users, go: () => onRelation("sibling") },
    { id: "other", label: t("relatives.choose.other"), hint: t("relatives.choose.otherHint"), icon: Network, go: onOther },
    { id: "existing", label: t("everyday.connectExisting"), hint: t("relatives.choose.existingHint"), icon: Link2, go: onExisting },
  ];
  return (
    <Dialog open onClose={onClose} title={t("relatives.choose.title", { name })} description={t("relatives.choose.desc")} size="sm">
      <ul className="-mx-2 divide-y divide-stone-100">
        {rows.map(({ id, label, hint, icon: Icon, go }) => (
          <li key={id}>
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-parchment"
              onClick={() => {
                onClose();
                go();
              }}
            >
              <Icon className="size-6 shrink-0 text-kumkum-700" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{label}</span>
                {hint && <span className="block text-base text-ink-muted">{hint}</span>}
              </span>
              <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

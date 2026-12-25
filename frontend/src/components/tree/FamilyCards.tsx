import { useTranslation } from "react-i18next";
import { Lock, Plus } from "lucide-react";
import type { PersonSummary, RelationshipType } from "../../api/types";
import { lifespan } from "../../lib/dates";
import { MARRIED_IN_STROKE, NEUTRAL_SEX_COLOUR, SEX_COLOUR } from "../../lib/familyLines";
import { PersonAvatar } from "../person/PersonAvatar";

/** Short status line under a name: lifespan, or "Deceased" / "Living" when no dates are known. */
export function lifeLine(p: PersonSummary, t: (k: string, o?: Record<string, unknown>) => string): string {
  const years = lifespan(p, t as never);
  if (years) return years;
  return p.profile_status === "unknown" ? t("treeView.datesUnknown") : t(`enum.profileStatus.${p.profile_status}`);
}

/**
 * One person in the family view. A real button: clicking (or Enter/Space) selects the person and
 * shows them in the side panel. Status is shown by shape as well as colour (solid bar = living,
 * broken = deceased, outline = unknown), as in the generation chart. The border has the colour of the
 * family they were born into; someone who married in has a lighter card (ADR-0049).
 */
export function FamilyCard({
  person,
  focus,
  selected,
  relType,
  family,
  marriedIn,
  onSelect,
}: {
  person: PersonSummary;
  focus?: boolean;
  selected?: boolean;
  relType?: RelationshipType | null;
  /** The colour of their family's line. */
  family?: string;
  marriedIn?: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const nonBio = relType && relType !== "biological_parent" && relType !== "spouse" ? t(`enum.relType.${relType}`) : null;
  const line = lifeLine(person, t);
  return (
    <button
      type="button"
      data-focus={focus || undefined}
      onClick={() => onSelect(person.id)}
      aria-pressed={selected}
      aria-label={[
        person.display_name,
        line,
        person.profile_status !== "unknown" ? t(`enum.profileStatus.${person.profile_status}`) : null,
        nonBio,
        person.is_protected ? t("person.badge.protected") : null,
        focus ? t("treeView.family.focusMark") : null,
      ]
        .filter(Boolean)
        .join(", ")}
      className={`relative flex h-full w-full items-center gap-2 rounded-xl border-[1.5px] py-1 pr-1.5 pl-3 text-left shadow-sm transition hover:shadow-md ${
        focus ? "bg-kumkum-50 ring-1 ring-kumkum-700" : marriedIn ? "bg-[#fffaf0]" : "bg-white"
      } ${selected ? "outline-3 outline-offset-2 outline-haldi-500" : ""}`}
      style={{ borderColor: focus ? "var(--color-kumkum-700)" : marriedIn ? MARRIED_IN_STROKE : (family ?? MARRIED_IN_STROKE) }}
    >
      <StatusBar status={person.profile_status} colour={SEX_COLOUR[person.sex_at_birth ?? ""] ?? NEUTRAL_SEX_COLOUR} />
      <PersonAvatar name={person.display_name} sex={person.sex_at_birth} photoId={person.portrait_document_id} />
      <span className="min-w-0">
        <span className="line-clamp-2 [overflow-wrap:anywhere] text-[15px] leading-5 font-semibold text-ink">{person.display_name}</span>
        <span className="flex items-center gap-1 text-[13px] leading-4 text-ink-muted">
          <span className="truncate">
            {line}
            {nonBio && <span className="font-medium text-haldi-700"> · {nonBio}</span>}
          </span>
          {person.is_protected && <Lock className="size-3 shrink-0" aria-hidden />}
        </span>
      </span>
    </button>
  );
}

function StatusBar({ status, colour }: { status: PersonSummary["profile_status"]; colour: string }) {
  if (status === "living") return <span aria-hidden className="absolute top-2 bottom-2 left-0 w-1.5 rounded-r" style={{ background: colour }} />;
  if (status === "deceased")
    return <span aria-hidden className="absolute top-2 bottom-2 left-0 w-1.5 rounded-r" style={{ background: `repeating-linear-gradient(to bottom, ${colour} 0 6px, transparent 6px 10px)` }} />;
  return <span aria-hidden className="absolute top-2 bottom-2 left-0.5 w-1 rounded border" style={{ borderColor: colour }} />;
}

/** A relative the viewer may not see: shown, never named. */
export function HiddenCard() {
  const { t } = useTranslation();
  return (
    <div className="flex h-full w-full items-center gap-3 rounded-xl border border-dashed border-stone-400 bg-stone-50 px-4 py-3 text-sm text-stone-600 italic">
      <Lock className="size-4 shrink-0" aria-hidden />
      {t("person.privatePerson")}
    </div>
  );
}

/** A dashed "+ Add father" place where a relative could go, as large as a card so its line reaches it. */
export function AddSlot({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-full w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-stone-300 bg-white/70 px-2 text-[15px] leading-5 font-medium text-kumkum-800 hover:border-kumkum-600 hover:text-kumkum-700"
    >
      <Plus className="size-4 shrink-0" aria-hidden />
      <span className="[overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}

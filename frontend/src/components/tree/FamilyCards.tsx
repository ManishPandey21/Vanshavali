import { useTranslation } from "react-i18next";
import { Lock, Plus } from "lucide-react";
import type { PersonSummary, RelationshipType } from "../../api/types";
import { lifespan } from "../../lib/dates";
import { usePersonContext } from "../../api/hooks/home";
import { fitName, textWidth } from "../../lib/cardText";
import { MARRIED_IN_STROKE, NEUTRAL_SEX_COLOUR, SEX_COLOUR, statusColour } from "../../lib/familyLines";
import { relationText } from "../../lib/kinship";
import { NODE_W } from "../../lib/treeLayout";
import { useTreeCtx } from "../../lib/tree-context";
import { PersonAvatar } from "../person/PersonAvatar";

/** Short status line under a name: lifespan, or "Deceased" / "Living" when no dates are known. */
export function lifeLine(p: PersonSummary, t: (k: string, o?: Record<string, unknown>) => string): string {
  const years = lifespan(p, t as never);
  if (years) return years;
  return p.profile_status === "unknown" ? t("treeView.datesUnknown") : t(`enum.profileStatus.${p.profile_status}`);
}

/**
 * The family card (ADR-0050 §1) in the close family: the same composition as in every chart (photo
 * or initials, name, what they are to the reader, years, one mark for living or passed away). A real
 * button: choosing it shows the person's details. The mark has a shape as well as a colour (solid =
 * living, broken = passed away, outline = not known). The border has the colour of the family they
 * were born into; someone who married in has a lighter card (ADR-0049).
 *
 * On a phone the card is narrower; its words stay at 14px or more, and the photo gives way first.
 */
export function FamilyCard({
  person,
  focus,
  selected,
  relType,
  family,
  marriedIn,
  width = NODE_W,
  onSelect,
}: {
  width?: number;
  person: PersonSummary;
  focus?: boolean;
  selected?: boolean;
  relType?: RelationshipType | null;
  /** The colour of their family's line. */
  family?: string;
  marriedIn?: boolean;
  onSelect: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const me = tree.my_linked_person_id;
  const context = usePersonContext(treeId, me && me !== person.id ? person.id : null, i18n.language);
  const relation = relationText(context.data?.relation, i18n.language);
  const nonBio = relType && relType !== "biological_parent" && relType !== "spouse" ? t(`enum.relType.${relType}`) : null;
  const line = lifeLine(person, t);
  const beside = width >= 165 ? "md" : width >= 136 ? "sm" : null;
  const fit = (photo: typeof beside) => {
    const room = width - (photo === "md" ? 70 : photo ? 60 : 19);
    return { photo, room, name: fitName(person.display_name, room, [16, 15, 14]) };
  };
  // initials are worth less than the whole name; a real photo stays
  const cut = !person.portrait_document_id && fit(beside).name.lines.some((l) => l.endsWith("…"));
  const { photo, room, name } = fit(cut ? null : beside);
  // "~1925–2005" where "about" does not fit; the button's own name keeps the word
  const about = `${t("date.short.circa")} `;
  const life = line.includes(about) && textWidth(line, 14) > room - (person.is_protected ? 16 : 0) ? line.split(about).join("~") : line;
  const both = relation?.plain && textWidth(`${relation.word} · ${relation.plain}`, 14, 500) <= room;
  // a two-line name, the relation and the years fill the card to its edge
  const tight = name.lines.length > 1 && !!relation;
  const sign = person.sex_at_birth === "male" ? "♂" : person.sex_at_birth === "female" ? "♀" : null;
  return (
    <button
      type="button"
      data-focus={focus || undefined}
      data-person={person.id}
      onClick={() => onSelect(person.id)}
      aria-pressed={selected}
      aria-label={[
        person.display_name,
        relation && (relation.plain ? `${relation.word} · ${relation.plain}` : relation.word),
        line,
        person.profile_status !== "unknown" ? t(`enum.profileStatus.${person.profile_status}`) : null,
        nonBio,
        person.is_protected ? t("person.badge.protected") : null,
        focus ? t("treeView.family.focusMark") : null,
      ]
        .filter(Boolean)
        .join(", ")}
      className={`relative flex h-full w-full items-center gap-1.5 rounded-xl border-[1.5px] pr-1 text-left shadow-sm transition-shadow hover:shadow-md ${photo ? "pl-3" : "pl-2.5"} ${
        focus ? "bg-kumkum-50 ring-1 ring-kumkum-700" : marriedIn ? "bg-parchment" : "bg-white"
      } ${selected ? "outline-3 outline-offset-2 outline-haldi-500" : ""}`}
      style={{ borderColor: focus ? "var(--color-kumkum-700)" : marriedIn ? MARRIED_IN_STROKE : (family ?? MARRIED_IN_STROKE) }}
    >
      <StatusBar status={person.profile_status} />
      {photo && <PersonAvatar name={person.display_name} photoId={person.portrait_document_id} size={photo} />}
      <span className={`min-w-0 flex-1 text-sm ${tight ? "[&_span]:leading-[15px]!" : "[&_span]:leading-[17px]!"}`}>
        <span className="block font-semibold text-ink" style={{ fontSize: name.lines.length > 1 ? Math.min(15, name.size) : name.size }}>
          {name.lines.map((l, i) => (
            <span key={i} className="block whitespace-nowrap">
              {i ? ` ${l}` : l}
            </span>
          ))}
        </span>
        {relation && (
          <span data-relation className="block truncate font-medium text-kumkum-800">
            <span lang={relation.wordLang} className="inline-block first-letter:uppercase">
              {relation.word}
            </span>
            {both && <span className="inline-block first-letter:uppercase">&nbsp;· {relation.plain}</span>}
          </span>
        )}
          <span className="flex items-center gap-1 text-ink-muted">
            <span className="truncate">
              {sign && width >= 120 && (
                <span className="font-bold" style={{ color: SEX_COLOUR[person.sex_at_birth ?? ""] ?? NEUTRAL_SEX_COLOUR }}>
                  {sign}{" "}
                </span>
              )}
              {life}
              {nonBio && <span className="font-medium text-haldi-700"> · {nonBio}</span>}
            </span>
            {person.is_protected && <Lock className="size-3 shrink-0" aria-hidden />}
          </span>
      </span>
    </button>
  );
}

function StatusBar({ status }: { status: PersonSummary["profile_status"] }) {
  const colour = statusColour(status);
  if (status === "living") return <span aria-hidden data-status="living" className="absolute top-2 bottom-2 left-0 w-1.5 rounded-r" style={{ background: colour }} />;
  if (status === "deceased")
    return <span aria-hidden data-status="deceased" className="absolute top-2 bottom-2 left-0 w-1.5 rounded-r" style={{ background: `repeating-linear-gradient(to bottom, ${colour} 0 6px, transparent 6px 10px)` }} />;
  return <span aria-hidden data-status="unknown" className="absolute top-2 bottom-2 left-0.5 w-1 rounded border" style={{ borderColor: colour }} />;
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
export function AddSlot({ label, width = NODE_W, onClick }: { label: string; width?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-full w-full items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-white/70 font-medium text-kumkum-800 hover:border-kumkum-600 hover:text-kumkum-700 ${width < 136 ? "flex-col px-0.5 text-sm [&_span]:leading-4!" : "gap-1.5 px-1.5 text-base [&_span]:leading-5!"}`}
    >
      <Plus className="size-4 shrink-0" aria-hidden />
      <span className="[overflow-wrap:anywhere]">{label}</span>
    </button>
  );
}

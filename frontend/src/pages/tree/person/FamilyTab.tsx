import { RelationshipDialog } from "./RelationshipDialog";
import { Link } from "react-router-dom";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Edit3, HeartHandshake, Plus, Unlink, UserPlus } from "lucide-react";
import type { FamilyOut, Lineage, PersonOut, RelatedPerson, UnionOut } from "../../../api/types";
import { useDeleteRelationship, useFamily } from "../../../api/hooks/people";
import { useTreeCtx } from "../../../lib/tree-context";
import { Perm } from "../../../lib/permissions";
import { DateText } from "../../../components/dates/DateText";
import { EvidenceBadge, PersonBadges, PersonLink, PrivatePersonPlaceholder, RelTypeBadge } from "../../../components/person/badges";
import { Button } from "../../../components/ui/Button";
import { ConfirmDialog } from "../../../components/ui/Dialog";
import { EmptyState, ErrorAlert, Spinner } from "../../../components/ui/feedback";
import { Badge } from "../../../components/ui/Badge";
import { AddRelativeChooser } from "./AddRelativeChooser";
import { AddRelativeDialog, type RelationKind } from "./AddRelativeDialog";
import { SmartAddDialog } from "./SmartAddDialog";

const NO_FILTER: Lineage[] = [];
export const LINEAGES: Lineage[] = ["biological", "legal", "ritual", "social"];

/** Which kinds of parent and child links to show; `kinds` leaves out those a family does not have. */
export function LineageToggle({ value, onChange, kinds = LINEAGES }: { value: Lineage[]; onChange: (v: Lineage[]) => void; kinds?: Lineage[] }) {
  const { t } = useTranslation();
  const toggle = (l: Lineage) => onChange(value.includes(l) ? value.filter((x) => x !== l) : [...value, l]);
  return (
    <div role="group" aria-label={t("lineage.label")} className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        aria-pressed={value.length === 0}
        onClick={() => onChange([])}
        className={`min-h-9 rounded-full border px-3 py-1 text-sm pointer-coarse:min-h-11 ${value.length === 0 ? "border-kumkum-700 bg-kumkum-700 text-white" : "border-stone-300 bg-white"}`}
      >
        {t("lineage.all")}
      </button>
      {kinds.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={value.includes(l)}
          onClick={() => toggle(l)}
          className={`min-h-9 rounded-full border px-3 py-1 text-sm pointer-coarse:min-h-11 ${value.includes(l) ? "border-kumkum-700 bg-kumkum-700 text-white" : "border-stone-300 bg-white"}`}
        >
          {t(`enum.lineage.${l}`)}
        </button>
      ))}
    </div>
  );
}

function RelativeRow({
  rel,
  extra,
  canUnlink,
  onUnlink,
}: {
  rel: RelatedPerson;
  extra?: React.ReactNode;
  canUnlink: boolean;
  onUnlink?: () => void;
}) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const [editing, setEditing] = useState(false);
  const name = rel.person?.display_name ?? t("person.privatePerson");
  return (
    <li className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {rel.hidden || !rel.person ? <PrivatePersonPlaceholder /> : <PersonLink treeId={treeId} person={rel.person} className="pointer-coarse:py-2.5" />}
        {extra}
        {rel.relationship_type && <RelTypeBadge type={rel.relationship_type} subtype={rel.subtype} />}
        {rel.lineage && rel.lineage !== "biological" && <Badge tone="stone">{t(`enum.lineage.${rel.lineage}`)}</Badge>}
        {rel.evidence_status && rel.evidence_status !== "USER_ASSERTION" && <EvidenceBadge status={rel.evidence_status} />}
      </div>
      <div className="flex items-center gap-2">
        {rel.person && <PersonBadges person={rel.person} />}
        {canUnlink && rel.relationship_id && (
          <button type="button" className="grid size-11 place-items-center rounded-lg text-kumkum-800 hover:bg-kumkum-50" onClick={() => setEditing(true)} aria-label={t("ppl.editRelationshipWith", { name })} title={t("everyday.editRelationship")}>
            <Edit3 className="size-5" aria-hidden />
          </button>
        )}
        {canUnlink && rel.relationship_id && onUnlink && (
          <button type="button" className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-red-50 hover:text-red-800" onClick={onUnlink} aria-label={t("family.unlink")}>
            <Unlink className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {editing && rel.relationship_id && <RelationshipDialog relationshipId={rel.relationship_id} onClose={() => setEditing(false)} />}
    </li>
  );
}

/** The kinds of parent and child links recorded here (a link without a kind is one by birth; a private
 *  relative's link says nothing). */
function linkKinds(f: FamilyOut | undefined): Lineage[] {
  if (!f) return [];
  const links = [...f.parents, ...f.other_children, ...f.unions.flatMap((u) => u.children ?? [])];
  const found = new Set(links.filter((r) => !r.hidden || r.lineage).map((r) => r.lineage ?? "biological"));
  return LINEAGES.filter((l) => found.has(l));
}

/** The family first, then one way to add to it. Add relatives, and change or remove a connection with the pencil on its row. */
export function FamilyTab({ person }: { person: PersonOut }) {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const [lineage, setLineage] = useState<Lineage[]>([]);
  const family = useFamily(treeId, person.id, lineage);
  // counted over everyone, so a chosen filter does not take the other choices away
  const kinds = linkKinds(useFamily(treeId, person.id, NO_FILTER).data);
  const [adding, setAdding] = useState<{ relation: RelationKind; unionId?: string | null; mode?: "existing" } | null>(null);
  const [unlinking, setUnlinking] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [smartAdd, setSmartAdd] = useState(false);
  const del = useDeleteRelationship(treeId);
  const relatives = family.data ? [...family.data.parents, ...family.data.other_children, ...family.data.siblings, ...family.data.unions.flatMap((u) => [u.partner, ...(u.children ?? [])])] : [];
  const unlinkName = relatives.find((r) => r.relationship_id === unlinking)?.person?.display_name;
  const canWrite = !!person.can_edit && can(Perm.RELATIONSHIP_WRITE);

  return (
    <section aria-labelledby="fam-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="fam-title" className="font-display text-xl font-semibold">
          {t("family.title")}
        </h2>
        {canWrite && (
          <Button icon={<UserPlus className="size-5" aria-hidden />} onClick={() => setChoosing(true)}>
            {t("smartAdd.open")}
          </Button>
        )}
      </div>
      {(kinds.length > 1 || lineage.length > 0) && <LineageToggle value={lineage} onChange={setLineage} kinds={kinds} />}
      {family.isLoading && <Spinner />}
      <ErrorAlert error={family.error} />
      {family.data && <FamilyPanel family={family.data} canWrite={canWrite} onAddChild={(unionId) => setAdding({ relation: "child", unionId })} onUnlink={setUnlinking} />}
      {choosing && (
        <AddRelativeChooser
          name={person.display_name}
          onClose={() => setChoosing(false)}
          onRelation={(relation) => setAdding({ relation })}
          onExisting={() => setAdding({ relation: "parent", mode: "existing" })}
          onOther={() => setSmartAdd(true)}
        />
      )}
      {adding && family.data && (
        <AddRelativeDialog
          key={`${adding.relation}-${adding.mode}`}
          onRelationChange={adding.mode === "existing" ? (relation) => setAdding({ relation, mode: "existing" }) : undefined}
          anchor={person}
          relation={adding.relation}
          unions={family.data.unions}
          initialUnionId={adding.unionId}
          initialMode={adding.mode}
          onClose={() => setAdding(null)}
        />
      )}
      {smartAdd && <SmartAddDialog anchor={person} onClose={() => setSmartAdd(false)} />}
      <ConfirmDialog
        open={!!unlinking}
        onClose={() => setUnlinking(null)}
        title={unlinkName ? t("everyday.connection", { a: person.display_name, b: unlinkName }) : t("family.unlinkTitle")}
        body={<><p>{t("family.unlinkBody")}</p><p className="mt-2">{t("everyday.unlinkImpact")}</p><Link className="underline" to={`/t/${treeId}/people/${person.id}?tab=history`}>{t("everyday.connectionHistory")}</Link></>}
        confirmLabel={t("family.unlink")}
        danger
        loading={del.isPending}
        onConfirm={() => unlinking && del.mutate(unlinking, { onSuccess: () => setUnlinking(null) })}
      >
        <ErrorAlert error={del.error} />
      </ConfirmDialog>
    </section>
  );
}

export function FamilyPanel({
  family,
  canWrite,
  onAddChild,
  onUnlink,
}: {
  family: FamilyOut;
  canWrite: boolean;
  onAddChild?: (unionId: string) => void;
  onUnlink?: (relationshipId: string) => void;
}) {
  const { t } = useTranslation();
  // A union whose partner is hidden from the viewer has relationship=null (no details at all).
  const unions = [...family.unions].sort((a, b) => (a.relationship?.union_order ?? 99) - (b.relationship?.union_order ?? 99));
  const empty = !family.parents.length && !unions.length && !family.other_children.length && !family.siblings.length;
  if (empty) return <EmptyState title={t("family.empty")}>{t("family.emptyHint")}</EmptyState>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-4">
        <h3 className="font-display font-semibold">{t("family.parents")}</h3>
        {family.parents.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("family.noneRecorded")}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {family.parents.map((p, i) => (
              <RelativeRow key={p.relationship_id ?? i} rel={p} canUnlink={canWrite} onUnlink={() => p.relationship_id && onUnlink?.(p.relationship_id)} />
            ))}
          </ul>
        )}
      </div>
      <div className="card p-4">
        <h3 className="font-display font-semibold">{t("family.siblings")}</h3>
        {family.siblings.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("family.noneRecorded")}</p>
        ) : (
          <ul className="divide-y divide-stone-100">
            {family.siblings.map((s, i) => (
              <RelativeRow
                key={(s.person?.id ?? "h") + i}
                // the badge beside the name already says what they are to each other
                rel={{ ...s, relationship_type: null }}
                extra={<Badge tone={s.kind === "full" ? "neutral" : "violet"}>{t(`enum.siblingKind.${s.kind}`)}{s.subtype ? ` · ${s.subtype}` : ""}</Badge>}
                canUnlink={canWrite && s.kind === "explicit"}
                onUnlink={() => s.relationship_id && onUnlink?.(s.relationship_id)}
              />
            ))}
          </ul>
        )}
      </div>
      <div className="space-y-3 lg:col-span-2">
        <h3 className="font-display font-semibold">{t("family.unions")}</h3>
        {unions.length === 0 && <p className="text-sm text-ink-muted">{t("family.noneRecorded")}</p>}
        {unions.map((u, i) => (
          <UnionCard key={u.relationship?.id ?? `hidden-${i}`} union={u} index={i} canWrite={canWrite} onAddChild={onAddChild} onUnlink={onUnlink} />
        ))}
        {family.other_children.length > 0 && (
          <div className="card p-4">
            <h4 className="text-sm font-semibold">{t("family.otherChildren")}</h4>
            <ul className="divide-y divide-stone-100">
              {family.other_children.map((c, i) => (
                <RelativeRow key={c.relationship_id ?? i} rel={c} canUnlink={canWrite} onUnlink={() => c.relationship_id && onUnlink?.(c.relationship_id)} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function UnionCard({
  union,
  index,
  canWrite,
  onAddChild,
  onUnlink,
}: {
  union: UnionOut;
  index: number;
  canWrite: boolean;
  onAddChild?: (unionId: string) => void;
  onUnlink?: (id: string) => void;
}) {
  const { t } = useTranslation();
  const r = union.relationship;
  if (!r) {
    return (
      <article className="card border-l-4 border-l-stone-300 p-4" aria-label={t("family.unionN", { n: index + 1 })}>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <HeartHandshake className="size-4" aria-hidden />
          {t("family.unionN", { n: index + 1 })}
        </p>
        <div className="py-2">
          <PrivatePersonPlaceholder />
        </div>
        {(union.children ?? []).length > 0 && (
          <ul className="mt-2 divide-y divide-stone-200 rounded-lg bg-parchment p-3">
            {union.children!.map((c, i) => (
              <RelativeRow key={c.relationship_id ?? i} rel={c} canUnlink={false} />
            ))}
          </ul>
        )}
      </article>
    );
  }
  return (
    <article className="card border-l-4 border-l-haldi-500 p-4" aria-label={t("family.unionN", { n: index + 1 })}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <HeartHandshake className="size-4 text-kumkum-700" aria-hidden />
          {t("family.unionN", { n: r.union_order ?? index + 1 })}
          <RelTypeBadge type={r.type} subtype={r.subtype} />
        </p>
        {r.start_date && (
          <span className="text-xs text-ink-muted">
            {t("family.since")} <DateText date={r.start_date} showOriginal={false} />
          </span>
        )}
      </div>
      <ul className="divide-y divide-stone-100">
        <RelativeRow rel={{ ...union.partner, relationship_type: null }} canUnlink={canWrite} onUnlink={() => onUnlink?.(r.id)} />
      </ul>
      <div className="mt-2 rounded-lg bg-parchment p-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{t("family.childrenOfUnion", { count: union.children?.length ?? 0 })}</p>
          {canWrite && onAddChild && (
            <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" aria-hidden />} onClick={() => onAddChild(r.id)}>
              {t("relatives.add.child")}
            </Button>
          )}
        </div>
        {(union.children ?? []).length > 0 && (
          <ul className="divide-y divide-stone-200">
            {union.children!.map((c, i) => (
              <RelativeRow key={c.relationship_id ?? i} rel={c} canUnlink={canWrite} onUnlink={() => c.relationship_id && onUnlink?.(c.relationship_id)} />
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}

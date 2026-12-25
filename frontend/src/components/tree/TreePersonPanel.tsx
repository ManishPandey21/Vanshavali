import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Camera, GitFork, IdCard, Pencil, Plus, Route, Users, X } from "lucide-react";
import type { RelatedPerson, SexAtBirth } from "../../api/types";
import { useFamily, usePerson, useRelationshipPath } from "../../api/hooks/people";
import { usePersonPhotos } from "../../api/hooks/lifeevents";
import { useTreeCtx } from "../../lib/tree-context";
import { hasPerm, Perm } from "../../lib/permissions";
import { describeChain } from "../../lib/kinship";
import { useScriptFont } from "../../lib/scriptFonts";
import { formatDate } from "../../lib/dates";
import { AddRelativeDialog, type RelationKind } from "../../pages/tree/person/AddRelativeDialog";
import { PersonBadges } from "../person/badges";
import { PhotoThumb } from "../events/PhotoThumb";
import { Spinner } from "../ui/feedback";
import { lifeLine } from "./FamilyCards";
import { PersonAvatar } from "../person/PersonAvatar";
import { PortraitDialog } from "../photos/PortraitDialog";
import { Dialog } from "../ui/Dialog";

type Role = "parent" | "spouse" | "child" | "sibling";

/** "father" / "mother" / "parent", … from the relation and the relative's sex at birth. */
export function roleKey(role: Role, sex: SexAtBirth | null | undefined): string {
  const by: Record<Role, [string, string, string]> = {
    parent: ["father", "mother", "parent"],
    spouse: ["husband", "wife", "spouse"],
    child: ["son", "daughter", "child"],
    sibling: ["brother", "sister", "sibling"],
  };
  const [m, f, any] = by[role];
  return `treeView.role.${sex === "male" ? m : sex === "female" ? f : any}`;
}

/** Whole years between an exact date of birth and today; null unless the day is known. */
export function ageFrom(birth: Record<string, unknown> | null | undefined, today = new Date()): number | null {
  const y = birth?.year as number | undefined;
  const m = birth?.month as number | undefined;
  const d = birth?.day as number | undefined;
  if (!y || !m || !d || (birth?.calendar && birth.calendar !== "gregorian")) return null;
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return age >= 0 && age < 130 ? age : null;
}

/**
 * The person selected in the tree: who they are to you, their dates, quick actions (edit, photo, add
 * a relative, profile, centre the view on them, how are we related) and their immediate family, each
 * of whom can be selected in turn. Focus moves to the name so keyboard and screen-reader users land
 * here after choosing someone. With `sheet` it opens over the page (a bottom sheet on a phone).
 */
export function TreePersonPanel({
  personId,
  onSelect,
  onCentre,
  onClose,
  isFocus,
  branch,
  sheet = false,
}: {
  sheet?: boolean;
  /** ADR-0040: show or hide this person's parents and siblings in the User Family Tree. */
  branch?: { state: "show" | "hide"; onToggle: () => void } | null;
  personId: string;
  onSelect: (id: string) => void;
  onCentre: (id: string) => void;
  onClose: () => void;
  isFocus: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const person = usePerson(treeId, personId);
  const family = useFamily(treeId, personId);
  const photos = usePersonPhotos(treeId, personId);
  const me = tree.my_linked_person_id ?? "";
  const path = useRelationshipPath(treeId, me && me !== personId ? me : "", personId, [], i18n.language.startsWith("hi") ? "hi" : "en");
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState<RelationKind | null>(null);
  const [portrait, setPortrait] = useState(false);
  const heading = useRef<HTMLElement>(null);
  const canAdd = hasPerm(tree, Perm.PERSON_WRITE) && hasPerm(tree, Perm.RELATIONSHIP_WRITE);

  useEffect(() => {
    if (person.data) heading.current?.focus();
  }, [person.data?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const word = path.data?.found ? path.data.terms?.[0] : undefined;
  useScriptFont(word?.lang);
  if (person.isLoading || !person.data) {
    return sheet ? (
      <Dialog open onClose={onClose} title={t("common.loading")}>
        <Spinner />
      </Dialog>
    ) : (
      <aside className="card p-4" aria-busy>
        <Spinner />
      </aside>
    );
  }
  const p = person.data;
  const cover = photos.data?.find((x) => x.is_cover) ?? photos.data?.[0];

  let relation: string | null = null;
  if (me && me === p.id) relation = t("treeView.panel.thisIsYou");
  else if (path.data?.found) {
    const chain = path.data.chain ?? [];
    // the reader's word comes from the server's reviewed packs and the family's own words
    // (ADR-0026 §6), as on the relationship page; otherwise the literal reading or the label
    const regional = word?.term ?? null;
    const term = regional || (i18n.language.startsWith("hi") ? describeChain(chain, i18n.language) : path.data.label);
    if (term) relation = t("treeView.panel.yourRelation", { relation: term });
  }
  const age = p.profile_status === "living" ? ageFrom(p.birth?.date as Record<string, unknown> | undefined) : null;

  const f = family.data;
  const relatives: { role: Role; r: Pick<RelatedPerson, "person"> }[] = f
    ? [
        ...f.parents.map((r) => ({ role: "parent" as const, r })),
        ...f.unions.map((u) => ({ role: "spouse" as const, r: u.partner })),
        ...f.unions
          .flatMap((u) => u.children ?? [])
          .concat(f.other_children ?? [])
          .map((r) => ({ role: "child" as const, r })),
        ...f.siblings.map((r) => ({ role: "sibling" as const, r })),
      ]
    : [];

  const action = "flex min-h-11 w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-center text-sm leading-tight font-medium text-ink hover:bg-parchment-deep disabled:opacity-50";
  const actionIcon = "grid size-11 place-items-center rounded-full border border-stone-300 bg-white text-kumkum-700";
  const icon = (Icon: typeof Plus) => (
    <span className={actionIcon}>
      <Icon className="size-5" aria-hidden />
    </span>
  );
  const profile = `/t/${treeId}/people/${p.id}`;

  const who = (
    <div className="flex items-start gap-3">
      {cover ? (
        <PhotoThumb treeId={treeId} documentId={cover.document_id} alt="" className="size-16 shrink-0 rounded-full" />
      ) : (
        <PersonAvatar name={p.display_name} photoId={p.portrait_document_id} size="lg" />
      )}
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {!sheet && (
          <h2 id="tree-panel-name" ref={heading as RefObject<HTMLHeadingElement>} tabIndex={-1} className="font-display text-lg leading-snug font-semibold focus:outline-none">
            {p.display_name}
          </h2>
        )}
        {relation && <p className="font-medium text-kumkum-700">{relation}</p>}
        {relation && word?.review_status === "unreviewed" && <p className="text-sm text-ink-muted">{t("kinship.unreviewed")}</p>}
        <p className="mt-0.5 text-sm text-ink-muted">
          {p.birth?.date || p.birth?.date_display
            ? t("treeView.panel.born", { date: p.birth.date ? formatDate(p.birth.date, t, i18n.language) : p.birth.date_display })
            : lifeLine(p, t)}
          {age !== null && ` (${t("treeView.panel.age", { count: age })})`}
          {p.birth?.place_name && ` · ${p.birth.place_name}`}
        </p>
        {(p.death?.date || p.death?.date_display) && (
          <p className="text-sm text-ink-muted">
            {t("treeView.panel.died", { date: p.death.date ? formatDate(p.death.date, t, i18n.language) : p.death.date_display })}
          </p>
        )}
      </div>
    </div>
  );

  const details = (
    <>
      <div className="space-y-4">
        <PersonBadges person={p} />
        <div className="grid grid-cols-3 gap-1">
          {p.can_edit && (
            <Link to={`${profile}?edit=1`} className={action}>
              {icon(Pencil)}
              {t("chart.edit")}
            </Link>
          )}
          {p.can_edit && (
            <button type="button" className={action} onClick={() => setPortrait(true)}>
              {icon(Camera)}
              {t("chart.photo")}
            </button>
          )}
          {canAdd && (
            <button type="button" className={action} aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
              {icon(Plus)}
              {t("treeView.panel.add")}
            </button>
          )}
          {menu && (
            <ul className="col-span-3 grid grid-cols-2 gap-2 rounded-lg bg-parchment p-2">
              {(["parent", "spouse", "child", "sibling"] as const).map((k) => (
                <li key={k}>
                  <button
                    type="button"
                    className="min-h-11 w-full rounded-lg border border-stone-300 bg-white px-2 text-sm font-medium hover:bg-parchment-deep"
                    onClick={() => {
                      setMenu(false);
                      setAdding(k);
                    }}
                  >
                    {t(`treeView.family.add.${k}`)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to={profile} className={action}>
            {icon(IdCard)}
            {t("treeView.panel.profile")}
          </Link>
          <button type="button" className={action} onClick={() => onCentre(p.id)} disabled={isFocus}>
            {icon(Users)}
            {t("treeView.panel.centre")}
          </button>
          {me && me !== p.id && (
            <Link to={`/t/${treeId}/relationship?from=${me}&to=${p.id}`} className={action}>
              {icon(Route)}
              {t("treeView.panel.related")}
            </Link>
          )}
        </div>
        {branch && (
          <button type="button" data-branch={branch.state} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium hover:bg-parchment-deep" onClick={branch.onToggle}>
            <GitFork className="size-4 shrink-0 rotate-180 text-kumkum-700" aria-hidden />
            {t(branch.state === "show" ? "treeView.branch.show" : "treeView.branch.hide", { name: p.display_name })}
          </button>
        )}

        <section aria-labelledby="tree-panel-family">
          <h3 id="tree-panel-family" className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
            <GitFork className="size-3.5" aria-hidden />
            {t("treeView.panel.immediateFamily")}
          </h3>
          {family.isLoading && <Spinner />}
          {f && relatives.length === 0 && <p className="text-sm text-ink-muted">{t("treeView.panel.noFamily")}</p>}
          <ul className="divide-y divide-stone-100">
            {relatives.map(({ role, r }, i) =>
              r.person ? (
                <li key={`${role}-${r.person.id}`}>
                  <button type="button" onClick={() => onSelect(r.person!.id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-2 text-left hover:bg-parchment-deep">
                    <PersonAvatar name={r.person.display_name} photoId={r.person.portrait_document_id} size="sm" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{r.person.display_name}</span>
                      <span className="block text-xs text-ink-muted">
                        {t(roleKey(role, r.person.sex_at_birth))} · {lifeLine(r.person, t)}
                      </span>
                    </span>
                  </button>
                </li>
              ) : (
                <li key={`${role}-hidden-${i}`} className="px-1 py-2 text-sm text-stone-600 italic">
                  {t(roleKey(role, null))} · {t("person.privatePerson")}
                </li>
              ),
            )}
          </ul>
        </section>

        {!!photos.data?.length && (
          <section aria-labelledby="tree-panel-photos">
            <h3 id="tree-panel-photos" className="mb-2 text-sm font-semibold text-ink-muted">
              {t("treeView.panel.photos", { count: photos.data.length })}
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {photos.data.slice(0, 3).map((ph) => (
                <PhotoThumb key={ph.id} treeId={treeId} documentId={ph.document_id} alt={ph.caption ?? ""} className="aspect-square w-full rounded-lg" />
              ))}
            </div>
            <Link to={`/t/${treeId}/people/${p.id}?tab=photos`} className="mt-2 inline-block text-sm font-medium text-kumkum-700 underline">
              {t("treeView.panel.allPhotos")}
            </Link>
          </section>
        )}
      </div>

      {adding && f && (
        <AddRelativeDialog anchor={p} relation={adding} unions={f.unions} onClose={() => setAdding(null)} onAdded={(np) => onSelect(np.id)} />
      )}
      {portrait && <PortraitDialog person={p} onClose={() => setPortrait(false)} />}
    </>
  );

  return (
    <Frame sheet={sheet} title={<span ref={heading} tabIndex={-1} data-autofocus className="focus:outline-none">{p.display_name}</span>} onClose={onClose} who={who}>
      {details}
    </Frame>
  );
}

function Frame({ sheet, title, onClose, who, children }: { sheet: boolean; title: ReactNode; onClose: () => void; who: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  if (sheet)
    return (
      <Dialog open onClose={onClose} title={title} size="sm">
        <div className="space-y-4">
          {who}
          {children}
        </div>
      </Dialog>
    );
  return (
    <aside className="card no-print flex flex-col overflow-hidden lg:max-h-[calc(100dvh-6rem)]" aria-labelledby="tree-panel-name">
      <div className="relative shrink-0 border-b border-stone-200 bg-parchment p-4 pr-14">
        {who}
        <button type="button" onClick={onClose} className="absolute top-1.5 right-1.5 grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-parchment-deep" aria-label={t("common.close")}>
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="overflow-y-auto overscroll-contain p-4">{children}</div>
    </aside>
  );
}

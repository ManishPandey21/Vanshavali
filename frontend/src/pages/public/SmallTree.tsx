import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { FamilyOut, PersonSummary, RelatedPerson } from "../../api/types";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { lifespan } from "../../lib/dates";
import { langOfText } from "../../lib/names";

/**
 * Three generations around one person, for the public family pages (audit item 27): parents above,
 * the person with husband or wife, and their children in a box below. It draws only what the
 * public family endpoint returns, which is people who have passed away and were shared one by one;
 * relatives left out by the server are not hinted at here either.
 */
export function SmallTree({ slug, family }: { slug: string; family: FamilyOut }) {
  const { t } = useTranslation();
  const parents = known(family.parents);
  const unions = family.unions.map((u) => ({ partner: u.partner.person, children: known(u.children ?? []) })).filter((u) => u.partner || u.children.length);
  const others = known(family.other_children);
  const role = (p: PersonSummary, kind: "parent" | "partner" | "child") => t(`pub.family.${kind}.${p.sex_at_birth === "male" || p.sex_at_birth === "female" ? p.sex_at_birth : "other"}`);
  const card = (p: PersonSummary, label?: string, chosen = false) => <PersonCard key={p.id} slug={slug} person={p} label={label} chosen={chosen} />;

  const childBox = (children: PersonSummary[]) =>
    children.length > 0 && (
      <>
        <Stem />
        <ul className="flex max-w-full flex-wrap justify-center gap-3 rounded-xl border-2 border-kumkum-700/50 p-3">
          {children.map((c) => (
            <li key={c.id} className="flex max-w-full">
              {card(c, role(c, "child"))}
            </li>
          ))}
        </ul>
      </>
    );

  const first = unions[0]?.partner;
  // Beside a husband or wife (wide screens), the parents stay centred over their own child, never over the couple.
  const withParents = (
    <div className={`flex w-64 max-w-full flex-col items-center ${first ? "lg:justify-self-end" : ""}`}>
      {parents.length > 0 && (
        <>
          <div className="flex max-w-full flex-wrap justify-center gap-3 lg:w-max lg:max-w-none lg:flex-nowrap">{parents.map((p) => card(p, role(p, "parent")))}</div>
          <Stem />
        </>
      )}
      {card(family.person, undefined, true)}
    </div>
  );

  return (
    <div className="flex flex-col items-center">
      {first ? (
        <div className="grid max-w-full items-end justify-items-center gap-3 lg:grid-cols-2">
          {withParents}
          <div className="flex w-64 max-w-full lg:justify-self-start">{card(first, role(first, "partner"))}</div>
        </div>
      ) : (
        withParents
      )}
      {unions.map((u, i) => (
        <div key={u.partner?.id ?? i} className="flex max-w-full flex-col items-center">
          {i > 0 && u.partner && <div className="mt-6 flex max-w-full">{card(u.partner, role(u.partner, "partner"))}</div>}
          {childBox(u.children)}
        </div>
      ))}
      {childBox(others)}
    </div>
  );
}

const known = (list: RelatedPerson[]) => list.flatMap((r) => (r.person ? [r.person] : []));

function Stem() {
  return <span aria-hidden className="h-6 w-0.5 bg-kumkum-700/50" />;
}

export function PersonCard({ slug, person, label, chosen = false }: { slug: string; person: PersonSummary; label?: string; chosen?: boolean }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/p/${slug}/people/${person.id}`}
      className={`flex w-64 max-w-full items-center gap-3 rounded-xl border bg-white p-3 shadow-sm hover:border-kumkum-700 hover:bg-kumkum-50 ${chosen ? "border-2 border-kumkum-700" : "border-stone-300"}`}
    >
      <PersonAvatar name={person.display_name} sex={person.sex_at_birth} />
      <span className="min-w-0">
        <span lang={langOfText(person.display_name)} className="block font-display text-base leading-snug font-semibold [overflow-wrap:anywhere]">
          {person.display_name}
        </span>
        <span className="block text-sm text-ink-muted">{[label, lifespan(person, t)].filter(Boolean).join(" · ")}</span>
      </span>
    </Link>
  );
}

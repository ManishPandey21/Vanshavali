import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Globe2, Sprout } from "lucide-react";
import type { ReactNode } from "react";
import { usePublicAncestors, usePublicFamily, usePublicPeople, usePublicPerson, usePublicTree } from "../../api/hooks/family";
import { ApiError } from "../../api/client";
import { langOfText, nativeScriptNames, nameText } from "../../lib/names";
import { DateText } from "../../components/dates/DateText";
import { StatusBadge } from "../../components/person/badges";
import { TreeList } from "../../components/tree/TreeList";
import { EmptyState, ErrorAlert, PageSkeleton } from "../../components/ui/feedback";
import { PublicChrome } from "./PublicChrome";
import { ON_DARK, PRIMARY } from "./buttons";
import { PersonCard, SmallTree } from "./SmallTree";

/** The public pages of a tree whose owner turned them on: the shared header, the notice, the content, and a way to begin one's own. */
function PublicFrame({ invite = true, banner = true, children }: { invite?: boolean; banner?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1}>
        <div className="mx-auto max-w-5xl px-4 py-8 sm:py-12">
          {banner && (
            <p className="mb-4 flex items-start gap-2 text-base text-leaf-700">
              <Globe2 className="mt-1 size-4 shrink-0" aria-hidden /> {t("public.banner")}
            </p>
          )}
          {children}
        </div>
        {invite && (
          <section aria-labelledby="own-tree" className="paper-grain-dark bg-cocoa px-4 py-12 text-center text-cream sm:py-16">
            <h2 id="own-tree" className="font-display text-3xl leading-tight font-bold text-balance">
              {t("pub.family.ownTitle")}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-lg leading-relaxed text-cream/90">{t("pub.family.ownBody")}</p>
            <Link to="/about#plant" className={`${ON_DARK} mt-6`}>
              <Sprout className="size-5 text-leaf-700" aria-hidden />
              {t("pub.family.ownAction")}
            </Link>
          </section>
        )}
      </main>
    </PublicChrome>
  );
}

/** A public address that is switched off, mistyped or never existed: one answer for all, so it reveals nothing. */
function Unavailable({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const missing = !error || (error instanceof ApiError && error.status === 404);
  return (
    <PublicFrame invite={false} banner={false}>
      <div className="mx-auto max-w-xl py-10 text-center">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{missing ? t("pub.family.unavailableTitle") : t("pub.family.errorTitle")}</h1>
        {missing ? (
          <p className="mt-4 text-lg leading-relaxed text-umber">{t("pub.family.unavailableBody")}</p>
        ) : (
          <div className="mt-4 text-left">
            <ErrorAlert error={error} />
          </div>
        )}
        <Link to="/about" className={`${PRIMARY} mt-7`}>
          {t("pub.family.about")}
          <ArrowRight className="size-5" aria-hidden />
        </Link>
      </div>
    </PublicFrame>
  );
}

export function PublicTreePage() {
  const { slug = "" } = useParams();
  const { t } = useTranslation();
  const tree = usePublicTree(slug);
  const people = usePublicPeople(slug);
  const start = tree.data?.start_person_id ?? null;
  const family = usePublicFamily(slug, start ?? "", !!start);
  if (tree.isLoading)
    return (
      <PublicFrame invite={false}>
        <PageSkeleton />
      </PublicFrame>
    );
  if (tree.error || !tree.data) return <Unavailable error={tree.error} />;
  return (
    <PublicFrame>
      <h1 className="font-display text-3xl leading-tight font-bold [overflow-wrap:anywhere] sm:text-4xl">{tree.data.name}</h1>
      {tree.data.description && <p className="mt-3 max-w-2xl text-lg leading-relaxed text-ink-muted">{tree.data.description}</p>}
      <p className="hint mt-3">{t("public.deceasedOnly")}</p>

      {start && family.isLoading && <div className="skeleton mt-8 h-80" aria-hidden />}
      {family.data && (
        <section aria-labelledby="small-tree" className="mt-8">
          <h2 id="small-tree" className="font-display text-xl font-semibold [overflow-wrap:anywhere]">
            {t("pub.family.treeOf", { name: family.data.person.display_name })}
          </h2>
          <div className="mt-4 rounded-2xl border border-stone-200 bg-parchment-deep/50 px-3 py-6 sm:px-6">
            <SmallTree slug={slug} family={family.data} />
          </div>
        </section>
      )}

      <section aria-labelledby="everyone" className="mt-10">
        <h2 id="everyone" className="font-display text-xl font-semibold">
          {t("pub.family.everyone")}
        </h2>
        <ErrorAlert error={people.error} />
        {people.isLoading && <div className="skeleton mt-4 h-40" aria-hidden />}
        {people.data?.items.length === 0 && <EmptyState title={t("public.noPeople")} />}
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&_a]:w-full">
          {people.data?.items.map((p) => (
            <li key={p.id} className="flex">
              <PersonCard slug={slug} person={p} />
            </li>
          ))}
        </ul>
      </section>
    </PublicFrame>
  );
}

export function PublicPersonPage() {
  const { slug = "", personId = "" } = useParams();
  const { t } = useTranslation();
  const person = usePublicPerson(slug, personId);
  const family = usePublicFamily(slug, personId);
  const ancestors = usePublicAncestors(slug, personId, 4);
  if (person.isLoading)
    return (
      <PublicFrame invite={false}>
        <PageSkeleton />
      </PublicFrame>
    );
  if (person.error || !person.data) return <Unavailable error={person.error} />;
  const p = person.data;
  const native = nativeScriptNames(p.names);
  const f = family.data;
  const related = !!f && [f.parents, f.unions, f.other_children].some((list) => list.length > 0);
  const siblings = f?.siblings.flatMap((s) => (s.person ? [s.person] : [])) ?? [];
  // the small tree already shows the parents; a list of ancestors adds something only beyond them
  const deeper = !!ancestors.data?.nodes.some((n) => Math.abs(n.generation) > 1);
  return (
    <PublicFrame>
      <Link to={`/p/${slug}`} className="inline-flex min-h-11 items-center gap-2 text-base font-medium text-kumkum-800 underline-offset-4 hover:underline">
        <ArrowLeft className="size-4" aria-hidden />
        {t("public.back")}
      </Link>
      <h1 className="mt-2 font-display text-3xl leading-tight font-bold [overflow-wrap:anywhere] sm:text-4xl" lang={langOfText(p.display_name)}>
        {p.display_name}
      </h1>
      {native.length > 0 && (
        <p className="mt-1 text-lg">
          {native.map((n) => (
            <span key={n.id} lang={n.language ?? undefined} className="mr-3">
              {nameText(n)}
            </span>
          ))}
        </p>
      )}
      <div className="mt-2">
        <StatusBadge status={p.profile_status} />
      </div>
      <dl className="card mt-4 grid grid-cols-1 gap-2 p-4 text-base sm:grid-cols-2">
        <div>
          <dt className="text-sm text-ink-muted">{t("person.birthDate")}</dt>
          <dd className="font-medium">{p.birth?.date ? <DateText date={p.birth.date} /> : t("person.notRecorded")}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-muted">{t("person.deathDate")}</dt>
          <dd className="font-medium">{p.death?.date ? <DateText date={p.death.date} /> : t("person.notRecorded")}</dd>
        </div>
      </dl>
      {f && related && (
        <section className="mt-8" aria-labelledby="pub-fam">
          <h2 id="pub-fam" className="font-display text-xl font-semibold">
            {t("family.title")}
          </h2>
          <div className="mt-4 rounded-2xl border border-stone-200 bg-parchment-deep/50 px-3 py-6 sm:px-6">
            <SmallTree slug={slug} family={f} />
          </div>
        </section>
      )}
      {siblings.length > 0 && (
        <section className="mt-8" aria-labelledby="pub-sib">
          <h2 id="pub-sib" className="font-display text-xl font-semibold">
            {t("pub.family.siblings")}
          </h2>
          <ul className="mt-4 flex flex-wrap gap-3">
            {siblings.map((s) => (
              <li key={s.id} className="flex max-w-full">
                <PersonCard slug={slug} person={s} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {ancestors.data && deeper && (
        <section className="mt-8" aria-labelledby="pub-anc">
          <h2 id="pub-anc" className="mb-3 font-display text-xl font-semibold">
            {t("treeView.ancestors")}
          </h2>
          <TreeList graph={ancestors.data} personHref={(id) => `/p/${slug}/people/${id}`} headingLevel={3} />
        </section>
      )}
    </PublicFrame>
  );
}

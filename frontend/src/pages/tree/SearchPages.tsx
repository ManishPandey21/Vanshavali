import { useId, useState } from "react";
import { Field, Select } from "../../components/ui/form";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { duplicateReason } from "../../lib/duplicates";
import { Copy, Search } from "lucide-react";
import { useDuplicates, useSearch } from "../../api/hooks/heritage";
import type { PersonSummary, SearchHit } from "../../api/types";
import { Perm } from "../../lib/permissions";
import { Button } from "../../components/ui/Button";
import { MergeDialog, MergeHistory } from "./MergeDialog";
import { useTreeCtx } from "../../lib/tree-context";
import { useSearchParamInput } from "../../lib/useSearchParamInput";
import { EmptyState, ErrorAlert, LiveRegion, PageHeader, Spinner } from "../../components/ui/feedback";
import { PersonIdentity } from "../../components/person/PersonIdentity";
import { PersonBadges, PersonLink } from "../../components/person/badges";
import { Badge } from "../../components/ui/Badge";

const KINDS = ["person", "place", "branch", "household", "document", "property", "collection"] as const;

function hitHref(treeId: string, h: SearchHit): string | null {
  switch (h.kind) {
    case "person":
      return `/t/${treeId}/people/${h.id}`;
    case "branch":
      return `/t/${treeId}/branches/${h.id}`;
    case "household":
      return `/t/${treeId}/households?open=${h.id}`;
    case "place":
      return `/t/${treeId}/places`;
    case "collection":
      return `/t/${treeId}/collections/${h.id}`;
    default:
      return null; // documents / property screens are not part of this SPA release
  }
}

export function SearchPage() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  const { value: q, setValue: setQ, debounced, pending } = useSearchParamInput("q");
  const [kinds, setKinds] = useState<string[]>([]);
  const search = useSearch(treeId, debounced, kinds.length ? kinds : undefined);
  const inputId = useId();
  const hits = search.data?.hits ?? [];
  const updating = pending || search.isFetching;
  return (
    <div>
      <PageHeader title={t("search.title")} subtitle={t("search.subtitle")} />
      <div className="relative mb-3 max-w-2xl">
        <label htmlFor={inputId} className="sr-only">
          {t("search.label")}
        </label>
        <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-ink-muted" aria-hidden />
        <input
          id={inputId}
          type="search"
          autoFocus={!q} // opened from the header's search button: typing starts at once
          className="input py-2.5 pl-9 text-base"
          placeholder={t("search.placeholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div role="group" aria-label={t("search.kinds")} className="mb-4 flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kinds.includes(k)}
            onClick={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])}
            className={`min-h-11 rounded-full border px-4 py-1 text-base ${kinds.includes(k) ? "border-kumkum-700 bg-kumkum-700 text-white" : "border-stone-300 bg-white"}`}
          >
            {t(`enum.searchKind.${k}`)}
          </button>
        ))}
      </div>
      {updating && <Spinner label={t("people.searching")} />}
      <ErrorAlert error={search.error} />
      <LiveRegion message={search.data && !updating ? t("people.resultCount", { count: hits.length }) : ""} />
      {!debounced && <p className="text-sm text-ink-muted">{t("search.hint")}</p>}
      {search.data && !updating && hits.length === 0 && <EmptyState title={t("people.noResults", { q: debounced })}>{t("people.noResultsHint")}</EmptyState>}
      {hits.length > 0 && (
      <ul aria-busy={updating} className={`card divide-y divide-stone-100 transition-opacity ${updating ? "opacity-60" : ""}`}>
        {hits.map((h) => {
          const href = hitHref(treeId, h);
          return (
            <li key={`${h.kind}-${h.id}`} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {!h.person && <Badge tone="stone">{t(`enum.searchKind.${h.kind}`, { defaultValue: h.kind })}</Badge>}
                  {h.person ? (
                    <span className="flex min-w-0 items-center gap-3">
                      <PersonAvatar name={h.person.display_name} sex={h.person.sex_at_birth} photoId={h.person.portrait_document_id} />
                      <span className="min-w-0">
                        <PersonLink treeId={treeId} person={h.person} className="text-base" />
                        <PersonIdentity person={h.person} className="block text-sm text-ink-muted [overflow-wrap:anywhere]" />
                      </span>
                    </span>
                  ) : href ? (
                    <Link to={href} className="inline-flex min-h-11 items-center font-medium text-kumkum-800 hover:underline">
                      {h.title}
                    </Link>
                  ) : (
                    <span className="font-medium [overflow-wrap:anywhere]">{h.title}</span>
                  )}
                  {!h.person && h.subtitle && <span className="text-sm text-ink-muted">{h.subtitle}</span>}
                </div>
              </div>
              {h.person && <PersonBadges person={h.person} exceptions />}
            </li>
          );
        })}
      </ul>
      )}
    </div>
  );
}

export function DuplicatesPage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const [merging, setMerging] = useState<{ a: PersonSummary; b: PersonSummary } | null>(null);
  const [minScore, setMinScore] = useState(0.55);
  const dups = useDuplicates(treeId, minScore);
  return (
    <div>
      <PageHeader title={t("duplicates.title")} subtitle={t("duplicates.subtitle")} />
      <p className="mb-4 rounded-lg bg-parchment-deep p-3 text-sm">{t("duplicates.suggestionsOnly")}</p>
      <div className="mb-4 max-w-sm">
        <Field label={t("duplicates.show")}>
          {(p) => (
            <Select {...p} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))}>
              <option value={0.8}>{t("duplicates.level.likely")}</option>
              <option value={0.55}>{t("duplicates.level.usual")}</option>
              <option value={0.35}>{t("duplicates.level.wide")}</option>
            </Select>
          )}
        </Field>
      </div>
      {dups.isLoading && <Spinner />}
      <ErrorAlert error={dups.error} />
      {dups.data?.length === 0 && <EmptyState icon={<Copy className="size-10" aria-hidden />} title={t("duplicates.none")} />}
      {merging && <MergeDialog a={merging.a} b={merging.b} onClose={() => setMerging(null)} />}
      <ul className="space-y-3">
        {dups.data?.map((d) => (
          <li key={`${d.person_a.id}-${d.person_b.id}`} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{t(`duplicates.match.${d.outcome === "probable" ? "probable" : "possible"}`)}</h2>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[d.person_a, d.person_b].map((p) => (
                <div key={p.id} className="rounded-lg bg-parchment p-3">
                  <PersonLink treeId={treeId} person={p} className="text-base" />
                  <PersonIdentity person={p} className="block text-sm text-ink-muted [overflow-wrap:anywhere]" />
                  <div className="mt-1">
                    <PersonBadges person={p} exceptions />
                  </div>
                </div>
              ))}
            </div>
            <ul className="mt-2 list-inside list-disc text-base text-ink-muted">
              {d.reasons.map((r) => (
                <li key={r.code}>{duplicateReason(r, t)}</li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Link to={`/t/${treeId}/relationship?from=${d.person_a.id}&to=${d.person_b.id}`} className="inline-flex min-h-11 items-center text-base text-kumkum-800 underline">
                {t("duplicates.compare")}
              </Link>
              {can(Perm.TREE_MANAGE) && (
                <Button variant="secondary" onClick={() => setMerging({ a: d.person_a, b: d.person_b })}>
                  {t("merge.open")}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <MergeHistory />
    </div>
  );
}

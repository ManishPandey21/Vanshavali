import { useId } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CircleDashed, Search, UserPlus, Users } from "lucide-react";
import { TO_COMPLETE_STATES, usePeople } from "../../api/hooks/people";
import { useSearch } from "../../api/hooks/heritage";
import { usePeopleStats } from "../../api/hooks/home";
import type { PeopleGap, PersonSummary, ProfileStatus } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { useSearchParamInput } from "../../lib/useSearchParamInput";
import { Button, ButtonLink } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, LiveRegion, PageHeader, Spinner } from "../../components/ui/feedback";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { PersonIdentity } from "../../components/person/PersonIdentity";
import { FilterPanel } from "../../components/ui/FilterPanel";
import { PersonBadges, PersonLink } from "../../components/person/badges";

export function PeoplePage() {
  const { t } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const [params, setParams] = useSearchParams();
  // left by the person page after "Remove from tree"
  const notice = (useLocation().state as { removed?: string } | null)?.removed;
  const status = (params.get("status") as ProfileStatus | null) ?? undefined;
  // "To complete" (ADR-0020 §8): provisional people who still need a name or relationship evidence
  const toComplete = params.get("view") === "to-complete";
  const missing = toComplete ? undefined : (GAPS.find((g) => g === params.get("missing")) ?? undefined);
  const stats = usePeopleStats(treeId);
  const { value: q, setValue: setQ, debounced, pending: typing } = useSearchParamInput("q");
  const searchId = useId();
  const search = useSearch(treeId, debounced, ["person"]);
  const list = usePeople(treeId, "", status, toComplete ? TO_COMPLETE_STATES : undefined, missing);
  const searching = debounced.length > 0;
  // the results on screen are for an earlier query until typing settles and the new response arrives
  const updating = typing || search.isFetching;

  /** One filter at a time; "All" clears everything, the search included. */
  const choose = (filter?: { key: "status" | "missing" | "view"; value: string }) => {
    const next = new URLSearchParams();
    if (filter?.key === "status" && debounced) next.set("q", debounced);
    if (filter) next.set(filter.key, filter.value);
    if (!next.has("q")) setQ("");
    setParams(next, { replace: true });
  };
  const chip = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 py-1 text-base ${on ? "border-kumkum-700 bg-kumkum-700 text-white" : "border-stone-300 bg-white"}`;

  const pending = (p: PersonSummary) => !!p.provisional_state && (TO_COMPLETE_STATES as readonly string[]).includes(p.provisional_state);
  const hits = (search.data?.hits ?? []).filter(
    (h) => h.kind === "person" && h.person && (!status || h.person.profile_status === status) && (!toComplete || pending(h.person)),
  );
  const people = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div>
      <PageHeader
        title={t("people.title")}
        subtitle={t("people.subtitle")}
        actions={
          can(Perm.PERSON_WRITE) ? (
            <ButtonLink to={`/t/${treeId}/people/new`} icon={<UserPlus className="size-4" aria-hidden />}>
              {t("people.add")}
            </ButtonLink>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor={searchId} className="sr-only">
            {t("people.searchLabel")}
          </label>
          <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-ink-muted" aria-hidden />
          <input
            id={searchId}
            type="search"
            className="input pl-9"
            placeholder={t("people.searchPlaceholder")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {notice && (
        <p role="status" className="mb-4 rounded-lg border border-leaf-700/30 bg-leaf-50 px-4 py-3 text-base [overflow-wrap:anywhere]">
          {t("ppl.removed", { name: notice })}{" "}
          {can(Perm.TREE_MANAGE) && (
            <Link className="font-medium text-kumkum-800 underline" to={`/t/${treeId}/admin/restore`}>
              {t("everyday.restorePeople")}
            </Link>
          )}
        </p>
      )}
      <FilterPanel active={status ? t(`enum.profileStatus.${status}`) : missing ? t("ppl.filter.missing", { what: t(`people.missing.${missing}`) }) : toComplete ? t("ppl.filter.missing", { what: t("people.toComplete.filter") }) : null} onClear={() => choose()}>
      <div role="group" aria-label={t("people.filterStatus")} className="mb-2 flex flex-wrap gap-2">
        {([undefined, "living", "deceased", "unknown"] as const).map((s) => {
          const on = s ? status === s && !missing && !toComplete : !status && !missing && !toComplete && !q;
          return (
            <button key={s ?? "all"} type="button" aria-pressed={on} onClick={() => choose(s ? { key: "status", value: s } : undefined)} className={chip(on)}>
              {s ? t(`enum.profileStatus.${s}`) : t("common.all")}
            </button>
          );
        })}
      </div>
      <div role="group" aria-label={t("people.missing.label")} className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-muted" aria-hidden>
          {t("people.missing.title")}
        </span>
        {GAPS.map((g) => {
          const count = stats.data?.gaps?.find((x) => x.gap === g)?.count;
          return (
            <button key={g} type="button" aria-pressed={missing === g} onClick={() => (missing === g ? choose() : choose({ key: "missing", value: g }))} className={chip(missing === g)}>
              {t(`people.missing.${g}`)}
              {count !== undefined && <span className="tabular-nums opacity-80">{count}</span>}
            </button>
          );
        })}
        <button type="button" aria-pressed={toComplete} onClick={() => (toComplete ? choose() : choose({ key: "view", value: "to-complete" }))} className={chip(toComplete)}>
          <CircleDashed className="size-4" aria-hidden />
          {t("people.toComplete.filter")}
        </button>
      </div>
      </FilterPanel>
      {toComplete && <p className="mb-3 rounded-md bg-haldi-100 px-3 py-2 text-sm text-ink">{t("people.toComplete.intro")}</p>}
      <p className="hint mb-3 hidden sm:block">{t("people.searchHint")}</p>

      {searching ? (
        <section aria-labelledby="people-results">
          <h2 id="people-results" className="sr-only">
            {t("people.results")}
          </h2>
          {updating && <Spinner label={t("people.searching")} />}
          <ErrorAlert error={search.error} />
          <LiveRegion message={search.data && !updating ? t("people.resultCount", { count: hits.length }) : ""} />
          {search.data && !updating && hits.length === 0 && <EmptyState title={t("people.noResults", { q: debounced })}>{t("people.noResultsHint")}</EmptyState>}
          <ul aria-busy={updating} className={`card divide-y divide-stone-100 transition-opacity ${updating ? "opacity-60" : ""}`}>
            {hits.map((h) => (
              <li key={h.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                <PersonAvatar name={h.person!.display_name} sex={h.person!.sex_at_birth} photoId={h.person!.portrait_document_id} />
                <div className="min-w-0">
                  <PersonLink treeId={treeId} person={h.person!} className="text-base" />
                  <PersonIdentity person={h.person!} className="block text-sm text-ink-muted [overflow-wrap:anywhere]" />
                  {/* why, only when the name above does not show it by itself */}
                  {h.match_tier === "fuzzy" || h.match_tier === "phonetic" ? (
                    <p className="text-sm text-ink-muted">{t(`search.match.${h.match_tier}`)}</p>
                  ) : (
                    !h.person!.display_name.toLowerCase().includes(debounced.toLowerCase()) && <p className="text-sm text-ink-muted">{t("search.match.otherName")}</p>
                  )}
                </div>
                </div>
                <PersonBadges person={h.person!} exceptions />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section aria-labelledby="people-all">
          <h2 id="people-all" className="sr-only">
            {t("people.all")}
          </h2>
          {list.isLoading && <Spinner />}
          <ErrorAlert error={list.error} />
          {list.data && people.length === 0 && toComplete && (
            <EmptyState icon={<CircleDashed className="size-10" aria-hidden />} title={t("people.toComplete.emptyTitle")}>
              {t("people.toComplete.emptyBody")}
            </EmptyState>
          )}
          {list.data && people.length === 0 && missing && <EmptyState title={t("people.missing.none")} />}
          {list.data && people.length === 0 && !toComplete && !missing && (
            <EmptyState
              icon={<Users className="size-10" aria-hidden />}
              title={t("people.emptyTitle")}
              action={can(Perm.PERSON_WRITE) ? <ButtonLink to={`/t/${treeId}/people/new`}>{t("people.addFirst")}</ButtonLink> : undefined}
            >
              {t("people.emptyBody")}
            </EmptyState>
          )}
          {people.length > 0 && (
            <ul className="card divide-y divide-stone-100">
              {people.map((p) => (
                <li key={p.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                  <PersonAvatar name={p.display_name} sex={p.sex_at_birth} photoId={p.portrait_document_id} />
                  <div className="min-w-0">
                    <PersonLink treeId={treeId} person={p} className="text-base" />
                    <PersonIdentity person={p} className="block text-sm text-ink-muted [overflow-wrap:anywhere]" />
                    {toComplete && <ToCompleteAction treeId={treeId} person={p} />}
                    {missing && can(Perm.PERSON_WRITE) && (
                      <p>
                        <Link className="text-sm font-medium text-kumkum-800 underline" to={`/t/${treeId}/people/${p.id}?tab=${GAP_TAB[missing]}`}>
                          {t(`people.missing.add.${missing}`)}
                          <span className="sr-only">: {p.display_name}</span>
                        </Link>
                      </p>
                    )}
                  </div>
                  </div>
                  <PersonBadges person={p} exceptions />
                </li>
              ))}
            </ul>
          )}
          {list.hasNextPage && (
            <div className="mt-4 flex justify-center">
              <Button variant="secondary" onClick={() => void list.fetchNextPage()} loading={list.isFetchingNextPage}>
                {t("common.loadMore")}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

const GAPS = ["birth_date", "photo", "place", "parents"] as const satisfies readonly PeopleGap[];
/** The profile tab where each missing detail is added. */
const GAP_TAB: Record<PeopleGap, string> = { birth_date: "overview", photo: "photos", place: "overview", parents: "family" };

/** What is missing for a provisional person, and where to fix it. */
function ToCompleteAction({ treeId, person }: { treeId: string; person: PersonSummary }) {
  const { t } = useTranslation();
  const needsName = person.provisional_state === "needs_details";
  return (
    <p className="text-sm text-ink-muted">
      {t(needsName ? "people.toComplete.needsDetails" : "people.toComplete.unverified")}{" "}
      <Link className="font-medium text-kumkum-800 underline" to={`/t/${treeId}/people/${person.id}?tab=${needsName ? "overview" : "family"}`}>
        {t(needsName ? "people.toComplete.addName" : "people.toComplete.reviewEvidence")}
        <span className="sr-only">: {person.display_name}</span>
      </Link>
    </p>
  );
}

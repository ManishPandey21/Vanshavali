import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Images, Network, Sprout, UserPlus, Users } from "lucide-react";
import type { HomeOut, SideProgress } from "../../api/types";
import { useAllReminders } from "../../api/hooks/reminders";
import { useSuggestedQuestions } from "../../api/hooks/questions";
import { useFamilyHome, useStartPerson } from "../../api/hooks/home";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { daysAway, daysUntil, dateLocale } from "../../lib/daysAway";
import { formatDay, formatMoment } from "../../lib/dates";
import { photoCaption } from "../../lib/photos";
import { GreetingCardButton } from "../../components/ui/GreetingCard";
import { ButtonLink } from "../../components/ui/Button";
import { ErrorAlert } from "../../components/ui/feedback";
import { WhichOneIsYou } from "../../components/tree/WhichOneIsYou";
import { FamilyView } from "../../components/tree/FamilyView";
import { TreePersonPanel } from "../../components/tree/TreePersonPanel";
import { AllRemindersSwitch } from "../../components/reminders/AllRemindersSwitch";
import { Thumb } from "../../components/photos/PhotoGallery";
import { SuggestedQuestion } from "../../components/questions/SuggestedQuestion";

/** From this many people on, the home page suggests asking somebody who knows more (UX audit, first ten minutes). */
const ENOUGH_TO_SHARE = 7;
/** Below this many people the tree has only begun: a quiet week is not worth reporting (audit item 52). */
const YOUNG_TREE = 12;

/**
 * The family's home (ADR-0042, ADR-0050 §5): the reader's own family first, whatever its size, then
 * what happened and what is coming, and one question somebody can answer today. Counts and shortcuts
 * are the menu's job, not this page's.
 */
export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { tree, treeId, can } = useTreeCtx();
  const home = useFamilyHome(treeId);
  // asked for together with the page's news and shown together with it, so nothing moves afterwards (item 63)
  const reminders = useAllReminders(treeId);
  const questions = useSuggestedQuestions(treeId, i18n.language.startsWith("hi") ? "hi" : "en");
  const canAdd = can(Perm.PERSON_WRITE);
  const loading = home.isLoading || reminders.isLoading || (canAdd && questions.isLoading);
  const total = home.data?.people.total ?? 0;
  // the height of the family is known only once it is drawn; what stands below waits for it instead of jumping
  const [drawn, setDrawn] = useState(false);
  const onDrawn = useCallback(() => setDrawn(true), []);
  const young = total < YOUNG_TREE;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold [overflow-wrap:anywhere] text-ink">{tree.name}</h1>
          {tree.description && <p className="mt-1 max-w-prose text-base text-ink-muted">{tree.description}</p>}
          {!loading && home.data && total > 0 && (
            <p className="mt-1 text-base text-ink-muted">
              <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to={`/t/${treeId}/people`}>
                {young
                  ? t("hm.home.begun", { people: t("hm.home.people", { count: total }), generations: t("home.generations", { count: home.data.generations || 1 }) })
                  : t("familyHome.people", { count: total })}
              </Link>
            </p>
          )}
        </div>
        {!loading && total > 0 && canAdd && (
          <ButtonLink to={`/t/${treeId}/people/new`} icon={<UserPlus className="size-5" aria-hidden />}>
            {t("people.add")}
          </ButtonLink>
        )}
      </header>

      {loading ? (
        <BlocksSkeleton />
      ) : home.error || !home.data ? (
        <ErrorAlert error={home.error} />
      ) : total === 0 ? (
        <FirstLeaf canAdd={canAdd} />
      ) : (
        <>
          <MyFamily onDrawn={onDrawn} />
          {drawn && (
            <>
              <News home={home.data} young={young} />
              {total >= ENOUGH_TO_SHARE && home.data.joined.length === 0 && canAdd && <AskSomeone />}
              {canAdd && <SuggestedQuestion />}
              <RemindMe />
              <Progress sides={home.data.progress} />
            </>
          )}
        </>
      )}
      {!loading && tree.public_mode === "DECEASED_ONLY" && (
        <p>
          <Link to={`/p/${tree.slug}`} className="text-kumkum-800 underline">
            {t("dashboard.publicPage")}
          </Link>
        </p>
      )}
    </div>
  );
}

function BlocksSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" className="space-y-6">
      <span className="sr-only">{t("common.loading")}</span>
      <div aria-hidden className="skeleton h-72" />
      <div aria-hidden className="skeleton h-44" />
      <div aria-hidden className="skeleton h-32" />
    </div>
  );
}

/** An empty tree: one invitation to plant the first name, instead of a row of zeros. */
function FirstLeaf({ canAdd }: { canAdd: boolean }) {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  return (
    <section aria-labelledby="home-empty" className="card flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-leaf-50 text-leaf-700">
        <Sprout className="size-7" aria-hidden />
      </span>
      <h2 id="home-empty" className="font-display text-2xl font-semibold">
        {t(canAdd ? "home.emptyTitle" : "hm.home.emptyViewerTitle")}
      </h2>
      <p className="max-w-md text-base text-ink-muted">{t(canAdd ? "home.emptyBody" : "hm.home.emptyViewer")}</p>
      {canAdd && (
        <ButtonLink to={`/t/${treeId}/people/new`} icon={<UserPlus className="size-5" aria-hidden />}>
          {t("home.addFirst")}
        </ButtonLink>
      )}
    </section>
  );
}

/** What has happened and what is coming: "This week" says this week only (audit polish). */
function News({ home, young }: { home: HomeOut; young: boolean }) {
  const { t, i18n } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const soon = home.next_dates.filter((d) => d.days_until <= 7);
  const later = home.next_dates.filter((d) => d.days_until > 7);
  const quiet = home.next_dates.length === 0 && home.new_photos.length === 0 && home.joined.length === 0;
  if (quiet && young) return null; // nothing to report about a tree that has just begun
  const calendar = { to: `/t/${treeId}/calendar`, label: t("familyHome.calendar") };
  return (
    <section aria-labelledby="home-news" className="card p-5">
      <h2 id="home-news" className="font-display text-2xl font-semibold">
        {t("familyHome.week")}
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        {soon.length > 0 && (
          <Block title={t("hm.home.thisWeek")} more={calendar}>
            <Dates dates={soon} />
          </Block>
        )}
        {later.length > 0 && (
          <Block title={t("familyHome.nextDates")} more={soon.length ? undefined : calendar}>
            <Dates dates={later} />
          </Block>
        )}
        {home.new_photos.length > 0 && (
          <Block title={t("familyHome.newPhotos")} more={{ to: `/t/${treeId}/memories`, label: t("familyHome.allPhotos") }}>
            <ul className="grid grid-cols-4 gap-2">
              {home.new_photos.map((p) => (
                <li key={p.document_id}>
                  <Link to={`/t/${treeId}/documents/${p.document_id}`} className="block overflow-hidden rounded-lg" aria-label={photoCaption(p.title) || t("familyHome.photo")}>
                    <Thumb documentId={p.document_id} />
                  </Link>
                </li>
              ))}
            </ul>
          </Block>
        )}
        {home.joined.length > 0 && (
          <Block title={t("familyHome.joined")}>
            <ul className="space-y-2 text-base">
              {home.joined.map((m, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Users className="size-5 shrink-0 text-leaf-700" aria-hidden />
                  <span>
                    <strong className="font-semibold">{m.display_name}</strong> <span className="text-ink-muted">{formatMoment(m.joined_at, i18n.language)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Block>
        )}
        {quiet && (
          <div className="text-base">
            <p className="text-ink-muted">{t(can(Perm.DOCUMENT_UPLOAD) ? "familyHome.quiet" : "hm.home.quietViewer")}</p>
            {can(Perm.DOCUMENT_UPLOAD) && (
              <ButtonLink variant="secondary" className="mt-3" to={`/t/${treeId}/memories`} icon={<Images className="size-5" aria-hidden />}>
                {t("familyHome.addPhoto")}
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Dates({ dates }: { dates: HomeOut["next_dates"] }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  return (
    <ul className="space-y-3">
      {dates.map((d, i) => (
        <li key={i} className="flex flex-wrap items-center gap-3">
          <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-lg bg-haldi-100 text-center leading-tight">
            <span className="text-lg font-bold">{Number(d.date.slice(8))}</span>
            <span className="-mt-2 text-xs">{new Date(`${d.date}T00:00`).toLocaleDateString(dateLocale(i18n.language), { month: "short" })}</span>
          </span>
          <Link to={`/t/${treeId}/people/${d.person_id}`} className="min-w-0 flex-1 basis-40 text-base">
            <span className="block font-semibold text-kumkum-800 underline-offset-4 hover:underline">
              {t(`familyHome.date.${d.kind}`, { name: new Intl.ListFormat(i18n.language).format(d.names) })}
            </span>
            <span className="block text-ink-muted">
              {daysAway(t, daysUntil(d.date))} · {formatDay(d.date, i18n.language)}
              {d.years ? ` · ${t("familyHome.years", { count: d.years })}` : ""}
            </span>
          </Link>
          {d.days_until <= 7 && (
            <span className="ml-auto shrink-0">
              <GreetingCardButton kind={d.kind} names={new Intl.ListFormat(i18n.language).format(d.names)} />
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Block({ title, more, children }: { title: string; more?: { to: string; label: string }; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold">{title}</h3>
        {more && (
          <Link to={more.to} className="inline-flex min-h-11 items-center shrink-0 text-kumkum-800 underline underline-offset-4">
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </div>
  );
}

/** One switch for all birthdays and barsi, until the reader has turned it on (UX audit C9). */
function RemindMe() {
  const { treeId } = useTreeCtx();
  const all = useAllReminders(treeId);
  const [wasOff, setWasOff] = useState(false);
  if (all.data && !all.data.on && !wasOff) setWasOff(true);
  return wasOff ? <AllRemindersSwitch treeId={treeId} /> : null;
}

/** After the seventh person: the tree is worth showing, and somebody else knows the rest. */
function AskSomeone() {
  const { t } = useTranslation();
  const { treeId } = useTreeCtx();
  return (
    <section aria-labelledby="ask-someone" className="card flex flex-col gap-3 border-leaf-700/30 bg-leaf-50 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 id="ask-someone" className="font-display text-xl font-semibold">
          {t("familyHome.askTitle")}
        </h2>
        <p className="mt-1 text-base">{t("familyHome.askBody")}</p>
      </div>
      <ButtonLink to={`/t/${treeId}/invite`} className="shrink-0">
        {t("familyHome.askAction")}
      </ButtonLink>
    </section>
  );
}

/** "Your father's side: 3 of 4 great-grandparents named." No points, no percentages. */
function Progress({ sides }: { sides: readonly SideProgress[] }) {
  const { t } = useTranslation();
  const { tree, treeId } = useTreeCtx();
  if (!sides.length || !tree.my_linked_person_id) return null;
  return (
    <section aria-labelledby="home-progress" className="card p-5">
      <h2 id="home-progress" className="font-display text-xl font-semibold">
        {t("familyHome.progressTitle")}
      </h2>
      <ul className="mt-3 grid gap-4 sm:grid-cols-2">
        {sides.map((s) => (
          <li key={s.side}>
            <p className="text-base">{s.generation === 1 ? t(`familyHome.progress.${s.side}.1`) : t(`familyHome.progress.${s.side}.${s.generation}`, { named: s.named, of: s.of })}</p>
            <span className="mt-2 flex gap-1" aria-hidden>
              {Array.from({ length: s.of }, (_, i) => (
                <span key={i} className={`h-2.5 flex-1 rounded-full ${i < s.named ? "bg-leaf-700" : "border border-stone-400 bg-white"}`} />
              ))}
            </span>
          </li>
        ))}
      </ul>
      <Link className="mt-3 inline-flex min-h-11 items-center text-kumkum-800 underline underline-offset-4" to={`/t/${treeId}/tree/${tree.my_linked_person_id}?dir=ancestors`}>
        {t("familyHome.seeAncestors")}
      </Link>
    </section>
  );
}

/** The reader's own close family with their photos; or, until they say who they are, the elder's. */
function MyFamily({ onDrawn }: { onDrawn: () => void }) {
  const { t } = useTranslation();
  const { tree, treeId } = useTreeCtx();
  const mine = tree.my_linked_person_id;
  // the same person the Tree page opens on (ADR-0050), so both pages show the same family
  const start = useStartPerson(treeId, !mine);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const root = focus ?? mine ?? start.data?.person?.id;
  const nobody = !root && !start.isLoading;
  useEffect(() => {
    if (nobody) onDrawn();
  }, [nobody, onDrawn]);
  if (!root) return start.isLoading ? <div className="skeleton h-96" aria-hidden /> : null;
  return (
    <section aria-labelledby="home-family">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        {/* on a phone small enough to share its row with the button in any font, so nothing moves when the font arrives */}
        <h2 id="home-family" className="font-display text-xl font-semibold sm:text-2xl">
          {t(mine ? "familyHome.myFamily" : "familyHome.family")}
        </h2>
        <ButtonLink variant="secondary" to={`/t/${treeId}/tree/${root}?dir=complete`} icon={<Network className="size-5" aria-hidden />}>
          {t("everyday.completeTree")}
        </ButtonLink>
      </div>
      {!mine && (
        <div className="mb-3 empty:hidden">
          <WhichOneIsYou />
        </div>
      )}
      <div className="min-h-96">
        <FamilyView focusId={root} lineage={NO_LINEAGE} selectedId={selected} onSelect={setSelected} onDrawn={onDrawn} />
      </div>
      {selected && (
        <TreePersonPanel
          sheet
          personId={selected}
          isFocus={selected === root}
          onSelect={setSelected}
          onCentre={(id) => {
            setFocus(id);
            setSelected(null);
          }}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}
const NO_LINEAGE: never[] = [];

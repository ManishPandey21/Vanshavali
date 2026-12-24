import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Images, Network, Sprout, UserPlus, Users } from "lucide-react";
import type { HomeOut, SideProgress } from "../../api/types";
import { useAllReminders } from "../../api/hooks/reminders";
import { useFamilyHome } from "../../api/hooks/home";
import { useFamilyApex } from "../../lib/apex";
import { useTreeCtx } from "../../lib/tree-context";
import { Perm } from "../../lib/permissions";
import { daysAway, daysUntil, dateLocale } from "../../lib/daysAway";
import { formatDay, formatMoment } from "../../lib/dates";
import { photoCaption } from "../../lib/photos";
import { GreetingCardButton } from "../../components/ui/GreetingCard";
import { ButtonLink } from "../../components/ui/Button";
import { ErrorAlert, Spinner } from "../../components/ui/feedback";
import { FamilyView } from "../../components/tree/FamilyView";
import { TreePersonPanel } from "../../components/tree/TreePersonPanel";
import { Dialog } from "../../components/ui/Dialog";
import { AllRemindersSwitch } from "../../components/reminders/AllRemindersSwitch";
import { Thumb } from "../../components/photos/PhotoGallery";
import { SuggestedQuestion } from "../../components/questions/SuggestedQuestion";

/** From this many people on, the home page suggests asking somebody who knows more (UX audit, first ten minutes). */
const ENOUGH_TO_SHARE = 7;

/**
 * The family's home (ADR-0042): what happened and what is coming, one question somebody can answer
 * today, then the reader's own family. Counts and shortcuts are the menu's job, not this page's.
 */
export function DashboardPage() {
  const { t } = useTranslation();
  const { tree, treeId, can } = useTreeCtx();
  const home = useFamilyHome(treeId);
  const total = home.data?.people.total ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold text-ink">{tree.name}</h1>
          {tree.description && <p className="mt-1 text-base text-ink-muted">{tree.description}</p>}
          {home.data && total > 0 && (
            <p className="mt-1 text-base text-ink-muted">
              <Link className="underline underline-offset-4" to={`/t/${treeId}/people`}>
                {t("familyHome.people", { count: total })}
              </Link>
            </p>
          )}
        </div>
        {total > 0 && can(Perm.PERSON_WRITE) && (
          <ButtonLink to={`/t/${treeId}/people/new`} icon={<UserPlus className="size-5" aria-hidden />}>
            {t("people.add")}
          </ButtonLink>
        )}
      </header>

      {home.isLoading ? (
        <Spinner />
      ) : home.error || !home.data ? (
        <ErrorAlert error={home.error} />
      ) : total === 0 ? (
        <FirstLeaf canAdd={can(Perm.PERSON_WRITE)} />
      ) : (
        <>
          <ThisWeek home={home.data} />
          {total >= ENOUGH_TO_SHARE && home.data.joined.length === 0 && can(Perm.PERSON_WRITE) && <AskSomeone />}
          {can(Perm.PERSON_WRITE) && <SuggestedQuestion />}
          <RemindMe />
          <Progress sides={home.data.progress} />
          <MyFamily />
        </>
      )}
      {tree.public_mode === "DECEASED_ONLY" && (
        <p>
          <Link to={`/p/${tree.slug}`} className="text-kumkum-800 underline">
            {t("dashboard.publicPage")}
          </Link>
        </p>
      )}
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
        {t("home.emptyTitle")}
      </h2>
      <p className="max-w-md text-base text-ink-muted">{t("home.emptyBody")}</p>
      {canAdd && (
        <ButtonLink to={`/t/${treeId}/people/new`} icon={<UserPlus className="size-5" aria-hidden />}>
          {t("home.addFirst")}
        </ButtonLink>
      )}
    </section>
  );
}

function ThisWeek({ home }: { home: HomeOut }) {
  const { t, i18n } = useTranslation();
  const { treeId, can } = useTreeCtx();
  const showDates = home.next_dates.length > 0;
  const quiet = !showDates && home.new_photos.length === 0 && home.joined.length === 0;
  return (
    <section aria-labelledby="this-week" className="card p-5">
      <h2 id="this-week" className="font-display text-2xl font-semibold">
        {t("familyHome.week")}
      </h2>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        {showDates && (
          <Block title={t("familyHome.nextDates")} more={{ to: `/t/${treeId}/calendar`, label: t("familyHome.calendar") }}>
            <ul className="space-y-3">
              {home.next_dates.map((d, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-lg bg-haldi-100 text-center leading-tight">
                    <span className="text-lg font-bold">{Number(d.date.slice(8))}</span>
                    <span className="-mt-2 text-xs">{new Date(`${d.date}T00:00`).toLocaleDateString(dateLocale(i18n.language), { month: "short" })}</span>
                  </span>
                  <Link to={`/t/${treeId}/people/${d.person_id}`} className="min-w-0 text-base">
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
            <p className="text-ink-muted">{t("familyHome.quiet")}</p>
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
function MyFamily() {
  const { t } = useTranslation();
  const { tree, treeId } = useTreeCtx();
  const mine = tree.my_linked_person_id;
  const apex = useFamilyApex(treeId, mine);
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const root = focus ?? mine ?? apex.apexId;
  if (!root) return apex.isLoading ? <Spinner /> : null;
  return (
    <section aria-labelledby="home-family">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="home-family" className="font-display text-2xl font-semibold">
          {t(mine ? "familyHome.myFamily" : "familyHome.family")}
        </h2>
        <ButtonLink variant="secondary" to={`/t/${treeId}/tree/${root}?dir=complete`} icon={<Network className="size-5" aria-hidden />}>
          {t("everyday.completeTree")}
        </ButtonLink>
      </div>
      {!mine && (
        <p className="mb-3 rounded-lg bg-haldi-100 px-4 py-3 text-base">
          {t("familyHome.whoAreYou")}{" "}
          <Link className="font-medium underline underline-offset-4" to={`/t/${treeId}/people`}>
            {t("familyHome.findMe")}
          </Link>
        </p>
      )}
      <FamilyView focusId={root} lineage={NO_LINEAGE} selectedId={selected} onSelect={setSelected} />
      <Dialog open={!!selected} onClose={() => setSelected(null)} title={t("familyHome.person")}>
        {selected && (
          <TreePersonPanel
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
      </Dialog>
    </section>
  );
}
const NO_LINEAGE: never[] = [];

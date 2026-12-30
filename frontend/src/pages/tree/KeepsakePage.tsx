import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BookOpen, Frame, Printer } from "lucide-react";
import type { GenealogicalDate, PersonSummary } from "../../api/types";
import { useStartPerson } from "../../api/hooks/home";
import { useGraph, usePerson } from "../../api/hooks/people";
import { POSTER_FRAMES, POSTER_ROOM, designSlots, isFan, posterGenerations, type PosterDesign, type PosterFrame } from "../../lib/cards";
import { fanPlan } from "../../lib/colourFan";
import { formatDate, formatDay } from "../../lib/dates";
import { familyBook, type BookEntry } from "../../lib/familyBook";
import { goTo } from "../../lib/motion";
import { nameList } from "../../lib/story";
import { useTreeCtx } from "../../lib/tree-context";
import { DesignPicker, DesignSelect, EditionPicker, type Edition } from "../../components/keepsake/DesignPicker";
import { PaintedBook } from "../../components/keepsake/PaintedBook";
import { PersonPicker } from "../../components/pickers";
import { PersonAvatar } from "../../components/person/PersonAvatar";
import { Button } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, PageHeader, Spinner } from "../../components/ui/feedback";
import { Field, Select } from "../../components/ui/form";
import { SharePicture } from "../../components/ui/SharePicture";

const NO_LINEAGE: never[] = [];

/**
 * Something to hold: a framed vanshavali in several designs, and a family book in three editions, printed at home or at
 * a print shop (UX audit, feature 9). Both show living people by name only.
 */
export function KeepsakePage() {
  const { t } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const me = usePerson(treeId, tree.my_linked_person_id ?? undefined);
  // without a linked profile, start with the person whose sheet is the fullest
  const start = useStartPerson(treeId, !tree.my_linked_person_id, true);
  const [picked, setPicked] = useState<PersonSummary | null | undefined>(undefined);
  const person = picked === undefined ? (me.data ?? start.data?.person ?? null) : picked;
  const [poster, setPoster] = useState(false);
  const [book, setBook] = useState(0); // counts the presses, so asking again leads to the book again
  const [design, setDesign] = useState<PosterDesign>("heirloom");
  const [edition, setEdition] = useState<Edition>("ivory");
  const [frame, setFrame] = useState<PosterFrame>("teak");
  const up = useGraph(treeId, poster && person ? person.id : "", "ancestors", Math.max(...Object.values(POSTER_ROOM)), NO_LINEAGE);
  const slots = poster && person && up.data && !up.isPlaceholderData ? designSlots(design, up.data, t("cards.someone")) : null;
  const plan = slots && isFan(design) ? fanPlan(design, slots) : null;
  const posterTitle = person && slots ? t("cards.posterTitle", { count: posterGenerations(slots.length), name: person.display_name }) : "";
  return (
    <div className="space-y-6">
      <div className="no-print space-y-6">
        <PageHeader title={t("keepsake.title")} subtitle={t("keepsake.subtitle")} />
        <div className="max-w-md">
          <PersonPicker treeId={treeId} label={t("keepsake.startWith")} value={person} onChange={setPicked} />
          {!person && !me.isLoading && !start.isLoading && (
            <p id="ks-choose" className="mt-2 text-base">
              {t("chart.keepsakeChoose")}
            </p>
          )}
        </div>
        <div className="grid gap-4">
          <section className="card flex flex-col gap-3 p-5" aria-labelledby="ks-poster">
            <Frame className="size-8 text-kumkum-700" aria-hidden />
            <h2 id="ks-poster" className="font-display text-xl font-semibold">
              {t("keepsake.poster")}
            </h2>
            <p className="text-base text-ink-muted">{t("keepsake.posterHint")}</p>
            <DesignPicker value={design} onChange={setDesign} />
            <Button className="mt-auto" disabled={!person} aria-describedby={person ? undefined : "ks-choose"} loading={poster && up.isLoading} onClick={() => setPoster(true)}>
              {t("keepsake.makePoster")}
            </Button>
            <ErrorAlert error={up.error} />
          </section>
          <section className="card flex flex-col gap-3 p-5" aria-labelledby="ks-book">
            <BookOpen className="size-8 text-kumkum-700" aria-hidden />
            <h2 id="ks-book" className="font-display text-xl font-semibold">
              {t("keepsake.book")}
            </h2>
            <p className="text-base text-ink-muted">{t("keepsake.bookHint")}</p>
            <EditionPicker value={edition} onChange={setEdition} />
            <Button disabled={!person} aria-describedby={person ? undefined : "ks-choose"} onClick={() => setBook(book + 1)}>
              {t("keepsake.makeBook")}
            </Button>
          </section>
        </div>
        <p className="text-base text-ink-muted">
          {t("keepsake.video")}{" "}
          <Link to={`/t/${treeId}/visualizations`} className="text-kumkum-800 underline">
            {t("nav.visualizations")}
          </Link>
        </p>
      </div>
      {slots && (
        <SharePicture
          title={t("keepsake.poster")}
          alt={posterTitle}
          fileName={`vanshavali-${design}`}
          card={{ kind: "poster", title: tree.name, subtitle: posterTitle, blank: t("cards.blank"), slots, design, frame, fan: plan ? { rings: plan.rings, brand: t("keepsake.bookPage.brand"), lines: plan.lines.map((l) => ({ label: t(`keepsake.beyond.${l.as}`, { name: l.of }), steps: l.steps })) } : undefined }}
          saveHint={t("keepsake.saveHint")}
          onClose={() => setPoster(false)}
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <DesignSelect value={design} onChange={setDesign} />
            <Field label={t("keepsake.frame")} hint={t("keepsake.frameHint")}>
              {(p) => (
                <Select {...p} value={frame} onChange={(e) => setFrame(e.target.value as PosterFrame)}>
                  {POSTER_FRAMES.map((f) => (
                    <option key={f} value={f}>
                      {t(`keepsake.frames.${f}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {design !== "wall" && !isFan(design) && slots.length > 31 && <p className="mb-3 text-base">{t("keepsake.largeSheet")}</p>}
        </SharePicture>
      )}
      {book > 0 && person && <BookSection person={person} asked={book} edition={edition} />}
    </div>
  );
}

/** The book below the buttons. On a phone it starts under the fold, so making it leads there. */
function BookSection({ person, asked, edition }: { person: PersonSummary; asked: number; edition: Edition }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => goTo(heading.current), [asked]);
  return (
    // tall from the start, so the heading can come to the top while the book is still loading
    <section aria-labelledby="ks-book-made" className="min-h-[80vh] space-y-4 print:min-h-0">
      <h2 id="ks-book-made" ref={heading} tabIndex={-1} className="no-print scroll-mt-24 font-display text-2xl font-semibold outline-none">
        {t("keepsake.yourBook")}
      </h2>
      <Book person={person} edition={edition} />
    </section>
  );
}

function Book({ person, edition }: { person: PersonSummary; edition: Edition }) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const whole = useGraph(treeId, person.id, "complete", 25, NO_LINEAGE);
  if (whole.isLoading) return <Spinner />;
  if (!whole.data) return <ErrorAlert error={whole.error} />;
  const chapters = familyBook(whole.data);
  const count = chapters.reduce((n, c) => n + c.entries.length, 0);
  if (!count) return <EmptyState title={t("keepsake.empty")} />;
  if (edition !== "simple")
    return (
      <div className="space-y-4">
        <div className="card no-print space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-base text-ink-muted">{t("keepsake.preview", { count })}</p>
            <Button icon={<Printer className="size-5" aria-hidden />} onClick={() => window.print()}>
              {t("keepsake.print")}
            </Button>
          </div>
          <p className="text-base text-ink-muted">{t("keepsake.printHint")}</p>
          {whole.data.truncated && <p className="text-base">{t("keepsake.truncated")}</p>}
        </div>
        <PaintedBook graph={whole.data} chapters={chapters} edition={edition} title={tree.name} />
      </div>
    );
  return (
    <article className="family-book mx-auto max-w-3xl space-y-8 rounded-xl border border-stone-200 bg-white p-6 sm:p-10" aria-label={t("keepsake.book")}>
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <p className="text-base text-ink-muted">{t("keepsake.preview", { count })}</p>
        <Button icon={<Printer className="size-5" aria-hidden />} onClick={() => window.print()}>
          {t("keepsake.print")}
        </Button>
      </div>
      {whole.data.truncated && <p className="no-print text-base">{t("keepsake.truncated")}</p>}
      <header className="book-cover border-4 border-double border-gold px-6 py-16 text-center">
        <p className="text-lg text-ink-muted">{t("keepsake.coverKicker")}</p>
        <h2 className="mt-4 font-display text-4xl font-bold text-kumkum-800">{tree.name}</h2>
        <p className="mt-6 text-lg">{t("keepsake.coverCount", { people: count, generations: chapters.length })}</p>
        <p className="mt-2 text-base text-ink-muted">{formatDay(new Date().toLocaleDateString("en-CA"), i18n.language)}</p>
      </header>
      {chapters.map((c) => (
        <section key={c.generation} className="book-chapter" aria-labelledby={`gen-${c.generation}`}>
          <h3 id={`gen-${c.generation}`} className="border-b-2 border-gold pb-2 font-display text-2xl font-semibold">
            {t("keepsake.generation", { n: c.generation })}
          </h3>
          <ul className="divide-y divide-stone-200">
            {c.entries.map((e) => (
              <Entry key={e.person.id} entry={e} />
            ))}
          </ul>
        </section>
      ))}
      <p className="text-center text-sm text-ink-muted">{t("keepsake.privacy")}</p>
    </article>
  );
}

function Entry({ entry: { person: p, parents, partners, children } }: { entry: BookEntry }) {
  const { t, i18n } = useTranslation();
  const list = (names: string[]) => nameList(names, i18n.language);
  const day = (d: unknown) => formatDate(d as GenealogicalDate, t, i18n.language);
  const dates = p.profile_status === "deceased" ? [p.birth_date && t("keepsake.born", { date: day(p.birth_date) }), p.death_date && t("keepsake.died", { date: day(p.death_date) })].filter(Boolean).join(" · ") : "";
  return (
    <li className="book-entry flex gap-4 py-4">
      <PersonAvatar name={p.display_name} photoId={p.portrait_document_id} size="lg" print />
      <div className="min-w-0 text-base">
        <p className="font-display text-lg font-semibold">{p.display_name}</p>
        {dates && <p className="text-ink-muted">{dates}</p>}
        {parents.length > 0 && <p>{t("keepsake.childOf", { names: list(parents) })}</p>}
        {partners.length > 0 && <p>{t("keepsake.marriedTo", { names: list(partners) })}</p>}
        {children.length > 0 && <p>{t("keepsake.parentOf", { names: list(children) })}</p>}
      </div>
    </li>
  );
}

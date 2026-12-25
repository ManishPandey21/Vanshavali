import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Lock, Plus, Sprout, X } from "lucide-react";
import { buttonClass } from "../../components/ui/Button";
import { PRIMARY } from "../public/buttons";
import { EMPTY_DRAFT, clearDraft, loadDraft, saveDraft, splitFullName, type TreeDraft } from "../../lib/treeDraft";

/**
 * "Plant your tree": the landing page's try-before-you-sign-up builder. A visitor types four
 * names and watches three generations take root, then carries the sketch into sign-up and the
 * onboarding flow, which pre-fills it. The names stay in this browser for 48 hours (see lib/treeDraft.ts);
 * nothing reaches the server until the family-data statement is confirmed. On a phone the little tree
 * stays pinned above the field being typed in, and tapping a box in it goes to that field.
 */

type Role = keyof TreeDraft;
const ROLES: Role[] = ["self", "father", "mother", "grandfather"];
/** The Hindi kinship word beside each English label. A Hindi page says it once. */
const KIN_HI: Record<Role, string> = { self: "स्वयं", father: "पिता", mother: "माता", grandfather: "दादा" };

export function TreePlanter({ signedIn }: { signedIn: boolean }) {
  const { t, i18n } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  const [draft, setDraft] = useState<TreeDraft>(() => loadDraft() ?? EMPTY_DRAFT);
  const uid = useId();
  const inputs = useRef<Partial<Record<Role, HTMLInputElement | null>>>({});

  useEffect(() => saveDraft(draft), [draft]);

  const surname = splitFullName(draft.self).surname;
  const named = ROLES.filter((r) => draft[r].trim()).length;
  const generations = (draft.self.trim() ? 1 : 0) + (draft.father.trim() || draft.mother.trim() ? 1 : 0) + (draft.grandfather.trim() ? 1 : 0);
  const status = named === 0 ? "empty" : named === ROLES.length ? "complete" : "started";
  const set = (r: Role) => (v: string) => setDraft((d) => ({ ...d, [r]: v }));
  const card = (r: Role) => <Card kin={r} name={draft[r]} hindi={hindi} highlight={r === "self"} onPick={() => inputs.current[r]?.focus()} />;
  const panel = "bg-white bg-[radial-gradient(circle,rgba(107,90,74,0.12)_1px,transparent_1px)] bg-[length:18px_18px] lg:col-start-2 lg:border-l lg:border-cocoa/10";

  return (
    <div className="rounded-2xl border border-cocoa/10 bg-cream shadow-xl shadow-cocoa/15 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:grid-rows-[auto_1fr_auto]">
      <div className="p-5 pb-4 sm:p-8 sm:pb-5 lg:col-start-1 lg:row-start-1">
        <p className="flex items-center gap-2 text-base font-semibold text-leaf-700">
          <Sprout className="size-4" aria-hidden />
          {t("landing.plant.kicker")}
        </p>
        <h2 id={`${uid}-title`} className="mt-2 font-display text-3xl leading-[1.2] font-bold text-balance sm:text-4xl">
          {t("landing.plant.titleA")} <span className="text-rust">{t("landing.plant.titleEm")}</span>
        </h2>
        <p className="mt-3 text-base leading-relaxed text-umber">{t("landing.plant.lead")}</p>
      </div>

      {/* ------------------------------------------------ the live tree */}
      <div className={`${panel} sticky top-[3.8rem] z-10 flex flex-col border-y border-cocoa/10 px-3 py-3 shadow-md sm:px-8 lg:static lg:row-span-2 lg:row-start-1 lg:rounded-tr-2xl lg:border-y-0 lg:p-8 lg:shadow-none`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 max-lg:hidden">
          <p className="font-display text-xl font-bold break-words text-cocoa">{surname ? t("landing.plant.treeTitle", { surname }) : t("landing.plant.treeTitleEmpty")}</p>
          <p className="text-sm text-umber tabular-nums">
            {t("landing.plant.named", { n: named, total: ROLES.length })} · {t("landing.plant.generations", { count: generations })}
          </p>
        </div>
        <ol className="flex flex-1 flex-col items-center justify-center lg:mt-6" aria-label={t("landing.plant.previewLabel")}>
          <Generation>{card("grandfather")}</Generation>
          <Stem on={!!draft.grandfather.trim() && !!draft.father.trim()} />
          <Generation>
            {card("father")}
            <span
              className={`h-1.5 w-5 shrink-0 self-center border-y-2 transition-colors duration-500 sm:w-10 ${draft.father.trim() && draft.mother.trim() ? "border-rust" : "border-dashed border-cocoa/30"}`}
              aria-hidden
            />
            {card("mother")}
          </Generation>
          <Stem on={!!draft.self.trim() && !!(draft.father.trim() || draft.mother.trim())} />
          <Generation>{card("self")}</Generation>
        </ol>
      </div>

      {/* ------------------------------------------------ the four names */}
      <form className="grid content-start gap-3 p-5 sm:px-8 lg:col-start-1 lg:row-span-2 lg:row-start-2 lg:pt-1 lg:pb-8" onSubmit={(e) => e.preventDefault()} aria-labelledby={`${uid}-title`}>
        {ROLES.map((r) => (
          <div key={r}>
            <label htmlFor={`${uid}-${r}`} className="label flex items-baseline justify-between gap-2">
              {t(`landing.plant.fields.${r}`)}
              {!hindi && (
                <span className="text-sm font-normal text-umber" lang="hi">
                  {KIN_HI[r]}
                </span>
              )}
            </label>
            <input
              ref={(el) => {
                inputs.current[r] = el;
              }}
              id={`${uid}-${r}`}
              value={draft[r]}
              onChange={(e) => set(r)(e.target.value)}
              maxLength={120}
              autoComplete={r === "self" ? "name" : "off"}
              placeholder={
                r === "self" || !surname ? t(`landing.plant.placeholders.${r}`, { surname: "" }).trim() : t(`landing.plant.placeholders.${r}`, { surname })
              }
              // the pinned tree covers the top of a phone's screen: scroll a focused field clear of it
              className="input placeholder:text-umber max-lg:scroll-mt-80"
            />
          </div>
        ))}
      </form>

      <div className={`${panel} flex flex-col items-center gap-3 rounded-b-2xl px-5 pt-5 pb-6 max-lg:border-t max-lg:border-cocoa/10 sm:px-8 lg:row-start-3 lg:rounded-bl-none lg:pt-0 lg:pb-8`}>
        <p className="text-center text-base text-umber" aria-live="polite">
          {t(`landing.plant.status.${status}`, { surname: surname || t("landing.plant.yourFamily") })}
        </p>
        <Link to={signedIn ? "/welcome" : "/register"} className={`${PRIMARY} max-sm:w-full`}>
          {signedIn ? t("landing.plant.ctaSignedIn") : t("landing.plant.cta")}
          <ArrowRight className="size-5 shrink-0" aria-hidden />
        </Link>
        <p className="flex max-w-sm items-start gap-2 text-sm text-umber">
          <Lock className="mt-0.5 size-4 shrink-0 text-rust" aria-hidden />
          <span>{t("landing.plant.note")}</span>
        </p>
        {named > 0 && (
          <button
            type="button"
            onClick={() => {
              clearDraft();
              setDraft(EMPTY_DRAFT);
            }}
            className={buttonClass("ghost")}
          >
            <X className="size-4" aria-hidden />
            {t("landing.plant.clear")}
          </button>
        )}
      </div>
    </div>
  );
}

function Generation({ children }: { children: ReactNode }) {
  return <li className="flex w-full items-stretch justify-center">{children}</li>;
}

function Stem({ on }: { on: boolean }) {
  return (
    <li aria-hidden className="flex h-3 justify-center lg:h-8">
      <span className={`w-0.5 transition-colors duration-500 ${on ? "bg-rust" : "bg-cocoa/20"}`} />
    </li>
  );
}

/**
 * One box of the little tree. It is a shortcut to the field below or beside it (audit item 24); the
 * field itself has its own label, so the box is left out of the keyboard's order instead of making
 * people tab through everything twice.
 */
function Card({ kin, name, hindi, highlight, onPick }: { kin: Role; name: string; hindi: boolean; highlight: boolean; onPick: () => void }) {
  const { t } = useTranslation();
  const filled = name.trim() !== "";
  const roleLabel = t(`landing.plant.roles.${kin}`);
  return (
    <button
      type="button"
      tabIndex={-1}
      onClick={onPick}
      className={`flex min-h-11 w-full min-w-0 flex-col justify-center rounded-lg px-3 py-1.5 text-left transition-colors duration-500 lg:min-h-[4.5rem] lg:max-w-[12rem] max-lg:max-w-[11rem] ${
        filled
          ? highlight
            ? "border-2 border-rust bg-kumkum-50 shadow-sm"
            : "border border-stone-400 bg-white shadow-sm"
          : "border border-dashed border-stone-500 bg-white hover:border-rust hover:bg-kumkum-50"
      }`}
    >
      {filled ? (
        <>
          <span className="w-full font-display text-base leading-tight font-bold [overflow-wrap:anywhere] text-cocoa lg:text-lg">{name}</span>
          <span className="text-sm leading-tight text-umber">
            {roleLabel}
            {!hindi && (
              <>
                {" "}
                · <span lang="hi">{KIN_HI[kin]}</span>
              </>
            )}
          </span>
        </>
      ) : (
        <span className="inline-flex items-center gap-1.5 text-base font-medium text-rust">
          <Plus className="size-4" aria-hidden />
          {roleLabel}
        </span>
      )}
    </button>
  );
}

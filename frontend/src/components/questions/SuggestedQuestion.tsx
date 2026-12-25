import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { useSuggestedQuestions } from "../../api/hooks/questions";
import type { QuestionKind, QuestionSuggestion } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { Button, ButtonLink } from "../ui/Button";
import { AskRelativeDialog } from "./AskRelativeDialog";
import { firstName, kinPhrase, kinWord, questionText } from "./wording";

const sentenceCase = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
const idOf = (s: QuestionSuggestion) => `${s.person.id}:${s.kind}`;
const store = (treeId: string) => `vsh_ask_skip:${treeId}`;

function readSkipped(treeId: string): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(store(treeId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeSkipped(treeId: string, ids: string[]) {
  try {
    localStorage.setItem(store(treeId), JSON.stringify(ids.slice(-200)));
  } catch {
    /* storage may be unavailable (private mode): the skip lasts until the page closes */
  }
}

const TAB: Partial<Record<QuestionKind, string>> = {
  birth_date: "events",
  birth_place: "events",
  death_date: "events",
  father_name: "family",
  mother_name: "family",
  spouse_name: "family",
  native_village: "heritage",
};
/** Where the user can write the answer themselves. */
export function questionEditHref(treeId: string, personId: string, kind: QuestionKind): string {
  const tab = TAB[kind];
  return `/t/${treeId}/people/${personId}${tab ? `?tab=${tab}` : ""}`;
}

/** One useful missing fact at a time, nearest family first. Renders nothing when there is nothing to ask. */
export function SuggestedQuestion({ editHref = questionEditHref }: { editHref?: typeof questionEditHref }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const lang = i18n.language.startsWith("hi") ? "hi" : "en";
  const list = useSuggestedQuestions(treeId, lang);
  const [skipped, setSkipped] = useState(() => readSkipped(treeId));
  // kept apart from the list: once asked, the question leaves the list while its message is still open
  const [asking, setAsking] = useState<QuestionSuggestion | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const all = list.data ?? [];
  const s = all.find((x) => !skipped.includes(idOf(x)));

  const change = (ids: string[]) => {
    setSkipped(ids);
    writeSkipped(treeId, ids);
    requestAnimationFrame(() => heading.current?.focus());
  };
  const recipientName = (x: QuestionSuggestion) =>
    x.suggested_recipient ? (kinWord(x.recipient_relationship, lang) ?? firstName(x.suggested_recipient.display_name)) : null;

  const who = s?.suggested_recipient ? (kinPhrase(s.recipient_relationship, lang) ?? firstName(s.suggested_recipient.display_name)) : null;
  const label = s ? (kinPhrase(s.relationship, lang) ?? firstName(s.person.display_name)) : "";
  return (
    <>
      {s ? (
        <section className="card p-5" aria-labelledby="suggested-question">
          <p className="text-base text-ink-muted">{t("askRelative.suggest.eyebrow")}</p>
          <h2 id="suggested-question" ref={heading} tabIndex={-1} className="mt-1 font-display text-2xl leading-snug font-semibold break-words focus:outline-none">
            {questionText(t, { kind: s.kind, subject_label: label })}
          </h2>
          <p className="mt-1 text-base text-ink-muted">
            {label === s.person.display_name ? "" : s.person.display_name}
            {who && !s.about_recipient && (
              <>
                {label === s.person.display_name ? "" : " · "}
                {t("askRelative.suggest.mayKnow", { name: sentenceCase(who) })}
              </>
            )}
          </p>
          <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">
            <Button
              className="min-h-12 bg-[#1f7a4d]! text-base! whitespace-normal! hover:bg-[#17623d]!"
              icon={<MessageCircle className="size-5 shrink-0" aria-hidden />}
              onClick={() => setAsking(s)}
            >
              {who ? t("askRelative.suggest.askName", { name: who }) : t("askRelative.suggest.ask")}
            </Button>
            <ButtonLink variant="secondary" className="min-h-12 text-base!" to={editHref(treeId, s.person.id, s.kind)}>
              {t("askRelative.suggest.know")}
            </ButtonLink>
            <Button variant="ghost" className="min-h-12 text-base!" onClick={() => change([...skipped, idOf(s)])}>
              {t("askRelative.suggest.skip")}
            </Button>
          </div>
        </section>
      ) : (
        all.length > 0 && (
          <section className="card p-5">
            <h2 ref={heading} tabIndex={-1} className="font-display text-xl font-semibold focus:outline-none">
              {t("askRelative.suggest.allSkipped")}
            </h2>
            <Button variant="secondary" className="mt-3 min-h-12 text-base!" onClick={() => change([])}>
              {t("askRelative.suggest.showAgain")}
            </Button>
          </section>
        )
      )}
      {asking && (
        <AskRelativeDialog
          open
          key={idOf(asking)}
          person={asking.person}
          kind={asking.kind}
          relationship={asking.relationship}
          recipientLabel={recipientName(asking) ?? undefined}
          aboutRecipient={asking.about_recipient}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAskQuestion } from "../../api/hooks/questions";
import { useRelationshipPath } from "../../api/hooks/people";
import type { PersonSummary, QuestionCreated, QuestionKind, QuestionSuggestion } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { ErrorAlert } from "../ui/feedback";
import { Field, Select, TextArea, TextInput } from "../ui/form";
import { ShareQuestion } from "./ShareQuestion";
import { QUESTION_KINDS, firstName, isLongKind, kinPhrase, questionText } from "./wording";

const INPUT = "min-h-12 text-base!";
type AskedPerson = Pick<PersonSummary, "id" | "display_name"> & { profile_status?: PersonSummary["profile_status"] };

export interface AskRelativeDialogProps {
  person: AskedPerson;
  /** Fixes the question; without it the user chooses one. */
  kind?: QuestionKind;
  /** The question chosen at first, when the user may change it. */
  suggest?: QuestionKind;
  /** How the person is related to the user, when already known; otherwise it is looked up. */
  relationship?: QuestionSuggestion["relationship"];
  /** Who to ask, prefilled ("Papa"). */
  recipientLabel?: string;
  /** The person asked is the subject: the page says "you" and names nobody. */
  aboutRecipient?: boolean;
  open: boolean;
  onClose: () => void;
}

/** Ask a relative one question by WhatsApp (ADR-0044). Mount inside a tree, for users with person.write. */
export function AskRelativeDialog(props: AskRelativeDialogProps) {
  const { t, i18n } = useTranslation();
  const { treeId, tree } = useTreeCtx();
  const { person, open, onClose } = props;
  const [created, setCreated] = useState<QuestionCreated | null>(null);
  const me = tree.my_linked_person_id ?? "";
  const lookUp = open && !props.relationship && me !== person.id;
  const path = useRelationshipPath(treeId, lookUp ? me : "", person.id, [], i18n.language.slice(0, 2));
  const relationship = props.relationship ?? (path.data?.found ? path.data : null);
  const close = () => {
    setCreated(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={created ? t("askRelative.share.title") : t("askRelative.dialog.title")}
      description={created ? undefined : t("askRelative.dialog.intro")}
    >
      {created ? (
        <div className="space-y-4">
          <ShareQuestion question={created} />
          <Button variant="ghost" className="min-h-12 w-full text-base!" onClick={close}>
            {t("askRelative.dialog.done")}
          </Button>
        </div>
      ) : (
        // the form starts once the relationship is known, so its suggested word is there from the start
        !(lookUp && path.isLoading) && <AskForm {...props} relationship={relationship} onCreated={setCreated} />
      )}
    </Dialog>
  );
}

function AskForm({
  person,
  kind: fixedKind,
  suggest,
  relationship,
  recipientLabel,
  aboutRecipient,
  onCreated,
}: AskRelativeDialogProps & { onCreated: (q: QuestionCreated) => void }) {
  const { t, i18n } = useTranslation();
  const { treeId } = useTreeCtx();
  const ask = useAskQuestion(treeId);
  const deceased = person.profile_status === "deceased";
  const given = firstName(person.display_name);
  const namesIn = (lang: string) => [...new Set([kinPhrase(relationship, lang, "my"), deceased ? person.display_name : given].filter((n): n is string => !!n))];
  const [kind, setKind] = useState<QuestionKind>(fixedKind ?? suggest ?? "birth_date");
  const [recipient, setRecipient] = useState(recipientLabel ?? "");
  const [label, setLabel] = useState(namesIn(i18n.language)[0] ?? "");
  const [self, setSelf] = useState(!!aboutRecipient);
  const [custom, setCustom] = useState("");
  const [language, setLanguage] = useState<"en" | "hi">(i18n.language.startsWith("hi") ? "hi" : "en");
  const names = namesIn(language);
  /** "my father" becomes "पिता" with the message; a word the user typed stays. */
  const speak = (l: "en" | "hi") => {
    const at = names.indexOf(label);
    if (at >= 0) setLabel(namesIn(l)[at] ?? label);
    setLanguage(l);
  };
  const [tried, setTried] = useState(false);
  const langName = useId();
  const tq = i18n.getFixedT(language);
  const kinds = QUESTION_KINDS.filter((k) => k !== "death_date" || deceased);
  const labelError = !self && !label.trim() ? t("askRelative.dialog.labelRequired") : null;
  const customError = kind === "free_text" && !custom.trim() ? t("askRelative.dialog.customRequired") : null;
  const preview = questionText(tq, { kind, subject_label: label.trim(), about_recipient: self, custom_text: custom.trim() });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // React bubbles events through portals: this form may sit inside another one
    e.stopPropagation();
    setTried(true);
    if (labelError || customError) return;
    ask.mutate(
      {
        person_id: person.id,
        kind,
        subject_label: self ? null : label.trim(),
        about_recipient: self,
        recipient_label: recipient.trim() || null,
        custom_text: isLongKind(kind) ? custom.trim() || null : null,
        language,
      },
      { onSuccess: onCreated },
    );
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {!fixedKind && (
        <Field label={<span className="text-base">{t("askRelative.dialog.kind")}</span>}>
          {(p) => (
            <Select {...p} className={INPUT} value={kind} onChange={(e) => setKind(e.target.value as QuestionKind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(`askRelative.kind.${k}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {isLongKind(kind) && (
        <Field
          label={<span className="text-base">{t(kind === "memory" ? "askRelative.dialog.memoryPrompt" : "askRelative.dialog.custom")}</span>}
          error={tried ? customError : null}
        >
          {(p) => <TextArea {...p} className="text-base!" maxLength={300} value={custom} onChange={(e) => setCustom(e.target.value)} />}
        </Field>
      )}
      <Field label={<span className="text-base">{t("askRelative.dialog.recipient")}</span>}>
        {(p) => (
          <TextInput {...p} className={INPUT} maxLength={80} value={recipient} placeholder={t("askRelative.dialog.recipientExample")} onChange={(e) => setRecipient(e.target.value)} />
        )}
      </Field>
      {!deceased && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
          <input type="checkbox" className="size-6 shrink-0 accent-kumkum-700" checked={self} onChange={(e) => setSelf(e.target.checked)} />
          {t("askRelative.dialog.self", { name: given })}
        </label>
      )}
      {!self && (
        <div>
          <Field
            label={<span className="text-base">{t("askRelative.dialog.label", { name: person.display_name })}</span>}
            hint={deceased ? undefined : <span className="text-sm">{t("askRelative.dialog.labelHint")}</span>}
            error={tried ? labelError : null}
          >
            {(p) => <TextInput {...p} className={INPUT} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />}
          </Field>
          {names.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {names.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={label === n}
                  onClick={() => setLabel(n)}
                  className="min-h-11 rounded-full border border-stone-400 bg-white px-4 text-base hover:bg-parchment-deep aria-pressed:border-kumkum-700 aria-pressed:bg-kumkum-50 aria-pressed:text-kumkum-900"
                >
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <fieldset>
        <legend className="mb-1 text-base font-medium">{t("askRelative.dialog.language")}</legend>
        <div className="flex flex-wrap gap-x-6">
          {(["en", "hi"] as const).map((l) => (
            <label key={l} className="flex min-h-11 cursor-pointer items-center gap-2 text-base" lang={l}>
              <input type="radio" name={langName} className="size-5 accent-kumkum-700" checked={language === l} onChange={() => speak(l)} />
              {l === "en" ? "English" : "हिन्दी"}
            </label>
          ))}
        </div>
      </fieldset>
      {preview && (
        <div className="rounded-xl border border-haldi-300 bg-haldi-50 p-4">
          <p className="text-sm text-ink-muted">{t("askRelative.dialog.preview")}</p>
          <p className="mt-1 font-display text-xl font-semibold break-words" lang={language}>
            {preview}
          </p>
        </div>
      )}
      <ErrorAlert error={ask.error} />
      <Button type="submit" loading={ask.isPending} className="min-h-14 w-full text-lg! whitespace-normal!">
        {t("askRelative.dialog.create")}
      </Button>
    </form>
  );
}

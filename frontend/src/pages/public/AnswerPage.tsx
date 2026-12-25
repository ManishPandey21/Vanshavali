import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heart, Send } from "lucide-react";
import { ApiError } from "../../api/client";
import { useAnswerQuestion, usePublicQuestion } from "../../api/hooks/questions";
import type { AnswerIn, PublicQuestionOut } from "../../api/types";
import { BrandMark } from "../../components/layout/AppShell";
import { LanguageSwitcher } from "../../components/layout/LanguageSwitcher";
import { isDateKind, isLongKind, questionText } from "../../components/questions/wording";
import { Button, ButtonLink } from "../../components/ui/Button";
import { Spinner } from "../../components/ui/feedback";
import { Field, Select, TextArea, TextInput, focusFirstInvalid } from "../../components/ui/form";
import { storedLanguage } from "../../i18n";
import { monthName } from "../../lib/dates";
import { tokenFromHash } from "../onboarding/ClaimInvitePage";

const INPUT = "min-h-14 text-lg!";

/**
 * Where a relative answers one question (ADR-0044): no account, one question, big text. It shows
 * only what the server returns for the link, and what is typed goes to the family for approval.
 */
export function AnswerPage() {
  const { t, i18n } = useTranslation();
  const token = tokenFromHash(useLocation().hash);
  const question = usePublicQuestion(token);
  const [sent, setSent] = useState(false);
  const language = question.data?.language;

  useEffect(() => {
    // the asker chose the relative's language; a language the reader picked themselves wins
    if (language && !storedLanguage()) void i18n.changeLanguage(language);
  }, [language, i18n]);

  let body: ReactNode;
  if (sent && question.data) body = <ThankYou asker={question.data.asker_name} />;
  else if (question.data) body = <AnswerForm token={token} q={question.data} onSent={() => setSent(true)} />;
  else if (token && question.isLoading) body = <Spinner />;
  else body = <Unavailable error={question.error} retry={() => void question.refetch()} />;

  return (
    <div className="flex min-h-dvh flex-col bg-[radial-gradient(ellipse_at_top,_#fbe3d6,_#fbf7ef_60%)]">
      <header className="flex items-center justify-between px-4 py-3">
        <BrandMark to="/" />
        <LanguageSwitcher />
      </header>
      <main id="main" className="mx-auto w-full max-w-lg flex-1 px-4 py-4 sm:py-10">
        <div className="card p-5 sm:p-8">{body}</div>
        <p className="mt-4 text-center text-base">
          <Link to="/privacy" className="inline-flex min-h-11 items-center font-medium text-kumkum-800 underline">
            {t("privacyNotice.title")}
          </Link>
        </p>
      </main>
    </div>
  );
}

function Unavailable({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useTranslation();
  const code = error instanceof ApiError ? error.code : "";
  const status = error instanceof ApiError ? error.status : 404;
  const reason = code === "question_answered" ? "answered" : code === "question_expired" ? "expired" : status === 404 || status === 422 ? "bad" : "trouble";
  return (
    <>
      <h1 className="font-display text-2xl font-bold">{t(`askRelative.answer.${reason}Title`)}</h1>
      <p className="mt-3 text-lg">{t(`askRelative.answer.${reason}Body`)}</p>
      {reason === "trouble" && (
        <Button className="mt-5 min-h-14 w-full text-lg!" onClick={retry}>
          {t("askRelative.answer.tryAgain")}
        </Button>
      )}
    </>
  );
}

function ThankYou({ asker }: { asker: string }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);
  return (
    <div className="text-center">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-kumkum-50 text-kumkum-700">
        <Heart className="size-8" aria-hidden />
      </span>
      <h1 ref={heading} tabIndex={-1} className="mt-4 font-display text-3xl font-bold focus:outline-none">
        {t("askRelative.answer.thanksTitle")}
      </h1>
      <p className="mt-3 text-lg">{t("askRelative.answer.thanksBody", { name: asker })}</p>
      <div className="mt-8 border-t border-stone-200 pt-6">
        <p className="text-lg">{t("askRelative.answer.seeTree")}</p>
        <ButtonLink to="/register" variant="secondary" className="mt-3 min-h-14 w-full text-lg! whitespace-normal!">
          {t("askRelative.answer.join")}
        </ButtonLink>
        <p className="mt-3 text-base text-ink-muted">{t("askRelative.answer.closeNote")}</p>
      </div>
    </div>
  );
}

/** Digits as typed on a Hindi keyboard count too. */
const digits = (v: string) => v.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/\D/g, "");

function AnswerForm({ token, q, onSent }: { token: string; q: PublicQuestionOut; onSent: () => void }) {
  const { t, i18n } = useTranslation();
  const send = useAnswerQuestion();
  const form = useRef<HTMLFormElement>(null);
  const asksDate = isDateKind(q.kind);
  const [text, setText] = useState("");
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [about, setAbout] = useState(false);
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<{ answer?: string; name?: string }>({});
  const question = questionText(t, { ...q, about_recipient: q.subject_label === null });

  // the "what you remember" box is only there for an uncertain date; hidden words are never sent
  const words = asksDate && !about ? "" : text.trim();

  const validate = (dontKnow: boolean) => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = t("askRelative.answer.nameRequired");
    if (dontKnow) return e;
    if (!asksDate) {
      if (!words) e.answer = t("askRelative.answer.answerRequired");
      return e;
    }
    const [y, m, d] = [Number(year), about ? 0 : Number(month), about ? 0 : Number(day)];
    const now = new Date();
    if (!year) {
      if (!words) e.answer = t(about ? "askRelative.answer.yearOrWords" : "askRelative.answer.yearRequired");
    } else if (y < 1000 || y > now.getFullYear()) e.answer = t("askRelative.answer.yearWrong");
    else if (d && !m) e.answer = t("askRelative.answer.monthRequired");
    else if (d && (d > 31 || new Date(Date.UTC(y, m - 1, d)).getUTCDate() !== d)) e.answer = t("askRelative.answer.dateWrong");
    else if (new Date(y, (m || 1) - 1, d || 1) > now) e.answer = t("askRelative.answer.yearWrong");
    return e;
  };

  const submit = (dontKnow: boolean) => {
    const e = validate(dontKnow);
    setErrors(e);
    if (Object.keys(e).length) return focusFirstInvalid(form.current);
    const body: AnswerIn = { token, answered_by_name: name.trim(), dont_know: dontKnow };
    if (!dontKnow) {
      body.text = words || null;
      if (asksDate && year) body.date = { year: Number(year), month: about ? null : Number(month) || null, day: about ? null : Number(day) || null, about };
    }
    send.mutate(body, { onSuccess: onSent });
  };

  const err = send.error;
  const problem =
    err instanceof ApiError && err.code === "question_answered"
      ? t("askRelative.answer.answeredBody")
      : err instanceof ApiError && (err.code === "question_expired" || err.status === 404)
        ? t("askRelative.answer.expiredBody")
        : err
          ? t("askRelative.answer.notSent")
          : null;
  const errorId = "answer-error";
  const invalid = errors.answer ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        submit(false);
      }}
      className="space-y-6"
    >
      <div>
        <p className="text-lg break-words text-ink-muted">{t("askRelative.answer.asking", { name: q.asker_name, tree: q.tree_name })}</p>
        <h1 className="mt-2 font-display text-3xl leading-snug font-bold break-words">{question}</h1>
        {q.kind === "memory" && q.custom_text && <p className="mt-2 text-lg break-words">{q.custom_text}</p>}
      </div>

      {asksDate ? (
        <fieldset className="space-y-4">
          <legend className="sr-only">{question}</legend>
          {about ? (
            <Field label={<span className="text-lg">{t("askRelative.answer.aboutYear")}</span>}>
              {(p) => <TextInput {...p} {...invalid} className={`${INPUT} max-w-40`} inputMode="numeric" maxLength={4} autoComplete="off" placeholder="1932" value={year} onChange={(e) => setYear(digits(e.target.value))} />}
            </Field>
          ) : (
            <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3 sm:grid-cols-[4.5rem_minmax(0,1fr)_6rem]">
              <Field label={<span className="text-lg">{t("askRelative.answer.day")}</span>}>
                {(p) => <TextInput {...p} className={INPUT} inputMode="numeric" maxLength={2} autoComplete="off" value={day} onChange={(e) => setDay(digits(e.target.value))} />}
              </Field>
              <Field label={<span className="text-lg">{t("askRelative.answer.month")}</span>}>
                {(p) => (
                  <Select {...p} className={INPUT} value={month} onChange={(e) => setMonth(e.target.value)}>
                    <option value="">{t("askRelative.answer.monthUnknown")}</option>
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i} value={i + 1}>
                        {monthName(i + 1, "gregorian", i18n.language)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field className="col-span-2 max-w-40 sm:col-span-1" label={<span className="text-lg">{t("askRelative.answer.year")}</span>}>
                {(p) => <TextInput {...p} {...invalid} className={INPUT} inputMode="numeric" maxLength={4} autoComplete="off" value={year} onChange={(e) => setYear(digits(e.target.value))} />}
              </Field>
            </div>
          )}
          <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-stone-400 bg-white px-4 text-lg">
            <input type="checkbox" className="size-6 shrink-0 accent-kumkum-700" checked={about} onChange={(e) => setAbout(e.target.checked)} />
            {t("askRelative.answer.notExact")}
          </label>
          {about && (
            <Field label={<span className="text-lg">{t("askRelative.answer.remember")}</span>} hint={<span className="text-base">{t("askRelative.answer.rememberHint")}</span>}>
              {(p) => <TextArea {...p} rows={2} className="text-lg!" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />}
            </Field>
          )}
        </fieldset>
      ) : (
        <Field label={<span className="text-lg">{t("askRelative.answer.yourAnswer")}</span>}>
          {(p) =>
            isLongKind(q.kind) ? (
              <TextArea {...p} {...invalid} rows={6} className="text-lg!" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
            ) : (
              <TextInput {...p} {...invalid} className={INPUT} maxLength={200} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
            )
          }
        </Field>
      )}
      {errors.answer && (
        <p id={errorId} className="text-lg font-medium text-red-800">
          {errors.answer}
        </p>
      )}

      <Field label={<span className="text-lg">{t("askRelative.answer.yourName")}</span>} error={errors.name}>
        {(p) => <TextInput {...p} className={INPUT} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>

      {problem && (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-lg text-red-900">
          {problem}
        </p>
      )}
      <div className="space-y-3">
        <Button type="submit" loading={send.isPending} icon={<Send className="size-5" aria-hidden />} className="min-h-16 w-full text-xl!">
          {t("askRelative.answer.send")}
        </Button>
        <Button variant="secondary" disabled={send.isPending} className="min-h-14 w-full text-lg!" onClick={() => submit(true)}>
          {t("askRelative.answer.dontKnow")}
        </Button>
      </div>
      <p className="text-base text-ink-muted">{t("askRelative.answer.note", { name: q.asker_name })}</p>
    </form>
  );
}

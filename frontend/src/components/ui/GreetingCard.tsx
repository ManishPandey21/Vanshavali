import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Send } from "lucide-react";
import { useMe } from "../../api/hooks/auth";
import { Button } from "./Button";
import { SharePicture } from "./SharePicture";
import { Dialog } from "./Dialog";
import { Field, TextInput } from "./form";

const TEXTS = {
  birthday: { tone: "joy", title: "cards.birthday", line: "cards.birthdayLine" },
  marriage: { tone: "joy", title: "cards.marriage", line: "cards.marriageLine" },
  remembrance: { tone: "remembrance", title: "cards.remembrance", line: "cards.remembranceLine" },
} as const;
type Occasion = keyof typeof TEXTS;

/**
 * "Make a card" next to a birthday, an anniversary or a barsi (UX audit, feature 4). The card has
 * the names and the reader's own words, never an age or a year.
 */
export function GreetingCardButton({ kind, names }: { kind: string; names: string }) {
  const { t } = useTranslation();
  const me = useMe();
  const occasion: Occasion = kind === "birthday" ? "birthday" : /marriage|wedding|anniversary$/.test(kind) && !/death/.test(kind) ? "marriage" : "remembrance";
  const text = TEXTS[occasion];
  const [step, setStep] = useState<"closed" | "write" | "show">("closed");
  const [line, setLine] = useState<string | null>(null);
  const close = () => setStep("closed");
  return (
    <>
      <Button size="sm" variant="secondary" icon={<Send className="size-4" aria-hidden />} onClick={() => setStep("write")} aria-label={`${t("cards.makeCard")}: ${t("cards.greetingTitle", { name: names })}`}>
        {t("cards.makeCard")}
      </Button>
      {step === "write" && (
        <Dialog
          open
          onClose={close}
          title={t("cards.greetingTitle", { name: names })}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => setStep("show")}>{t("cards.makeCard")}</Button>
            </>
          }
        >
          <Field label={t("cards.message")}>{(p) => <TextInput {...p} maxLength={140} value={line ?? t(text.line)} onChange={(e) => setLine(e.target.value)} />}</Field>
        </Dialog>
      )}
      {step === "show" && (
        <SharePicture
          title={t("cards.greetingTitle", { name: names })}
          alt={`${t(text.title)}: ${names}. ${line ?? t(text.line)}`}
          fileName={`vanshavali-${occasion}`}
          card={{ kind: "greeting", tone: text.tone, title: t(text.title), name: names, line: (line ?? t(text.line)).trim(), from: t("cards.from", { name: me.data?.display_name ?? "" }) }}
          onClose={close}
        />
      )}
    </>
  );
}

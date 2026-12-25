import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, MessageCircle, Share2 } from "lucide-react";
import type { QuestionCreated } from "../../api/types";
import { whatsappShareUrl } from "../consent/ClaimInviteShare";
import { Button, buttonClass } from "../ui/Button";
import { LiveRegion } from "../ui/feedback";
import { Field, TextArea } from "../ui/form";
import { questionText } from "./wording";

const BIG = "min-h-12 w-full text-base! whitespace-normal!";

/** The ready message for a question just asked: edit it, then send it with any app. */
export function ShareQuestion({ question }: { question: QuestionCreated }) {
  const { t, i18n } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [text, setText] = useState(() => {
    const tq = i18n.getFixedT(question.language);
    const words = { question: questionText(tq, question), url: question.url };
    return question.recipient_label
      ? tq("askRelative.message.named", { ...words, recipient: question.recipient_label })
      : tq("askRelative.message.plain", words);
  });
  // the link is what makes the message work: if it was edited away, put it back
  const message = text.includes(question.url) ? text : `${text.trim()}\n${question.url}`;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="space-y-4">
      <Field label={<span className="text-base">{t("askRelative.share.message")}</span>}>
        {(p) => <TextArea {...p} rows={11} lang={question.language} className="text-base!" value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      <a
        href={whatsappShareUrl(message)}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass("primary", "md", `min-h-14 w-full whitespace-normal! bg-[#1f7a4d]! text-lg! hover:bg-[#17623d]!`)}
      >
        <MessageCircle className="size-6 shrink-0" aria-hidden />
        {t("askRelative.share.whatsapp")}
        <span className="sr-only"> {t("common.opensInNewTab")}</span>
      </a>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          variant="secondary"
          className={BIG}
          icon={<Copy className="size-5 shrink-0" aria-hidden />}
          onClick={() => void navigator.clipboard?.writeText(question.url).then(() => setCopied(true))}
        >
          {copied ? t("askRelative.share.copied") : t("askRelative.share.copy")}
        </Button>
        {canNativeShare && (
          <Button
            variant="secondary"
            className={BIG}
            icon={<Share2 className="size-5 shrink-0" aria-hidden />}
            onClick={() => void navigator.share({ text: message }).catch(() => undefined)}
          >
            {t("askRelative.share.other")}
          </Button>
        )}
      </div>
      <p className="text-base text-ink-muted">{t("askRelative.share.note")}</p>
      <LiveRegion message={copied ? t("askRelative.share.copied") : ""} />
    </div>
  );
}

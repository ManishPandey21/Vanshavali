import { useTranslation } from "react-i18next";
import { Hourglass } from "lucide-react";
import { useWaitingRequests } from "../../api/hooks/onboarding";
import { formatMoment } from "../../lib/dates";
import { WhatsAppLink } from "./WhatsAppLink";

/**
 * "Waiting for Kamala to approve you" (UX audit item 4). It says only what the invitation had already
 * said: who sent it. No tree name, no person, nothing about who else is there.
 */
export function WaitingCards() {
  const { t, i18n } = useTranslation();
  const waiting = useWaitingRequests();
  if (!waiting.data?.length) return null;
  return (
    <ul className="mb-6 space-y-4">
      {waiting.data.map((w) => (
        <li key={w.requested_at} className="card border-haldi-300 bg-haldi-100 p-5 sm:p-6">
          <h2 className="flex items-start gap-3 font-display text-xl leading-snug font-semibold">
            <Hourglass className="mt-1 size-5 shrink-0 text-haldi-700" aria-hidden />
            {w.invited_by ? t("join.waiting.title", { name: w.invited_by }) : t("join.waiting.titleAnyone")}
          </h2>
          <p className="mt-2 max-w-prose text-base">{t("join.waiting.body")}</p>
          <p className="hint mt-1">{t("join.waiting.since", { when: formatMoment(w.requested_at, i18n.language) })}</p>
          <div className="mt-4">
            <WhatsAppLink message={t("join.waiting.message", { url: window.location.origin })}>{t("join.waiting.remind")}</WhatsAppLink>
          </div>
        </li>
      ))}
    </ul>
  );
}

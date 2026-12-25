import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Phone } from "lucide-react";
import type { NotificationChannel } from "../../api/types";
import { useContacts } from "../../api/hooks/reminders";
import { Checkbox } from "../ui/form";

/** Channels that would really reach this reader: email, and a text channel with a confirmed number. */
export function useReachable(): (c: NotificationChannel) => boolean {
  const contacts = useContacts();
  return (c) => c === "email" || !!contacts.data?.some((x) => x.channel === c && x.verified);
}

/**
 * Email, SMS or WhatsApp. A channel without a confirmed number cannot be ticked (saving it would be
 * refused); the way to add the number stands in its place.
 */
export function ChannelChoice<C extends NotificationChannel>({ treeId, offered, chosen, onChange, disabled }: { treeId: string; offered: C[]; chosen: C[]; onChange: (next: C[]) => void; disabled?: (c: C) => boolean }) {
  const { t } = useTranslation();
  const contacts = useContacts();
  const reachable = useReachable();
  const missing = contacts.isLoading ? [] : offered.filter((c) => !reachable(c));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-4">
        {offered
          .filter((c) => !missing.includes(c))
          .map((c) => (
            <Checkbox
              key={c}
              label={t(`enum.channel.${c}`)}
              checked={chosen.includes(c)}
              disabled={contacts.isLoading || disabled?.(c)}
              onChange={(v) => onChange(v ? [...chosen, c] : chosen.filter((x) => x !== c))}
            />
          ))}
      </div>
      {missing.map((c) => {
        const channel = t(`enum.channel.${c}`);
        return (
          <p key={c} className="flex flex-wrap items-center gap-x-3 text-base">
            {t("reminders.needsNumber", { channel })}
            <Link
              to={`/t/${treeId}/reminders#my-number`}
              state={{ channel: c }}
              className="inline-flex min-h-11 items-center gap-1.5 font-medium text-kumkum-800 underline"
              aria-label={t("reminders.addNumberFor", { channel })}
            >
              <Phone className="size-4" aria-hidden />
              {t("reminders.addNumber")}
            </Link>
          </p>
        );
      })}
    </div>
  );
}

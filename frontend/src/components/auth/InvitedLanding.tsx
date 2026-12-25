import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heart, Lock, Mail, Unlink } from "lucide-react";
import type { LinkState } from "../../api/hooks/onboarding";
import { ButtonLink } from "../ui/Button";

const BIG = "w-full min-h-12!";

/** An invitation seen before signing in, or one that no longer works. It never names anyone. */
export function InvitedLanding({ next, state }: { next: string; state: LinkState }) {
  const { t } = useTranslation();
  const to = encodeURIComponent(next);
  if (state !== "valid")
    return (
      <div className="space-y-4">
        <p className="flex items-start gap-3 text-base">
          <Unlink className="mt-1 size-5 shrink-0 text-umber" aria-hidden />
          {t(`join.link.${state}`)}
        </p>
        {state === "used" && (
          <>
            <p className="text-base">{t("join.link.usedByYou")}</p>
            <ButtonLink to={`/login?next=${to}`} className={BIG}>
              {t("auth.login")}
            </ButtonLink>
          </>
        )}
        <ButtonLink to="/about" variant="secondary" className={BIG}>
          {t("join.link.about")}
        </ButtonLink>
      </div>
    );
  return (
    <div className="space-y-5">
      <ul className="space-y-3 text-base">
        {(
          [
            [Mail, "from"],
            [Lock, "private"],
            [Heart, "free"],
          ] as const
        ).map(([Icon, key]) => (
          <li key={key} className="flex items-start gap-3">
            <Icon className="mt-1 size-5 shrink-0 text-kumkum-700" aria-hidden />
            <span>{t(`join.invited.${key}`)}</span>
          </li>
        ))}
      </ul>
      <div className="space-y-3">
        <ButtonLink to={`/register?next=${to}`} className={BIG}>
          {t("auth.createAccount")}
        </ButtonLink>
        <ButtonLink to={`/login?next=${to}`} variant="secondary" className={BIG}>
          {t("join.invited.haveAccount")}
        </ButtonLink>
      </div>
      <p className="text-center text-base">
        <Link to="/about" className="inline-flex min-h-11 items-center text-kumkum-800 underline">
          {t("join.link.about")}
        </Link>
      </p>
    </div>
  );
}

/** Someone who came to sign in or register from an invitation, by where they are going next. */
export const fromInvitation = (next: string) => /^\/(invite\/|claim#)/.test(next);

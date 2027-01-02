import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heart } from "lucide-react";
import { DONATION_AMOUNTS, donationsConfigured, parseVoluntaryAmount, safeHostedDonationLink } from "../landing/donations";
import { PublicChrome } from "./PublicChrome";
import { PRIMARY } from "./buttons";

/**
 * Voluntary contributions, reached from the Donate buttons and the footer. Amounts are offered only
 * when at least one hosted checkout is configured: nobody is offered an amount they cannot give
 * (UX audit A2). Until then the page says contributions open soon and leads to the contact page.
 */

/**
 * Each environment variable must point to a hosted checkout with that amount already
 * configured server-side. This site never collects card or UPI credentials. Do not
 * supply a generic payment link that accepts arbitrary client-selected amounts.
 */
const DONATION_LINKS: Record<number, string | undefined> = {
  10: import.meta.env.VITE_DONATION_LINK_10,
  50: import.meta.env.VITE_DONATION_LINK_50,
  100: import.meta.env.VITE_DONATION_LINK_100,
  1000: import.meta.env.VITE_DONATION_LINK_1000,
  10000: import.meta.env.VITE_DONATION_LINK_10000,
};

function safeDonationLink(amount: number): string | null {
  return safeHostedDonationLink(DONATION_LINKS[amount]);
}

export function SupportPage() {
  const { t, i18n } = useTranslation();
  const hindi = i18n.language.startsWith("hi");
  const [amount, setAmount] = useState<number>(100);
  const [isOtherAmount, setIsOtherAmount] = useState(false);
  const [otherAmountText, setOtherAmountText] = useState("");
  const enteredAmount = parseVoluntaryAmount(otherAmountText);
  // A variable-amount hosted page must ask donors to enter and confirm the amount again.
  // We do not send an untrusted number through URL parameters or declare a payment successful.
  const checkout = isOtherAmount
    ? enteredAmount !== null ? safeHostedDonationLink(import.meta.env.VITE_DONATION_LINK_CUSTOM) : null
    : safeDonationLink(amount);
  const number = (value: number) => new Intl.NumberFormat(hindi ? "hi-IN" : "en-IN").format(value);

  // Until a hosted checkout is configured the page offers no amount, only a way to get in touch
  // (audit items A2 and 28): the Donate buttons always lead somewhere useful.
  if (!donationsConfigured())
    return (
      <PublicChrome>
        <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-14">
          <div className="rounded-2xl border border-cocoa/10 bg-white p-6 sm:p-9">
            <h1 className="font-display text-3xl font-bold">{t("landing.support.donateTitle")}</h1>
            <p className="mt-2 text-base text-umber">{t("landing.support.donateLead")}</p>
            <p className="mt-6 text-base">{t("landing.support.comingSoon")}</p>
            <Link to="/contact" className={`${PRIMARY} mt-6`}>
              {t("landing.support.contactUs")}
            </Link>
          </div>
        </main>
      </PublicChrome>
    );
  return (
    <PublicChrome>
      <main id="main" tabIndex={-1} className="mx-auto max-w-2xl px-4 py-14">
          <div className="rounded-2xl border border-cocoa/10 bg-white p-6 sm:p-9">
            <h1 className="font-display text-3xl font-bold">{t("landing.support.donateTitle")}</h1>
            <p className="mt-2 text-base text-umber">{t("landing.support.donateLead")}</p>
            <fieldset className="mt-6">
              <legend className="mb-3 text-base font-semibold">{t("landing.support.chooseAmount")}</legend>
              <div className="flex flex-wrap gap-2">
                {DONATION_AMOUNTS.map((option) => (
                  <label key={option} className={`cursor-pointer rounded-lg border inline-flex min-h-11 items-center px-4 text-base font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rust ${!isOtherAmount && amount === option ? "border-rust bg-rust text-white" : "border-cocoa/20 hover:border-rust"}`}>
                    <input
                      type="radio"
                      name="donation-amount"
                      value={option}
                      checked={!isOtherAmount && amount === option}
                      onChange={() => { setAmount(option); setIsOtherAmount(false); }}
                      className="sr-only"
                    />
                    ₹{number(option)}
                  </label>
                ))}
                <label className={`cursor-pointer rounded-lg border inline-flex min-h-11 items-center px-4 text-base font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-rust ${isOtherAmount ? "border-rust bg-rust text-white" : "border-cocoa/20 hover:border-rust"}`}>
                  <input
                    type="radio"
                    name="donation-amount"
                    checked={isOtherAmount}
                    onChange={() => setIsOtherAmount(true)}
                    className="sr-only"
                  />
                  {t("landing.support.otherAmount")}
                </label>
              </div>
              {isOtherAmount && (
                <div className="mt-4">
                  <label htmlFor="voluntary-donation-amount" className="block text-base font-semibold">
                    {t("landing.support.enterAmount")}
                  </label>
                  <div className="mt-2 flex max-w-xs items-center rounded-lg border border-cocoa/30 bg-white focus-within:border-rust">
                    <span className="px-3 text-lg text-umber" aria-hidden>₹</span>
                    <input
                      id="voluntary-donation-amount"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      value={otherAmountText}
                      onChange={(event) => setOtherAmountText(event.target.value)}
                      aria-invalid={otherAmountText.length > 0 && enteredAmount === null}
                      aria-describedby="voluntary-donation-note"
                      placeholder="250"
                      className="w-full min-w-0 bg-transparent px-2 py-3 outline-none"
                    />
                  </div>
                  <p id="voluntary-donation-note" className="mt-2 text-sm text-umber" role="status">
                    {otherAmountText && enteredAmount === null
                      ? t("landing.support.invalidAmount")
                      : t("landing.support.otherAmountNote")}
                  </p>
                </div>
              )}
            </fieldset>
            {checkout ? (
              <a
                href={checkout}
                target="_blank"
                rel="noopener noreferrer"
                className={`${PRIMARY} mt-6`}
              >
                <Heart className="size-4" aria-hidden />
                {isOtherAmount ? t("landing.support.continueCustom") : t("landing.support.donateAmount", { amount: number(amount) })}
              </a>
            ) : (
              <p className="mt-6 text-base text-umber" role="status">
                {isOtherAmount && enteredAmount === null
                  ? t("landing.support.enterValidAmount")
                  : t("landing.support.notConfigured")}
              </p>
            )}
            {checkout && isOtherAmount && enteredAmount !== null && (
              <p className="mt-3 text-sm font-medium text-umber">
                {t("landing.support.confirmCustom", { amount: number(enteredAmount) })}
              </p>
            )}
            <p className="mt-3 text-sm text-umber">{t("landing.support.paymentNote")}</p>
          </div>
      </main>
    </PublicChrome>
  );
}

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail } from "lucide-react";
import { useGeoPincode } from "../../api/hooks/geo";
import type { PincodeOut, PostOffice } from "../../api/types";
import { Field, TextInput } from "../ui/form";

/** The postal part of a house address (ADR-0031 §4, ADR-0056 §4). Every field is optional. */
export interface PostalDraft {
  building: string;
  street: string;
  landmark: string;
  locality: string;
  subDistrict: string;
  district: string;
  state: string;
  postal: string;
  country: string;
  gramPanchayat: string;
  postOffice: string;
}

const INDIAN_PIN = /^[1-9]\d{5}$/;
const same = (a: string, b: string) => a.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase() === b.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** India Post's district and state for an office: LGD's name when the PIN matched a unit, else India Post's own. */
export function officeDistrictState(data: PincodeOut, office: PostOffice): { district: string; state: string } {
  const unit = data.districts.find((d) => d.lgd_code === office.district_lgd_code) ?? (data.districts.length === 1 ? data.districts[0] : null);
  const state = (unit && data.states.find((s) => s.lgd_code === unit.state_code)) ?? (data.states.length === 1 ? data.states[0] : null);
  return { district: unit?.name_en ?? office.district_name ?? "", state: state?.name_en ?? office.state_name ?? "" };
}

/**
 * House, street, locality, PIN and post office, with India Post's offices for an Indian PIN.
 * Choosing an office fills the post office and, only where they are still empty, the district and
 * state. It never fills a village, street or house and never overwrites what was typed: a
 * different India Post value is shown next to the field with a button to use it.
 */
export function PostalAddressFields({ value, onChange }: { value: PostalDraft; onChange: (patch: Partial<PostalDraft>) => void }) {
  const { t, i18n } = useTranslation();
  const hintId = useId();
  const india = !value.country || value.country.toUpperCase() === "IN";
  const pin = value.postal.trim();
  const lookup = useGeoPincode(india ? pin : "");
  const [suggested, setSuggested] = useState<{ district: string; state: string } | null>(null);
  const data = lookup.data && lookup.data.pincode === pin ? lookup.data : null;

  const chooseOffice = (office: PostOffice) => {
    if (!data) return;
    const s = officeDistrictState(data, office);
    setSuggested(s);
    onChange({
      postOffice: office.office_name,
      district: value.district.trim() ? value.district : s.district,
      state: value.state.trim() ? value.state : s.state,
    });
  };
  const offer = (field: "district" | "state") => {
    const v = suggested?.[field];
    if (!v || !value[field].trim() || same(v, value[field])) return null;
    return (
      <p className="mt-1 text-xs text-ink-muted">
        {t("address.pin.differs", { value: v })}{" "}
        <button type="button" className="min-h-11 font-medium text-kumkum-800 underline" onClick={() => onChange({ [field]: v })}>
          {t("address.pin.useSuggested")}
        </button>
      </p>
    );
  };
  const activated = data?.snapshot.activated_at ? new Date(data.snapshot.activated_at).toLocaleDateString(i18n.language, { year: "numeric", month: "short", day: "numeric" }) : null;

  return (
    <>
      <Field label={t("profileDetails.fields.building")} hint={t("address.buildingHint")}>{(p) => <TextInput {...p} autoComplete="address-line1" value={value.building} onChange={(e) => onChange({ building: e.target.value })} />}</Field>
      <Field label={t("profileDetails.fields.street")}>{(p) => <TextInput {...p} autoComplete="address-line2" value={value.street} onChange={(e) => onChange({ street: e.target.value })} />}</Field>
      <Field label={t("profileDetails.fields.landmark")}>{(p) => <TextInput {...p} value={value.landmark} onChange={(e) => onChange({ landmark: e.target.value })} />}</Field>
      <Field label={t("profileDetails.fields.locality")}>{(p) => <TextInput {...p} value={value.locality} onChange={(e) => onChange({ locality: e.target.value })} />}</Field>
      <div className="sm:col-span-2 space-y-2 rounded-lg border border-haldi-300 bg-haldi-100/40 p-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={india ? t("address.pin.label") : t("profileDetails.fields.postal")} hint={india ? t("address.pin.hint") : undefined}>
            {(p) => (
              <TextInput
                {...p}
                inputMode={india ? "numeric" : undefined}
                autoComplete="postal-code"
                maxLength={india ? 6 : 24}
                value={value.postal}
                aria-describedby={[p["aria-describedby"], hintId].filter(Boolean).join(" ")}
                onChange={(e) => onChange({ postal: india ? e.target.value.replace(/\D/g, "") : e.target.value })}
              />
            )}
          </Field>
          <Field label={t("profileDetails.fields.postOffice")}>{(p) => <TextInput {...p} value={value.postOffice} onChange={(e) => onChange({ postOffice: e.target.value })} />}</Field>
        </div>
        <div id={hintId} className="text-sm" aria-live="polite">
          {india && pin.length === 6 && !INDIAN_PIN.test(pin) && <p className="hint">{t("address.pin.invalid")}</p>}
          {india && INDIAN_PIN.test(pin) && lookup.isFetching && !data && <p className="hint">{t("address.pin.looking")}</p>}
          {india && INDIAN_PIN.test(pin) && lookup.isError && <p className="hint">{t("address.pin.unknown")}</p>}
          {data && data.offices.length > 0 && (
            <div role="group" aria-label={t("address.pin.officesLabel", { pin: data.pincode })} className="space-y-1.5">
              <p className="text-xs text-ink-muted">{t("address.pin.choose", { pin: data.pincode })}</p>
              <ul className="flex flex-wrap gap-1.5">
                {data.offices.map((o) => {
                  const where = officeDistrictState(data, o);
                  const chosen = same(value.postOffice, o.office_name);
                  return (
                    <li key={`${o.office_name}-${o.office_type ?? ""}`}>
                      <button
                        type="button"
                        aria-pressed={chosen}
                        className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm ${chosen ? "border-kumkum-700 bg-kumkum-50 font-semibold text-kumkum-800" : "border-parchment-deep bg-white hover:border-kumkum-300"}`}
                        aria-label={t("address.pin.use", { office: o.office_name, district: where.district, state: where.state })}
                        onClick={() => chooseOffice(o)}
                      >
                        <Mail className="size-3.5 text-ink-muted" aria-hidden />
                        {o.office_name}
                        {where.district && <span className="text-xs text-ink-muted">· {where.district}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="text-xs text-ink-muted">{activated ? t("address.pin.sourceDated", { date: activated }) : t("address.pin.source")}</p>
            </div>
          )}
        </div>
      </div>
      <Field label={t("profileDetails.fields.subDistrict")}>{(p) => <TextInput {...p} value={value.subDistrict} onChange={(e) => onChange({ subDistrict: e.target.value })} />}</Field>
      <div>
        <Field label={t("profileDetails.fields.district")}>{(p) => <TextInput {...p} value={value.district} onChange={(e) => onChange({ district: e.target.value })} />}</Field>
        {offer("district")}
      </div>
      <div>
        <Field label={t("profileDetails.fields.state")}>{(p) => <TextInput {...p} value={value.state} onChange={(e) => onChange({ state: e.target.value })} />}</Field>
        {offer("state")}
      </div>
      <Field label={t("profileDetails.fields.country")} hint={t("profileDetails.fields.countryHint")}>{(p) => <TextInput {...p} maxLength={2} value={value.country} onChange={(e) => onChange({ country: e.target.value.toUpperCase() })} />}</Field>
      <Field label={t("profileDetails.fields.gramPanchayat")}>{(p) => <TextInput {...p} value={value.gramPanchayat} onChange={(e) => onChange({ gramPanchayat: e.target.value })} />}</Field>
    </>
  );
}

/** One line for an address: house, street, locality, district, state and PIN. */
export function postalLine(a: { building?: string | null; street?: string | null; landmark?: string | null; locality?: string | null; district?: string | null; state?: string | null; postal_code?: string | null; post_office?: string | null }): string {
  const place = [a.locality, a.district, a.state].filter(Boolean).join(", ");
  return [a.building, a.street, place, a.postal_code ? `${a.postal_code}` : null].filter(Boolean).join(", ");
}

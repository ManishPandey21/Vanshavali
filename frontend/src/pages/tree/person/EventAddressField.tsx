import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Home, Plus } from "lucide-react";
import { usePersonAddresses } from "../../../api/hooks/profileDetails";
import { ApiError } from "../../../api/client";
import type { AddressOut, EventAddressOut } from "../../../api/types";
import { postalLine } from "../../../components/geo/PostalAddressFields";
import { Button } from "../../../components/ui/Button";
import { ErrorAlert, Spinner } from "../../../components/ui/feedback";
import { Field, Fieldset, Select } from "../../../components/ui/form";
import { AddressDialog } from "./AddressesContactsTab";

/**
 * The house address an event happened at (ADR-0056): one of the principal's addresses from their
 * Addresses tab, or a new one added from here. The server decides who may see or change it; when
 * it is hidden from this viewer, the field says so and offers nothing to change.
 */
export function EventAddressField({
  treeId,
  personId,
  value,
  current,
  hidden,
  onChange,
}: {
  treeId: string;
  /** the event's principal: the address must be theirs */
  personId: string;
  value: string | null;
  /** the address as the event carries it, shown while the list loads */
  current: EventAddressOut | null;
  /** the server withheld this event's address from the viewer */
  hidden: boolean;
  onChange: (addressId: string | null) => void;
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const addresses = usePersonAddresses(treeId, personId);
  const refused = addresses.error instanceof ApiError && (addresses.error.status === 403 || addresses.error.status === 404);
  const items = addresses.data?.items ?? [];
  const chosen: AddressOut | EventAddressOut | null = items.find((a) => a.id === value) ?? (current && current.id === value ? current : null);
  const label = (a: AddressOut) => postalLine(a) || a.as_recorded || t(`profileDetails.values.${a.purpose}`);

  return (
    <Fieldset legend={t("eventAddress.legend")} description={t("eventAddress.description")}>
      {hidden ? (
        <p className="text-sm text-ink-muted" role="note">{t("eventAddress.hidden")}</p>
      ) : refused ? (
        <p className="text-sm text-ink-muted" role="note">{t("eventAddress.cannotSee")}</p>
      ) : addresses.isLoading ? (
        <Spinner />
      ) : (
        <div className="space-y-3">
          <ErrorAlert error={addresses.error} />
          {items.length > 0 && (
            <Field label={t("eventAddress.choose")} hint={t("eventAddress.chooseHint")}>
              {(p) => (
                <Select {...p} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
                  <option value="">{t("eventAddress.none")}</option>
                  {items.map((a) => (
                    <option key={a.id} value={a.id}>
                      {t(`profileDetails.values.${a.purpose}`)}: {label(a)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {items.length === 0 && !value && <p className="text-sm text-ink-muted">{t("eventAddress.noneYet")}</p>}
          {chosen && (
            <p className="flex items-start gap-2 rounded-lg bg-parchment-deep p-3 text-sm">
              <Home className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden />
              <span>
                {postalLine(chosen)}
                {chosen.post_office && <span className="block text-xs text-ink-muted">{t("eventAddress.postOffice", { office: chosen.post_office })}</span>}
              </span>
            </p>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            {t("eventAddress.add")}
          </Button>
        </div>
      )}
      {adding && (
        <AddressDialog
          treeId={treeId}
          personId={personId}
          address={null}
          moveFrom={null}
          primaryByDefault={false}
          onClose={() => setAdding(false)}
          onSaved={(a) => onChange(a.id)}
        />
      )}
    </Fieldset>
  );
}

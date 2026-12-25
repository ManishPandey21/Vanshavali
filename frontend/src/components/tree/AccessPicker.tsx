import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Role } from "../../api/types";
import { useTreeCtx } from "../../lib/tree-context";
import { Checkbox } from "../ui/form";

const ROLES: Role[] = ["VIEWER", "CONTRIBUTOR", "REVIEWER", "RESEARCHER", "BRANCH_ADMIN", "DOCUMENT_CUSTODIAN", "PROPERTY_CUSTODIAN", "FAMILY_ADMIN", "OWNER"];

/** The three choices most families need, each standing for one role (UX audit C3). */
const LEVELS = [
  { id: "view", role: "VIEWER" },
  { id: "add", role: "CONTRIBUTOR" },
  { id: "manage", role: "FAMILY_ADMIN" },
] as const satisfies readonly { id: string; role: Role }[];

/** "Can view", "Can add" or "Can manage" when the roles are exactly one of the three, else null. */
export function accessLevel(roles: readonly Role[]): (typeof LEVELS)[number]["id"] | null {
  return roles.length === 1 ? (LEVELS.find((l) => l.role === roles[0])?.id ?? null) : null;
}

/**
 * What a person may do in the tree: three plain levels, with the finer roles under "Advanced".
 * Only what this manager may give or take away can be changed (the server's `my_grantable_roles`);
 * the server re-checks every change.
 */
export function AccessPicker({ value, onChange, legend, locked = false }: { value: Role[]; onChange: (r: Role[]) => void; legend: string; locked?: boolean }) {
  const { t } = useTranslation();
  const { tree } = useTreeCtx();
  const name = useId();
  const grantable = new Set<Role>(tree.my_grantable_roles ?? []);
  const level = accessLevel(value);
  const [advanced, setAdvanced] = useState(level === null);
  // a role they hold that this manager may not take away must not be dropped by picking a level
  const fixed = locked || value.some((r) => !grantable.has(r));
  const shown = ROLES.filter((r) => grantable.has(r) || value.includes(r));
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="space-y-2">
        {LEVELS.filter((l) => grantable.has(l.role) || level === l.id).map((l) => (
          <label key={l.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-stone-300 bg-white px-3 py-2.5 has-checked:border-kumkum-700 has-checked:bg-kumkum-50">
            <input type="radio" name={name} className="mt-0.5 size-5 shrink-0 accent-kumkum-700" checked={level === l.id} disabled={fixed || !grantable.has(l.role)} onChange={() => onChange([l.role])} />
            <span>
              <span className="block text-base font-medium">{t(`access.${l.id}`)}</span>
              <span className="block text-sm text-ink-muted">{t(`access.${l.id}Hint`)}</span>
            </span>
          </label>
        ))}
      </div>
      <button type="button" className="mt-2 min-h-11 text-base text-kumkum-800 underline" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
        {t("everyday.advancedRoles")}
      </button>
      {advanced && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {shown.map((r) => (
            <Checkbox
              key={r}
              label={t(`enum.role.${r}`)}
              hint={grantable.has(r) && !locked ? t(`enum.roleHint.${r}`) : t("members.roleLocked")}
              checked={value.includes(r)}
              disabled={locked || !grantable.has(r)}
              onChange={(c) => onChange(c ? [...value, r] : value.filter((x) => x !== r))}
            />
          ))}
        </div>
      )}
    </fieldset>
  );
}

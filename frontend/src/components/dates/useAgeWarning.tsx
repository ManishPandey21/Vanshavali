import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { checkBirth } from "../../api/hooks/people";
import type { BirthCheckIn, BirthCheckOut } from "../../api/types";
import { ConfirmDialog } from "../ui/Dialog";

/**
 * "This child would be older than their parent" (audit item 15): asked before a birth date is saved,
 * and only a question. The family may know better than an old register, so saving stays possible.
 * If the check itself cannot be made, saving goes ahead: the server still applies its own rules.
 */
export function useAgeWarning(treeId: string, personName: string): { sure: (personId: string, body: BirthCheckIn) => Promise<boolean>; warning: ReactNode } {
  const { t } = useTranslation();
  const [found, setFound] = useState<{ subject: BirthCheckIn["subject"]; items: BirthCheckOut["child_older_than_parent"] } | null>(null);
  const answer = useRef<(ok: boolean) => void>();
  const sure = useCallback(
    async (personId: string, body: BirthCheckIn) => {
      let items: BirthCheckOut["child_older_than_parent"];
      try {
        items = (await checkBirth(treeId, personId, body)).child_older_than_parent ?? [];
      } catch {
        return true;
      }
      if (!items.length) return true;
      setFound({ subject: body.subject ?? "self", items });
      return new Promise<boolean>((resolve) => (answer.current = resolve));
    },
    [treeId],
  );
  const close = (ok: boolean) => {
    setFound(null);
    answer.current?.(ok);
  };
  const line = (c: NonNullable<BirthCheckOut["child_older_than_parent"]>[number]) => {
    const name = c.person.display_name;
    if (found?.subject === "child") return t("ppl.age.newChildOlder", { parent: name });
    if (found?.subject === "parent") return t("ppl.age.newParentYounger", { child: name });
    return c.role === "parent" ? t("ppl.age.childOlder", { child: personName, parent: name }) : t("ppl.age.childOlder", { child: name, parent: personName });
  };
  const warning = (
    <ConfirmDialog
      open={!!found}
      onClose={() => close(false)}
      onConfirm={() => close(true)}
      title={t("ppl.age.title")}
      body={
        <>
          {found?.items?.map((c) => (
            <p key={c.person.id} className="mb-2 font-medium [overflow-wrap:anywhere]">
              {line(c)}
            </p>
          ))}
          <p className="text-ink-muted">{t("ppl.age.hint")}</p>
        </>
      }
      confirmLabel={t("ppl.age.save")}
      cancelLabel={t("ppl.age.back")}
    />
  );
  return { sure, warning };
}

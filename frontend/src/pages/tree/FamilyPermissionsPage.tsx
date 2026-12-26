import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFamilyPermissions } from "../../api/hooks/consent";
import type { FamilyPermissionRow } from "../../api/types";
import { ClaimInviteDialog } from "../../components/consent/ClaimInviteShare";
import { AskGuardian } from "../../components/consent/GuardianConsent";
import { Badge, type Tone } from "../../components/ui/Badge";
import { Button, ButtonLink } from "../../components/ui/Button";
import { EmptyState, ErrorAlert, PageHeader, PageSkeleton } from "../../components/ui/feedback";
import { useTreeCtx } from "../../lib/tree-context";

const TONE: Record<FamilyPermissionRow["state"], Tone> = { own: "green", given: "green", recorded: "green", waiting: "saffron", asked: "stone", missing: "stone" };

/** For tree admins: which living relatives have answered for themselves, or for their child (ADR-0051 §6). */
export function FamilyPermissionsPage() {
  const { t } = useTranslation();
  const { treeId, isAdmin } = useTreeCtx();
  const rows = useFamilyPermissions(treeId, isAdmin);
  const [inviting, setInviting] = useState<FamilyPermissionRow | null>(null);
  if (!isAdmin) return <Navigate to={`/t/${treeId}`} replace />;
  const people = rows.data ?? [];
  const groups = [
    { id: "children", rows: people.filter((r) => r.is_child) },
    { id: "adults", rows: people.filter((r) => !r.is_child) },
  ] as const;
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <PageHeader title={t("familyPermissions.title")} subtitle={t("familyPermissions.subtitle")} />
      {rows.isLoading && <PageSkeleton kind="list" />}
      <ErrorAlert error={rows.error} />
      {rows.data && people.length === 0 && <EmptyState title={t("familyPermissions.none")} />}
      {groups.map(
        (g) =>
          g.rows.length > 0 && (
            <section key={g.id} aria-labelledby={`fp-${g.id}`}>
              <h2 id={`fp-${g.id}`} className="font-display text-xl font-semibold">
                {t(`familyPermissions.${g.id}`)}
              </h2>
              <p className="mt-1 mb-3 max-w-[68ch] text-base text-ink-muted">{t(`familyPermissions.${g.id}Hint`)}</p>
              <ul className="card divide-y divide-stone-200">
                {g.rows.map((r) => (
                  <li key={r.person_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1 basis-48">
                      <Link to={`/t/${treeId}/people/${r.person_id}`} className="inline-flex min-h-11 items-center text-base font-semibold [overflow-wrap:anywhere] hover:underline">
                        {r.name}
                      </Link>
                    </div>
                    <Badge tone={TONE[r.state]}>{t(`familyPermissions.state.${r.state}`)}</Badge>
                    {r.state === "waiting" && (
                      <ButtonLink to={`/t/${treeId}/admin/claims`} variant="secondary">
                        {t("familyPermissions.look")}
                      </ButtonLink>
                    )}
                    {(r.state === "missing" || r.state === "asked") &&
                      (r.is_child ? (
                        <AskGuardian treeId={treeId} personId={r.person_id} name={r.name} />
                      ) : (
                        <Button variant="secondary" onClick={() => setInviting(r)} aria-label={t("familyPermissions.askNamed", { name: r.name })}>
                          {t("familyPermissions.ask")}
                        </Button>
                      ))}
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
      {inviting && (
        <ClaimInviteDialog treeId={treeId} personId={inviting.person_id} personName={inviting.name} canOfferContributor onClose={() => { setInviting(null); void rows.refetch(); }} />
      )}
    </div>
  );
}

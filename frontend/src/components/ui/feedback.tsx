import { useContext, type ReactNode } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Loader2, Lock, RotateCw } from "lucide-react";
import { ApiError } from "../../api/client";
import { errorText } from "../../lib/errorText";
import { Button } from "./Button";

export function Spinner({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex items-center gap-2 p-4 text-sm text-ink-muted">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span>{label ?? t("common.loading")}</span>
    </div>
  );
}

/**
 * The shape of a page while its data loads (audit item 62): a heading and a few blocks at once, so
 * the frame never flashes blank and nothing jumps when the content arrives. Announced as "Loading…".
 */
export function PageSkeleton({ kind = "cards" }: { kind?: "cards" | "list" | "chart" }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="w-full">
      <span className="sr-only">{t("common.loading")}</span>
      <div aria-hidden>
        <div className="skeleton h-8 w-3/5 max-w-72" />
        <div className="skeleton mt-3 h-5 w-4/5 max-w-md" />
        {kind === "chart" ? (
          <div className="skeleton mt-6 h-[60dvh]" />
        ) : kind === "list" ? (
          <div className="mt-6 space-y-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton h-16" />
            ))}
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-40" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** The rows of a list while it loads, under a heading that is already there. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{t("common.loading")}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="skeleton h-20" />
      ))}
    </div>
  );
}

/** Plain words for whatever went wrong, in the reader's language (lib/errorText.ts). */
export function useErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown): string => {
    if (error instanceof ApiError) return errorText(error);
    // a page's own sentence, already in the reader's language; never the wording of a crash (TypeError and the like)
    if (error instanceof Error && error.name === "Error" && error.message) return error.message;
    return t("errors.generic");
  };
}

/** Nothing the reader did: no connection, or a failure on our side. Trying again can help. */
const canRetry = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500);

/**
 * Announces async errors to assistive tech (role=alert is an implicit aria-live=assertive).
 * When a page could not load, "Try again" asks for everything that failed once more (audit item 56);
 * pages need no code for it. A form passes `onRetry` only if sending again is safe.
 */
export function ErrorAlert({ error, title, onRetry }: { error: unknown; title?: string; onRetry?: () => void }) {
  const msg = useErrorMessage();
  const { t } = useTranslation();
  const qc = useContext(QueryClientContext);
  if (!error) return null;
  const forbidden = error instanceof ApiError && error.status === 403;
  const loading = !!qc?.getQueryCache().getAll().some((q) => q.state.error === error);
  const retry = !canRetry(error) ? undefined : (onRetry ?? (loading ? () => void qc?.refetchQueries({ type: "active", predicate: (q) => q.state.status === "error" }) : undefined));
  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-base ${
        forbidden ? "border-stone-300 bg-stone-50 text-ink" : "border-red-300 bg-red-50 text-red-900"
      }`}
    >
      {forbidden ? <Lock className="mt-1 size-4 shrink-0" aria-hidden /> : <AlertTriangle className="mt-1 size-4 shrink-0" aria-hidden />}
      <div className="min-w-0 [overflow-wrap:anywhere]">
        {title && <p className="font-semibold">{title}</p>}
        <p>{msg(error)}</p>
        {retry && (
          <Button variant="secondary" className="mt-2 mb-1" icon={<RotateCw className="size-4" aria-hidden />} onClick={retry}>
            {t("common.retry")}
          </Button>
        )}
      </div>
    </div>
  );
}

export function LiveRegion({ message }: { message: string }) {
  return (
    <div aria-live="polite" role="status" className="sr-only">
      {message}
    </div>
  );
}

export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white/60 px-6 py-10 text-center">
      {icon && <div className="text-haldi-700">{icon}</div>}
      <p className="font-display text-lg font-semibold">{title}</p>
      {children && <div className="max-w-md text-base text-ink-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="text-sm font-semibold text-kumkum-700">{eyebrow}</p>}
        <h1 className="font-display [overflow-wrap:anywhere] text-2xl font-bold text-ink sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[70ch] text-base text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

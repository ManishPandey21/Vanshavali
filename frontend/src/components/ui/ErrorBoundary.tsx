import { Component, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RotateCw } from "lucide-react";
import { Button } from "./Button";

/**
 * A page whose code could not be downloaded (no connection, or a new version was published while the
 * tab was open) or that failed while drawing. Instead of a blank screen: plain words and one way
 * forward (audit item 56).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <PageFailed /> : this.props.children;
  }
}

function PageFailed() {
  const { t } = useTranslation();
  return (
    <main className="mx-auto grid min-h-dvh max-w-md content-center justify-items-start gap-3 p-6">
      <h1 className="font-display text-2xl font-bold">{t("hm.pageFailed.title")}</h1>
      <p role="alert" className="text-base">
        {t("hm.pageFailed.body")}
      </p>
      <Button icon={<RotateCw className="size-4" aria-hidden />} onClick={() => window.location.reload()}>
        {t("common.retry")}
      </Button>
    </main>
  );
}

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RotateCw } from "lucide-react";
import { Button } from "./Button";

/**
 * A page whose code could not be downloaded (no connection, or a new version was published while the
 * tab was open) or that failed while drawing. Instead of a blank screen: plain words and one way
 * forward (audit item 56).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; /** inside the app's frame: the menus stay, and going to another `place` starts afresh */ place?: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(before: { place?: string }) {
    if (this.state.failed && before.place !== this.props.place) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <PageFailed framed={this.props.place !== undefined} /> : this.props.children;
  }
}

function PageFailed({ framed }: { framed: boolean }) {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(false);
  // what the reader was on is gone: they start at this message, not at the top of the browser
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const Page = framed ? "div" : "main";
  // reloading without a connection would leave the app for the browser's own error page
  const again = () => (navigator.onLine ? window.location.reload() : setOffline(true));
  return (
    <Page className={`mx-auto grid ${framed ? "py-12" : "min-h-dvh"} max-w-md content-center justify-items-start gap-3 p-6`}>
      <h1 ref={title} tabIndex={-1} className="font-display text-2xl font-bold">{t("hm.pageFailed.title")}</h1>
      <p role="alert" className="text-base">
        {t("hm.pageFailed.body")}
      </p>
      <p role="status" className="text-base font-medium">
        {offline && t("hm.pageFailed.offline")}
      </p>
      <Button icon={<RotateCw className="size-4" aria-hidden />} onClick={again}>
        {t("common.retry")}
      </Button>
    </Page>
  );
}

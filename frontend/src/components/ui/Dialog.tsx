import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { buttonClass } from "./Button";

/** Open dialogs, innermost last: only the top one handles Escape/Tab (dialogs can nest). */
const stack: symbol[] = [];
/**
 * The page's own overflow, saved when the first dialog opens and restored when the last one closes.
 * Per-dialog saving broke nesting: a confirm opened over a dialog saved "hidden", and when both closed
 * together (Cancel → Discard) the outer cleanup ran first, so the page stayed unscrollable.
 */
let pageOverflow = "";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const FIELD = 'input:not([disabled]):not([type="hidden"]):not([type="file"]):not([type="search"]):not([readonly]), select:not([disabled]), textarea:not([disabled])';

/**
 * Accessible modal: role=dialog + aria-modal, labelled by its title, focus moves in on open and
 * returns to the opener on close, Tab is trapped, Escape closes. On small screens it is a bottom sheet.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  protectChanges = false,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  protectChanges?: boolean;
}) {
  const { t } = useTranslation();
  const [dirty, setDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const requestClose = () => { if (protectChanges && dirty) setDiscard(true); else onClose(); };
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = requestClose;

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;
    const me = Symbol("dialog");
    if (stack.length === 0) pageOverflow = document.body.style.overflow;
    stack.push(me);
    const panel = panelRef.current;
    // where the reader starts: the marked control, else the first field, else the first control of the
    // content; never the close button, which would announce the way out before the content
    const body = bodyRef.current;
    const marked = panel?.querySelector<HTMLElement>("[autofocus], [data-autofocus]");
    // a marked control that is still waiting (a photo loading) cannot take focus: start at the title
    const first = marked?.matches(":disabled")
      ? null
      : marked ?? body?.querySelector<HTMLElement>(FIELD) ?? footRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? body?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel)?.focus({ preventScroll: !first });
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === "Tab" && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!items.length) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    // the page behind cannot be reached by a pointer, a keyboard or a screen reader until the last dialog closes
    const page = document.getElementById("root");
    page?.setAttribute("inert", "");
    return () => {
      document.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(me), 1);
      if (stack.length === 0) {
        document.body.style.overflow = pageOverflow;
        page?.removeAttribute("inert"); // before focus goes back to the control that opened the dialog
      }
      // a nested dialog's opener may have closed with its parent; focusing it would drop focus
      if (openerRef.current instanceof HTMLElement && openerRef.current.isConnected) openerRef.current.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open || !protectChanges || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open, protectChanges, dirty]);

  if (!open) return null;
  const width = size === "lg" ? "sm:max-w-3xl" : size === "sm" ? "sm:max-w-md" : "sm:max-w-xl";
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink/50" aria-hidden onClick={requestClose} />
      <div
        ref={panelRef}
        onChangeCapture={() => protectChanges && setDirty(true)}
        onClickCapture={(e) => {
          const button = (e.target as HTMLElement).closest("button");
          if (protectChanges && dirty && button?.textContent?.trim() === t("common.cancel")) {
            e.stopPropagation();
            setDiscard(true);
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full ${width} flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <h2 id={titleId} className="font-display text-lg font-semibold">
              {title}
            </h2>
            {description && (
              <p id={descId} className="mt-0.5 text-sm text-ink-muted">
                {description}
              </p>
            )}
          </div>
          <button type="button" onClick={requestClose} className="-my-2 -mr-2 grid size-11 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-stone-100" aria-label={t("common.close")}>
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div ref={bodyRef} className="overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div ref={footRef} className="flex flex-wrap justify-end gap-2 border-t border-stone-200 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
      {discard && <ConfirmDialog open title={t("everyday.discardTitle")} body={t("everyday.discardBody")} confirmLabel={t("everyday.discard")} cancelLabel={t("everyday.keepEditing")} onClose={() => setDiscard(false)} onConfirm={() => { setDirty(false); setDiscard(false); onClose(); }} danger />}
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger,
  loading,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  /** What staying means, when "Cancel" would be ambiguous ("Keep editing"). */
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className={buttonClass("secondary")} onClick={onClose}>
            {cancelLabel ?? t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={loading}
            className={buttonClass(danger ? "danger" : "primary")}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {body && <div className="text-base text-ink">{body}</div>}
      {children}
    </Dialog>
  );
}

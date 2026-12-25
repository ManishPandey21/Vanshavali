import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SlidersHorizontal } from "lucide-react";
import { useMedia } from "../../lib/useMedia";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

export const PHONE = "(max-width: 639px)";

/** Chart settings: in a row where there is room, behind one button on a phone (audit item 37). */
export function ChartOptions({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const phone = useMedia(PHONE);
  const [open, setOpen] = useState(false);
  if (!phone) return <div className="no-print flex flex-wrap items-end gap-3">{children}</div>;
  return (
    <>
      <Button size="sm" variant="secondary" className="no-print" icon={<SlidersHorizontal className="size-4" aria-hidden />} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {t("chart.options")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("chart.options")} size="sm" footer={<Button className="w-full" onClick={() => setOpen(false)}>{t("treeView.done")}</Button>}>
        <div className="space-y-4">{children}</div>
      </Dialog>
    </>
  );
}

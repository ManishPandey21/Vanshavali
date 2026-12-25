import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Share2 } from "lucide-react";
import { drawCard, type Card } from "../../lib/cards";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { ErrorAlert, Spinner } from "./feedback";

/** Shows a picture before it leaves the phone, then shares it (WhatsApp and others) or saves it. */
export function SharePicture({ card, title, alt, fileName, onClose }: { card: Card; title: string; alt: string; fileName: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const key = JSON.stringify(card);
  useEffect(() => {
    let live = true;
    let url = "";
    setError(null);
    drawCard(JSON.parse(key) as Card)
      .then((blob) => {
        if (!live) return;
        const file = new File([blob], `${fileName}.png`, { type: "image/png" });
        url = URL.createObjectURL(blob);
        setMade({ file, url });
      })
      .catch((e: unknown) => live && setError(e));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, fileName]);
  const canShare = useMemo(() => !!made && typeof navigator.canShare === "function" && navigator.canShare({ files: [made.file] }), [made]);
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={
        <span data-autofocus tabIndex={-1} className="outline-none">
          {title}
        </span>
      }
      description={t("cards.check")}
      footer={
        made && (
          <>
            <a href={made.url} download={made.file.name} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-4 text-base font-semibold text-ink hover:bg-stone-50">
              <Download className="size-5" aria-hidden />
              {t("cards.save")}
            </a>
            {canShare && (
              // closing the phone's own share sheet is not an error
              <Button icon={<Share2 className="size-5" aria-hidden />} onClick={() => void navigator.share({ files: [made.file] }).catch(() => undefined)}>
                {t("cards.share")}
              </Button>
            )}
          </>
        )
      }
    >
      <ErrorAlert error={error} />
      {made ? <img src={made.url} alt={alt} className="mx-auto max-h-[60vh] w-auto max-w-full rounded-lg border border-stone-200" /> : !error && <Spinner />}
      {made && !canShare && <p className="mt-3 text-base text-ink-muted">{t("cards.saveFirst")}</p>}
    </Dialog>
  );
}

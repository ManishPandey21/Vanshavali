import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MessageCircle } from "lucide-react";
import { buttonClass } from "../ui/Button";

/** A WhatsApp share link without a phone number: the user picks the chat, and we never collect numbers. */
export function whatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/** Opens WhatsApp with a ready message. We send nothing ourselves and learn nothing about it. */
export function WhatsAppLink({ message, children, className = "" }: { message: string; children: ReactNode; className?: string }) {
  const { t } = useTranslation();
  return (
    <a href={whatsappShareUrl(message)} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "md", `bg-leaf-700! hover:bg-leaf-700/90! ${className}`)}>
      <MessageCircle className="size-4" aria-hidden />
      {children}
      <span className="sr-only"> {t("common.opensInNewTab")}</span>
    </a>
  );
}

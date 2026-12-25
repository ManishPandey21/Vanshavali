import { useState, type InputHTMLAttributes } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff } from "lucide-react";

/** A password box with a "Show password" button (UX audit A7). It never remembers the choice. */
export function PasswordInput({ className = "", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <span className="relative block">
      <input {...props} type={shown ? "text" : "password"} autoCapitalize="none" spellCheck={false} className={`input pr-12 ${className}`} />
      <button
        type="button"
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-ink-muted hover:text-ink"
        aria-label={t(shown ? "auth.hidePassword" : "auth.showPassword")}
        aria-controls={props.id}
        onClick={() => setShown(!shown)}
      >
        <Icon className="size-5" aria-hidden />
      </button>
    </span>
  );
}

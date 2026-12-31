import { useEffect, useId, useRef, useState, type ReactNode, type KeyboardEvent } from "react";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LiveRegion } from "./feedback";

export interface ComboOption<T> {
  key: string;
  value: T;
  label: ReactNode;
  textValue: string;
}

/**
 * ARIA 1.2 combobox (editable input + listbox popup). The caller owns the text and the options
 * (usually fetched from the API as the user types).
 */
export function Combobox<T>({
  label,
  text,
  onTextChange,
  options: given,
  onSelect,
  loading: fetching,
  stale,
  placeholder,
  hint,
  error,
  emptyText,
  labelHidden,
  inputProps,
  count,
  icon,
  enterTakesFirst,
}: {
  label: ReactNode;
  text: string;
  onTextChange: (s: string) => void;
  options: ComboOption<T>[];
  onSelect: (v: T) => void;
  loading?: boolean;
  /**
   * The options still answer an earlier text. They are taken away until the right ones are here: a list
   * that changes under the finger gives the reader somebody they did not choose.
   */
  stale?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  /** shown under the field and announced with it (aria-describedby + aria-invalid) */
  error?: string | null;
  emptyText?: string;
  labelHidden?: boolean;
  inputProps?: { lang?: string; "aria-invalid"?: boolean; required?: boolean; "data-autofocus"?: boolean; type?: "search"; className?: string };
  /** how many results to announce, when the list also holds a row that is not a result */
  count?: number;
  /** drawn inside the field, before the text */
  icon?: ReactNode;
  /** Enter without the arrow keys takes the first option */
  enterTakesFirst?: boolean;
}) {
  const { t } = useTranslation();
  const options = stale ? [] : given;
  const loading = fetching || stale;
  const id = useId();
  const [open, setOpen] = useState(false);
  // the list closes a moment after the input loses focus (so a click on an option lands first);
  // the timer is cancelled on re-focus and on unmount, so it never updates a removed component
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(closing.current), []);
  const [active, setActive] = useState(-1);
  const listId = `${id}-list`;
  const showList = open && (options.length > 0 || (!!emptyText && text.trim().length > 0 && !loading));
  // Search-as-you-type results arrive asynchronously; announce how many (WCAG 4.1.3).
  const status = open && text.trim() && !loading ? (options.length ? t("people.resultCount", { count: count ?? options.length }) : (emptyText ?? "")) : "";

  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    onSelect(o.value);
    setOpen(false);
    setActive(-1);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && open && (active >= 0 || (enterTakesFirst && options.length > 0))) {
      e.preventDefault();
      choose(Math.max(0, active));
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className={labelHidden ? "sr-only" : "label"}>
        {label}
      </label>
      <div className="relative">
        {icon}
        <input
          id={id}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 && showList ? `${id}-opt-${active}` : undefined}
          aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          className="input pr-8"
          value={text}
          placeholder={placeholder}
          onChange={(e) => {
            onTextChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            clearTimeout(closing.current);
            setOpen(true);
          }}
          onBlur={() => {
            clearTimeout(closing.current);
            closing.current = setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={onKey}
          {...inputProps}
        />
        {loading && <Loader2 className="absolute right-3 top-3.5 size-4 animate-spin text-ink-muted" aria-hidden />}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="field-error">
          {error}
        </p>
      )}
      <ul
        id={listId}
        role="listbox"
        className={`absolute z-30 mt-1 max-h-80 w-full overflow-auto rounded-lg border border-stone-300 bg-white py-1 shadow-lg ${showList ? "" : "hidden"}`}
      >
        {options.map((o, i) => (
          <li
            key={o.key}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            className={`cursor-pointer px-3 py-2.5 text-base ${i === active ? "bg-haldi-100" : "hover:bg-parchment"}`}
            onMouseDown={(e) => {
              e.preventDefault();
              choose(i);
            }}
          >
            {o.label}
          </li>
        ))}
        {options.length === 0 && emptyText && <li className="px-3 py-2.5 text-base text-ink-muted">{emptyText}</li>}
      </ul>
      <LiveRegion message={status} />
    </div>
  );
}

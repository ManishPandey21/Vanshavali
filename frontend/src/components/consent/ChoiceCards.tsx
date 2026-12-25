import { useId, type ReactNode } from "react";

/** A short question answered with one tap. Nothing is chosen beforehand. */
export function ChoiceCards<T extends string>({ legend, hint, error, value, onChange, options }: { legend: ReactNode; hint?: ReactNode; error?: string | null; value: T | null; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  const id = useId();
  return (
    <fieldset aria-describedby={hint ? `${id}-h` : undefined}>
      <legend className="text-base font-semibold">{legend}</legend>
      {hint && (
        <p id={`${id}-h`} className="hint mt-1">
          {hint}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-12 flex-1 basis-36 cursor-pointer items-center gap-3 rounded-lg border bg-white px-4 text-base ${value === o.value ? "border-kumkum-700 font-semibold" : "border-stone-300"}`}>
            <input type="radio" name={id} className="size-5 shrink-0 accent-kumkum-700" data-invalid={error ? true : undefined} aria-describedby={error ? `${id}-e` : undefined} checked={value === o.value} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-e`} role="alert" className="mt-2 text-base font-medium text-red-800">
          {error}
        </p>
      )}
    </fieldset>
  );
}

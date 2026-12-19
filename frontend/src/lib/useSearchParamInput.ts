import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useDebounced } from "./useDebounced";

/**
 * A text input mirrored into one URL search param (so the query survives reload and back/forward).
 *
 * The input is driven by local state, never by the URL directly: React Router runs navigations in a
 * transition, and a controlled input bound to the URL reverts its DOM value between fast keystrokes,
 * dropping characters. The URL is written only once typing settles; a URL change that did not come
 * from this input (back/forward, a link) is adopted into the input.
 *
 * `debounced` is the trimmed query to search for; `pending` is true while the input runs ahead of it,
 * so the page can say that the results on screen belong to an earlier query.
 */
export function useSearchParamInput(key = "q", delay = 300) {
  const [params, setParams] = useSearchParams();
  const urlValue = params.get(key) ?? "";
  const [value, setValue] = useState(urlValue);
  const settled = useDebounced(value, delay);
  const lastWritten = useRef(urlValue);
  const adoptingUrl = useRef(false);

  useEffect(() => {
    if (urlValue === lastWritten.current) return;
    adoptingUrl.current = true;
    lastWritten.current = urlValue;
    setValue(urlValue);
  }, [urlValue]);

  useEffect(() => {
    // External navigation wins immediately; its new input has not debounced yet.
    if (adoptingUrl.current) {
      adoptingUrl.current = false;
      return;
    }
    if (value !== settled || settled === lastWritten.current) return;
    lastWritten.current = settled;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (settled) next.set(key, settled);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }, [settled, value, urlValue, key, setParams]);

  const debounced = settled.trim();
  return { value, setValue, debounced, pending: value.trim() !== debounced };
}

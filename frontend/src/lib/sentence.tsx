import { Fragment, type ReactNode } from "react";
import type { TFunction } from "i18next";

const MARK = "\u0001";

/**
 * A translated sentence with links inside it: each entry of `parts` takes the place of its
 * `{{name}}`, wherever the language puts it. Names are never read as markup.
 */
export function sentence(t: TFunction, key: string, parts: Record<string, ReactNode>, options: Record<string, unknown> = {}): ReactNode {
  const marked = Object.fromEntries(Object.keys(parts).map((k) => [k, `${MARK}${k}${MARK}`]));
  const pieces = String(t(key, { ...options, ...marked })).split(MARK);
  return pieces.map((s, i) => <Fragment key={i}>{i % 2 ? parts[s] : s}</Fragment>);
}

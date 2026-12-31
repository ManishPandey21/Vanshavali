import { useState } from "react";
import type { SexAtBirth } from "../../api/types";
import { useThumbnail } from "../../api/hooks/home";
import { useOptionalTreeId } from "../../lib/tree-context";

/** Initials for an avatar: first letters of the first two words ("Anand Iyer" → "AI", "आनंद" → "आ"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  // Array.from keeps a Devanagari letter together with nothing after it; good enough for a badge.
  return words
    .slice(0, 2)
    .map((w) => Array.from(w)[0] ?? "")
    .join("")
    .toUpperCase();
}

const TONE: Record<string, string> = {
  male: "bg-indigo-deep/10 text-indigo-deep",
  female: "bg-kumkum-100 text-kumkum-800",
};
const DIMS = {
  sm: "size-9 text-sm",
  md: "size-10 text-sm sm:size-11",
  lg: "size-16 text-xl",
  xl: "size-24 text-3xl sm:size-28",
};

/**
 * A person's photo in a circle, or their initials until there is one (tinted by sex at birth).
 * Decorative: the name is always next to it, so screen readers do not hear it twice.
 */
export function PersonAvatar({ name, sex, photoId, size = "md", print = false }: { name: string; sex?: SexAtBirth | null; photoId?: string | null; size?: keyof typeof DIMS; /** load at once: a photo further down must be there when the page is printed */ print?: boolean }) {
  const treeId = useOptionalTreeId();
  const thumb = useThumbnail(treeId ?? "", treeId ? photoId : null);
  const [failed, setFailed] = useState<string | null>(null);
  const url = thumb.data && thumb.data !== failed ? thumb.data : null;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold ${DIMS[size]} ${TONE[sex ?? ""] ?? "bg-stone-200 text-stone-700"}`}>
      {url ? <img src={url} alt="" className="size-full object-cover" loading={print ? "eager" : "lazy"} onError={() => setFailed(url)} /> : initials(name)}
    </span>
  );
}

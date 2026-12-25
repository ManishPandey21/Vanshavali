import type { ReactNode } from "react";
import { Sprout } from "lucide-react";

/**
 * A moment worth marking: the first tree, the first relative who joins. Quiet on purpose: a leaf-green
 * note that rises into place once, and stands still for anyone who asked for less motion.
 */
export function FamilyMoment({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div role="status" className="rounded-xl border border-leaf-700/30 bg-leaf-50 p-4 motion-safe:animate-rise sm:p-5">
      <p className="flex items-start gap-3 font-display text-xl leading-snug font-semibold text-leaf-700">
        <Sprout className="mt-0.5 size-6 shrink-0" aria-hidden />
        {title}
      </p>
      {children && <div className="mt-2 text-base">{children}</div>}
    </div>
  );
}

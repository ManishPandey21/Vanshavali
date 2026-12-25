import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Search } from "lucide-react";
import { useSearch } from "../../api/hooks/heritage";
import type { PersonSummary } from "../../api/types";
import { useDebounced } from "../../lib/useDebounced";
import { PersonOption } from "../person/PersonOption";
import { Combobox, type ComboOption } from "../ui/Combobox";

type Choice = { person: PersonSummary } | "all";
const MAX = 6;

/**
 * The search box in the page header (audit item 43). It suggests people while you type; choosing one
 * opens their page. Enter without choosing, or the last row, opens the full search.
 */
export function HeaderSearch({ treeId, className = "" }: { treeId: string; className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const typed = text.trim();
  const q = useDebounced(typed, 200);
  const search = useSearch(treeId, q, ["person"]);
  const settled = q === typed && !search.isFetching;
  const people = typed && q ? (search.data?.hits ?? []).flatMap((h) => (h.person ? [h.person] : [])).slice(0, MAX) : [];
  const all = () => {
    setText("");
    navigate(`/t/${treeId}/search${typed ? `?q=${encodeURIComponent(typed)}` : ""}`);
  };
  const options: ComboOption<Choice>[] = [
    ...people.map((p) => ({ key: p.id, value: { person: p }, textValue: p.display_name, label: <PersonOption person={p} /> })),
    ...(typed
      ? [
          {
            key: "__all",
            value: "all" as const,
            textValue: typed,
            label: (
              <span className="flex min-h-9 items-center gap-3 font-medium text-kumkum-800 [overflow-wrap:anywhere]">
                <Search className="size-5 shrink-0" aria-hidden />
                {settled && !people.length ? t("ppl.search.noneSeeAll", { q: typed }) : t("ppl.search.seeAll", { q: typed })}
              </span>
            ),
          },
        ]
      : []),
  ];
  return (
    <form
      role="search"
      className={`relative ${className}`}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        all();
      }}
    >
      <Search className="pointer-events-none absolute top-3.5 left-3 z-10 size-4 text-ink-muted" aria-hidden />
      <Combobox<Choice>
        label={t("shell.search")}
        labelHidden
        text={text}
        onTextChange={setText}
        options={options}
        count={people.length}
        loading={!!typed && !settled}
        stale={!!typed && (q !== typed || search.isPlaceholderData)}
        placeholder={t("shell.search")}
        inputProps={{ type: "search", className: "input !pl-9 pr-9" }}
        onSelect={(c) => {
          if (c === "all") return all();
          setText("");
          navigate(`/t/${treeId}/people/${c.person.id}`);
        }}
      />
    </form>
  );
}

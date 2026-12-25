/**
 * Rendering helpers for `/relationship-path` answers.
 *
 * The relationship words themselves (चाचा / ताऊ, मामा…) come from the API's `terms`, chosen from
 * reviewed regional packs on the server (ADR-0026 §6); their test matrix runs there for every pack.
 * This file only reads a chain literally in the UI language ("father's brother", "पिता के भाई").
 */

export type KinWord =
  | "father"
  | "mother"
  | "parent"
  | "son"
  | "daughter"
  | "child"
  | "brother"
  | "sister"
  | "sibling"
  | "husband"
  | "wife"
  | "spouse";

export interface AgeOrder {
  chain_index: number;
  person_id: string;
  relative_to_id: string;
  order: "elder" | "younger" | "unknown";
  basis: "family_confirmed" | "birth_dates" | "unknown";
  record_id?: string | null;
  dates_disagree?: boolean;
}

const HI_WORDS: Record<string, string> = {
  father: "पिता",
  mother: "माता",
  parent: "माता-पिता",
  son: "बेटा",
  daughter: "बेटी",
  child: "संतान",
  brother: "भाई",
  sister: "बहन",
  sibling: "भाई-बहन",
  husband: "पति",
  wife: "पत्नी",
  spouse: "जीवनसाथी",
};

const FEMININE = new Set(["mother", "daughter", "sister", "wife", "child"]);

const HI_AGED: Record<string, Record<"elder" | "younger", string>> = {
  brother: { elder: "बड़े भाई", younger: "छोटे भाई" },
  sister: { elder: "बड़ी बहन", younger: "छोटी बहन" },
  sibling: { elder: "बड़े भाई-बहन", younger: "छोटे भाई-बहन" },
};

/**
 * "father's brother" / "पिता के भाई" — a literal reading of the chain, always available. With age
 * orders it says "father's elder brother" / "पिता के बड़े भाई" where the order is known.
 */
export function describeChain(chain: readonly string[], lang: string, ageOrders: readonly AgeOrder[] = []): string {
  if (!chain.length) return "";
  const known = (i: number) => {
    const a = ageOrders.find((x) => x.chain_index === i);
    return a && a.order !== "unknown" ? a.order : null;
  };
  if (lang.startsWith("hi")) {
    const words = chain.map((w, i) => {
      const age = known(i);
      if (w === "son" && i < chain.length - 1) return "बेटे"; // oblique before a postposition: "बेटे की पत्नी"
      return (age && HI_AGED[w]?.[age]) || HI_WORDS[w] || w.replace(/_/g, " ");
    });
    // "भाई की पत्नी", "पत्नी के भाई", "भाई का बेटा": the postposition agrees with the noun that follows;
    // elders and equals take the respectful plural, a son at the end does not
    const link = (i: number) => (FEMININE.has(chain[i]) ? "की" : chain[i] === "son" && i === chain.length - 1 ? "का" : "के");
    return words.reduce((acc, w, i) => (i === 0 ? w : `${acc} ${link(i)} ${w}`), "");
  }
  const words = chain.map((w, i) => {
    const age = known(i);
    const word = w.replace(/_/g, " ");
    return age && w in HI_AGED ? `${age} ${word}` : word;
  });
  return words.reduce((acc, w, i) => (i === 0 ? w : `${acc}'s ${w}`), "");
}

/** What someone is to the reader, for a card or a list row: the family's word, and the plain one. */
export function relationText(relation: { label?: string | null; chain?: string[]; terms?: { term: string; lang: string }[] } | null | undefined, lang: string): { word: string; wordLang: string; plain: string | null } | null {
  if (!relation) return null;
  const term = relation.terms?.[0];
  const plain = lang.startsWith("hi") ? describeChain(relation.chain ?? [], "hi") : (relation.label ?? describeChain(relation.chain ?? [], "en"));
  if (term && term.term !== plain) return { word: term.term, wordLang: term.lang, plain: lang.startsWith("hi") ? null : plain || null };
  return plain ? { word: plain, wordLang: lang.startsWith("hi") ? "hi" : "en", plain: null } : null;
}

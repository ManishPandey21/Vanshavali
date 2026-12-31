/**
 * Render payloads (ADR-0017). The API builds these as the requesting user (privacy already
 * applied) and the renderer only draws them: it never fetches data itself.
 */

export type ThemeName = "heritage" | "dusk" | "minimal";

export interface Branding {
  title: string;
  subtitle?: string | null;
  treeName?: string | null;
  footer?: string | null;
}

/** Music the renderer makes itself (ADR-0055 §4). Absent or null = a silent film. */
export interface Music {
  piece: "bhupali";
}

/** The relationship a film ends on: the people on the way, from the younger to the elder (ADR-0055 §3). */
export interface Kin {
  path: string[];
  caption: string;
}

export interface PersonCard {
  id: string;
  name: string;
  years?: string | null;
  birthYear?: number | null;
  birthPlace?: string | null;
  village?: string | null;
  living?: boolean;
  /** Drawn as the mark on the side of a card; older payloads only say `living`. */
  status?: "living" | "deceased" | "unknown" | null;
  completeness?: number | null;
  colorKey?: string | null;
}

export interface LegendEntry {
  key: string;
  label: string;
}

export interface SlotNode {
  slot: number;
  generation: number;
  hidden: boolean;
  person: PersonCard | null;
  /** How this person is a parent of the one below them. */
  parentType?: string | null;
  parentLineage?: string | null;
}

export interface FanPayload {
  kind: "fan";
  generations: number;
  colorBy: string;
  nodes: SlotNode[];
  legend: LegendEntry[];
  missingSlots: number[];
  /** Recorded, but this person already stands elsewhere in the chart. */
  repeatedSlots?: number[];
  kin?: Kin | null;
}

export interface PedigreePayload {
  kind: "pedigree";
  generations: number;
  colorBy: string;
  nodes: SlotNode[];
  legend: LegendEntry[];
  missingSlots: number[];
  /** Recorded, but this person already stands elsewhere in the chart. */
  repeatedSlots?: number[];
}

export interface TreeNode {
  id: string;
  generation: number;
  hidden: boolean;
  partner: boolean;
  person: PersonCard | null;
  sex?: string | null;
  /** Place in the order of birth; the year itself may be left out. */
  order?: number | null;
}

export interface FamilyTreePayload {
  kind: "family_tree";
  direction: "ancestors" | "descendants";
  rootId: string;
  nodes: TreeNode[];
  edges: { source: string; target: string; type?: string | null; lineage?: string | null }[];
  unions: { a: string; b: string; type?: string | null; startYear?: number | null }[];
  kin?: Kin | null;
}

export interface LifespanBar {
  name: string;
  start: number;
  end: number | null;
  endKnown: boolean;
  living: boolean;
  colorKey?: string | null;
  events: { year: number; label: string }[];
}

export interface LifespanPayload {
  kind: "lifespan";
  rows: LifespanBar[];
  minYear: number;
  maxYear: number;
  periods: { label: string; startYear: number; endYear: number }[];
  legend: LegendEntry[];
}

export interface TimelinePhoto {
  src: string; // data: URI embedded by the API (only photos the requester may open)
  caption?: string | null;
}

export interface TimelineEvent {
  label: string;
  dateDisplay?: string | null;
  year?: number | null;
  place?: string | null;
  description?: string | null;
  relatives: string[];
  photos: TimelinePhoto[];
}

export interface EventTimelinePayload {
  kind: "event_timeline";
  person: { name: string; years?: string | null };
  events: TimelineEvent[];
}

export type ChartData = FanPayload | PedigreePayload | FamilyTreePayload | LifespanPayload | EventTimelinePayload;

export interface RenderProps {
  [key: string]: unknown;
  theme: ThemeName;
  branding: Branding;
  generatedAt: string;
  locale?: string;
  /** Every fixed word, in the film's language (backend `render/words.py`). */
  words?: Record<string, string>;
  music?: Music | null;
  narration?: null;
  data: ChartData;
}

export const COMPOSITION_IDS = {
  fan: "FanChart",
  pedigree: "PedigreeChart",
  family_tree: "FamilyTree",
  lifespan: "LifespanTimeline",
  event_timeline: "EventTimeline",
} as const;

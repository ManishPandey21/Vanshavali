/** The film's fixed words come with the payload (backend `render/words.py`), in the film's language.
 * These are for payloads made before that. */
import type { RenderProps } from "./types";

const ENGLISH: Record<string, string> = {
  private: "Private",
  not_recorded: "Not recorded",
  already_shown: "Already shown",
  married: "m. {year}",
  role_male: "Son",
  role_female: "Daughter",
  role_other: "Child",
  generations: "{n} generations",
  generations_one: "1 generation",
  people: "{n} people",
  people_one: "1 person",
  in_full_picture: "{n} more people are in this picture without a closer look",
  in_full_picture_one: "1 more person is in this picture without a closer look",
  made_with: "Vanshavali",
  key_marriage: "Married",
  key_ended: "Divorced or separated",
  key_couple: "Parents together",
  key_birth: "Child by birth",
  key_adopted: "Adopted",
  key_step: "Step or foster",
  key_other: "Other tie",
};

export type Say = (key: string, values?: Record<string, string | number>) => string;

export const sayer = (props: RenderProps): Say => (key, values = {}) =>
  (props.words?.[key] ?? ENGLISH[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));

export const counted = (say: Say, key: string, n: number) => (n === 1 ? say(`${key}_one`) : say(key, { n }));

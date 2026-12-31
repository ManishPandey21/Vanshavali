# ADR-0053: Music and narration in family films

- Status: Accepted as direction; **no code yet** (Phase 5) · Date: 2026-12-26
- Relates to: ADR-0045 (memories), ADR-0051, ADR-0052
- Amended by [ADR-0055](0055-films-that-grow-the-family.md) §4: films may carry a piece composed by the renderer itself, without any recording

## Context
Films are silent. The payload has empty sound slots. Sound brings rights, privacy and taste questions that are cheaper to
settle before code.

## Decision
1. **The family's own voice first.** Narration comes from recordings the family already keeps (ADR-0045) or records for the film. Everyone heard
   is a subject of the film (ADR-0052), so withdrawing a recording withdraws the film.
2. **No computer voice now.** Cloud speech services would send names of living people outside the India-hosted boundary. A self-hosted voice needs
   its own ADR on quality in Hindi and on consent. A cloned voice of a relative is excluded.
3. **Music is a small catalogue**, 6 to 8 instrumental pieces, commissioned or licensed. For each: title, maker, licence, proof, territory, expiry. A
   traditional raga is free; a recording of it is not. A track without proof cannot be switched on.
4. **A family's own music** needs a statement that they may use it, stays inside their films and is never offered to others.
5. Speech is always above music. Every spoken part has a caption, or the film says that none exists.
6. Sound files are validated and scanned like any upload, then decoded with limits on length, channels and time.

## Stress test
| Question | Answer |
|---|---|
| Is silence acceptable until then? | Yes: a film must already make sense without sound for many viewers |
| Could a licensed track be withdrawn? | Yes. Its expiry stops new films; finished films follow the licence's own terms, recorded with the track |

## Consequences
Nothing is bought or commissioned by this decision. Phase 5 needs the owner's approval of the tracks and their cost.

# ADR-0055: Family films grow the family, end on a relationship, and carry music of their own

- Status: Accepted · Date: 2026-12-26 (the owner approved "oldest first" and asked for music while the tree grows)
- Amends: ADR-0051 §3 (camera, size of names), ADR-0053 §3 (music). Relates to: ADR-0026 (kinship words), ADR-0052 (privacy)

## Context
In the first real films every card and line was on screen from the start and only the names faded in: empty boxes, no story. The camera
cut cards at the edge of the picture, the film ended on a number, and it was silent. The landing page's sample tree does it better: a couple,
their marriage, the line down, their children, and at last a relationship traced along the tree.

## Decision
### 1. Nobody is drawn before their turn
A planner (`renderer/src/camera.ts`) orders the family as a story: parents appear, the marriage line and ring join them, the line runs down,
the children arrive in order of birth with a "Son" / "Daughter" tag, then those who married them. It starts with the oldest couple of the
starting person's own line. A parent who has parents of their own in the film waits until that family has been told, so several old lines grow down until they
meet in a marriage. The order and the times are a pure function of the payload, as before.

### 2. The camera shows what has grown
| Rule | Value |
|---|---|
| Family so far fits at a readable size | the whole of it is in view, and the picture widens as it grows |
| It no longer fits | the couple and children being told are in view, placed so that as few other cards as possible are cut |
| Name height while the camera rests | at least 20 px at 1280×720 (30 px at 1080 lines); it was 24 |
| Head of the picture | the film's title, and how many people and generations have appeared |
| More than five minutes | the closest relatives are told one by one; everyone else arrives row by row in the closing picture, and is counted |

### 3. The film ends on one relationship
The server (never the renderer) chooses it: a grandparent of the starting person (the father's father first), or a grandchild when the film shows
descendants, else a parent or child. It is worded by the same code as the relationship page, in the maker's own language and region where there is a
word. There is no ending when anyone on the way is private, unnamed or missing from the film, or when no word is known. A word in a script
the film has no letters for is written in Latin letters.

### 4. Music is composed, not chosen
`renderer/scripts/music.mjs` makes a quiet original piece for each film from numbers alone: a drone and plucked notes on the traditional five-note scale of
raga Bhupali, one note as each person appears, fading out at the end. **No recording, sample or outside melody is used**, so there is no
licence to buy, prove or lose. This is allowed beside the catalogue of ADR-0053 §3, which still needs the owner's approval of tracks and cost.
The same film always has the same music. It is on by default in films that grow (family tree, fan, pedigree) and can be switched off. Lives and life stories
stay silent: they may tell of a death. The music carries no information.

### 5. Fan chart
Unrecorded ancestors are a thin outline and not a full box; rings that hold nobody are not drawn; names may take two lines. It ends on the same relationship.

## Stress test
| Question | Answer |
|---|---|
| Can the ending reveal a hidden person or a child? | No. Everyone on the way must be a named card of this film; the same rule decides both. Tested |
| Does "Son" say anything new about someone? | The card of an unnamed child or a private person has no tag. For everyone else the colours of the lines already followed the recorded sex |
| Cousins who married, a child with two sets of parents, a contradictory loop? | Each family is told once and each person appears once; a guard ends loops; a line waits for both its ends |
| Does a relationship corrected later make old films wrong? | As with every fact in a film (ADR-0052): copies already saved do not change |
| Is a film without sound still complete? | Yes. Everything is on screen |

## Consequences
FFmpeg joins the music to the finished picture without encoding the picture again. Films last about as long as before.

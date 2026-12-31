"""Film payloads (ADR-0017, ADR-0051, ADR-0052): built *as the requester* from the visualization APIs.

The renderer only draws what is in the payload. Everything here goes through the same privacy path
as the on-screen charts (visible subjects, redacted dates and places, document checks for photos),
so a film can never show more than its maker could see. On top of that the careful defaults apply:
living people by name only, minors left out. Each payload comes with the list of who and what it
shows, and with counts of whatever it could not show: nothing is dropped in silence.
"""

from __future__ import annotations

import base64
import datetime as dt
import re
import uuid
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field
from itertools import pairwise
from typing import Any

from sqlalchemy import select

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.authz.privacy import Subject
from app.core.errors import Forbidden, Unprocessable
from app.core.storage import get_store
from app.models import Document, DocumentDerivative, FamilyBranch
from app.models.enums import ChartType, DerivativeKind, ProfileStatus, RenderSubjectKind
from app.modules.documents.access import can_download
from app.modules.genealogy import engine, lookup
from app.modules.genealogy.schemas import GraphUnion, PersonSummary, RelationshipPathOut
from app.modules.kinship.service import terms_for
from app.modules.render import words
from app.modules.render.schemas import RenderSettings
from app.modules.visualization import service as viz
from app.modules.visualization.schemas import AncestryNode, VizPerson

COMPOSITIONS = {
    ChartType.FAN: "FanChart",
    ChartType.PEDIGREE: "PedigreeChart",
    ChartType.FAMILY_TREE: "FamilyTree",
    ChartType.LIFESPAN: "LifespanTimeline",
    ChartType.EVENT_TIMELINE: "EventTimeline",
}
GROWING = {ChartType.FAMILY_TREE, ChartType.FAN, ChartType.PEDIGREE}
MAX_TREE_NODES = 500  # more is refused, never cut (ADR-0051 §4)
FAN_GENERATIONS = 6
PEDIGREE_GENERATIONS = 5
MAX_LIFESPAN_ROWS = 120
MAX_ROW_EVENTS = 6
MAX_EVENTS = 70  # four seconds each, inside the five-minute limit
MAX_PHOTOS = 12
MAX_PHOTO_BYTES = 600 * 1024
OTHER = "__other__"

SubjectKey = tuple[RenderSubjectKind, uuid.UUID]


@dataclass
class Film:
    composition: str
    props: dict[str, Any]
    subjects: dict[SubjectKey, set[str]]  # who and what it shows, and which facts (ADR-0052 §2)
    notes: dict[str, int]


@dataclass
class Cast:
    """Applies the careful defaults and keeps the record of who is shown."""

    ctx: TreeContext
    s: RenderSettings
    subjects: dict[SubjectKey, set[str]] = field(default_factory=dict)
    notes: Counter[str] = field(default_factory=Counter)
    _known: dict[uuid.UUID, Subject] = field(default_factory=dict)

    def say(self, key: str, **values: Any) -> str:
        return words.say(self.s.locale, key, **values)

    def load(self, ids: Iterable[uuid.UUID]) -> None:
        self._known |= lookup.visible_subjects(self.ctx, set(ids) - set(self._known))

    def is_child(self, pid: uuid.UUID) -> bool:
        """Under 18 and not asked for: this film does not name them."""
        s = self._known.get(pid)
        return s is not None and s.is_minor and not self.s.include_minors

    def name_only(self, pid: uuid.UUID) -> bool:
        s = self._known.get(pid)
        return s is None or (s.is_protected and not self.s.include_living_details)

    def shows(self, kind: RenderSubjectKind, sid: uuid.UUID, *facts: str) -> None:
        self.subjects.setdefault((kind, sid), set()).update(facts)

    def person(self, p: VizPerson | PersonSummary, color_key: str | None = None) -> dict[str, Any]:
        """The card of someone this film names."""
        careful = self.name_only(p.id)
        subject = self._known.get(p.id)
        if subject is not None and subject.is_protected:
            self.notes["living_name_only" if careful else "living_with_details"] += 1
            if subject.birth_date is None or subject.birth_date.year is None:
                self.notes["age_unknown"] += 1
        years = None if careful else _years(self.s.locale, p)
        card: dict[str, Any] = {
            "id": str(p.id),
            "name": p.display_name,
            "years": years,
            "living": p.profile_status == ProfileStatus.LIVING,
            "status": p.profile_status.value,
            "colorKey": color_key,
        }
        facts = {"name"}
        if years:
            facts |= {k for k, y in (("birth", p.birth_year), ("death", p.death_year)) if y is not None}
        if isinstance(p, VizPerson) and not careful:
            card["birthPlace"] = p.birth_place.name if p.birth_place else None
            card["village"] = p.village
            card["completeness"] = p.completeness.score if p.completeness else None
            facts |= {k for k, v in (("place", p.birth_place), ("village", p.village)) if v}
        self.shows(RenderSubjectKind.PERSON, p.id, *facts)
        return card

    def child_card(self, pid: uuid.UUID) -> dict[str, Any]:
        """Someone under 18 whose place the picture needs: no name, no id, no dates."""
        self.shows(RenderSubjectKind.PERSON, pid)
        self.notes["minors_unnamed"] += 1
        return {"id": "", "name": self.say("child"), "years": None, "status": None, "colorKey": None}


def _years(locale: str, p: VizPerson | PersonSummary) -> str | None:
    birth = words.around_year(locale, p.birth_display, p.birth_year)
    death = words.around_year(locale, p.death_display, p.death_year)
    if not birth and not death:
        return None
    if p.profile_status == ProfileStatus.DECEASED:
        return f"{birth or '?'}–{death or '?'}"
    return f"{birth}–" if birth else None


def _color_key(cast: Cast, color_by: str, node: AncestryNode, branches: dict[uuid.UUID, str]) -> str | None:
    p = node.person
    if p is None or cast.is_child(p.id):
        return None
    if color_by == "side":
        return node.side
    if color_by in ("birthplace", "village", "completeness") and cast.name_only(p.id):
        return "unknown"
    if color_by == "birthplace":
        return p.birth_place.name if p.birth_place else "unknown"
    if color_by == "village":
        return p.village or "unknown"
    if color_by == "branch":
        return branches.get(p.branch_ids[0], "unknown") if p.branch_ids else "unknown"
    if color_by == "completeness":
        s = p.completeness.score if p.completeness else 0
        return "complete" if s >= 0.8 else "partial" if s >= 0.4 else "sparse"
    return p.profile_status.value


_LABELLED = {"self", "paternal", "maternal", "complete", "partial", "sparse", "living", "deceased", "unknown"}


def _legend(
    cast: Cast, keys: list[str | None], limit: int = 9
) -> tuple[list[dict[str, str]], dict[str, str]]:
    """Most frequent keys get colours; the rest are grouped as "Other"."""
    counts = Counter(k for k in keys if k)
    top = [k for k, _ in counts.most_common(limit)]
    remap = {k: (k if k in top else OTHER) for k in counts}
    entries = [{"key": k, "label": cast.say(k) if k in _LABELLED else k} for k in top]
    if any(v == OTHER for v in remap.values()):
        entries.append({"key": OTHER, "label": cast.say("other")})
    return entries, remap


def _require_root(s: RenderSettings) -> uuid.UUID:
    if s.root_person_id is None:
        raise Unprocessable("Choose a person for this chart", code="root_required")
    return s.root_person_id


def build(ctx: TreeContext, chart: ChartType, s: RenderSettings) -> Film:
    if chart not in COMPOSITIONS:
        raise Unprocessable("This chart has no animated export", code="not_animatable")
    if (s.include_living_details or s.include_minors) and not ctx.has(Permission.PRIVACY_MANAGE):
        raise Forbidden(
            "Only someone who manages privacy in this tree can show living people's details or children",
            code="privacy_manager_only",
        )
    cast = Cast(ctx, s)
    data, title, subtitle = _DATA[chart](cast)
    props = {
        "schema": 2,
        "locale": s.locale,
        "words": words.WORDS[s.locale],
        "theme": s.theme,
        "branding": {
            "title": s.title or title,
            "subtitle": s.subtitle if s.subtitle is not None else subtitle,
            "treeName": ctx.tree.name,
            "footer": ctx.tree.name,
        },
        "generatedAt": dt.datetime.now(dt.UTC).isoformat(),
        # composed by the renderer (ADR-0055 §4); lives and life stories may tell of a death and stay silent
        "music": {"piece": "bhupali"} if s.music and chart in GROWING else None,
        "narration": None,
        "data": data,
    }
    return Film(COMPOSITIONS[chart], props, cast.subjects, {k: v for k, v in cast.notes.items() if v})


_LETTERS = re.compile(
    r"[\u0000-\u024f\u0900-\u097f\u1e00-\u1eff\u2010-\u2027]*"
)  # what the film's typefaces can write


@dataclass
class Card:
    """What the closing relationship needs to know of someone the film names."""

    name: str
    sex: str | None
    order: int


def _kin(
    cast: Cast, root: uuid.UUID, cards: dict[uuid.UUID, Card], links: set[tuple[uuid.UUID, uuid.UUID]]
) -> dict[str, Any] | None:
    """The relationship a film ends on (ADR-0055 §3): a grandparent or grandchild of the starting
    person, else a parent or child. ``cards`` are the people this film names and ``links`` its lines
    (parent, child). Nobody else can be on the way, so nothing is said that the film does not show."""
    parents: dict[uuid.UUID, list[uuid.UUID]] = {}
    children: dict[uuid.UUID, list[uuid.UUID]] = {}
    for parent, child in links:
        if parent in cards and child in cards:
            parents.setdefault(child, []).append(parent)
            children.setdefault(parent, []).append(child)
    if root not in cards:
        return None
    up = bool(parents.get(root))
    near = parents if up else children

    def first(p: uuid.UUID) -> tuple[bool, int, str]:
        return (cards[p].sex != "male" if up else False, cards[p].order, str(p))

    ones = sorted(near.get(root, []), key=first)
    twos = [far for one in ones for far in sorted(near.get(one, []), key=first)]
    for far in (twos or ones)[:4]:
        younger, elder = (root, far) if up else (far, root)
        path = engine.relationship_path(
            cast.ctx, younger, elder, set(cast.s.lineage) if cast.s.lineage else None
        )
        way = [p for p in path.path if p is not None]
        if not path.found or len(way) != len(path.path) or not 2 <= len(way) <= 3:
            continue
        if any((parent, child) not in links or parent not in cards for child, parent in pairwise(way)):
            continue
        caption = _kin_caption(cast, cards[younger], cards[elder], path, younger)
        if caption:
            return {"path": [str(p) for p in way], "caption": caption}
    return None


def _kin_caption(
    cast: Cast, younger: Card, elder: Card, path: RelationshipPathOut, speaker: uuid.UUID
) -> str | None:
    terms = terms_for(cast.ctx, speaker, path.chain, path.age_orders, cast.s.locale)
    word = terms[0].term if terms else None
    latin = terms[0].transliteration if terms else None
    if word and not _LETTERS.fullmatch(word):
        word, latin = latin, None  # a script the film has no letters for
    if cast.s.locale == "en":
        literally = "'s ".join(w.replace("_", " ") for w in path.chain)
        # "दादा (dada), father's father", or the English label where the maker's language has no word
        word = f"{word} ({latin}), {literally}" if word and latin else word or path.label
    if not word:
        return None
    kind = elder.sex if elder.sex in ("male", "female") else "other"
    return cast.say(f"kin_{kind}", elder=elder.name, younger=younger.name, word=word)


def _root(cast: Cast) -> tuple[uuid.UUID, str | None]:
    """The starting person and their name, or no name for a child this film does not name."""
    root = _require_root(cast.s)
    subject = lookup.get_person_subject(cast.ctx, root)
    cast.load([root])
    if cast.is_child(root):
        return root, None
    return root, viz.build_people(cast.ctx, {root: subject})[root].display_name


def _slots(cast: Cast, kind: str, limit: int) -> tuple[dict[str, Any], str, str | None]:
    ctx, s = cast.ctx, cast.s
    root, root_name = _root(cast)
    gens = min(s.generations, limit)
    a = viz.ancestry(ctx, root, gens, set(s.lineage) if s.lineage else None)
    if gens < s.generations:
        deeper = viz.ancestry(ctx, root, s.generations, set(s.lineage) if s.lineage else None)
        cast.notes["generations_left_out"] = max((n.generation for n in deeper.nodes), default=0) - gens
        cast.notes["people_left_out"] = sum(n.generation > gens for n in deeper.nodes)
        cast.notes = Counter({k: v for k, v in cast.notes.items() if v > 0})
    cast.load(n.person.id for n in a.nodes if n.person)
    branches = (
        {
            b.id: b.name
            for b in ctx.db.scalars(select(FamilyBranch).where(FamilyBranch.tree_id == ctx.tree_id))
        }
        if s.color_by == "branch"
        else {}
    )
    raw = {n.slot: _color_key(cast, s.color_by, n, branches) for n in a.nodes}
    legend, remap = _legend(cast, list(raw.values()))

    def card(n: AncestryNode) -> dict[str, Any] | None:
        if n.person is None:
            return None
        if cast.is_child(n.person.id):
            return cast.child_card(n.person.id)
        return cast.person(n.person, remap.get(raw[n.slot] or ""))

    nodes = [
        {
            "slot": n.slot,
            "generation": n.generation,
            "hidden": n.hidden,
            "person": card(n),
            "parentType": n.parent_type.value if n.parent_type else None,
            "parentLineage": n.parent_lineage.value if n.parent_lineage else None,
        }
        for n in a.nodes
    ]
    who = {n.slot: n for n in a.nodes}
    kin = (
        _kin(
            cast,
            root,
            {
                n.person.id: Card(n.person.display_name, n.person.sex, n.slot)
                for n in a.nodes
                if n.person and not cast.is_child(n.person.id)
            },
            {
                (n.person.id, below.person.id)
                for n in a.nodes
                if n.person and (below := who.get(n.slot // 2)) and below.person
            },
        )
        if kind == "fan"
        else None
    )
    data = {
        "kin": kin,
        "kind": kind,
        "generations": gens,
        "colorBy": s.color_by,
        "nodes": nodes,
        "legend": legend,
        "missingSlots": [m for m in a.missing_slots if m not in a.repeated_slots],
        "repeatedSlots": a.repeated_slots,
    }
    title = cast.say("ancestors_of", name=root_name) if root_name else cast.say("ancestors")
    return data, title, words.count(s.locale, "generations", gens)


def _fan(cast: Cast) -> tuple[dict[str, Any], str, str | None]:
    return _slots(cast, "fan", FAN_GENERATIONS)


def _pedigree(cast: Cast) -> tuple[dict[str, Any], str, str | None]:
    return _slots(cast, "pedigree", PEDIGREE_GENERATIONS)


def _wedding_year(cast: Cast, u: GraphUnion) -> int | None:
    """A living person's wedding date is one of their details."""
    return None if any(cast.name_only(uuid.UUID(p)) for p in (u.a, u.b)) else u.start_year


def _family_tree(cast: Cast) -> tuple[dict[str, Any], str, str | None]:
    s = cast.s
    root, root_name = _root(cast)
    g = engine.graph(
        cast.ctx,
        root,
        s.direction,
        s.generations,
        set(s.lineage) if s.lineage else None,
        max_nodes=MAX_TREE_NODES,
    )
    if g.truncated:
        raise Unprocessable(
            f"This family has more than {MAX_TREE_NODES} people. Choose fewer generations.",
            code="family_too_large",
        )
    cast.load(n.person.id for n in g.nodes if n.person)
    children = {n.id for n in g.nodes if n.person and cast.is_child(n.person.id)}
    # a child stays, unnamed, only where the picture would fall apart without them
    needed = {str(root)} | {e.source for e in g.edges}
    gone = children - needed
    cast.notes["minors_left_out"] = len(gone)
    alias = {c: f"child-{i}" for i, c in enumerate(sorted(children & needed))}
    kept = [n for n in g.nodes if n.id not in gone]
    # the order of brothers and sisters is kept without giving anyone's year away
    order = sorted(
        (n for n in kept if n.person and n.person.birth_year is not None),
        key=lambda n: n.person.birth_year or 0,  # type: ignore[union-attr]
    )
    rank = {n.id: i for i, n in enumerate(order)}
    nodes = [
        {
            "id": alias.get(n.id, n.id),
            "generation": n.generation,
            "hidden": n.hidden,
            "partner": n.partner,
            "person": None
            if n.person is None
            else cast.child_card(n.person.id)
            if n.id in alias
            else cast.person(n.person),
            # the father's and the mother's line have different colours (ADR-0049)
            "sex": n.person.sex_at_birth if n.person else None,
            "order": rank.get(n.id),
        }
        for n in kept
    ]
    cast.notes["people"] = len(nodes)
    cast.notes["private"] = sum(n.hidden for n in kept)
    links = [e for e in g.edges if e.source not in gone and e.target not in gone]
    named = {n.id: n.person for n in kept if n.person and n.id not in alias}
    data = {
        "kin": _kin(
            cast,
            root,
            {
                p.id: Card(p.display_name, p.sex_at_birth, rank.get(pid, len(rank)))
                for pid, p in named.items()
            },
            {
                (named[e.source].id, named[e.target].id)
                for e in links
                if e.source in named and e.target in named
            },
        ),
        "kind": "family_tree",
        "direction": s.direction,
        "rootId": alias.get(str(root), str(root)),
        "nodes": nodes,
        "edges": [
            {
                "source": alias.get(e.source, e.source),
                "target": alias.get(e.target, e.target),
                "type": e.type.value,
                "lineage": e.lineage.value if e.lineage else None,
            }
            for e in links
        ],
        "unions": [
            {
                "a": alias.get(u.a, u.a),
                "b": alias.get(u.b, u.b),
                "type": u.type.value,
                "startYear": _wedding_year(cast, u),
            }
            for u in g.unions
            if u.a not in gone and u.b not in gone
        ],
    }
    for u in g.unions:
        if u.a not in gone and u.b not in gone and _wedding_year(cast, u) is not None:
            cast.shows(RenderSubjectKind.PERSON, uuid.UUID(u.a), "wedding")
            cast.shows(RenderSubjectKind.PERSON, uuid.UUID(u.b), "wedding")
    title = (
        cast.say(f"{s.direction}_of", name=root_name)
        if root_name
        else cast.say("ancestors")
        if s.direction == "ancestors"
        else cast.ctx.tree.name
    )
    return data, title, words.count(s.locale, "people", len(nodes))


def _lifespan(cast: Cast) -> tuple[dict[str, Any], str, str | None]:
    s = cast.s
    ls = viz.lifespans(cast.ctx, s.root_person_id, s.generations, s.branch_id, True, viz.MAX_LIFESPANS)
    cast.load(r.person.id for r in ls.rows)
    shown = []
    for r in ls.rows:
        if cast.is_child(r.person.id):
            cast.notes["minors_left_out"] += 1
        elif cast.name_only(r.person.id):
            # a bar is a birth year: a living person has none to draw unless details were asked for
            cast.notes["living_left_out"] += 1
        else:
            shown.append(r)
    cast.notes["without_dates"] = ls.without_dates
    cast.notes["lives_left_out"] = max(0, len(shown) - MAX_LIFESPAN_ROWS) + ls.dated_total - len(ls.rows)
    shown = shown[:MAX_LIFESPAN_ROWS]
    if not shown:
        raise Unprocessable("No lifespans with known birth years to show", code="nothing_to_render")
    rows = []
    for r in shown:
        card = cast.person(r.person)
        # everyone here is drawn from a birth year, even where the card itself shows none
        cast.shows(RenderSubjectKind.PERSON, r.person.id, "birth")
        for e in r.events[:MAX_ROW_EVENTS]:
            cast.shows(RenderSubjectKind.EVENT, e.event_id, "date")
        cast.notes["events_left_out"] += max(0, len(r.events) - MAX_ROW_EVENTS)
        rows.append(
            {
                "name": card["name"],
                "start": r.start_year,
                "end": r.end_year,
                "endKnown": r.end_known,
                "living": card["living"],
                "colorKey": card["status"],
                "events": [
                    {"year": e.year, "label": words.event_label(s.locale, e.label, e.category)}
                    for e in r.events[:MAX_ROW_EVENTS]
                ],
            }
        )
    this_year = dt.date.today().year
    first = min(r.start_year for r in shown)
    last = max(r.end_year or this_year for r in shown)
    data = {
        "kind": "lifespan",
        "rows": rows,
        "minYear": first,
        "maxYear": last,
        "periods": [
            {"label": words.period_label(s.locale, p.label), "startYear": p.start_year, "endYear": p.end_year}
            for p in ls.periods
        ],
        "legend": [
            {"key": key, "label": cast.say(key)}
            for key in ("deceased", "living", "unknown")
            if any(row["colorKey"] == key for row in rows)
        ],
    }
    subtitle = (
        cast.say("life_one") if len(rows) == 1 else cast.say("lives", n=len(rows), first=first, last=last)
    )
    return data, cast.say("lifespans"), subtitle


def _photo_uri(ctx: TreeContext, document_id: uuid.UUID) -> str | None:
    doc = ctx.db.scalar(select(Document).where(Document.tree_id == ctx.tree_id, Document.id == document_id))
    # a photo inside an exported video is a download (ADR-0027 §4)
    if doc is None or doc.deleted_at is not None or not can_download(ctx, doc):
        return None
    for kind in (DerivativeKind.PREVIEW, DerivativeKind.THUMBNAIL):
        d = ctx.db.scalar(
            select(DocumentDerivative).where(
                DocumentDerivative.tree_id == ctx.tree_id,
                DocumentDerivative.document_id == doc.id,
                DocumentDerivative.kind == kind,
            )
        )
        if d is not None and d.size_bytes <= MAX_PHOTO_BYTES:
            data = get_store().get(d.storage_key)
            return f"data:{d.mime_type};base64,{base64.b64encode(data).decode()}"
    return None


def event_facts(e: Any) -> set[str]:
    """Which parts of an event a viewer sees (a story event or a serialised one): a film keeps this
    list and is refused once any part of it is no longer visible."""
    facts = set()
    if e.date and e.date.get("year"):
        facts.add("date")
        if e.date.get("month"):
            facts.add("exact_date")
    if getattr(e, "place", None) or getattr(e, "place_id", None) or getattr(e, "place_as_recorded", None):
        facts.add("place")
    if e.description:
        facts.add("description")
    return facts


def _event_timeline(cast: Cast) -> tuple[dict[str, Any], str, str | None]:
    ctx, s = cast.ctx, cast.s
    root, _ = _root(cast)
    if cast.is_child(root):
        raise Unprocessable(
            "This person is under 18, so their life story is not made into a film",
            code="minor_not_included",
        )
    if cast.name_only(root):
        raise Unprocessable(
            "This person is living, or not known to have passed away, so their life story needs"
            " someone who manages privacy in this tree",
            code="living_details_needed",
        )
    st = viz.story(ctx, root)
    if not st.events:
        raise Unprocessable("This person has no life events to show", code="nothing_to_render")
    cast.load(uuid.UUID(r["person_id"]) for e in st.events for r in e.relatives)
    chosen = st.events
    if len(chosen) > MAX_EVENTS:  # the milestones first, then the earliest; always in order of time
        ranked = sorted(chosen, key=lambda e: e.significance != "milestone")
        keep = {e.id for e in ranked[:MAX_EVENTS]}
        chosen = [e for e in chosen if e.id in keep]
        cast.notes["events_left_out"] = len(st.events) - len(chosen)
    budget = MAX_PHOTOS if s.include_photos else 0
    events = []
    for e in chosen:
        photos: list[dict[str, Any]] = []
        for ph in e.photos if s.include_photos else []:
            uri = _photo_uri(ctx, ph.document_id) if budget > 0 and not photos else None
            if uri is None:
                cast.notes["photos_left_out"] += 1
                continue
            photos.append({"src": uri, "caption": ph.caption})
            cast.shows(RenderSubjectKind.DOCUMENT, ph.document_id, "photo")
            budget -= 1
        relatives = []
        for r in e.relatives:
            pid = uuid.UUID(r["person_id"])
            if not r.get("display_name"):
                continue
            if cast.is_child(pid):
                cast.notes["minors_left_out"] += 1
                continue
            relatives.append(r["display_name"])
            cast.shows(RenderSubjectKind.PERSON, pid, "name")
        cast.shows(RenderSubjectKind.EVENT, e.id, *event_facts(e))
        events.append(
            {
                "label": words.event_label(s.locale, e.label, e.category or e.type),
                "dateDisplay": words.full_date(s.locale, e.date),
                "year": e.year,
                "place": e.place.name if e.place else None,
                "description": e.description,
                "relatives": relatives,
                "photos": photos,
            }
        )
    card = cast.person(st.person)
    data = {
        "kind": "event_timeline",
        "person": {"name": card["name"], "years": card["years"]},
        "events": events,
    }
    return data, cast.say("life_of", name=card["name"]), None


_DATA = {
    ChartType.FAN: _fan,
    ChartType.PEDIGREE: _pedigree,
    ChartType.FAMILY_TREE: _family_tree,
    ChartType.LIFESPAN: _lifespan,
    ChartType.EVENT_TIMELINE: _event_timeline,
}

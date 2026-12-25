"""Kinship words for a relationship, the reader's choice of words, and a family's own words
(ADR-0026 §6). Nothing here changes a person: words are chosen from the recorded chain."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.authz.context import TreeContext
from app.authz.permissions import Permission
from app.core import audit
from app.core.errors import NotFound
from app.models import BranchMembership, FamilyBranch, KinshipOverride, Person, User
from app.modules.genealogy import lookup
from app.modules.genealogy.schemas import AgeOrderOut
from app.modules.kinship import packs
from app.modules.kinship.resolve import Age, describe, pattern_of, resolve
from app.modules.kinship.schemas import (
    KinshipOverrideIn,
    KinshipOverrideOut,
    KinshipPackOut,
    KinshipTermOut,
)
from app.modules.review import policy as review_policy


def is_reviewer(user: User | None) -> bool:
    """Reviewers (system administrators) see every draft pack, offered to families or not."""
    return bool(user and user.is_system_admin)


def pack_list(user: User) -> list[KinshipPackOut]:
    return [
        KinshipPackOut(
            key=p["key"],
            lang=p["lang"],
            region=p["region"],
            name=p["name"],
            status=p["status"],
            in_use=bool(p.get("in_use")),
            reviewer=p.get("reviewer"),
            reviewed_on=p.get("reviewed_on"),
            source=p["source"],
            licence=p["licence"],
            term_count=len(p["terms"]),
        )
        for p in packs.visible_packs(is_reviewer(user))
    ]


def preference(ctx: TreeContext, ui_lang: str | None = None) -> tuple[str | None, str | None, bool]:
    """The reader's own choice, then the tree's default, then the reader's UI language (as sent
    by the page, else as saved on their profile); and whether someone chose it."""
    user = ctx.user
    if user is not None and user.kinship_lang:
        return user.kinship_lang, user.kinship_region, True
    if ctx.tree.kinship_lang:
        return ctx.tree.kinship_lang, ctx.tree.kinship_region, True
    lang = ui_lang or (user.preferred_language if user is not None else "en") or "en"
    return lang.split("-")[0].lower(), None, False


def _reader_pack(ctx: TreeContext, ui_lang: str | None) -> dict[str, Any] | None:
    lang, region, chosen = preference(ctx, ui_lang)
    pack = packs.choose(lang, region, is_reviewer(ctx.user), chosen)
    if pack is None and lang == "en" and not chosen:
        # nobody chose a language: an English page shows the Hindi word beside its own (UX audit C6)
        return packs.choose("hi", None, False, False)
    return pack


def set_preference(db: Session, user: User, lang: str | None, region: str | None) -> None:
    user.kinship_lang = lang
    user.kinship_region = region if lang else None
    db.flush()


def _speaker_sex(ctx: TreeContext, from_id: uuid.UUID) -> str | None:
    """Only the viewer's own claimed profile says which form a speaker uses; never guessed. When the
    chain starts at someone else, the viewer is not the speaker: both forms are shown."""
    if ctx.user_id is None:
        return None
    sex = ctx.db.scalar(
        select(Person.sex_at_birth).where(
            Person.tree_id == ctx.tree_id,
            Person.id == from_id,
            Person.claimed_by_user_id == ctx.user_id,
        )
    )
    value = getattr(sex, "value", sex)
    return value if value in ("male", "female") else None


def _override(
    ctx: TreeContext, pattern: str, lang: str, region: str | None, from_id: uuid.UUID, order: str | None
) -> KinshipOverride | None:
    """A family's word for this chain: the from-person's branch first, then the whole tree; an
    age-specific word only when that age order is known."""
    keys = ([f"{pattern}:{order}"] if order in ("elder", "younger") else []) + [pattern]
    if pattern in ("husband", "wife"):
        keys.append("spouse")  # a family's word for either
    rows = list(
        ctx.db.scalars(
            select(KinshipOverride).where(
                KinshipOverride.tree_id == ctx.tree_id,
                KinshipOverride.pattern.in_(keys),
                KinshipOverride.lang == lang,
            )
        )
    )
    rows = [r for r in rows if r.region in (None, region)]
    if not rows:
        return None
    branches = set(
        ctx.db.scalars(
            select(BranchMembership.branch_id).where(
                BranchMembership.tree_id == ctx.tree_id, BranchMembership.person_id == from_id
            )
        )
    )

    def rank(r: KinshipOverride) -> tuple[int, int, int]:
        return (keys.index(r.pattern), 0 if r.branch_id in branches else 1, 0 if r.region == region else 1)

    rows = [r for r in rows if r.branch_id is None or r.branch_id in branches]
    return min(rows, key=rank) if rows else None


def deciding_age(
    ctx: TreeContext, chain: Sequence[str], age_orders: Sequence[AgeOrderOut], ui_lang: str | None = None
) -> AgeOrderOut | None:
    """The age order that decides an age-dependent word for this chain (Tau or Chacha: the uncle
    against the father). A reader of a draft pack is asked what that pack needs (a mother's sister
    is Periyamma or Chithi); everyone else is asked what the packs in general use need, whatever
    words they read, and never a question that only some draft pack has."""
    pattern = pattern_of(chain)
    own = _reader_pack(ctx, ui_lang)
    general = packs.visible_packs(reviewer=False, chosen=False)
    for pack in ([own] if own else []) + general:
        rule = pack["terms"].get(pattern, {}).get("age")
        if rule is not None:
            return next((a for a in age_orders if a.chain_index == rule["index"]), None)
    return None


def terms_for(
    ctx: TreeContext,
    from_id: uuid.UUID,
    chain: Sequence[str],
    age_orders: Sequence[AgeOrderOut],
    ui_lang: str | None = None,
) -> list[KinshipTermOut]:
    """The reader's relationship word for a chain, if their language has one; else nothing (the
    English label and description are used)."""
    if not chain:
        return []
    lang, region, _ = preference(ctx, ui_lang)
    pack = _reader_pack(ctx, ui_lang)
    ages = [Age(a.chain_index, a.order, a.basis) for a in age_orders]
    pattern = pattern_of(chain)
    found = resolve(pack, chain, ages, _speaker_sex(ctx, from_id)) if pack else None
    word_lang = pack["lang"] if pack else lang
    if not word_lang or word_lang == "en":
        return []
    own = _override(
        ctx,
        pattern,
        word_lang,
        pack["region"] if pack else region,
        from_id,
        found.age_order if found else None,
    )
    description = describe(pack, chain, ages) if pack else None
    if own is not None:
        return [
            KinshipTermOut(
                pack=pack["key"] if pack else None,
                lang=word_lang,
                region=own.region,
                term=own.word,
                basis=found.basis if found else None,
                review_status="family",
                family_word=True,
                pack_term=found.term if found else None,
                description=description,
            )
        ]
    if found is None or pack is None:
        return []
    return [
        KinshipTermOut(
            pack=pack["key"],
            lang=pack["lang"],
            region=pack["region"],
            term=found.term,
            transliteration=found.transliteration,
            alternatives=found.alternatives,
            basis=found.basis,
            review_status=packs.review_status(pack),  # type: ignore[arg-type]
            description=description,
        )
    ]


# ---------------------------------------------------------------- a family's own words
def _out(r: KinshipOverride) -> KinshipOverrideOut:
    return KinshipOverrideOut.model_validate(r)


def list_overrides(ctx: TreeContext) -> list[KinshipOverrideOut]:
    ctx.require(Permission.TREE_READ)
    rows = ctx.db.scalars(
        select(KinshipOverride)
        .where(KinshipOverride.tree_id == ctx.tree_id)
        .order_by(KinshipOverride.lang, KinshipOverride.pattern)
    )
    return [_out(r) for r in rows]


def put_override(ctx: TreeContext, body: KinshipOverrideIn) -> KinshipOverride:
    """Record (or change) the family's word for a chain, tree-wide or for one branch."""
    ctx.require(Permission.FAMILY_WRITE)
    if body.branch_id is not None:
        lookup.get_in_tree(ctx, FamilyBranch, body.branch_id, "Branch")
    row = ctx.db.scalar(
        select(KinshipOverride).where(
            KinshipOverride.tree_id == ctx.tree_id,
            KinshipOverride.pattern == body.pattern,
            KinshipOverride.lang == body.lang,
            KinshipOverride.branch_id.is_(None)
            if body.branch_id is None
            else KinshipOverride.branch_id == body.branch_id,
        )
    )
    review_policy.require_direct(ctx, "all", [], [row] if row is not None else [])
    if row is None:
        row = KinshipOverride(
            tree_id=ctx.tree_id,
            pattern=body.pattern,
            lang=body.lang,
            branch_id=body.branch_id,
            created_by=ctx.user_id,
        )
        ctx.db.add(row)
    row.word = body.word
    row.region = body.region
    row.updated_by = ctx.user_id
    ctx.db.flush()
    audit.log(
        ctx,
        "kinship.family_word_set",
        target_type="kinship_override",
        target_id=row.id,
        details={"pattern": body.pattern, "lang": body.lang},
    )
    return row


def get_override(ctx: TreeContext, override_id: uuid.UUID) -> KinshipOverride:
    row = ctx.db.get(KinshipOverride, override_id)
    if row is None or row.tree_id != ctx.tree_id:
        raise NotFound("Family word not found")
    return row


def delete_override(ctx: TreeContext, override_id: uuid.UUID) -> None:
    ctx.require(Permission.FAMILY_WRITE)
    row = get_override(ctx, override_id)
    review_policy.require_direct(ctx, "all", [], [row])
    ctx.db.delete(row)
    ctx.db.flush()
    audit.log(
        ctx,
        "kinship.family_word_removed",
        target_type="kinship_override",
        target_id=override_id,
        details={"pattern": row.pattern, "lang": row.lang},
    )

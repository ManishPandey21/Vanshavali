"""The four numbers that say whether families find the product useful (UX audit, December 2026).

    python -m app.cli.metrics            # a short table
    python -m app.cli.metrics --json     # the same for a spreadsheet or a dashboard
    python -m app.cli.metrics --days 90  # look back further than 30 days

1. People who registered after trying the tree on the home page, and how many confirmed the account.
2. New trees with at least seven people a week after they were made.
3. Invitations accepted: private links (sent on WhatsApp) and email invitations, separately.
4. Trees where somebody other than the person who started them added something.

Counts only: no names, no ids, and nothing is recorded for this that the product does not already
keep. Visitors who try the home-page tree and leave are not counted, because they are not tracked.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
from dataclasses import asdict, dataclass

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.db import bind_tree, get_sessionmaker
from app.models import AuditEvent, Person, ProfileClaimInvite, Tree, TreeInvitation, User

SETTLED = dt.timedelta(days=7)
ENOUGH_PEOPLE = 7
# adding to the family's record, not reading, managing or changing settings
ADDED = (
    "person.created",
    "relationship.created",
    "relationship.added",
    "event.created",
    "event.photo_added",
    "document.uploaded",
    "question.accepted",
    "tradition.created",
)


@dataclass
class Metrics:
    since: str
    demo_registrations: int = 0
    demo_registrations_confirmed: int = 0
    all_registrations: int = 0
    new_trees_a_week_old: int = 0
    new_trees_with_seven_people: int = 0
    links_made: int = 0
    links_accepted: int = 0
    emails_sent: int = 0
    emails_accepted: int = 0
    trees: int = 0
    trees_others_added_to: int = 0


def collect(maker: sessionmaker[Session], days: int, now: dt.datetime | None = None) -> Metrics:
    now = now or dt.datetime.now(dt.UTC)
    since = now - dt.timedelta(days=days)
    m = Metrics(since=since.date().isoformat())
    with maker() as db:
        new = User.created_at >= since
        demo = User.signup_source == "draft"
        proven = or_(User.email_verified_at.is_not(None), User.email.is_(None))
        m.all_registrations = db.scalar(select(func.count()).select_from(User).where(new)) or 0
        m.demo_registrations = db.scalar(select(func.count()).select_from(User).where(new, demo)) or 0
        m.demo_registrations_confirmed = (
            db.scalar(select(func.count()).select_from(User).where(new, demo, proven)) or 0
        )
        trees = db.execute(select(Tree.id, Tree.created_at, Tree.created_by)).all()
    m.trees = len(trees)
    # one tree at a time, as row-level security requires
    for tree_id, made, starter in trees:
        with maker() as db:
            bind_tree(db, tree_id)
            _tree(db, m, tree_id, made, starter, since, now)
    return m


def _tree(
    db: Session,
    m: Metrics,
    tree_id: object,
    made: dt.datetime,
    starter: object,
    since: dt.datetime,
    now: dt.datetime,
) -> None:
    if since <= made <= now - SETTLED:
        m.new_trees_a_week_old += 1
        people = db.scalar(
            select(func.count())
            .select_from(Person)
            .where(
                Person.tree_id == tree_id,
                Person.deleted_at.is_(None),
                Person.erased_at.is_(None),
                Person.created_at <= made + SETTLED,
            )
        )
        m.new_trees_with_seven_people += (people or 0) >= ENOUGH_PEOPLE
    links = db.execute(
        select(func.count(), func.count(ProfileClaimInvite.used_at)).where(
            ProfileClaimInvite.tree_id == tree_id,
            ProfileClaimInvite.for_guardian.is_(False),
            ProfileClaimInvite.created_at >= since,
        )
    ).one()
    mails = db.execute(
        select(func.count(), func.count(TreeInvitation.accepted_at)).where(
            TreeInvitation.tree_id == tree_id, TreeInvitation.created_at >= since
        )
    ).one()
    m.links_made += links[0]
    m.links_accepted += links[1]
    m.emails_sent += mails[0]
    m.emails_accepted += mails[1]
    others = db.scalar(
        select(AuditEvent.id)
        .where(
            AuditEvent.tree_id == tree_id,
            AuditEvent.created_at >= since,
            AuditEvent.action.in_(ADDED),
            AuditEvent.actor_user_id.is_not(None),
            AuditEvent.actor_user_id != starter,
        )
        .limit(1)
    )
    m.trees_others_added_to += others is not None


def _of(part: int, whole: int) -> str:
    return f"{part} of {whole}" + (f" ({100 * part // whole}%)" if whole else "")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    m = collect(get_sessionmaker(), args.days)
    if args.json:
        print(json.dumps(asdict(m)))
        return 0
    print(f"Since {m.since}")
    print(
        f"  Registered after the home-page tree, confirmed   {_of(m.demo_registrations_confirmed, m.demo_registrations)}"
    )
    print(
        f"  Registered after the home-page tree, of everyone {_of(m.demo_registrations, m.all_registrations)}"
    )
    print(
        f"  New trees with 7 or more people after a week     {_of(m.new_trees_with_seven_people, m.new_trees_a_week_old)}"
    )
    print(f"  Private links (WhatsApp) accepted                {_of(m.links_accepted, m.links_made)}")
    print(f"  Email invitations accepted                       {_of(m.emails_accepted, m.emails_sent)}")
    print(f"  Trees where someone else added something          {_of(m.trees_others_added_to, m.trees)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""The four usefulness numbers (app.cli.metrics): counts only, and right."""

from __future__ import annotations

import datetime as dt
import json

from sqlalchemy import update

from app.cli import metrics
from app.core.db import get_sessionmaker
from app.models import Person, Tree, User
from tests.conftest import new_tree, owner_session
from tests.helpers import create_person


def test_counts(owner, tree, member_factory, make_client, capsys):
    maker = get_sessionmaker()
    before = metrics.collect(maker, 30)

    tid = tree["id"]
    # an old tree with seven people in its first week, and an invited relative who adds one
    for i in range(7):
        create_person(owner, tid, f"Person{i}")
    # member_factory joins through an emailed invitation, which the relative accepts
    relative = member_factory(["CONTRIBUTOR"])
    small = new_tree(owner, "Small and quiet")
    create_person(relative, tid, "Added")
    with owner_session() as db:
        old = dt.datetime.now(dt.UTC) - dt.timedelta(days=10)
        for t in (tid, small["id"]):
            db.execute(update(Tree).where(Tree.id == t).values(created_at=old))
            db.execute(update(Person).where(Person.tree_id == t).values(created_at=old))
        db.execute(
            update(User)
            .where(User.id == relative.get("/auth/me").json()["id"])
            .values(signup_source="draft")
        )
        db.commit()

    after = metrics.collect(maker, 30)
    assert after.new_trees_a_week_old - before.new_trees_a_week_old == 2
    assert after.new_trees_with_seven_people - before.new_trees_with_seven_people == 1
    assert after.trees_others_added_to - before.trees_others_added_to == 1
    assert after.emails_accepted - before.emails_accepted == 1
    assert after.demo_registrations_confirmed - before.demo_registrations_confirmed == 1

    assert metrics.main(["--json"]) == 0
    out = capsys.readouterr().out
    assert all(isinstance(v, int) for k, v in json.loads(out).items() if k != "since")  # nothing but counts
    assert metrics.main([]) == 0
    assert "Trees where someone else added something" in capsys.readouterr().out

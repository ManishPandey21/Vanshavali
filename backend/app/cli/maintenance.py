"""Scheduled maintenance (run daily from cron / a Kubernetes CronJob / a scheduler of your choice).

    python -m app.cli.maintenance purge-deleted-documents [--older-than-days N]
    python -m app.cli.maintenance sweep-orphans [--delete] [--min-age-hours 24]
    python -m app.cli.maintenance purge-sign-in-records      # ADR-0033
    python -m app.cli.maintenance scrub-audit-network        # ADR-0033
    python -m app.cli.maintenance clean-up-exports           # ADR-0052 §4: run daily
    python -m app.cli.maintenance count-tables               # ADR-0057 §7: run daily

All commands are idempotent and safe to run as the restricted application role (they bind each
tree for row-level security). ``sweep-orphans`` is a dry run unless ``--delete`` is given.
"""

from __future__ import annotations

import argparse
import logging

from app.core.retention import purge_ended_sessions, purge_phone_codes, scrub_audit_network
from app.modules.documents.retention import purge_deleted_documents, sweep_orphaned_objects
from app.modules.render.films import clean_up
from app.modules.sysadmin.service import count_tables


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("purge-deleted-documents", help="permanently remove expired soft-deleted documents")
    p.add_argument("--older-than-days", type=int, default=None)
    s = sub.add_parser("sweep-orphans", help="report (or delete) stored objects no row references")
    s.add_argument("--delete", action="store_true")
    s.add_argument("--min-age-hours", type=int, default=24)
    sub.add_parser("purge-sign-in-records", help="delete sign-in records a year after the session ended")
    sub.add_parser("scrub-audit-network", help="erase IP and browser from audit entries over a year old")
    sub.add_parser("clean-up-exports", help="delete expired exports and rescue interrupted ones")
    sub.add_parser("count-tables", help="count the rows of every table, for the system administration area")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO)

    if args.cmd == "purge-sign-in-records":
        print(f"deleted {purge_ended_sessions()} sign-in record(s)")
        print(f"deleted {purge_phone_codes()} expired phone code(s)")
        return 0
    if args.cmd == "scrub-audit-network":
        print(f"scrubbed network identifiers: {scrub_audit_network()} audit entries")
        return 0
    if args.cmd == "clean-up-exports":
        c = clean_up()
        print(
            f"exports: {c.expired} expired, {c.retried} leftover(s) deleted, {c.rows} old record(s) removed, "
            f"{c.requeued} interrupted one(s) queued again"
        )
        return 0
    if args.cmd == "count-tables":
        print(f"counted {count_tables()} table(s)")
        return 0
    if args.cmd == "purge-deleted-documents":
        n = purge_deleted_documents(older_than_days=args.older_than_days)
        print(f"purged {n} document(s)")
        return 0
    res = sweep_orphaned_objects(delete_objects=args.delete, min_age_hours=args.min_age_hours)
    print(
        f"scanned {res.scanned} object(s); orphaned {len(res.orphaned)}; "
        f"skipped {res.too_recent} too recent; deleted {res.deleted}"
    )
    for key in res.orphaned:
        print(f"  orphan: {key}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# Family-chart release integration

Integrates main `69e8594` with deployed release `22b809b`. Keeps ADR-0037's rings,
recorded marriage years, birth surnames, sex/role markers and family-line colours,
alongside the existing generation constraints, crossing reduction, safe routing,
component packing and constrained saved arrangements. The older layout ADR is now
0038; its references were updated without changing social-classification ADR-0036.

The 48px couple gap is used consistently in layout, routes and arrangement bounds.
Focused ancestors reserve ring space; clear wider ancestor bridges are valid, while
unions with intervening cards retain safe secondary routes. Junctions are partitioned
by child generation and family, with side channels for skipped generations. Mixed or
parallel facts fall back per child, retaining distinct style/ports without disrupting
ordinary siblings. Parallel union years are deduplicated into one readable label;
all original typed union paths remain present. No family relationship or year is inferred.

Validation: frontend lint/typecheck/build and 305 tests passed. Full backend under
Python 3.11: 974 passed, one skipped, the known unchanged-base OCR fixture deselected.
Backend lint and mypy passed. Ten browser scenarios passed, including rings, surname
and marriage year in complete/ancestor/descendant views, 113-person desktop/mobile
layout, saved movement, editing, removal/deletion and classification privacy. Synthetic
screenshots were inspected. Independent specification/standards findings were fixed
and regression-tested. Production rollout uses the existing backup/readiness/rollback
procedure, without a new database schema migration.

# ADR-0052: Privacy, withdrawal and retention of family films

- Status: Accepted · Date: 2026-12-26 (owner decisions on living people, minors and retention)
- Amends: ADR-0017, ADR-0027 §1. Relates to: ADR-0006, ADR-0021 §3, ADR-0034 §3, ADR-0051

## Context
A film is a copy. It was built correctly as its maker, then lived on: permanently deleting a person left every
film showing them, and a film stayed downloadable after someone in it became private. Living people
appeared with dates and places, and children appeared like anyone else. Nothing expired.

## Decision

### 1. Careful by default
| Who | In a film, unless changed |
|---|---|
| Living, or not known to have died | Name only: no dates, no places, no completeness |
| Under 18 | Left out, and counted. Where the picture needs them (the person a pedigree starts from) an unnamed card stands in their place |
| Hidden from the maker | As before: an unnamed "Private" card |

Only someone who manages privacy in the tree (`privacy.manage`: owner and family admins) can turn either rule off, for one film at a
time. The server checks this; the audit entry records it. The life story of a minor is refused without it.

**Limit:** a living person with no recorded birth date cannot be known to be a minor. They appear by name only, and the panel says how
many such people the film has.

### 2. Every film knows who is in it
`render_subject` has one row for each person, event and document used, with what was shown of them (name, birth, death, place). It holds ids and
these four words only. It is written in the same transaction as the job.

### 3. Withdrawal
| What happens | What the film does |
|---|---|
| A person is **permanently deleted** | Every film with them is stopped if running, marked `withdrawn`, and its files are deleted at once, in every stored version. The film's typed title is cleared too, because it may hold the name |
| A document is permanently deleted | The same, for films that used it |
| Someone is hidden, removed, merged, or a date shown becomes private | The next draw or download is refused (`content_changed`). The maker can make it again |
| A film made before this decision, with no list of people | Any permanent deletion in the tree withdraws it: it may show that person |

If the store cannot delete a file now, downloads are already refused, and maintenance tries again until the file is gone.

**Races.** Creating a job locks its people's rows and checks them again after the lock; permanent deletion locks the same row first. Whichever is
second sees the other. The worker checks before drawing and once more, under the job's lock, before publishing.

### 4. Retention
Standard films and pictures are kept **90 days**, 4K films **30 days**, from the moment they are ready. The panel shows the date. After it, downloads are refused
even if the nightly clean-up has not run; the clean-up deletes the files, and the row a year later. A film whose maker has left the platform is deleted by the next clean-up.

### 5. Who may see files
Unchanged from ADR-0027: only the maker opens a film. Tree admins see that it exists. ADR-0017's text saying admins may download is corrected.

## Stress test
| Question | Answer |
|---|---|
| Can we recall a copy already saved on a phone? | No. The panel says so before a film is made |
| Does "who is in it" create a new record of private people? | Ids only, under row-level security, deleted with the film. It is the only way to honour a deletion |
| Can a member learn about a hidden child from the count? | No. Only children the maker can see are counted |
| Does a changed name matter? | An ordinary correction does not withdraw a film; nothing private was revealed. Permanent deletion does |
| Backups? | Unchanged: encrypted backups age out on their own schedule |

## Consequences
- New tables `render_subject` and `render_usage`, new columns on `render_job` (migration with downgrade, row-level security).
- The threat model (T36 and new rows) and the privacy model are updated with the code.
- Films with public links are not part of this decision.

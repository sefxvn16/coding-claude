# Dossier M<number>: <title> (<task-id>)

Write everything above the audit line in the owner's language, without hashes or code terms; file names only where the owner must approve the file itself (spec files, tests to change).

## What is proposed (M1, M2)
- <what will be built or changed, and what stays as it is>

## What changed for you (M3, M4)
- <what the product now does, or which fault is gone>

## Seen working (M3, M4)
- <what was run and what it showed, one line each>

## Decisions taken for you (M3; from decisions.tsv, in plain words)
Worth a look (the reviewer's "Decisions to flag", at most three, first):
- <decision> -- risk: <what could go wrong> -- to undo: <what it takes> | none flagged
The rest:
- <decision> -- why: <reason> -- to undo: <what it takes> | none

## Try it yourself (M3)
1. <step> -> <what you should see>

## Remaining risks
-

## Decision needed
<one clear question>
Waiting items (each with its default): <list | none>
M1 also lists, in one batch: every open question with its default; reuse vs build; the budget; the existing tests expected to change; a new dependency or interface change the research shows; a spec that disagrees with code the task touches (paths); the spec changes (diff under Audit).

## Options
1. Approve -- <consequence>
2. Amend -- <what would change>
3. Stop -- <consequence>

Recommendation: <option and condition>

---
## Audit
Commit: <hash> (M3/M4 required; results below are for this hash only)

Spec changes (M1: diff of design/specs/<feature>.md):
-

Evidence (commands actually run):
- <command> -> <result> (verify report: work/<task-id>/05-verify-<n>.md; review: work/<task-id>/06-review-<round>.md)

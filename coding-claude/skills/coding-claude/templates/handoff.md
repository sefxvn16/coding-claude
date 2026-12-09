Read <absolute path of worker.md, from SKILL.md Paths> before anything else.

# Handoff <n>: <module(s)> (<task-id>)

To: coding-claude:<agent>
Owner's ORIGINAL request (verbatim; spec and reviewer): <text>
Handoff type (builder only; from the design's Slices table): SKELETON | SLICE | PORT-CHANGE
Slice: <n>   Modules: <ids>   Acceptance ids: <ids>   Depends on slices: <n... | none>
Skeleton commit (slice 0 merged on cs/<task-id>; reviewer): <hash> | none
BASE (full sha, recorded before the task started): <hash>
START (builder only: tip of cs/<task-id> when this handoff was written; = BASE for the first builder; for a retry of a builder whose branch has commits, that builder branch tip): <hash>
Agent id (Lead fills after delegating; used to resume a BLOCKED builder with SendMessage): <id>
Design (reviewer: contracts to check on both sides): work/<task-id>/03-design.md | none
Spec (source of truth; never edit): design/specs/<feature>.md at commit <hash>
Task branch: cs/<task-id>   Current HEAD: <hash>

## Goal
<what this delegate must deliver>

## Decisions already made
-

## Acceptance ids for you
- <feature>/A<n> -- test-first: yes | no

## Relevant files
- <path> -- <why>

## Files you own (edit only these)
- <path>

## Task scope (only when .studio/modules.json exists; copy of work/<task-id>/scope.json)
Modules: <ids>   Extra files: <globs>
Edits outside this scope or inside a locked module are denied (builder) and FAIL verification. Found a problem outside it: report it, do not fix it.

## Contract files (from the design's Skeleton; never edit, except in a SKELETON or PORT-CHANGE handoff that lists them under Files you own)
- <path> | none

## Not yours (do not edit)
- <path> -- owner: <who>

## How to check
- <command from .studio/project.json>

## Check results so far
| Check | Result | Hash | Source |
|---|---|---|---|
| <lint/typecheck/test/build/integration> | PASS / FAIL / not run | <hash> | <builder / verifier report path> |

## Verifier only
Hash to verify: <hash>   run-verify: <absolute path>   Run: `--base <BASE> --out work/<task-id>/05-verify-<n>.json` (+ `--scope work/<task-id>/scope.json` when modules exist; + `--expect-red <commit>...`, one per test-first commit, see `verify.md`)

## Reviewer only
Acceptance criteria: <ids>   Spec commits (approved or decided by Lead): <hashes>
Builder results: work/<task-id>/04-handoff-<n>-result.md   Latest verify: work/<task-id>/05-verify-<n>.md   New lesson ids: <ids | none> (+ `lessons.mjs check` output)
Mode: STANDARD | SECURITY | ADVERSARIAL   Round: 1 | 2   Protection target / out of scope: <text | none>
Slice table (from PLAN.md; commit range from..to and handoff type per slice): <table | one slice>
Module audit script (when modules exist): <absolute path>

## Architect only
Mode: DESIGN | DEBUG   Slices guide (every DESIGN): <absolute path>   Module audit script and modular-design guide (when they apply): <absolute paths>

## Research only
Questions: <list>   Scope limits: <text>   Existing / Reuse / Build block: yes | no (always yes for the survey before the brief)

## Spec only
Research: work/<task-id>/02-research.md   Specs touched: <paths | none yet>   design/features.json: <path | none>
Project level (the brief's Effort limit): <simple | medium | professional>   Brief and spec templates: <absolute paths>

## Release-ops only
Mode: PREPARE | CONFIRM   Hash: <gate hash (PREPARE) | accepted hash (CONFIRM)>   gated_commands: <list from project.json>
CONFIRM: commands run and their output: <text>

## Lessons (advisory; the spec, project.json and this handoff win)
<output of `lessons.mjs match`, or "none">

## Open issues
-

## Report back (builder; other agents use the Output format of their own definition)
Status, branch, commit hash, files changed, tests added, acceptance tests (id -> test, red output for test-first ids), existing tests needing change, local checks, decisions taken (choice -- why), deviations.

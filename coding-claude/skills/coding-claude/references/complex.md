# coding-claude: complex-task workflow

Read when intake step 4 classifies the task as complex.

## 3. Workflow (complex)
| Step | Who | Output file | Read first | Move on when |
|---|---|---|---|---|
| 1 Survey | `coding-claude:research` | `02-research.md` | `gates.md` | you cross-checked the decisive facts against sources |
| 2 Brief | `coding-claude:spec` | `01-brief.md` + new or changed `design/specs/<feature>.md` | `specs.md` | every criterion is Given/When/Then with an id and a check method; ambiguities marked, not guessed |
| **M1** | owner | `dossier-M1.md` (with spec diff) | | approve / amend / stop; answers written into the spec. One batch: open questions with their defaults, reuse vs build, budget, existing tests expected to change, a new dependency or interface change the research shows, a spec that disagrees with touched code |
| 2b Spec commit | you | spec commit on `cs/<task-id>` | `specs.md` | no `NEEDS CLARIFICATION` left |
| 3 Design (if needed) | research, then `coding-claude:architect` | `03-design.md` | always give the architect `slices.md`; `modules.md` if registry; new project, new feature area or oversized code: also `modular-design.md` (no registry: never invent one inside a task; strict mode: propose it to the owner, batched mode: SKILL.md section 9); M2 condition: `review.md` (ADVERSARIAL design review before build) | builder will not need to guess; Slices table filled (no design: the task is one slice, handoff type SLICE) |
| **M2** (conditional) | owner | `dossier-M2.md` | | only for architecture change, new dependency, public-interface change, schema change, design-system change (see `m2_triggers` and SKILL.md section 9, structural decisions) |
| 4 Split | you | slice table in `PLAN.md` (slice, handoff type, modules, acceptance ids, commit range = START..builder commit, status) + ownership table + `04-handoff-<n>.md` | `build.md`; `modules.md` if registry (scope.json, out-of-scope findings) | no file has two owners; every slice has its acceptance ids; the changelog and docs updates the task needs are owned by the last slice (nothing is written after the gate) |
| 4b Skeleton (slice 0, when the design has one) | one `coding-claude:builder`, handoff type SKELETON | merged `cs/<task-id>` | `build.md` | early check on the merged tip PASS: typecheck, lint and the test of the end-to-end flow |
| 5 Build slice | `coding-claude:builder`, one per slice; which slices run in parallel: `build.md` | commits on the builder branch: the slice's acceptance tests first (red), then code | `build.md`; not DONE: `builder-recovery.md` | builder's local checks pass |
| 6 Merge slice | you | merged `cs/<task-id>`, slice row updated in `PLAN.md` | `build.md` | merged and cleaned; early check run; next slice from step 5 until the last slice is merged |
| 7 Verify (gate) | `coding-claude:verifier` on the gate hash (merged `cs/<task-id>` after the last slice, or after a fix) | `05-verify-<n>.md` | `verify.md` | PASS (or PASS-FLAGGED with flags judged); FAIL goes back to build (fix rounds: SKILL.md section 6) |
| 8 Review (gate) | `coding-claude:reviewer` (+ADVERSARIAL second review when important) | `06-review-<round>.md` | `review.md` | no HIGH findings (still open after round 2: the owner decides, `review.md`); after a fix: SKILL.md section 5 |
| 9 Release prep | `coding-claude:release-ops` (PREPARE) on the gate hash | `07-release.md` | | changelog and docs found at the gate hash (missing: back to build, then steps 7 and 8 again); rollback plan and commands listed |
| **M3** | owner | `dossier-M3.md` | | accept this exact hash |
| **M4** | owner | exact commands | | approve each command separately (hook `gate-commands` asks for gated ones; it is a safety net, not a guarantee) |
| 10 Execute, close | you + release-ops (CONFIRM) | closing report | | smoke test PASS; task branch integrated and deleted (SKILL.md section 5) |

Early check (steps 4b and 6): run the verify script yourself (path: SKILL.md Paths), `node "<verify script>" --base <BASE> --out work/<task-id>/check-<slice>.json` (+ `--scope work/<task-id>/scope.json` when the project has `.studio/modules.json`). It is not a gate and needs no review: a FAIL goes back to that slice's builder (fix rounds: SKILL.md section 6).

After a gate verify FAIL or a reviewer HIGH finding: read `lessons.md` ("When to write") before the fix commit.

Strict mode: outside the four milestones, interrupt the owner only for: the fix-round limit (SKILL.md section 6), a needed change of scope or criteria, a data or security risk. Batched mode: SKILL.md section 9.

## 7. Dossier at milestones
One page from `templates/dossier.md`. The part above the audit line is for the owner: plain language of the owner's request, no file names, hashes or code terms; M3 also lists the decisions taken without the owner (from `work/<task-id>/decisions.tsv`, in plain words; the ones the reviewer flagged come first, with their risk) and two or three steps to try the result by hand. The audit part holds the hash, evidence and report paths. M3 and M4 state the commit hash.

## 8. Who writes what
You save: 01, 02, 03 (`03-design.md`, `03-design-review.md`, `03-debug-<n>.md`), 04-handoff, 04-handoff-<n>-result, 06-review-<round>, 07, `decisions.tsv`, dossiers, and commit `design/specs/**`. The verifier's script writes 05. Keep `PLAN.md` current: mark an item done only with PASS and evidence. A gate-verify item carries `Kiểm bởi: verifier` and its PASS line cites the report (`work/<task-id>/05-verify-<n>.json`); the `check-plan` Stop hook blocks the turn when that report is missing, not PASS/PASS-FLAGGED, or verified a hash outside the current history.

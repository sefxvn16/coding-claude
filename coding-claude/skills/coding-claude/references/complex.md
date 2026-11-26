# coding-claude: complex-task workflow

Read when intake step 4 classifies the task as complex.

## 3. Workflow (complex)
| Step | Who | Output file | Read first | Move on when |
|---|---|---|---|---|
| 1 Survey | `coding-claude:research` | `02-research.md` | `gates.md` | you cross-checked the decisive facts against sources |
| 2 Brief | `coding-claude:spec` | `01-brief.md` + new or changed `specs/<feature>.md` | `specs.md` | every criterion is Given/When/Then with an id and a check method; ambiguities marked, not guessed |
| **M1** | owner | `dossier-M1.md` (with spec diff) | | approve / amend / stop; answers written into the spec |
| 2b Spec commit | you | spec commit on `cs/<task-id>` | `specs.md` | no `NEEDS CLARIFICATION` left |
| 3 Design (if needed) | research, then `coding-claude:architect` | `03-design.md` | `modules.md` if registry; new project, new feature area or oversized code: give the architect `modular-design.md` (no registry: never invent one inside a task, propose it to the owner); M2 condition: `review.md` (ADVERSARIAL design review before build) | builder will not need to guess |
| **M2** (conditional) | owner | `dossier-M2.md` | | only for architecture change, new dependency, public-interface change, schema change (see `m2_triggers`) |
| 4 Split | you | ownership table + `04-handoff-<n>.md` | `build.md`; `modules.md` if registry (scope.json, out-of-scope findings) | no file has two owners |
| 5 Build | `coding-claude:builder`, one per independent module, in parallel for disjoint files | commits on builder branches | `build.md`; not DONE: `builder-recovery.md` | builder's local checks pass |
| 6 Merge | you | merged `cs/<task-id>` | `build.md` | builder branches merged, worktrees cleaned |
| 7 Verify | `coding-claude:verifier` on the merged `cs/<task-id>` | `05-verify-<n>.md` | `verify.md` | PASS (or PASS-FLAGGED with flags judged); FAIL goes back to build, max 3 rounds |
| 8 Review | `coding-claude:reviewer` (+ADVERSARIAL second review when important) | `06-review-<round>.md` | `review.md` | no HIGH findings; after any fix re-run 7 and 8 |
| 9 Release prep | `coding-claude:release-ops` | `07-release.md` | | package matches the accepted hash |
| **M3** | owner | `dossier-M3.md` | | accept this exact hash |
| **M4** | owner | exact commands | | approve each command separately (hook `gate-commands` asks for gated ones; it is a safety net, not a guarantee) |
| 10 Execute, close | you + release-ops (CONFIRM) | closing report | | smoke test PASS |

A verify FAIL that needed 2 or more fix rounds, or a fixed reviewer HIGH finding: read `lessons.md` and add a lesson in the fix commit.

Outside the four milestones, interrupt the owner only for: more than 3 fix rounds, a needed change of scope or criteria, a data or security risk.

## 7. Dossier at milestones
One page from `templates/dossier.md`: work done, evidence run (for the hash), remaining risks, decision needed, three options (approve / amend / stop). M3 and M4 state the commit hash.

## 8. Who writes what
You save: 01, 02, 03, 04-handoff, 04-handoff-<n>-result, 06-review-<round>, 07, dossiers, and commit `specs/**`. The verifier's script writes 05. Keep `PLAN.md` current: mark an item done only with PASS and evidence.
